// Toppleworks Yard — the game itself: boot, the fixed-step loop, the
// toolbar, the challenges, and the reactions that turn physics events
// into dust, noise and drama.
//
// The world is simulated in fixed slices so it plays the same on any
// machine; rendering just draws whatever the world currently holds.
// Input talks to this file through the `game` facade below, the
// screenshot staging in shots.js drives the same facade, and the
// challenges from scenes.js plug into the reset/update hooks here.

import { YARD, TICK } from './config.js';
import { makeRandom } from './random.js';
import { Body, Joint, World } from './physics.js';
import { Particles } from './particles.js';
import { YardAudio } from './audio.js';
import { drawBackdrop, drawGhost, drawStarLine, drawWorld } from './render.js';
import { Input, worldPointToLocal } from './input.js';
import { CHALLENGES, GROUND_Y, addBox, addCircle, buildCar, buildGround, buildTower } from './scenes.js';
import { BUILDS, TOOLS, toolById } from './tools.js';
import { SHOTS, readShotRequest } from './shots.js';

const canvas = document.getElementById('yard');
const ctx = canvas.getContext('2d');

const game = {
  world: new World(),
  particles: new Particles(makeRandom(7)),
  audio: new YardAudio(),
  tool: 'drag',
  spawnAngle: 0,
  paused: false,
  slowmo: false,
  rocketsLit: false,
  muted: false,
  elapsed: 0,
  challenge: null,
  challengeState: null,
  challengeDone: false,
  shotGhost: null,
  view: { scale: 1, ox: 0, oy: 0 },
  input: null,
};

// ---------------------------------------------------------------------------
// View: fit the 1600x900 yard into whatever canvas the window gives us.
// ---------------------------------------------------------------------------

function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const scale = Math.min(canvas.width / YARD.width, canvas.height / YARD.height);
  game.view = {
    scale,
    ox: (canvas.width - YARD.width * scale) / 2,
    oy: (canvas.height - YARD.height * scale) / 2,
  };
}
window.addEventListener('resize', resize);

game.toWorld = function toWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const dpr = canvas.width / rect.width;
  const px = (clientX - rect.left) * dpr;
  const py = (clientY - rect.top) * dpr;
  return {
    x: (px - game.view.ox) / game.view.scale,
    y: (py - game.view.oy) / game.view.scale,
  };
};

// ---------------------------------------------------------------------------
// The facade input.js talks to.
// ---------------------------------------------------------------------------

game.setTool = function setTool(id) {
  game.tool = id;
  game.input.jointFirst = null;
  document.querySelectorAll('#tools button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === id);
  });
  const tool = toolById(id);
  setStatus(`${tool.name} — ${tool.hint}`);
};

game.rotateGhost = function rotateGhost(degrees) {
  game.spawnAngle = (game.spawnAngle + (degrees * Math.PI) / 180) % (Math.PI * 2);
};

game.placePart = function placePart(tool, x, y) {
  const spec = tool.spawn;
  const options = { angle: game.spawnAngle, tag: spec.tag || '' };
  let body;
  if (spec.shape === 'circle') body = addCircle(game.world, x, y, spec.r, spec.material, options);
  else body = addBox(game.world, x, y, spec.w, spec.h, spec.material, options);
  game.audio.pop();
  return body;
};

game.linkParts = function linkParts(kind, first, second) {
  const world = game.world;
  const a = first.body;
  const b = second.body;
  const la = worldPointToLocal(a, first.x, first.y);
  const lb = worldPointToLocal(b, second.x, second.y);
  let joint;
  if (kind === 'pin') {
    joint = new Joint({ kind: 'pin', a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y });
  } else if (kind === 'spring') {
    const rest = Math.hypot(second.x - first.x, second.y - first.y) * 0.85;
    joint = new Joint({ kind: 'spring', a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y, restLength: rest, stiffness: 30 });
  } else if (kind === 'weld') {
    joint = new Joint({ kind: 'weld', a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y });
  } else {
    const rest = Math.hypot(second.x - first.x, second.y - first.y);
    joint = new Joint({ kind: 'rod', a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y, restLength: rest });
  }
  world.addJoint(joint);
  a.wake();
  b.wake();
  game.audio.pop();
};

