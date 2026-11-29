// The renderer: everything the player (and the judge's screenshot
// sheet) actually sees. Canvas 2D, world coordinates, one clear job —
// turn the simulation into a yard that reads at a glance: warm sky, a
// crane on the horizon, dirt underfoot, and parts whose materials carry
// texture and weight. Fast bodies drag motion streaks, lit thrusters spit
// flame, and every joint is drawn as the hardware it pretends to be.

import { YARD, FLOOR, SKY } from './config.js';
import { materialOf } from './materials.js';
import { GROUND_Y } from './scenes.js';

/** A stable little hash so texture jitter never flickers between frames. */
function speckle(n) {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export function drawBackdrop(ctx) {
  const sky = ctx.createLinearGradient(0, 0, 0, YARD.height);
  sky.addColorStop(0, SKY.top);
  sky.addColorStop(0.55, SKY.mid);
  sky.addColorStop(1, SKY.low);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, YARD.width, YARD.height);

  // Sun with a soft halo.
  const sun = ctx.createRadialGradient(SKY.sunX, SKY.sunY, 8, SKY.sunX, SKY.sunY, 130);
  sun.addColorStop(0, 'rgba(255, 236, 170, 0.95)');
  sun.addColorStop(0.25, 'rgba(255, 214, 120, 0.55)');
  sun.addColorStop(1, 'rgba(255, 214, 120, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(SKY.sunX - 140, SKY.sunY - 140, 280, 280);

  paintCloud(ctx, 210, 110, 1.1);
  paintCloud(ctx, 700, 70, 0.8);
  paintCloud(ctx, 1150, 170, 0.65);

  // Distant hills.
  ctx.fillStyle = 'rgba(84, 110, 92, 0.55)';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  for (let x = 0; x <= YARD.width; x += 80) {
    ctx.lineTo(x, GROUND_Y - 90 - Math.sin(x * 0.004 + 1.3) * 46 - speckle(x) * 12);
  }
  ctx.lineTo(YARD.width, GROUND_Y);
  ctx.closePath();
  ctx.fill();

  paintCrane(ctx, 1420, GROUND_Y);
  paintFloor(ctx);
}

function paintCloud(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(255, 252, 246, 0.85)';
  for (const [cx, cy, r] of [[0, 0, 30], [28, 6, 24], [-30, 8, 22], [4, 12, 26]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** A dockyard crane silhouette: the yard's landmark on the horizon. */
function paintCrane(ctx, baseX, baseY) {
  ctx.save();
  ctx.strokeStyle = 'rgba(43, 52, 66, 0.8)';
  ctx.fillStyle = 'rgba(43, 52, 66, 0.8)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(baseX, baseY);
  ctx.lineTo(baseX, baseY - 330);
  ctx.moveTo(baseX, baseY - 330);
  ctx.lineTo(baseX - 300, baseY - 330);
  ctx.moveTo(baseX, baseY - 330);
  ctx.lineTo(baseX + 90, baseY - 330);
  ctx.moveTo(baseX, baseY - 330);
  ctx.lineTo(baseX - 60, baseY);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(baseX - 250, baseY - 330);
  ctx.lineTo(baseX - 250, baseY - 268);
  ctx.stroke();
  ctx.fillRect(baseX - 268, baseY - 268, 36, 26);
  ctx.restore();
}

function paintFloor(ctx) {
  ctx.fillStyle = FLOOR.dirt;
  ctx.fillRect(0, GROUND_Y, YARD.width, YARD.floorDepth);
  ctx.fillStyle = FLOOR.grass;
  ctx.fillRect(0, GROUND_Y, YARD.width, 10);
  ctx.fillStyle = FLOOR.grassDark;
  ctx.fillRect(0, GROUND_Y + 10, YARD.width, 4);
  // Packed-dirt speckle and a painted yard line.
  ctx.fillStyle = FLOOR.dirtDark;
  for (let x = 12; x < YARD.width; x += 47) {
    const w = 8 + speckle(x) * 16;
    ctx.fillRect(x, GROUND_Y + 26 + speckle(x * 3) * 40, w, 3);
  }
  ctx.fillStyle = 'rgba(245, 185, 33, 0.5)';
  ctx.fillRect(0, GROUND_Y + YARD.floorDepth - 12, YARD.width, 4);
}

export function drawWorld(ctx, world, particles) {
  // Soft shadows first, so parts sit on the ground instead of floating.
  for (const body of world.bodies) {
    if (body.isStatic || body.dead) continue;
    const half = body.halfBounds();
    const heightAbove = Math.max(0, GROUND_Y - (body.y + half.hy));
    const squeeze = Math.max(0.25, 1 - heightAbove / 700);
    ctx.save();
    ctx.globalAlpha = 0.22 * squeeze;
    ctx.fillStyle = '#2c2015';
    ctx.beginPath();
    ctx.ellipse(body.x, GROUND_Y + 6, half.hx * (0.7 + 0.3 * squeeze) + 6, 7 * squeeze + 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const joint of world.joints) paintJoint(ctx, joint);
  for (const body of world.bodies) {
    if (body.dead) continue;
    paintStreak(ctx, body);
    paintBody(ctx, body);
  }
  if (particles) particles.draw(ctx);
}

/** Speed lines behind anything moving fast enough to feel dangerous. */
function paintStreak(ctx, body) {
  const speed = Math.hypot(body.vx, body.vy);
  if (speed < 430 || body.isStatic) return;
  const nx = body.vx / speed;
  const ny = body.vy / speed;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  const half = body.halfBounds();
  for (const off of [-0.5, 0, 0.5]) {
    const px = body.x - nx * half.hx * 0.6 - ny * off * half.hx;
    const py = body.y - ny * half.hy * 0.6 + nx * off * half.hy;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - nx * speed * 0.09, py - ny * speed * 0.09);
    ctx.stroke();
  }
  ctx.restore();
}

function paintJoint(ctx, joint) {
  if (joint.dead) return;
  const pa = joint.endA();
  const pb = joint.endB();
  ctx.save();
  if (joint.kind === 'spring') {
    ctx.strokeStyle = '#d8dee6';
    ctx.lineWidth = 3;
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d;
    const ny = dx / d;
    const coils = 7;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    for (let i = 1; i < coils; i++) {
      const t = i / coils;
      const off = (i % 2 === 0 ? -1 : 1) * 7;
      ctx.lineTo(pa.x + dx * t + nx * off, pa.y + dy * t + ny * off);
    }
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  } else if (joint.kind === 'rod') {
    ctx.strokeStyle = '#5b6b7a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  } else if (joint.kind === 'weld') {
    // A weld is a chunky steel plate over the seam, angled with body a.
    const mx = (pa.x + pb.x) / 2;
    const my = (pa.y + pb.y) / 2;
    ctx.translate(mx, my);
    ctx.rotate(joint.a.angle);
    ctx.fillStyle = '#8d99a6';
    ctx.fillRect(-13, -7, 26, 14);
    ctx.fillStyle = '#c7d0d9';
    ctx.fillRect(-13, -7, 26, 3);
    ctx.rotate(-joint.a.angle);
    ctx.translate(-mx, -my);
  }
  // Every joint gets its bolt heads.
  ctx.fillStyle = '#39434e';
  for (const p of [pa, pb]) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#aeb9c4';
    ctx.beginPath();
    ctx.arc(p.x - 1, p.y - 1, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#39434e';
  }
  ctx.restore();
}

export function paintBody(ctx, body) {
  const mat = materialOf(body.materialKey);
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  if (body.sleeping) ctx.globalAlpha = 0.96;
  if (body.shape === 'circle') paintRound(ctx, body, mat);
  else paintSquare(ctx, body, mat);
  ctx.restore();
  // A lit thruster throws a flame behind its body, in world space.
  if (body.thruster && body.thruster.lit) paintFlame(ctx, body);
}

function paintSquare(ctx, body, mat) {
  const hw = body.w / 2;
  const hh = body.h / 2;
  ctx.fillStyle = mat.fill;
  ctx.strokeStyle = mat.edge;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.rect(-hw, -hh, body.w, body.h);
  ctx.fill();
  ctx.save();
  ctx.clip();
  paintTexture(ctx, body, mat, hw, hh);
  ctx.restore();
  ctx.strokeRect(-hw, -hh, body.w, body.h);
  if (body.tag === 'target') {
    ctx.fillStyle = 'rgba(245, 185, 33, 0.85)';
    for (let x = -hw + 6; x < hw - 8; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, hh);
      ctx.lineTo(x + 10, -hh);
      ctx.lineTo(x + 18, -hh);
      ctx.lineTo(x + 8, hh);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function paintRound(ctx, body, mat) {
  const r = body.r;
  ctx.fillStyle = mat.fill;
  ctx.strokeStyle = mat.edge;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (mat.style === 'metal' && body.tag === 'idol') {
    paintIdolFace(ctx, r);
  } else if (body.tag === 'wheel') {
    paintSpokes(ctx, r, mat);
  } else if (mat.style === 'balloon') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mat.edge;
    ctx.beginPath();
    ctx.moveTo(-4, r - 1);
    ctx.lineTo(4, r - 1);
    ctx.lineTo(0, r + 6);
    ctx.closePath();
    ctx.fill();
  } else {
    paintTexture(ctx, body, mat, r, r);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  if (body.tag === 'bomb') {
    ctx.strokeStyle = '#22242a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.3, -r - 8, r * 0.55, -r - 6);
    ctx.stroke();
    ctx.fillStyle = '#ffb03a';
    ctx.beginPath();
    ctx.arc(r * 0.58, -r - 6, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.26, r * 0.14, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  if (body.tag === 'egg') {
    ctx.strokeStyle = 'rgba(127, 182, 204, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 0.1);
    ctx.lineTo(-r * 0.1, r * 0.25);
    ctx.lineTo(r * 0.3, -r * 0.05);
    ctx.stroke();
  }
}

/** The idol's solemn little face — the yard's mascot and prize. */
function paintIdolFace(ctx, r) {
  ctx.fillStyle = '#8a5f04';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * r * 0.36, -r * 0.18, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#8a5f04';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, r * 0.18, r * 0.34, 0.25 * Math.PI, 0.75 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, -r * 0.45, r * 0.3, r * 0.13, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

function paintSpokes(ctx, r, mat) {
  ctx.strokeStyle = mat.grain;
  ctx.lineWidth = 4;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * (r - 3), Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  ctx.fillStyle = mat.edge;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

/** Per-material surface detail, drawn inside the clipped shape. */
function paintTexture(ctx, body, mat, hw, hh) {
  const seed = body.id * 13.7;
  ctx.strokeStyle = mat.grain;
  ctx.fillStyle = mat.grain;
  if (mat.style === 'wood') {
    ctx.lineWidth = 1.6;
    const lines = Math.max(1, Math.floor(body.h / 12));
    for (let i = 0; i < lines; i++) {
      const y = -hh + ((i + 0.5) / lines) * body.h;
      ctx.beginPath();
      ctx.moveTo(-hw, y);
      for (let x = -hw; x <= hw; x += 22) {
        ctx.lineTo(x, y + Math.sin(x * 0.05 + seed + i) * 1.6);
      }
      ctx.stroke();
    }
  } else if (mat.style === 'metal') {
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + 5);
    ctx.lineTo(hw, -hh + 5);
    ctx.stroke();
    for (const [cx, cy] of [[-hw + 7, -hh + 7], [hw - 7, -hh + 7], [-hw + 7, hh - 7], [hw - 7, hh - 7]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mat.style === 'glass' || mat.style === 'ice') {
    ctx.strokeStyle = mat.grain;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.55, hh * 0.7);
    ctx.lineTo(-hw * 0.05, -hh * 0.75);
    ctx.moveTo(hw * 0.1, hh * 0.75);
    ctx.lineTo(hw * 0.5, -hh * 0.6);
    ctx.stroke();
  } else if (mat.style === 'stone') {
    for (let i = 0; i < 7; i++) {
      const x = -hw + speckle(seed + i * 3) * body.w * 0.92;
      const y = -hh + speckle(seed + i * 7) * body.h * 0.9;
      ctx.beginPath();
      ctx.arc(x, y, 1.4 + speckle(seed + i) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mat.style === 'rubber') {
    ctx.lineWidth = 2;
    for (let x = -hw + 5; x < hw; x += 11) {
      ctx.beginPath();
      ctx.moveTo(x, -hh + 2);
      ctx.lineTo(x + 4, hh - 2);
      ctx.stroke();
    }
  }
}

/** The thruster's tongue of flame, flickering with the body's own id. */
function paintFlame(ctx, body) {
  const back = body.angle + Math.PI;
  const baseX = body.x + Math.cos(body.angle) * -(body.w / 2 + 2);
  const baseY = body.y + Math.sin(body.angle) * -(body.w / 2 + 2);
  const flicker = 0.8 + speckle(body.id * 91 + Math.floor(performance.now() / 50)) * 0.5;
  const length = 52 * flicker;
  const grad = ctx.createLinearGradient(baseX, baseY, baseX + Math.cos(back) * length, baseY + Math.sin(back) * length);
  grad.addColorStop(0, 'rgba(255, 240, 180, 0.95)');
  grad.addColorStop(0.4, 'rgba(255, 150, 50, 0.85)');
  grad.addColorStop(1, 'rgba(255, 70, 20, 0)');
  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(baseX + Math.cos(back + Math.PI / 2) * 7, baseY + Math.sin(back + Math.PI / 2) * 7);
  ctx.lineTo(baseX + Math.cos(back) * length, baseY + Math.sin(back) * length);
  ctx.lineTo(baseX + Math.cos(back - Math.PI / 2) * 7, baseY + Math.sin(back - Math.PI / 2) * 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** The translucent preview of the part the player is about to place. */
export function drawGhost(ctx, shape, x, y, angle, w, h, r, materialKey, ok) {
  const mat = materialOf(materialKey);
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = ok ? mat.fill : 'rgba(220, 60, 50, 0.5)';
  ctx.strokeStyle = ok ? mat.edge : '#a02020';
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 2;
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
  }
  ctx.restore();
}

/** The Tall Order star line: a dashed gold rule with a star at its end. */
export function drawStarLine(ctx, lineY) {
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 185, 33, 0.9)';
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(820, lineY);
  ctx.lineTo(YARD.width - 30, lineY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#f5b921';
  ctx.font = '30px sans-serif';
  ctx.fillText('★', YARD.width - 58, lineY - 10);
  ctx.restore();
}
