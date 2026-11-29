// physics.js — a small rigid-body engine for the yard.
//
// Bodies are boxes and discs. The solver is impulse-based: gravity and
// thrusters change velocities, positions follow, contacts and joints
// are then negotiated in repeated passes until everything roughly
// agrees, and a positional tidy-up removes whatever overlap is left.
// Quiet bodies doze off so tall stacks stand still instead of buzzing.

import {
  PULL, SUBSTEPS, PASSES,
  DOZE_SPEED, DOZE_SPIN, DOZE_AFTER,
} from './config.js';
import { materialOf } from './materials.js';

let nextBodyId = 1;

const SPEED_CAP = 2600;
const SPIN_CAP = 42;
const TOUCH_SLOP = 0.4;

function clampNum(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function spinOf(rx, ry, jx, jy) {
  return rx * jy - ry * jx;
}

/** One rigid part of the yard: a box or a disc with a material. */
export class Body {
  constructor(spec) {
    this.id = nextBodyId++;
    this.shape = spec.shape === 'circle' ? 'circle' : 'box';
    this.x = spec.x || 0;
    this.y = spec.y || 0;
    this.angle = spec.angle || 0;
    this.halfW = (spec.w || 0) / 2;
    this.halfH = (spec.h || 0) / 2;
    this.radius = spec.r || 0;
    this.matKey = spec.material || 'pine';
    this.mat = materialOf(this.matKey);
    this.tag = spec.tag || null;
    this.thruster = spec.thruster || null;
    this.motorized = false;
    this.dead = false;
    this.asleep = false;
    this.stillFor = 0;
    this.anchorX = 0;
    this.anchorY = 0;
    this.hasNeighbour = false;
    this.supporter = null;

    this.vx = spec.vx || 0;
    this.vy = spec.vy || 0;
    this.va = spec.va || 0;
    // Pseudo-velocity: the split-impulse channel. It moves positions
    // to undo overlap but is thrown away each substep, so the push
    // that separates two parts can never feed energy back into them.
    this.pvx = 0;
    this.pvy = 0;
    this.pva = 0;
    this.gravityScale = spec.gravityScale !== undefined
      ? spec.gravityScale
      : (this.mat.gravityScale !== undefined ? this.mat.gravityScale : 1);
    this.friction = this.mat.friction;
    this.bounce = this.mat.restitution;

    this.isStatic = !!spec.isStatic;
    if (this.isStatic) {
      this.mass = 0;
      this.invMass = 0;
      this.inertia = 0;
      this.invInertia = 0;
    } else {
      const area = this.shape === 'circle'
        ? Math.PI * this.radius * this.radius
        : (this.halfW * 2) * (this.halfH * 2);
      this.mass = Math.max(0.05, area * this.mat.density * 0.01);
      this.invMass = 1 / this.mass;
      if (this.shape === 'circle') {
        this.inertia = 0.5 * this.mass * this.radius * this.radius;
      } else {
        const w = this.halfW * 2;
        const h = this.halfH * 2;
        this.inertia = (this.mass * (w * w + h * h)) / 12;
      }
      this.invInertia = 1 / this.inertia;
    }
  }

  wake() {
    this.asleep = false;
    this.stillFor = 0;
  }

  /** World-space position of a point given in body-local coordinates. */
  toWorld(lx, ly) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }

  /** Body-local coordinates of a world-space point. */
  toLocal(wx, wy) {
    const dx = wx - this.x;
    const dy = wy - this.y;
    const c = Math.cos(-this.angle);
    const s = Math.sin(-this.angle);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  /** Velocity of the material point currently sitting at (wx, wy). */
  pointVelocity(wx, wy) {
    const rx = wx - this.x;
    const ry = wy - this.y;
    return { x: this.vx - this.va * ry, y: this.vy + this.va * rx };
  }

  /** Shove the body with an impulse applied at a world point. */
  push(jx, jy, wx, wy) {
    if (this.invMass === 0) return;
    this.vx += jx * this.invMass;
    this.vy += jy * this.invMass;
    this.va += spinOf(wx - this.x, wy - this.y, jx, jy) * this.invInertia;
    // Deliberately no wake() here: the solver shoves resting bodies
    // hundreds of times a second, and waking on every shove meant
    // nothing ever stayed asleep. Real wake-ups (impacts, blasts,
    // motors, the player's hand) call wake() themselves.
  }

  /** Velocity of a point in the pseudo (position-only) channel. */
  pseudoPointVelocity(wx, wy) {
    const rx = wx - this.x;
    const ry = wy - this.y;
    return { x: this.pvx - this.pva * ry, y: this.pvy + this.pva * rx };
  }

  /** The push() twin for the pseudo channel: moves, never energises. */
  pushPseudo(jx, jy, wx, wy) {
    if (this.invMass === 0) return;
    this.pvx += jx * this.invMass;
    this.pvy += jy * this.invMass;
    this.pva += spinOf(wx - this.x, wy - this.y, jx, jy) * this.invInertia;
  }

  containsPoint(wx, wy) {
    const p = this.toLocal(wx, wy);
    if (this.shape === 'circle') {
      return p.x * p.x + p.y * p.y <= this.radius * this.radius;
    }
    return Math.abs(p.x) <= this.halfW && Math.abs(p.y) <= this.halfH;
  }

  /** Axis-aligned bounds, generous for rotated boxes. */
  bounds() {
    if (this.shape === 'circle') {
      return {
        left: this.x - this.radius, right: this.x + this.radius,
        top: this.y - this.radius, bottom: this.y + this.radius,
      };
    }
    const c = Math.abs(Math.cos(this.angle));
    const s = Math.abs(Math.sin(this.angle));
    const ex = this.halfW * c + this.halfH * s;
    const ey = this.halfW * s + this.halfH * c;
    return { left: this.x - ex, right: this.x + ex, top: this.y - ey, bottom: this.y + ey };
  }
}

/** A link between two bodies: hinge, spring, spacer or rigid fuse. */
export class Joint {
  constructor(spec) {
    this.kind = spec.kind || 'pin';
    this.a = spec.a;
    this.b = spec.b;
    this.ax = spec.ax || 0;
    this.ay = spec.ay || 0;
    this.bx = spec.bx || 0;
    this.by = spec.by || 0;
    this.restLength = spec.restLength || 0;
    this.stiffness = spec.stiffness !== undefined ? spec.stiffness : 24;
    this.damping = spec.damping !== undefined ? spec.damping : 0.6;
    this.motorSpeed = spec.motorSpeed !== undefined ? spec.motorSpeed : null;
    this.restAngle = spec.restAngle || 0;
    this.dead = false;
    this.accX = 0;
    this.accY = 0;
    this.accSpin = 0;
  }

  anchorA() {
    return this.a.toWorld(this.ax, this.ay);
  }

  anchorB() {
    return this.b.toWorld(this.bx, this.by);
  }
}

// --- contact geometry ---------------------------------------------------

function discVsDisc(a, b, out) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = a.radius + b.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return false;
  const d = Math.sqrt(d2) || 0.0001;
  const nx = dx / d;
  const ny = dy / d;
  out.nx = nx;
  out.ny = ny;
  out.pen = rr - d;
  out.points.length = 0;
  out.points.push({ x: a.x + nx * (a.radius - out.pen / 2), y: a.y + ny * (a.radius - out.pen / 2), pen: out.pen });
  return true;
}