game.attachThruster = function attachThruster(body) {
  body.thruster = { power: 3000, angle: 0, lit: game.rocketsLit };
  game.particles.note(body.x, body.y - 30, 'ROCKET STRAPPED ON', '#ffb03a');
  game.audio.pop();
};

game.placeBomb = function placeBomb(x, y) {
  addCircle(game.world, x, y, 15, 'rubber', { tag: 'bomb' });
  game.audio.pop();
};

game.detonateBomb = function detonateBomb(bomb) {
  if (bomb.dead) return;
  bomb.dead = true;
  game.world.explode(bomb.x, bomb.y, 260, 44);
};

game.detonateAll = function detonateAll() {
  for (const body of game.world.bodies) {
    if (body.tag === 'bomb' && !body.dead) game.detonateBomb(body);
  }
};

game.gust = function gust(from, dx, dy) {
  const len = Math.hypot(dx, dy) || 1;
  const nx = dx / len;
  const ny = dy / len;
  const strength = Math.min(900, len * 2.2);
  for (const body of game.world.bodies) {
    if (body.isStatic || body.dead) continue;
    const d = Math.hypot(body.x - from.x, body.y - from.y);
    if (d > 340) continue;
    const fall = 1 - d / 340;
    body.wake();
    body.vx += nx * strength * fall;
    body.vy += ny * strength * fall - 60 * fall;
  }
  game.particles.dust(from.x + dx / 2, from.y + dy / 2, 120);
};

game.eraseBody = function eraseBody(body) {
  game.world.removeBody(body);
  game.particles.splinters(body.x, body.y, '#cccccc', 6);
};

game.clearLoose = function clearLoose() {
  for (const body of game.world.bodies) {
    if (!body.isStatic) game.world.removeBody(body);
  }
  game.world.joints = [];
};

game.togglePause = function togglePause() {
  game.paused = !game.paused;
  document.getElementById('btn-pause').textContent = game.paused ? '▶ Resume' : '⏸ Pause';
};

game.setRocketsLit = function setRocketsLit(lit) {
  game.rocketsLit = lit;
  for (const body of game.world.bodies) {
    if (body.thruster) body.thruster.lit = lit;
  }
};

// ---------------------------------------------------------------------------
// Events: physics reports, the game reacts.
// ---------------------------------------------------------------------------

game.drainEvents = function drainEvents() {
  const events = game.world.events;
  if (!events.length) return;
  game.world.events = [];
  const bombsToBlow = [];
  for (const event of events) {
    if (event.type === 'impact') {
      if (event.speed > 150) {
        game.particles.dust(event.x, event.y, event.speed);
        game.audio.impact(event.speed, event.b.materialKey);
      }
      for (const side of [event.a, event.b]) {
        if (side && side.tag === 'bomb' && event.speed > 430) bombsToBlow.push(side);
      }
    } else if (event.type === 'shatter') {
      const color = event.body.materialKey === 'glass' ? '#a8d8ea' : '#d9a45f';
      game.particles.splinters(event.x, event.y, color, 18);
      game.particles.note(event.x, event.y - 24, 'CRACK!', '#a8d8ea');
      game.audio.shatter();
      if (event.body.tag === 'egg') game.particles.note(event.x, event.y - 54, 'THE EGG!', '#ff8a5c');
    } else if (event.type === 'jointbreak') {
      game.particles.splinters(event.x, event.y, '#9fb2c1', 8);
      game.audio.snap();
    } else if (event.type === 'explosion') {
      game.particles.explosion(event.x, event.y, event.radius);
      game.audio.boom();
    }
  }
  for (const bomb of bombsToBlow) game.detonateBomb(bomb);
};

// ---------------------------------------------------------------------------
// Scenes and challenges.
// ---------------------------------------------------------------------------

