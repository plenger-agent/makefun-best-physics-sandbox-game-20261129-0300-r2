// Particles and floating notes: the visible half of every impact.
//
// The physics engine only reports that something hit, broke or blew up;
// this module turns those reports into dust puffs, wood splinters, glass
// shards, sparks and smoke, plus the little floating notes the
// challenges pop over the yard. Particles are pure decoration — they
// never touch the simulation — and they draw from the scene's seeded
// random source so a staged frame is the same on every take.

import { range } from './random.js';

const MAX_BITS = 900;

export class Particles {
  constructor(next) {
    this.next = next;
    this.bits = [];
    this.notes = [];
  }

  spawn(kind, x, y, options = {}) {
    if (this.bits.length >= MAX_BITS) this.bits.shift();
    const life = options.life || range(this.next, 0.4, 0.9);
    this.bits.push({
      kind,
      x,
      y,
      vx: options.vx || 0,
      vy: options.vy || 0,
      size: options.size || range(this.next, 2, 5),
      color: options.color || '#ffffff',
      life,
      age: 0,
      spin: range(this.next, -6, 6),
      angle: range(this.next, 0, Math.PI * 2),
      gravity: options.gravity !== undefined ? options.gravity : 500,
    });
  }

  /** A soft ring of dust where something landed hard. */
  dust(x, y, strength) {
    const count = Math.min(16, 4 + Math.floor(strength / 40));
    for (let i = 0; i < count; i++) {
      this.spawn('dust', x + range(this.next, -14, 14), y - 2, {
        vx: range(this.next, -70, 70),
        vy: range(this.next, -60, -5),
        size: range(this.next, 3, 9),
        color: 'rgba(196, 164, 120, 0.5)',
        life: range(this.next, 0.5, 1.1),
        gravity: -60,
      });
    }
  }

  /** Sharp little chips in a material's own colour when a part breaks. */
  splinters(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const angle = range(this.next, 0, Math.PI * 2);
      const speed = range(this.next, 60, 320);
      this.spawn('chip', x, y, {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        size: range(this.next, 2, 6),
        color,
        life: range(this.next, 0.4, 0.9),
      });
    }
  }

  /** The bomb signature: a flash, a smoke column and a ring of sparks. */
  explosion(x, y, radius) {
    this.spawn('flash', x, y, { size: radius * 0.9, life: 0.18, gravity: 0 });
    for (let i = 0; i < 26; i++) {
      const angle = range(this.next, 0, Math.PI * 2);
      const speed = range(this.next, 120, 560);
      this.spawn('spark', x, y, {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: range(this.next, 1.5, 3.5),
        color: this.next() > 0.5 ? '#ffd34d' : '#ff8a3c',
        life: range(this.next, 0.25, 0.6),
        gravity: 300,
      });
    }
    for (let i = 0; i < 12; i++) {
      this.spawn('smoke', x + range(this.next, -20, 20), y + range(this.next, -14, 10), {
        vx: range(this.next, -30, 30),
        vy: range(this.next, -110, -50),
        size: range(this.next, 10, 26),
        color: 'rgba(70, 64, 60, 0.45)',
        life: range(this.next, 0.9, 1.8),
        gravity: -140,
      });
    }
  }

  /** Rocket exhaust while a thruster burns. */
  exhaust(x, y, dirX, dirY) {
    this.spawn('spark', x, y, {
      vx: -dirX * range(this.next, 160, 300) + range(this.next, -25, 25),
      vy: -dirY * range(this.next, 160, 300) + range(this.next, -25, 25),
      size: range(this.next, 2, 5),
      color: this.next() > 0.4 ? '#ffb03a' : '#ff7847',
      life: range(this.next, 0.15, 0.35),
      gravity: 0,
    });
    if (this.next() > 0.6) {
      this.spawn('smoke', x, y, {
        vx: -dirX * 60,
        vy: -dirY * 60 - 20,
        size: range(this.next, 5, 10),
        color: 'rgba(200, 200, 205, 0.4)',
        life: range(this.next, 0.4, 0.8),
        gravity: -80,
      });
    }
  }

  /** A line of text that floats up and fades: "+100", "CRACK!", "★ ★ ★". */
  note(x, y, text, color = '#ffffff') {
    this.notes.push({ x, y, text, color, age: 0, life: 1.6 });
  }

  update(dt) {
    for (const p of this.bits) {
      p.age += dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
    }
    this.bits = this.bits.filter((p) => p.age < p.life);
    for (const n of this.notes) {
      n.age += dt;
      n.y -= 34 * dt;
    }
    this.notes = this.notes.filter((n) => n.age < n.life);
  }

  draw(ctx) {
    for (const p of this.bits) {
      const fade = 1 - p.age / p.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.translate(p.x, p.y);
      if (p.kind === 'flash') {
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, p.size);
        grad.addColorStop(0, 'rgba(255, 240, 190, 0.95)');
        grad.addColorStop(0.55, 'rgba(255, 150, 60, 0.7)');
        grad.addColorStop(1, 'rgba(255, 90, 30, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'chip') {
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size, -p.size * 0.35, p.size * 2, p.size * 0.7);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (p.kind === 'smoke' || p.kind === 'dust' ? 1 + p.age : 1), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 26px "Avenir Next", "Segoe UI", sans-serif';
    for (const n of this.notes) {
      const fade = 1 - n.age / n.life;
      ctx.globalAlpha = Math.max(0, fade);
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(30, 25, 20, 0.75)';
      ctx.strokeText(n.text, n.x, n.y);
      ctx.fillStyle = n.color;
      ctx.fillText(n.text, n.x, n.y);
    }
    ctx.restore();
  }
}