function discVsBox(disc, box, out, flip) {
  const c = box.toLocal(disc.x, disc.y);
  const qx = clampNum(c.x, -box.halfW, box.halfW);
  const qy = clampNum(c.y, -box.halfH, box.halfH);
  let nx;
  let ny;
  let pen;
  let px;
  let py;
  if (qx === c.x && qy === c.y) {
    // Centre inside the box: leave through the nearest face.
    const gapX = box.halfW - Math.abs(c.x);
    const gapY = box.halfH - Math.abs(c.y);
    if (gapX < gapY) {
      nx = c.x >= 0 ? 1 : -1;
      ny = 0;
      pen = disc.radius + gapX;
      px = c.x + nx * gapX;
      py = c.y;
    } else {
      nx = 0;
      ny = c.y >= 0 ? 1 : -1;
      pen = disc.radius + gapY;
      px = c.x;
      py = c.y + ny * gapY;
    }
  } else {
    const dx = c.x - qx;
    const dy = c.y - qy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= disc.radius * disc.radius) return false;
    const d = Math.sqrt(d2) || 0.0001;
    nx = dx / d;
    ny = dy / d;
    pen = disc.radius - d;
    px = qx;
    py = qy;
  }
  // Rotate the local answer back into the world, pointing box -> disc.
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const wnx = nx * cos - ny * sin;
  const wny = nx * sin + ny * cos;
  const wp = box.toWorld(px, py);
  out.pen = pen;
  out.points.length = 0;
  out.points.push({ x: wp.x, y: wp.y, pen });
  if (flip) {
    out.nx = -wnx;
    out.ny = -wny;
  } else {
    out.nx = wnx;
    out.ny = wny;
  }
  return true;
}