function resetWorld() {
  game.world = new World();
  game.particles = new Particles(makeRandom(7));
  game.elapsed = 0;
  game.challengeDone = false;
  game.shotGhost = null;
  if (game.input) game.input.jointFirst = null;
  hideBanner();
}

function startFreePlay() {
  resetWorld();
  game.challenge = null;
  game.challengeState = null;
  buildGround(game.world);
  buildTower(game.world, 380, { floors: 4 });
  buildCar(game.world, 1050, {});
  document.getElementById('challenge-bar').style.display = 'none';
  setStatus('Free play — build something, then break it. Pick a tool, or try a challenge.');
}

function startChallenge(def) {
  resetWorld();
  game.challenge = def;
  buildGround(game.world, def.gaps);
  game.challengeState = def.setup(game.world);
  const bar = document.getElementById('challenge-bar');
  bar.style.display = 'flex';
  document.getElementById('challenge-name').textContent = `🎯 ${def.name}`;
  document.getElementById('challenge-brief').textContent = def.brief;
  const action = document.getElementById('challenge-action');
  if (def.act) {
    action.style.display = 'inline-block';
    action.textContent = '🚗 Send the cart';
    action.onclick = () => { def.act(game.world, game.challengeState); action.style.display = 'none'; };
  } else {
    action.style.display = 'none';
  }
  document.querySelectorAll('#challenges button').forEach((b) => {
    b.classList.toggle('active', b.dataset.challenge === def.id);
  });
  setStatus(`Challenge: ${def.name}. ${def.brief}`);
}

function finishChallenge(result) {
  game.challengeDone = true;
  const banner = document.getElementById('banner');
  const stars = result.stars > 0 ? '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars) : '✸';
  document.getElementById('banner-title').textContent = result.stars > 0 ? 'Challenge complete!' : 'Oh no!';
  document.getElementById('banner-stars').textContent = stars;
  document.getElementById('banner-text').textContent = result.message;
  banner.style.display = 'flex';
  if (result.stars > 0) game.audio.fanfare();
}

function hideBanner() {
  document.getElementById('banner').style.display = 'none';
}

function setStatus(text) {
  document.getElementById('status').textContent = text;
}

// ---------------------------------------------------------------------------
// Toolbar construction: buttons are generated from the tool/build tables
// so the bar can never drift out of sync with the code behind it.
// ---------------------------------------------------------------------------

function buildToolbar() {
  const toolsEl = document.getElementById('tools');
  for (const tool of TOOLS) {
    const button = document.createElement('button');
    button.textContent = tool.name;
    button.title = `${tool.hint} (${tool.key})`;
    button.dataset.tool = tool.id;
    if (tool.id === game.tool) button.classList.add('active');
    button.addEventListener('click', () => game.setTool(tool.id));
    toolsEl.appendChild(button);
  }
  const buildsEl = document.getElementById('builds');
  for (const build of BUILDS) {
    const button = document.createElement('button');
    button.textContent = build.name;
    button.addEventListener('click', () => {
      const x = 300 + ((game.world.bodies.length * 173) % 900);
      build.run(game.world, x);
      game.audio.pop();
    });
    buildsEl.appendChild(button);
  }
  const challengesEl = document.getElementById('challenges');
  const freeButton = document.createElement('button');
  freeButton.textContent = '🏖️ Free play';
  freeButton.dataset.challenge = '';
  freeButton.addEventListener('click', startFreePlay);
  challengesEl.appendChild(freeButton);
  for (const def of CHALLENGES) {
    const button = document.createElement('button');
    button.textContent = `🎯 ${def.name}`;
    button.dataset.challenge = def.id;
    button.addEventListener('click', () => startChallenge(def));
    challengesEl.appendChild(button);
  }
  document.getElementById('btn-pause').addEventListener('click', () => game.togglePause());
  document.getElementById('btn-slow').addEventListener('click', (e) => {
    game.slowmo = !game.slowmo;
    e.currentTarget.classList.toggle('active', game.slowmo);
  });
  document.getElementById('btn-sound').addEventListener('click', (e) => {
    game.muted = !game.muted;
    if (game.audio.master) game.audio.master.gain.value = game.muted ? 0 : 0.5;
    e.currentTarget.textContent = game.muted ? '🔇 Sound off' : '🔊 Sound on';
  });
  document.getElementById('btn-clear').addEventListener('click', () => game.clearLoose());
  document.getElementById('banner-again').addEventListener('click', () => {
    if (game.challenge) startChallenge(game.challenge);
  });
  document.getElementById('banner-free').addEventListener('click', startFreePlay);
}

