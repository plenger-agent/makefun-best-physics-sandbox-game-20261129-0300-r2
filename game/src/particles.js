// particles.js — the yard's weather: dust, splinters and confetti.
//
// Particles are pure decoration: nothing collides with them, they
// just make impacts read. Each one is a tiny record with a kind, and
// the draw step paints by kind — round puffs for dust and exhaust,
// spinning slivers for shattered things, rising letters for the big
// floating notes the screenshot scenes plant. Randomness comes from a
// seeded generator handed in at birth, so a staged scene replays
// identically every take.

import { makeRandom, range } from './random.js';

const KIND_GRAVITY = { puff: -30, dot: 500, shard: 900, spark: 300, ring: 0, note: -46 };

export class Particles {
  constructor(seed = 7) {
    this.rng = makeRandom(seed);
    this.items = [];
  }

  spawn(kind, x, y, opts = {}) {
    if (this.items.length > 900) this.items.splice(0, this.items.length - 900);
    this.items.push({
      kind,
      x, y,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      life: 0,
      span: opts.span || 0.7,
      size: opts.size || 4,
      grow: opts.grow || 0,
      color: opts.color || '#ffffff',
      text: opts.text || null,
      rot: range(this.rng, 0, Math.PI * 2),
      vr: range(this.rng, -6, 6),
      gravity: KIND_GRAVITY[kind] !== undefined ? KIND_GRAVITY[kind] : 0,
    });
  }

  /** A soft cloud of dust where something landed hard. */
  impactDust(x, y, strength = 1) {
    const n = Math.min(10, 3 + Math.floor(strength * 2));
    for (let i = 0; i < n; i++) {
      this.spawn('puff', x + range(this.rng, -8, 8), y - 2, {
        vx: range(this.rng, -55, 55) * strength,
        vy: range(this.rng, -48, -6),
        span: range(this.rng, 0.4, 0.9),
        size: range(this.rng, 3, 7),
        grow: 15,
        color: 'rgba(196, 178, 150, 0.5)',
      });
    }
  }

  /** Splinters and shards when a breakable part gives up. */
  shatterBurst(x, y, color = '#a8d8ea') {
    for (let i = 0; i < 14; i++) {
      const ang = range(this.rng, 0, Math.PI * 2);
      const speed = range(this.rng, 60, 300);
      this.spawn('shard', x, y, {
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 90,
        span: range(this.rng, 0.5, 1.1),
        size: range(this.rng, 3, 8),
        color,
      });
    }
  }

  /** The full stop: flash, ring and a rain of debris for a bomb. */
  boomBlast(x, y, radius = 200) {
    this.spawn('ring', x, y, { span: 0.45, size: radius * 0.4, grow: radius * 2.6, color: 'rgba(255, 190, 80, 0.8)' });
    for (let i = 0; i < 22; i++) {
      const ang = range(this.rng, 0, Math.PI * 2);
      const speed = range(this.rng, 90, 430);
      this.spawn(i % 3 ? 'dot' : 'spark', x, y, {
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 60,
        span: range(this.rng, 0.35, 0.8),
        size: range(this.rng, 2.5, 5.5),
        color: i % 3 ? '#ffb84d' : '#fff3c4',
      });
    }
    for (let i = 0; i < 8; i++) {
      this.spawn('puff', x + range(this.rng, -26, 26), y + range(this.rng, -14, 10), {
        vx: range(this.rng, -40, 40),
        vy: range(this.rng, -70, -25),
        span: range(this.rng, 0.7, 1.3),
        size: range(this.rng, 8, 15),
        grow: 22,
        color: 'rgba(90, 84, 78, 0.55)',
      });
    }
  }

  /** One exhaust puff from a rocket nozzle. dirX flips it backwards. */
  exhaust(x, y, dirX = 1, scale = 1) {
    this.spawn('puff', x, y, {
      vx: -150 * dirX + range(this.rng, -18, 18),
      vy: range(this.rng, -14, 22),
      span: range(this.rng, 0.3, 0.55),
      size: range(this.rng, 4, 7) * (0.6 + scale),
      grow: 26,
      color: 'rgba(255, 214, 150, 0.75)',
    });
    if (this.rng() < 0.6) {
      this.spawn('spark', x, y, {
        vx: -230 * dirX + range(this.rng, -30, 30),
        vy: range(this.rng, -25, 25),
        span: range(this.rng, 0.14, 0.3),
        size: range(this.rng, 1.6, 3),
        color: '#ffe9a8',
      });
    }
  }

  /** A big floating word that drifts up and fades — pure theatre. */
  note(x, y, text, color = '#ffd34d') {
    // Notes start with a gentle upward drift, like a shout in a
    // speech bubble that refuses to stay where it was shouted.
    this.spawn('note', x, y, { span: 2.4, size: 30, color, text, vy: -26 });
  }

  /** Celebration: coloured paper over the yard. */
  confetti(x, y) {
    const colors = ['#f5b921', '#e4572e', '#7da95c', '#7fa8c9', '#ffd34d'];
    for (let i = 0; i < 42; i++) {
      this.spawn('shard', x + range(this.rng, -70, 70), y + range(this.rng, -24, 24), {
        vx: range(this.rng, -190, 190),
        vy: range(this.rng, -330, -60),
        span: range(this.rng, 0.9, 1.7),
        size: range(this.rng, 3.5, 7),
        color: colors[Math.floor(this.rng() * colors.length) % colors.length],
      });
    }
  }

  update(dt) {
    const kept = [];
    for (const p of this.items) {
      p.life += dt;
      if (p.life >= p.span) continue;
      p.vy += p.gravity * dt;
      if (p.kind === 'note') {
        // Rising text sways a little, the way a flag does.
        p.x += Math.sin(p.life * 4.2 + p.rot) * 13 * dt;
      }
      if (p.kind === 'puff') {
        // Dust hangs in the air: drag bleeds its speed away fast.
        const drag = Math.max(0, 1 - 2.1 * dt);
        p.vx *= drag;
        p.vy *= Math.max(0, 1 - 1.2 * dt);
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.size += p.grow * dt;
      kept.push(p);
    }
    this.items = kept;
  }

  draw(ctx) {
    for (const p of this.items) {
      const fade = 1 - p.life / p.span;
      if (p.kind === 'note') {
        ctx.save();
        ctx.globalAlpha = Math.min(1, fade * 1.6);
        ctx.font = `800 ${p.size}px "Avenir Next", "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(30, 24, 10, 0.65)';
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
        ctx.restore();
      } else if (p.kind === 'ring') {
        ctx.save();
        ctx.globalAlpha = fade * 0.8;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 5 * fade + 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.size), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, fade * 1.8);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = (p.kind === 'puff' ? 0.5 : 0.9) * fade;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.4, p.size), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
}