function boxCorners(b) {
  const pts = [];
  const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sy] of signs) pts.push(b.toWorld(sx * b.halfW, sy * b.halfH));
  return pts;
}

function boxVsBox(a, b, out) {
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle);
    const s = Math.sin(body.angle);
    axes.push({ x: c, y: s });
    axes.push({ x: -s, y: c });
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let bestOverlap = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    const ra = a.halfW * Math.abs(axis.x * Math.cos(a.angle) + axis.y * Math.sin(a.angle))
      + a.halfH * Math.abs(-axis.x * Math.sin(a.angle) + axis.y * Math.cos(a.angle));
    const rb = b.halfW * Math.abs(axis.x * Math.cos(b.angle) + axis.y * Math.sin(b.angle))
      + b.halfH * Math.abs(-axis.x * Math.sin(b.angle) + axis.y * Math.cos(b.angle));
    const along = dx * axis.x + dy * axis.y;
    const overlap = ra + rb - Math.abs(along);
    if (overlap < 0) return false;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = { x: axis.x, y: axis.y };
      if (along < 0) {
        bestAxis.x = -bestAxis.x;
        bestAxis.y = -bestAxis.y;
      }
    }
  }
  out.nx = bestAxis.x;
  out.ny = bestAxis.y;
  out.pen = bestOverlap;
  out.points.length = 0;
  const gather = (inner, outer) => {
    for (const p of boxCorners(inner)) {
      const local = outer.toLocal(p.x, p.y);
      if (Math.abs(local.x) <= outer.halfW + 0.01 && Math.abs(local.y) <= outer.halfH + 0.01) {
        out.points.push({ x: p.x, y: p.y, pen: bestOverlap });
      }
    }
  };
  gather(a, b);
  gather(b, a);
  if (out.points.length === 0) {
    out.points.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, pen: bestOverlap });
  }
  // Merge near-duplicate points, then keep at most two for stability.
  const merged = [];
  for (const p of out.points) {
    if (!merged.some((m) => Math.abs(m.x - p.x) < 3 && Math.abs(m.y - p.y) < 3)) merged.push(p);
  }
  out.points = merged.slice(0, 2);
  return true;
}

function findContact(a, b, out) {
  if (a.shape === 'circle' && b.shape === 'circle') return discVsDisc(a, b, out);
  if (a.shape === 'circle') return discVsBox(a, b, out, true);
  if (b.shape === 'circle') return discVsBox(b, a, out, false);
  return boxVsBox(a, b, out);
}

// --- the world ------------------------------------------------------------