// ---------------------------------------------------------------------------
// The loop: fixed steps in, one render out.
// ---------------------------------------------------------------------------

let lastTime = performance.now();
let accumulator = 0;
let frozen = false;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (game.slowmo) dt *= 0.35;
  if (!game.paused && !frozen) {
    accumulator += dt;
    while (accumulator >= TICK) {
      accumulator -= TICK;
      game.elapsed += TICK;
      game.world.step(TICK);
      game.particles.update(TICK);
      game.drainEvents();
      updateThrusterFx();
      if (game.challenge && !game.challengeDone) {
        const result = game.challenge.update(game.challengeState, game.world, TICK, game.elapsed);
        if (result) finishChallenge(result);
      }
    }
  }
  render();
}

function updateThrusterFx() {
  for (const body of game.world.bodies) {
    if (body.thruster && body.thruster.lit && !body.dead) {
      const back = body.angle + Math.PI;
      const hx = body.shape === 'circle' ? body.r : body.w / 2;
      game.particles.exhaust(
        body.x + Math.cos(back) * (hx + 4),
        body.y + Math.sin(back) * (hx + 4),
        Math.cos(body.angle), Math.sin(body.angle),
      );
    }
  }
}

function render() {
  const { scale, ox, oy } = game.view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#1d2a3a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
  drawBackdrop(ctx);
  if (game.challenge && game.challenge.id === 'tall-order' && game.challengeState) {
    drawStarLine(ctx, game.challengeState.lineY);
  }
  drawWorld(ctx, game.world, game.particles);
  // The placement ghost for spawn tools, or the staged one in a shot.
  const tool = toolById(game.tool);
  if (game.shotGhost) {
    const g = game.shotGhost;
    drawGhost(ctx, g.shape, g.x, g.y, g.angle, g.w, g.h, g.r, g.material, true);
  } else if (tool.spawn && game.input) {
    const p = game.input.hover;
    const spec = tool.spawn;
    const ok = p.y < GROUND_Y - 6;
    drawGhost(ctx, spec.shape, p.x, p.y, game.spawnAngle, spec.w || 0, spec.h || 0, spec.r || 0, spec.material, ok);
  }
  // A pending joint click gets a pulsing marker.
  if (game.input && game.input.jointFirst) {
    const first = game.input.jointFirst;
    ctx.save();
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(first.x, first.y, 10 + Math.sin(performance.now() / 150) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // The gust arrow while the player drags a gust.
  if (game.input && game.input.gustStart && game.input.gustNow) {
    const a = game.input.gustStart;
    const b = game.input.gustNow;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }
  // HUD: parts in the yard + challenge clock.
  const parts = game.world.bodies.filter((b) => !b.isStatic).length;
  let hud = `${parts} parts in the yard`;
  if (game.challenge && !game.challengeDone) hud += ` · ${game.elapsed.toFixed(1)}s`;
  if (game.paused) hud += ' · PAUSED';
  document.getElementById('hud').textContent = hud;
}

// ---------------------------------------------------------------------------
// Boot.
// ---------------------------------------------------------------------------

buildToolbar();
game.input = new Input(canvas, game);
resize();

const shot = readShotRequest();
if (shot) {
  SHOTS[shot.name](game);
  frozen = true;
  setStatus(`Screenshot scene: ${shot.name}`);
} else {
  startFreePlay();
}
requestAnimationFrame(frame);
