// render.js — everything the eye gets: dusk sky, dirt, and parts.
//
// The renderer owns the canvas transform: the yard is a fixed
// 1600x900 stage, fitted into whatever window it is given, and the
// same transform runs backwards to turn mouse pixels into world
// points. Painting is layered — sky, hills, ground, joints, bodies,
// weather — and every texture (wood grain, stone speckle, glass
// shine) is seeded from the body's id, so the same world paints the
// same picture frame after frame.

import { YARD, SKY, FLOOR, IDOL } from './config.js';
import { materialOf } from './materials.js';
import { makeRandom, range } from './random.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scale = 1;
    this.offX = 0;
    this.offY = 0;
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth || 1280;
    const h = this.canvas.clientHeight || 800;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.scale = Math.min(this.canvas.width / YARD.width, this.canvas.height / YARD.height);
    this.offX = (this.canvas.width - YARD.width * this.scale) / 2;
    this.offY = (this.canvas.height - YARD.height * this.scale) / 2;
  }

  /** Mouse pixel (client coords) -> world point in the yard. */
  toWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    return { x: (px - this.offX) / this.scale, y: (py - this.offY) / this.scale };
  }

  draw(game) {
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#141a22';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, this.offX, this.offY);
    this.paintSky(ctx, game.time);
    this.paintGround(ctx, game.world);
    if (game.targetLine) this.paintTargetLine(ctx, game.targetLine);
    this.paintJoints(ctx, game.world);
    for (const body of game.world.bodies) this.paintBody(ctx, body, game.time);
    if (game.aimLine) this.paintAim(ctx, game.aimLine);
    const ghost = game.shotGhost || game.ghost;
    if (ghost) this.paintGhost(ctx, ghost);
    game.particles.draw(ctx);
  }

  paintSky(ctx, time = 0) {
    const grad = ctx.createLinearGradient(0, 0, 0, YARD.height);
    grad.addColorStop(0, SKY.top);
    grad.addColorStop(0.55, SKY.mid);
    grad.addColorStop(1, SKY.low);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, YARD.width, YARD.height);
    // The low sun and its halo.
    const halo = ctx.createRadialGradient(SKY.sunX, SKY.sunY, 8, SKY.sunX, SKY.sunY, 190);
    halo.addColorStop(0, 'rgba(255, 214, 130, 0.85)');
    halo.addColorStop(0.25, 'rgba(255, 196, 110, 0.35)');
    halo.addColorStop(1, 'rgba(255, 196, 110, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(SKY.sunX - 200, SKY.sunY - 200, 400, 400);
    ctx.fillStyle = '#ffd98c';
    ctx.beginPath();
    ctx.arc(SKY.sunX, SKY.sunY, 34, 0, Math.PI * 2);
    ctx.fill();
    // A few flat-bottomed clouds, drifting so slowly you have to
    // watch them to catch it; each wraps around the sky's edge.
    const rng = makeRandom(4242);
    ctx.fillStyle = 'rgba(255, 244, 224, 0.5)';
    for (let i = 0; i < 6; i++) {
      const baseX = range(rng, 60, 1500);
      const cy = range(rng, 50, 240);
      const cw = range(rng, 90, 210);
      const drift = ((time * (4 + i * 1.3) + baseX) % 1840) - 120;
      const cx = drift;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw / 2, 13, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - cw / 4, cy + 5, cw / 3.4, 10, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + cw / 4, cy + 5, cw / 3.4, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Two hill ridges between the sun and the yard.
    this.ridge(ctx, 640, 90, 'rgba(46, 74, 107, 0.45)', 11);
    this.ridge(ctx, 730, 55, 'rgba(35, 55, 84, 0.55)', 29);
  }

  ridge(ctx, baseY, amp, color, seed) {
    const rng = makeRandom(seed);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, YARD.height);
    ctx.lineTo(0, baseY);
    let y = baseY;
    for (let x = 0; x <= YARD.width; x += 130) {
      y = baseY + range(rng, -amp, amp);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(YARD.width, YARD.height);
    ctx.closePath();
    ctx.fill();
  }

  paintGround(ctx, world) {
    for (const b of world.bodies) {
      if (b.tag !== 'ground') continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      const w = b.halfW * 2;
      const h = b.halfH * 2;
      ctx.fillStyle = FLOOR.dirt;
      ctx.fillRect(-b.halfW, -b.halfH, w, h);
      const rng = makeRandom(b.id * 131 + 7);
      ctx.fillStyle = FLOOR.dirtDark;
      for (let i = 0; i < w / 26; i++) {
        ctx.fillRect(range(rng, -b.halfW, b.halfW - 8), range(rng, -b.halfH + 14, b.halfH - 6), range(rng, 4, 9), 3);
      }
      // Grass rides the top edge, with a ragged darker fringe.
      ctx.fillStyle = FLOOR.grass;
      ctx.fillRect(-b.halfW, -b.halfH, w, 11);
      ctx.fillStyle = FLOOR.grassDark;
      for (let x = -b.halfW; x < b.halfW; x += 17) {
        ctx.fillRect(x, -b.halfH + 9, 7, range(rng, 3, 8));
      }
      ctx.fillStyle = FLOOR.strip;
      ctx.fillRect(-b.halfW, -b.halfH + 11, w, 3);
      ctx.restore();
    }
  }

  paintTargetLine(ctx, y) {
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 185, 33, 0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 10]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(YARD.width, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '800 19px "Avenir Next", "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText('★ TARGET LINE', 18, y - 12);
    ctx.restore();
  }

  paintJoints(ctx, world) {
    for (const j of world.joints) {
      if (j.dead) continue;
      const pa = j.anchorA();
      const pb = j.anchorB();
      ctx.save();
      if (j.kind === 'spring') {
        ctx.strokeStyle = '#cfd8e0';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const coils = 7;
        ctx.moveTo(pa.x, pa.y);
        for (let i = 1; i < coils; i++) {
          const t = i / coils;
          const off = (i % 2 ? 1 : -1) * 7;
          ctx.lineTo(pa.x + dx * t + nx * off, pa.y + dy * t + ny * off);
        }
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      } else if (j.kind === 'rod') {
        ctx.strokeStyle = '#8a6a48';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      } else if (j.kind === 'weld') {
        ctx.strokeStyle = '#63798c';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
        ctx.fillStyle = '#2e3036';
        ctx.beginPath();
        ctx.arc(pa.x, pa.y, 3.4, 0, Math.PI * 2);
        ctx.arc(pb.x, pb.y, 3.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // A hinge: one bright bolt where the two parts meet.
        ctx.fillStyle = '#e8edf2';
        ctx.beginPath();
        ctx.arc((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#46586d';
        ctx.beginPath();
        ctx.arc((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  paintBody(ctx, b, time) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    if (b.shape === 'circle') this.paintDisc(ctx, b, time);
    else if (b.tag === 'rocket') this.paintRocket(ctx, b, time);
    else this.paintBox(ctx, b);
    if (b.thruster && b.tag !== 'rocket') this.paintStrappedRocket(ctx, b, time);
    ctx.restore();
    if (b.asleep && !b.isStatic) {
      ctx.save();
      ctx.globalAlpha = 0.45 + 0.2 * Math.sin(time * 2 + b.id);
      ctx.font = '700 13px "Segoe UI", sans-serif';
      ctx.fillStyle = '#dfe9f2';
      ctx.fillText('z', b.x + b.halfW + 4, b.y - 6);
      ctx.fillText('z', b.x + b.halfW + 12, b.y - 16);
      ctx.restore();
    }
  }

  paintBox(ctx, b) {
    const mat = materialOf(b.matKey);
    const w = b.halfW * 2;
    const h = b.halfH * 2;
    ctx.fillStyle = mat.fill;
    ctx.strokeStyle = mat.edge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-b.halfW, -b.halfH, w, h, 3);
    ctx.fill();
    ctx.stroke();
    const rng = makeRandom(b.id * 7919 + 3);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-b.halfW, -b.halfH, w, h);
    ctx.clip();
    if (mat.style === 'wood') {
      ctx.strokeStyle = mat.grain;
      ctx.lineWidth = 1.4;
      const lines = Math.max(2, Math.floor(h / 13));
      for (let i = 1; i <= lines; i++) {
        const y = -b.halfH + (h * i) / (lines + 1);
        ctx.beginPath();
        ctx.moveTo(-b.halfW, y);
        for (let x = -b.halfW; x <= b.halfW; x += 22) {
          ctx.lineTo(x, y + Math.sin(x * 0.05 + b.id + i * 2.7) * 1.6);
        }
        ctx.stroke();
      }
    } else if (mat.style === 'metal') {
      ctx.fillStyle = mat.grain;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath();
        ctx.arc(sx * (b.halfW - 6), sy * (b.halfH - 6), 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(-b.halfW, b.halfH);
      ctx.lineTo(-b.halfW + w * 0.4, -b.halfH);
      ctx.lineTo(-b.halfW + w * 0.65, -b.halfH);
      ctx.lineTo(-b.halfW + w * 0.25, b.halfH);
      ctx.closePath();
      ctx.fill();
    } else if (mat.style === 'glass') {
      ctx.strokeStyle = mat.grain;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-b.halfW + w * 0.18, b.halfH - 4);
      ctx.lineTo(-b.halfW + w * 0.52, -b.halfH + 4);
      ctx.stroke();
    } else if (mat.style === 'stone') {
      ctx.fillStyle = mat.grain;
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.arc(range(rng, -b.halfW + 4, b.halfW - 4), range(rng, -b.halfH + 4, b.halfH - 4), range(rng, 1.4, 3.2), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mat.style === 'ice') {
      ctx.strokeStyle = mat.grain;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-b.halfW + w * 0.3, -b.halfH);
      ctx.lineTo(-b.halfW + w * 0.44, 0);
      ctx.lineTo(-b.halfW + w * 0.36, b.halfH);
      ctx.moveTo(-b.halfW + w * 0.44, 0);
      ctx.lineTo(-b.halfW + w * 0.7, b.halfH * 0.4);
      ctx.stroke();
    } else if (mat.style === 'rubber') {
      ctx.strokeStyle = mat.grain;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.strokeRect(-b.halfW + 5, -b.halfH + 5, w - 10, h - 10);
      ctx.setLineDash([]);
    }
    ctx.restore();
    if (b.tag === 'idol') {
      // The block idol gets its own regalia: a bright inset frame and
      // the same ruby the round idol wears, cut as a diamond.
      ctx.strokeStyle = IDOL.trim;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-b.halfW + 4, -b.halfH + 4, w - 8, h - 8);
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.moveTo(0, -b.halfH * 0.52);
      ctx.lineTo(b.halfW * 0.52, 0);
      ctx.lineTo(0, b.halfH * 0.52);
      ctx.lineTo(-b.halfW * 0.52, 0);
      ctx.closePath();
      ctx.fill();
    }
  }

  paintDisc(ctx, b, time) {
    const mat = materialOf(b.matKey);
    const r = b.radius;
    if (b.tag === 'balloon') {
      ctx.fillStyle = mat.fill;
      ctx.strokeStyle = mat.edge;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -2, r * 0.92, r * 1.08, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, -r * 0.44, r * 0.22, r * 0.34, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = mat.edge;
      ctx.beginPath();
      ctx.moveTo(-4, r * 1.02);
      ctx.lineTo(4, r * 1.02);
      ctx.lineTo(0, r * 1.24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(40, 40, 40, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, r * 1.24);
      ctx.bezierCurveTo(6, r * 1.5, -6, r * 1.7, 1, r * 1.95);
      ctx.stroke();
      return;
    }
    if (b.tag === 'egg') {
      ctx.fillStyle = '#fff6e0';
      ctx.strokeStyle = '#d9c69c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.88, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(217, 198, 156, 0.7)';
      const rng = makeRandom(b.id * 31 + 5);
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(range(rng, -r * 0.5, r * 0.5), range(rng, -r * 0.6, r * 0.6), 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    if (b.tag === 'bomb') {
      ctx.fillStyle = '#26262b';
      ctx.strokeStyle = '#101013';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(-r * 0.35, -r * 0.4, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8a6a48';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(r * 0.3, -r * 0.85);
      ctx.quadraticCurveTo(r * 0.7, -r * 1.3, r * 0.95, -r * 1.05);
      ctx.stroke();
      const flick = 2 + Math.sin(time * 31 + b.id * 7) * 1.1;
      ctx.fillStyle = '#ffcf5e';
      ctx.beginPath();
      ctx.arc(r * 0.98, -r * 1.02, Math.max(0.8, flick), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // Base disc in the material's colours.
    ctx.fillStyle = mat.fill;
    ctx.strokeStyle = mat.edge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (b.tag === 'wheel') {
      ctx.strokeStyle = mat.grain;
      ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
        ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
        ctx.stroke();
      }
      ctx.fillStyle = '#9fb2c1';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2e3036';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (b.tag === 'idol' || b.matKey === 'gold') {
      ctx.strokeStyle = IDOL.trim;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = IDOL.trim;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * r * 0.42 - 4, -r * 0.88);
        ctx.lineTo(i * r * 0.42 + 4, -r * 0.88);
        ctx.lineTo(i * r * 0.42, -r * 1.18);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // An ordinary ball: a seam and a travelling highlight.
    ctx.strokeStyle = mat.grain;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.7, 0.4, 2.4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(-r * 0.34, -r * 0.38, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  paintRocket(ctx, b, time) {
    const w = b.halfW * 2;
    const h = b.halfH * 2;
    if (b.thruster && b.thruster.lit) this.flame(ctx, -b.halfW, 0, h, time, b.id);
    ctx.fillStyle = '#c8d4de';
    ctx.strokeStyle = '#63798c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-b.halfW, -b.halfH, w, h, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(b.halfW, -b.halfH);
    ctx.lineTo(b.halfW + 9, 0);
    ctx.lineTo(b.halfW, b.halfH);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7fa8c9';
    ctx.beginPath();
    ctx.arc(b.halfW * 0.25, 0, h * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }

  /** A rocket the player strapped onto an ordinary part. */
  paintStrappedRocket(ctx, b, time) {
    const anchorX = -b.halfW - 3;
    if (b.thruster.lit) this.flame(ctx, anchorX - 8, 0, 13, time, b.id);
    ctx.save();
    ctx.translate(anchorX, 0);
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(-9, -6.5);
    ctx.lineTo(2, -6.5);
    ctx.lineTo(2, 6.5);
    ctx.lineTo(-9, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c8d4de';
    ctx.fillRect(-2, -6.5, 5, 13);
    ctx.restore();
  }

  flame(ctx, x, y, size, time, seed) {
    const flick = 0.75 + 0.3 * Math.sin(time * 43 + seed * 3.1);
    const len = size * 1.7 * flick;
    const grad = ctx.createLinearGradient(x, y, x - len, y);
    grad.addColorStop(0, 'rgba(255, 240, 190, 0.95)');
    grad.addColorStop(0.4, 'rgba(255, 160, 60, 0.85)');
    grad.addColorStop(1, 'rgba(228, 87, 46, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, y - size * 0.42);
    ctx.lineTo(x - len, y);
    ctx.lineTo(x, y + size * 0.42);
    ctx.closePath();
    ctx.fill();
  }

  paintGhost(ctx, g) {
    const mat = materialOf(g.material || 'pine');
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle || 0);
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = mat.fill;
    ctx.strokeStyle = '#ffffff';
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (g.shape === 'circle') ctx.arc(0, 0, g.r || 10, 0, Math.PI * 2);
    else ctx.rect(-(g.w || 40) / 2, -(g.h || 40) / 2, g.w || 40, g.h || 40);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  paintAim(ctx, line) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(line.x1, line.y1);
    ctx.lineTo(line.x2, line.y2);
    ctx.stroke();
    const ang = Math.atan2(line.y2 - line.y1, line.x2 - line.x1);
    ctx.beginPath();
    ctx.moveTo(line.x2, line.y2);
    ctx.lineTo(line.x2 - Math.cos(ang - 0.42) * 16, line.y2 - Math.sin(ang - 0.42) * 16);
    ctx.lineTo(line.x2 - Math.cos(ang + 0.42) * 16, line.y2 - Math.sin(ang + 0.42) * 16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