export class World {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.events = [];
    this.time = 0;
    // Warm-start cache: last substep's accumulated impulse per
    // contact point, keyed by the point's berth on body A. Resting
    // stacks resume where the solver left off instead of re-solving
    // gravity from zero three times a tick — that restart transient
    // is what used to ratchet quiet piles into a slow creep.
    this.warmCache = new Map();
  }

  addBody(body) {
    this.bodies.push(body);
    return body;
  }

  addJoint(joint) {
    this.joints.push(joint);
    return joint;
  }

  removeBody(body) {
    body.dead = true;
  }

  bodiesAt(x, y) {
    const hits = [];
    for (const b of this.bodies) {
      if (!b.dead && b.containsPoint(x, y)) hits.push(b);
    }
    return hits;
  }

  /** Radial shove: everything nearby gets thrown outward and woken. */
  explode(cx, cy, radius, power) {
    for (const b of this.bodies) {
      if (b.isStatic || b.dead) continue;
      const dx = b.x - cx;
      const dy = b.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > radius + 40) continue;
      const fall = Math.max(0, 1 - dist / (radius + 40));
      const kick = power * 9.5 * fall * fall;
      const ux = dist > 1 ? dx / dist : 0;
      const uy = dist > 1 ? dy / dist : -1;
      // No real blast is a perfect radial diagram: each part catches
      // the wave at a slightly different angle (a fixed per-body
      // skew, so replays stay deterministic), which is why a stack
      // hit by a bomb lands crooked instead of hopping in place.
      const skew = ((b.id * 37) % 5 - 2) * 0.055;
      const cs = Math.cos(skew);
      const sn = Math.sin(skew);
      const dirX = ux * cs - uy * sn;
      const dirY = ux * sn + uy * cs;
      b.wake();
      b.vx += dirX * kick;
      b.vy += dirY * kick - kick * 0.22;
      // Off-centre blasts also twist the part a little.
      b.va += (dx * dirY - dy * dirX) * kick * 0.00045;
    }
    this.events.push({ type: 'boom', x: cx, y: cy, radius });
  }

  step(dt) {
    this.time += dt;
    const h = dt / SUBSTEPS;
    for (const b of this.bodies) {
      b.hasNeighbour = false;
      b.supporter = null;
    }
    for (let s = 0; s < SUBSTEPS; s++) {
      for (const b of this.bodies) {
        b.pvx = 0;
        b.pvy = 0;
        b.pva = 0;
      }
      this.applyForces(h);
      this.moveBodies(h);
      const contacts = this.collectContacts(s === 0);
      this.warmStart(contacts);
      for (let pass = 0; pass < PASSES; pass++) {
        this.solveContacts(contacts, h);
        this.solveJoints(h);
      }
      this.storeWarm(contacts);
      // Spend the pseudo-velocity: positions shift, momentum does not.
      for (const b of this.bodies) {
        if (b.isStatic) continue;
        b.x += b.pvx * h;
        b.y += b.pvy * h;
        b.angle += b.pva * h;
      }
      this.tidyPositions(contacts);
    }
    this.updateSleep(dt);
    this.reapDead();
  }

  applyForces(h) {
    // Motors first: a driven wheel is spun toward its target pace.
    for (const j of this.joints) {
      if (j.kind !== 'pin' || !j.motorSpeed || j.dead) continue;
      const wheel = j.a.shape === 'circle' ? j.a : j.b.shape === 'circle' ? j.b : null;
      if (!wheel || !wheel.motorized || wheel.isStatic) continue;
      wheel.wake();
      const gap = j.motorSpeed - wheel.va;
      // A driven wheel has real torque behind it: it must be able to
      // break a wedged contact loose and haul its cart up a lip, not
      // just spin politely once it is already rolling.
      wheel.va += clampNum(gap, -1500 * h, 1500 * h);
    }
    // Springs behave like forces, not constraints.
    for (const j of this.joints) {
      if (j.kind !== 'spring' || j.dead) continue;
      const pa = j.anchorA();
      const pb = j.anchorB();
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const ux = dx / dist;
      const uy = dy / dist;
      const va = j.a.pointVelocity(pa.x, pa.y);
      const vb = j.b.pointVelocity(pb.x, pb.y);
      const relAlong = (vb.x - va.x) * ux + (vb.y - va.y) * uy;
      const force = j.stiffness * 13 * (dist - j.restLength) + j.damping * 9 * relAlong;
      const jx = ux * force * h;
      const jy = uy * force * h;
      j.b.push(jx, jy, pb.x, pb.y);
      j.a.push(-jx, -jy, pa.x, pa.y);
    }
    for (const b of this.bodies) {
      if (b.isStatic || b.asleep || b.dead) continue;
      b.vy += PULL * b.gravityScale * h;
      if (b.gravityScale < 0 && b.vy < -430) b.vy = -430;
      if (b.thruster && b.thruster.lit) {
        const thrust = b.thruster.power || 2400;
        b.vx += Math.cos(b.angle) * thrust * h;
        b.vy += Math.sin(b.angle) * thrust * h;
      }
      const drag = 1 / (1 + 0.04 * h);
      b.vx *= drag;
      b.vy *= drag;
      b.va *= 1 / (1 + 0.1 * h);
      // Rolling resistance: a disc turning slowly against a surface
      // grinds to a stop instead of creeping forever on solver noise.
      if (b.shape === 'circle' && b.hasNeighbour && Math.abs(b.va) < 1.5) {
        b.va *= 1 / (1 + 3.0 * h);
      }
      b.vx = clampNum(b.vx, -SPEED_CAP, SPEED_CAP);
      b.vy = clampNum(b.vy, -SPEED_CAP, SPEED_CAP);
      b.va = clampNum(b.va, -SPIN_CAP, SPIN_CAP);
    }
  }

  moveBodies(h) {
    for (const b of this.bodies) {
      if (b.isStatic || b.asleep || b.dead) continue;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.va * h;
    }
  }

  collectContacts(recordEvents) {
    const found = [];
    const scratch = { nx: 0, ny: 0, pen: 0, points: [] };
    const list = this.bodies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead) continue;
      const ab = a.bounds();
      for (let k = i + 1; k < list.length; k++) {
        const b = list[k];
        if (b.dead) continue;
        if (a.isStatic && b.isStatic) continue;
        const bb = b.bounds();
        if (ab.right < bb.left || bb.right < ab.left || ab.bottom < bb.top || bb.bottom < ab.top) continue;
        scratch.points = [];
        if (!findContact(a, b, scratch)) continue;
        // Touching anything counts as company: a sleeping body whose
        // support vanished (erased, blasted) must notice and fall.
        a.hasNeighbour = true;
        b.hasNeighbour = true;
        // Who holds whom up? Sleep is only allowed on a support chain
        // that ends at something static or already asleep — otherwise
        // a slowly tipping stack would doze off mid-fall.
        if (scratch.ny < -0.5) b.supporter = a;
        else if (scratch.ny > 0.5) a.supporter = b;
        if (a.asleep && b.asleep) continue;
        const approach = this.approachSpeed(a, b, scratch);
        if (a.asleep && approach > 85) a.wake();
        if (b.asleep && approach > 85) b.wake();
        if (recordEvents && approach > 150) {
          this.events.push({
            type: 'impact', x: scratch.points[0].x, y: scratch.points[0].y,
            speed: approach, material: b.isStatic ? a.matKey : b.matKey,
          });
        }
        this.maybeBreak(a, approach);
        this.maybeBreak(b, approach);
        const pairFriction = (a.friction + b.friction) / 2;
        const pairBounce = Math.max(a.bounce, b.bounce);
        for (const p of scratch.points) {
          const berth = a.toLocal(p.x, p.y);
          const key = `${a.id}|${b.id}|${Math.round(berth.x / 6)}|${Math.round(berth.y / 6)}`;
          const warm = this.warmCache.get(key);
          found.push({
            a, b, key,
            nx: scratch.nx, ny: scratch.ny,
            px: p.x, py: p.y, pen: p.pen,
            mu: pairFriction,
            restTarget: approach > 70 ? pairBounce * approach : 0,
            // Only the normal impulse is warm-started. A cached
            // friction impulse belongs to the material point that
            // touched last substep; on a rolling disc that point has
            // moved on, and replaying its friction pumps a jiggle.
            accN: warm ? warm.n : 0,
            accT: 0,
            accP: 0,
          });
        }
      }
    }
    return found;
  }

  /** Replay last substep's normal impulses so passes start near the answer. */
  warmStart(contacts) {
    for (const c of contacts) {
      if (c.accN) {
        c.a.push(-c.nx * c.accN, -c.ny * c.accN, c.px, c.py);
        c.b.push(c.nx * c.accN, c.ny * c.accN, c.px, c.py);
      }
    }
  }

  /** Remember this substep's impulses for the next one. */
  storeWarm(contacts) {
    if (this.warmCache.size > 3000) this.warmCache.clear();
    for (const c of contacts) {
      if (c.accN || c.accT || c.accP) {
        this.warmCache.set(c.key, { n: c.accN, t: c.accT, p: c.accP });
      } else {
        this.warmCache.delete(c.key);
      }
    }
  }

  approachSpeed(a, b, contact) {
    const p = contact.points[0];
    if (!p) return 0;
    const va = a.pointVelocity(p.x, p.y);
    const vb = b.pointVelocity(p.x, p.y);
    return -((vb.x - va.x) * contact.nx + (vb.y - va.y) * contact.ny);
  }

  maybeBreak(body, approach) {
    const limit = body.mat.breakSpeed;
    if (!limit || body.dead || body.isStatic) return;
    if (approach > limit) {
      body.dead = true;
      this.events.push({ type: 'shatter', x: body.x, y: body.y, material: body.matKey });
    }
  }

  solveContacts(contacts, h) {
    for (const c of contacts) {
      const { a, b, nx, ny } = c;
      const tx = -ny;
      const ty = nx;
      const rax = c.px - a.x;
      const ray = c.py - a.y;
      const rbx = c.px - b.x;
      const rby = c.py - b.y;
      const raCn = spinOf(rax, ray, nx, ny);
      const rbCn = spinOf(rbx, rby, nx, ny);
      const kn = a.invMass + b.invMass
        + raCn * raCn * a.invInertia + rbCn * rbCn * b.invInertia;
      if (kn <= 0) continue;
      let va = a.pointVelocity(c.px, c.py);
      let vb = b.pointVelocity(c.px, c.py);
      const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
      let lambda = (c.restTarget - vn) / kn;
      const newAcc = Math.max(0, c.accN + lambda);
      lambda = newAcc - c.accN;
      c.accN = newAcc;
      a.push(-nx * lambda, -ny * lambda, c.px, c.py);
      b.push(nx * lambda, ny * lambda, c.px, c.py);
      // Friction, capped by the normal load gathered so far.
      va = a.pointVelocity(c.px, c.py);
      vb = b.pointVelocity(c.px, c.py);
      const raCt = spinOf(rax, ray, tx, ty);
      const rbCt = spinOf(rbx, rby, tx, ty);
      const kt = a.invMass + b.invMass
        + raCt * raCt * a.invInertia + rbCt * rbCt * b.invInertia;
      if (kt <= 0) continue;
      const vt = (vb.x - va.x) * tx + (vb.y - va.y) * ty;
      let lambdaT = -vt / kt;
      const cap = c.mu * c.accN;
      const clamped = clampNum(c.accT + lambdaT, -cap, cap);
      lambdaT = clamped - c.accT;
      c.accT = clamped;
      a.push(-tx * lambdaT, -ty * lambdaT, c.px, c.py);
      b.push(tx * lambdaT, ty * lambdaT, c.px, c.py);
      // Split-impulse separation: overlap is paid back through the
      // pseudo channel, asking for a fraction of the depth per
      // substep — firm enough to hold a stack, too dead to bounce it.
      const want = clampNum(0.4 * (c.pen - TOUCH_SLOP) / h, 0, 420);
      if (want > 0) {
        const pa = a.pseudoPointVelocity(c.px, c.py);
        const pb = b.pseudoPointVelocity(c.px, c.py);
        const vnP = (pb.x - pa.x) * nx + (pb.y - pa.y) * ny;
        let lambdaP = (want - vnP) / kn;
        const totalP = Math.max(0, c.accP + lambdaP);
        lambdaP = totalP - c.accP;
        c.accP = totalP;
        a.pushPseudo(-nx * lambdaP, -ny * lambdaP, c.px, c.py);
        b.pushPseudo(nx * lambdaP, ny * lambdaP, c.px, c.py);
      }
    }
  }

  solveJoints(h) {
    for (const j of this.joints) {
      if (j.dead || j.kind === 'spring') continue;
      if (j.a.dead || j.b.dead) continue;
      if (j.kind === 'rod') this.solveRod(j, h);
      else this.solvePinLike(j, h);
    }
  }

  solvePinLike(j, h) {
    const { a, b } = j;
    const pa = j.anchorA();
    const pb = j.anchorB();
    const rax = pa.x - a.x;
    const ray = pa.y - a.y;
    const rbx = pb.x - b.x;
    const rby = pb.y - b.y;
    // 2x2 effective mass for the shared anchor point.
    const k11 = a.invMass + b.invMass
      + a.invInertia * ray * ray + b.invInertia * rby * rby;
    const k22 = a.invMass + b.invMass
      + a.invInertia * rax * rax + b.invInertia * rbx * rbx;
    const k12 = -a.invInertia * rax * ray - b.invInertia * rbx * rby;
    const det = k11 * k22 - k12 * k12;
    if (Math.abs(det) < 1e-9) return;
    const va = a.pointVelocity(pa.x, pa.y);
    const vb = b.pointVelocity(pb.x, pb.y);
    const biasX = clampNum((pb.x - pa.x) * (0.22 / h), -320, 320);
    const biasY = clampNum((pb.y - pa.y) * (0.22 / h), -320, 320);
    const rhsX = -((vb.x - va.x) + biasX);
    const rhsY = -((vb.y - va.y) + biasY);
    // The 2x2 solve gives the impulse that satisfies the anchor from
    // the CURRENT velocities, so it is applied in full each pass —
    // later passes simply find less and less left to do.
    const solX = (rhsX * k22 - rhsY * k12) / det;
    const solY = (k11 * rhsY - k12 * rhsX) / det;
    a.push(-solX, -solY, pa.x, pa.y);
    b.push(solX, solY, pb.x, pb.y);
    if (j.kind === 'weld') {
      // A weld also refuses to let the pair twist apart.
      let err = (b.angle - a.angle) - j.restAngle;
      while (err > Math.PI) err -= Math.PI * 2;
      while (err < -Math.PI) err += Math.PI * 2;
      const denom = a.invInertia + b.invInertia;
      if (denom <= 0) return;
      const bias = clampNum(err * (0.22 / h), -14, 14);
      const lambda = (-(b.va - a.va) - bias) / denom;
      a.va -= lambda * a.invInertia;
      b.va += lambda * b.invInertia;
    }
  }

  solveRod(j, h) {
    const { a, b } = j;
    const pa = j.anchorA();
    const pb = j.anchorB();
    let dx = pb.x - pa.x;
    let dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    dx /= dist;
    dy /= dist;
    const rax = pa.x - a.x;
    const ray = pa.y - a.y;
    const rbx = pb.x - b.x;
    const rby = pb.y - b.y;
    const raCn = spinOf(rax, ray, dx, dy);
    const rbCn = spinOf(rbx, rby, dx, dy);
    const kn = a.invMass + b.invMass
      + raCn * raCn * a.invInertia + rbCn * rbCn * b.invInertia;
    if (kn <= 0) return;
    const va = a.pointVelocity(pa.x, pa.y);
    const vb = b.pointVelocity(pb.x, pb.y);
    const vn = (vb.x - va.x) * dx + (vb.y - va.y) * dy;
    const bias = clampNum((dist - j.restLength) * (0.22 / h), -320, 320);
    const lambda = (-vn - bias) / kn;
    a.push(-dx * lambda, -dy * lambda, pa.x, pa.y);
    b.push(dx * lambda, dy * lambda, pb.x, pb.y);
  }

  tidyPositions(contacts) {
    // The velocity solver does most of the separation now; this pass
    // only trims deep leftovers, and keeps hinge anchors honest.
    for (const c of contacts) {
      const total = c.a.invMass + c.b.invMass;
      if (total <= 0) continue;
      const depth = c.pen - TOUCH_SLOP - 0.3;
      if (depth <= 0) continue;
      const shift = depth * 0.2;
      c.a.x -= c.nx * shift * (c.a.invMass / total);
      c.a.y -= c.ny * shift * (c.a.invMass / total);
      c.b.x += c.nx * shift * (c.b.invMass / total);
      c.b.y += c.ny * shift * (c.b.invMass / total);
    }
    for (let round = 0; round < 2; round++) {
      for (const j of this.joints) {
        if (j.dead || j.kind === 'spring' || j.kind === 'rod') continue;
        const total = j.a.invMass + j.b.invMass;
        if (total <= 0) continue;
        const pa = j.anchorA();
        const pb = j.anchorB();
        const mx = (pb.x - pa.x) * 0.45;
        const my = (pb.y - pa.y) * 0.45;
        j.a.x += mx * (j.a.invMass / total);
        j.a.y += my * (j.a.invMass / total);
        j.b.x -= mx * (j.b.invMass / total);
        j.b.y -= my * (j.b.invMass / total);
      }
    }
  }

  updateSleep(dt) {
    for (const b of this.bodies) {
      if (b.isStatic || b.dead) continue;
      const speed2 = b.vx * b.vx + b.vy * b.vy;
      // A body resting against something gets a wider spin allowance:
      // a heavy disc on a beam trembles at a fraction of a radian per
      // second for a long while, and that tremble is rest, not motion.
      const spinLimit = b.hasNeighbour && speed2 < 64 ? 0.6 : DOZE_SPIN;
      const quiet = speed2 < DOZE_SPEED * DOZE_SPEED && Math.abs(b.va) < spinLimit;
      if (b.asleep) {
        // Frozen until a real event wakes it: any velocity the solver
        // leaked into it this step is wiped, so piles stay piles.
        // But a body left floating by a vanished support falls, and
        // one whose support hurries off awake is dragged along.
        const supportGone = !b.hasNeighbour;
        const supportFled = b.supporter && !b.supporter.isStatic && !b.supporter.asleep
          && Math.hypot(b.supporter.vx, b.supporter.vy) > 30;
        if (supportGone || supportFled) {
          b.asleep = false;
          b.stillFor = 0;
        } else if (quiet) {
          b.vx = 0;
          b.vy = 0;
          b.va = 0;
        } else {
          b.asleep = false;
          b.stillFor = 0;
        }
        continue;
      }
      // Rest is judged by where a body ENDS UP, not by its instant
      // velocity: a tall stack sways, so its parts keep passing small
      // velocities back and forth and would never look "still" for a
      // single frame — yet they go nowhere. A body counts as resting
      // when it stays slowish AND has barely wandered from the spot
      // where its quiet spell began. A body genuinely toppling
      // travels, so it never earns the nap.
      const resting = speed2 < 900 && Math.abs(b.va) < 0.9;
      if (resting) {
        if (b.stillFor === 0) {
          b.anchorX = b.x;
          b.anchorY = b.y;
        }
        b.stillFor += dt;
        const wanderX = b.x - b.anchorX;
        const wanderY = b.y - b.anchorY;
        if (wanderX * wanderX + wanderY * wanderY > 36) b.stillFor = 0;
        const anchored = b.supporter && (b.supporter.isStatic || b.supporter.asleep);
        if (b.stillFor >= DOZE_AFTER && anchored) {
          b.asleep = true;
          b.vx = 0;
          b.vy = 0;
          b.va = 0;
        }
      } else {
        b.stillFor = 0;
      }
    }
    // A joint partner that is up and moving keeps its neighbour honest.
    for (const j of this.joints) {
      if (j.dead) continue;
      if (j.a.asleep && !j.b.asleep && Math.hypot(j.b.vx, j.b.vy) > 60) j.a.wake();
      if (j.b.asleep && !j.a.asleep && Math.hypot(j.a.vx, j.a.vy) > 60) j.b.wake();
    }
  }

  reapDead() {
    if (this.bodies.some((b) => b.dead)) {
      const gone = new Set(this.bodies.filter((b) => b.dead));
      this.bodies = this.bodies.filter((b) => !b.dead);
      this.joints = this.joints.filter((j) => !j.dead && !gone.has(j.a) && !gone.has(j.b));
    } else {
      this.joints = this.joints.filter((j) => !j.dead);
    }
    // Anything that tumbled far out of the world is gone for good.
    this.bodies = this.bodies.filter((b) => b.y < 2600 && b.y > -3200 && b.x > -1600 && b.x < 3200);
  }
}
