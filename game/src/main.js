// main.js — the game itself: a facade the input layer talks to, the
// toolbar and challenge wiring, and the fixed-step loop.
//
// The Game object is deliberately the only place that knows about
// everything at once: the world, the weather (particles), the sound,
// the current tool, the challenge in progress. Input reports gestures
// ("clicked here with the plank tool"), shots stage scenes through
// the same facade, and the loop below steps the world in fixed TICK
// slices so the simulation runs at the same speed on any display.

import { TICK } from './config.js';
import { World } from './physics.js';
import {
  GROUND_Y, addBox, addCircle, buildCar, buildGround, buildPyramid,
  buildTower, CHALLENGES, pin, rod, spring, weld,
} from './scenes.js';
import { TOOLS, BUILDS, toolById } from './tools.js';
import { Input, worldPointToLocal } from './input.js';
import { YardAudio } from './audio.js';
import { Particles } from './particles.js';
import { Renderer } from './render.js';
import { SHOTS, readShotRequest } from './shots.js';

const $ = (id) => document.getElementById(id);

class Game {
  constructor() {
    this.canvas = $('yard');
    this.renderer = new Renderer(this.canvas);
    this.audio = new YardAudio();
    this.particles = new Particles(7);
    this.world = new World();
    this.tool = 'drag';
    this.ghostAngle = 0;
    this.ghost = null;
    this.shotGhost = null;
    this.aimLine = null;
    this.targetLine = null;
    this.time = 0;
    this.paused = false;
    this.slowmo = false;
    this.soundOn = true;
    this.rocketsLit = false;
    this.challenge = null;
    this.toolButtons = new Map();
    this.input = new Input(this.canvas, this);
    this.buildChrome();
    window.addEventListener('resize', () => this.renderer.resize());
    // A yard left running in a hidden tab is a yard wasting battery:
    // park the simulation whenever the page goes out of sight.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !this.paused) this.togglePause();
    });
  }

  // --- the facade input.js and shots.js talk to -------------------------

  toWorld(clientX, clientY) {
    return this.renderer.toWorld(clientX, clientY);
  }

  setTool(id) {
    this.tool = id;
    for (const [toolId, btn] of this.toolButtons) {
      btn.classList.toggle('active', toolId === id);
    }
    $('status').textContent = toolById(id).hint;
  }

  rotateGhost(degrees) {
    this.ghostAngle += (degrees * Math.PI) / 180;
  }

  placePart(tool, x, y) {
    const s = tool.spawn;
    const opts = { angle: this.ghostAngle };
    if (s.tag) opts.tag = s.tag;
    let body;
    if (s.shape === 'circle') body = addCircle(this.world, x, y, s.r, s.material, opts);
    else body = addBox(this.world, x, y, s.w, s.h, s.material, opts);
    this.audio.pop();
    this.particles.impactDust(x, y + ((s.h || s.r * 2) / 2), 0.45);
    return body;
  }

  linkParts(kind, first, second) {
    const a = first.body;
    const b = second.body;
    const la = worldPointToLocal(a, first.x, first.y);
    const lb = worldPointToLocal(b, second.x, second.y);
    if (kind === 'pin') {
      pin(this.world, a, b, second.x, second.y);
    } else if (kind === 'spring') {
      const rest = Math.hypot(second.x - first.x, second.y - first.y);
      spring(this.world, a, la.x, la.y, b, lb.x, lb.y, { restLength: rest, stiffness: 26 });
    } else if (kind === 'rod') {
      rod(this.world, a, la.x, la.y, b, lb.x, lb.y);
    } else if (kind === 'weld') {
      weld(this.world, a, b, (first.x + second.x) / 2, (first.y + second.y) / 2);
    }
    if (this.soundOn) this.audio.pop();
  }

  attachThruster(body) {
    if (body.isStatic || body.thruster) return;
    body.thruster = { lit: this.rocketsLit, power: 2500 };
    this.audio.pop();
  }

  placeBomb(x, y) {
    addCircle(this.world, x, y, 15, 'rubber', { tag: 'bomb' });
    this.audio.pop();
  }

  detonateBomb(body) {
    body.dead = true;
    this.world.explode(body.x, body.y, 270, 46);
  }

  detonateAll() {
    for (const b of [...this.world.bodies]) {
      if (b.tag === 'bomb' && !b.dead) this.detonateBomb(b);
    }
  }

  eraseBody(body) {
    body.dead = true;
    this.particles.impactDust(body.x, body.y, 0.8);
    this.audio.pop();
  }

  gust(start, dx, dy) {
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const power = Math.min(880, len * 2.6);
    for (const b of this.world.bodies) {
      if (b.isStatic || b.dead) continue;
      const relX = b.x - start.x;
      const relY = b.y - start.y;
      const along = relX * ux + relY * uy;
      const across = Math.abs(relX * -uy + relY * ux);
      if (along < -30 || along > len + 340 || across > 175) continue;
      const fall = Math.max(0, 1 - across / 175) * Math.max(0.35, 1 - Math.max(0, along - len) / 520);
      b.wake();
      b.vx += ux * power * fall;
      b.vy += uy * power * fall - 34 * fall;
    }
    this.audio.pop();
  }

  setRocketsLit(down) {
    this.rocketsLit = down;
    for (const b of this.world.bodies) {
      if (b.thruster) b.thruster.lit = down;
    }
  }

  togglePause() {
    this.paused = !this.paused;
    $('btn-pause').textContent = this.paused ? '▶ Resume' : '⏸ Pause';
  }

  clearLoose() {
    if (this.challenge) {
      this.startChallenge(this.challenge.def);
      return;
    }
    this.world.bodies = this.world.bodies.filter((b) => b.isStatic);
    this.world.joints = [];
  }

  /** Turn the world's event queue into sound and weather. */
  drainEvents() {
    const queue = this.world.events.splice(0, this.world.events.length);
    for (const ev of queue) {
      if (ev.type === 'impact') {
        if (this.soundOn) this.audio.impact(ev.speed, ev.material);
        if (ev.speed > 260) {
          this.particles.impactDust(ev.x, ev.y, Math.min(1.6, ev.speed / 430));
        }
      } else if (ev.type === 'shatter') {
        if (this.soundOn) this.audio.shatter();
        this.particles.shatterBurst(ev.x, ev.y, ev.material === 'glass' ? '#bfe6f5' : '#ffe9a8');
      } else if (ev.type === 'boom') {
        if (this.soundOn) this.audio.boom();
        this.particles.boomBlast(ev.x, ev.y, ev.radius);
      }
    }
  }

  // --- scenes and challenges ---------------------------------------------

  freePlay() {
    this.challenge = null;
    this.targetLine = null;
    this.world = new World();
    buildGround(this.world);
    buildTower(this.world, 320, { floors: 4 });
    buildPyramid(this.world, 1330, 4);
    buildCar(this.world, 830, {});
    $('challenge-bar').style.display = 'none';
    $('banner').style.display = 'none';
    $('status').textContent = 'Free play — build something tall, then knock it down.';
  }

  startChallenge(def) {
    this.world = new World();
    buildGround(this.world, def.gaps);
    const state = def.setup(this.world);
    this.challenge = { def, state, elapsed: 0, finished: false };
    this.targetLine = state.lineY || null;
    $('challenge-bar').style.display = 'flex';
    $('challenge-name').textContent = def.name;
    $('challenge-brief').textContent = def.brief;
    const action = $('challenge-action');
    if (def.actionLabel) {
      action.style.display = '';
      action.textContent = def.actionLabel;
      action.onclick = () => {
        def.act(this.world, state);
        action.style.display = 'none';
      };
    } else {
      action.style.display = 'none';
    }
    $('banner').style.display = 'none';
    $('status').textContent = `Challenge: ${def.name}`;
  }

  finishChallenge(result) {
    this.challenge.finished = true;
    $('banner-title').textContent = `${this.challenge.def.name} — complete!`;
    $('banner-stars').textContent = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
    $('banner-text').textContent = result.text || '';
    $('banner').style.display = 'flex';
    if (this.soundOn) this.audio.fanfare();
    this.particles.confetti(800, 320);
    // Remember the best haul per challenge for the session, so a
    // replay that goes worse still shows what the yard record is.
    if (!this.bestStars) this.bestStars = new Map();
    const id = this.challenge.def.id;
    const best = Math.max(result.stars, this.bestStars.get(id) || 0);
    this.bestStars.set(id, best);
    $('status').textContent = `${this.challenge.def.name} best: ${'★'.repeat(best)}${'☆'.repeat(3 - best)}`;
  }

  // --- page chrome ---------------------------------------------------------

  buildChrome() {
    const toolsNav = $('tools');
    for (const tool of TOOLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = tool.name;
      btn.title = `${tool.hint} (${tool.key})`;
      btn.addEventListener('click', () => this.setTool(tool.id));
      toolsNav.appendChild(btn);
      this.toolButtons.set(tool.id, btn);
    }
    const buildsNav = $('builds');
    for (const build of BUILDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = build.name;
      btn.addEventListener('click', () => {
        const hover = this.input.hover;
        const x = hover.x > 0 && hover.x < 1600 ? Math.max(140, Math.min(1460, hover.x)) : 800;
        build.run(this.world, x);
        this.audio.pop();
      });
      buildsNav.appendChild(btn);
    }
    const challengesNav = $('challenges');
    for (const def of CHALLENGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `🎯 ${def.name}`;
      btn.addEventListener('click', () => this.startChallenge(def));
      challengesNav.appendChild(btn);
    }
    $('btn-pause').addEventListener('click', () => this.togglePause());
    $('btn-slow').addEventListener('click', (e) => {
      this.slowmo = !this.slowmo;
      e.currentTarget.classList.toggle('active', this.slowmo);
    });
    $('btn-sound').addEventListener('click', (e) => {
      this.soundOn = !this.soundOn;
      e.currentTarget.textContent = this.soundOn ? '🔊 Sound on' : '🔇 Sound off';
    });
    $('btn-clear').addEventListener('click', () => this.clearLoose());
    $('banner-again').addEventListener('click', () => {
      if (this.challenge) this.startChallenge(this.challenge.def);
    });
    $('banner-free').addEventListener('click', () => this.freePlay());
    this.setTool('drag');
  }

  // --- the loop --------------------------------------------------------------

  stepOnce(dt) {
    this.world.step(dt);
    this.time += dt;
    // Lit rockets breathe particles from their nozzles.
    for (const b of this.world.bodies) {
      if (!b.thruster || !b.thruster.lit || b.dead) continue;
      const reach = b.shape === 'circle' ? b.radius : b.halfW;
      const nozzle = b.toWorld(-reach - 7, 0);
      this.particles.exhaust(nozzle.x, nozzle.y, Math.cos(b.angle), 0.5);
    }
    this.particles.update(dt);
    this.drainEvents();
    if (this.challenge && !this.challenge.finished) {
      const { def, state } = this.challenge;
      this.challenge.elapsed += dt;
      const result = def.update(state, this.world, dt, this.challenge.elapsed);
      if (result) this.finishChallenge(result);
    }
  }

  refreshOverlays() {
    // Ghost preview for whichever spawn tool is in hand.
    const tool = toolById(this.tool);
    const hover = this.input.hover;
    if (tool.spawn && hover.x >= 0 && hover.x <= 1600 && hover.y >= 0 && hover.y <= GROUND_Y) {
      this.ghost = {
        shape: tool.spawn.shape,
        w: tool.spawn.w, h: tool.spawn.h, r: tool.spawn.r,
        x: hover.x, y: hover.y, angle: this.ghostAngle, material: tool.spawn.material,
      };
    } else {
      this.ghost = null;
    }
    // The gust arrow while the player is dragging one up.
    if (this.input.gustStart && this.input.gustNow) {
      this.aimLine = {
        x1: this.input.gustStart.x, y1: this.input.gustStart.y,
        x2: this.input.gustNow.x, y2: this.input.gustNow.y,
      };
    } else if (this.input.dragAnchor) {
      this.aimLine = {
        x1: this.input.dragAnchor.x, y1: this.input.dragAnchor.y,
        x2: hover.x, y2: hover.y,
      };
    } else {
      this.aimLine = null;
    }
    const dynamic = this.world.bodies.filter((b) => !b.isStatic).length;
    $('hud').textContent = this.challenge
      ? `${this.challenge.def.name} · ${this.challenge.elapsed.toFixed(1)}s · ${dynamic} parts`
      : `${dynamic} parts in the yard`;
  }

  run() {
    let last = performance.now();
    let acc = 0;
    const frame = (now) => {
      let dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!this.paused) {
        acc += dt * (this.slowmo ? 0.35 : 1);
        while (acc >= TICK) {
          this.stepOnce(TICK);
          acc -= TICK;
        }
      }
      this.refreshOverlays();
      this.renderer.draw(this);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}

// Boot: a ?shot= address stages one frozen scene for the screenshots;
// anything else opens the yard in free play and starts the loop.
const game = new Game();
const shotRequest = readShotRequest();
if (shotRequest) {
  game.particles = new Particles(shotRequest.seed * 977 + 11);
  game.world = new World();
  SHOTS[shotRequest.name](game);
  game.renderer.draw(game);
  $('status').textContent = `Staged scene: ${shotRequest.name}`;
} else {
  game.freePlay();
  game.run();
}
