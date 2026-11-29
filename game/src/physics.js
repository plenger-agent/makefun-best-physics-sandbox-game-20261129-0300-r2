// The Toppleworks physics engine: rigid boxes and circles, pin, rod,
// spring and weld joints, stacking, friction, bounce, sleep and
// breakable parts — written for this game, no library inside.
//
// One step is a classic sequential-impulse loop. Velocities integrate
// under gravity, contacts and joints are solved together for several
// rounds, positions integrate, and a positional pass eases apart
// anything still sunk into its neighbour. Bodies that barely move for a
// while fall asleep and stop costing time until something touches them —
// that is what lets a tall tower stand still instead of jittering.

import { PULL, DOZE_AFTER, SUBSTEPS, PASSES } from './config.js';
import { materialOf } from './materials.js';

let bodySeq = 1;
let jointSeq = 1;

/** Turn a point by an angle. */
function turn(x, y, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: x * c - y * s, y: x * s + y * c };
}

/** Cross product of a 2D vector with a scalar (spin) operand. */
function spinCross(vx, vy, w) {
  return { x: -vy * w, y: vx * w };
}

export class Body {
  constructor(opts) {
    this.id = bodySeq++;
    this.shape = opts.shape; // 'box' | 'circle'
    this.x = opts.x;
    this.y = opts.y;
    this.angle = opts.angle || 0;
    this.w = opts.w || 0;
    this.h = opts.h || 0;
    this.r = opts.r || 0;
    this.vx = 0;
    this.vy = 0;
    this.va = 0;
    this.isStatic = Boolean(opts.isStatic);
    this.materialKey = opts.material || 'pine';
    const mat = materialOf(this.materialKey);
    this.friction = mat.friction;
    this.restitution = mat.restitution;
    this.gravityScale = opts.gravityScale !== undefined ? opts.gravityScale : (mat.gravityScale || 1);
    this.breakSpeed = opts.breakSpeed !== undefined ? opts.breakSpeed : (mat.breakSpeed || 0);
    this.tag = opts.tag || '';
    this.label = opts.label || '';
    // A thruster is a little rocket strapped to a body: while lit it
    // pushes along the body's own facing with a fixed thrust.
    this.thruster = opts.thruster || null;
    this.sleeping = false;
    this.sleepTime = 0;
    this.maxImpact = 0;
    this.dead = false;
    this.weigh(mat.density);
  }

  weigh(density) {
    if (this.isStatic) {
      this.invMass = 0;
      this.invInertia = 0;
      this.mass = Infinity;
      return;
    }
    let area;
    let spin;
    if (this.shape === 'circle') {
      area = Math.PI * this.r * this.r;
      this.mass = Math.max(0.05, density * area * 0.01);
      spin = 0.5 * this.mass * this.r * this.r;
    } else {
      area = this.w * this.h;
      this.mass = Math.max(0.05, density * area * 0.01);
      spin = (this.mass * (this.w * this.w + this.h * this.h)) / 12;
    }
    this.invMass = 1 / this.mass;
    this.invInertia = 1 / spin;
  }

  /** Half extents of the axis-aligned box that bounds this body. */
  halfBounds() {
    if (this.shape === 'circle') return { hx: this.r, hy: this.r };
    const c = Math.abs(Math.cos(this.angle));
    const s = Math.abs(Math.sin(this.angle));
    return {
      hx: (this.w / 2) * c + (this.h / 2) * s,
      hy: (this.w / 2) * s + (this.h / 2) * c,
    };
  }

  /** World-space velocity of one point on the body. */
  velocityAt(px, py) {
    const rx = px - this.x;
    const ry = py - this.y;
    const spin = spinCross(rx, ry, this.va);
    return { x: this.vx + spin.x, y: this.vy + spin.y };
  }

  /** Apply an impulse at a world point. */
  kick(jx, jy, px, py) {
    if (this.invMass === 0) return;
    this.vx += jx * this.invMass;
    this.vy += jy * this.invMass;
    const rx = px - this.x;
    const ry = py - this.y;
    this.va += (rx * jy - ry * jx) * this.invInertia;
    this.wake();
  }

  wake() {
    if (this.isStatic) return;
    this.sleeping = false;
    this.sleepTime = 0;
  }
}

export class Joint {
  constructor(opts) {
    this.id = jointSeq++;
    this.kind = opts.kind; // 'pin' | 'rod' | 'spring' | 'weld'
    this.a = opts.a;
    this.b = opts.b;
    this.ax = opts.ax || 0;
    this.ay = opts.ay || 0;
    this.bx = opts.bx || 0;
    this.by = opts.by || 0;
    this.restLength = opts.restLength || 0;
    this.stiffness = opts.stiffness || 0;
    this.breakForce = opts.breakForce || 0; // 0 = unbreakable
    // A pin can carry a motor: a target spin for body b, worked toward
    // inside the solver rounds (see solveJoint). 0 = no motor.
    this.motorSpeed = 0;
    this.dead = false;
    if (this.kind === 'weld') this.restAngle = this.b.angle - this.a.angle;
  }

  endA() {
    const p = turn(this.ax, this.ay, this.a.angle);
    return { x: this.a.x + p.x, y: this.a.y + p.y };
  }

  endB() {
    const p = turn(this.bx, this.by, this.b.angle);
    return { x: this.b.x + p.x, y: this.b.y + p.y };
  }
}

/** Circle against circle. Returns a contact or null. */
function circleVsCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 0.0001;
  const nx = dx / d;
  const ny = dy / d;
  return {
    a, b, nx, ny,
    depth: rr - d,
    points: [{ x: a.x + nx * (a.r - (rr - d) / 2), y: a.y + ny * (a.r - (rr - d) / 2) }],
  };
}

/** Circle against box: work in the box's frame, clamp to its extents. */
function circleVsBox(circle, box) {
  const local = turn(circle.x - box.x, circle.y - box.y, -box.angle);
  const hw = box.w / 2;
  const hh = box.h / 2;
  const cx = Math.max(-hw, Math.min(hw, local.x));
  const cy = Math.max(-hh, Math.min(hh, local.y));
  const dx = local.x - cx;
  const dy = local.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 > circle.r * circle.r) return null;
  let nx;
  let ny;
  let depth;
  let px;
  let py;
  if (d2 > 0.000001) {
    const d = Math.sqrt(d2);
    nx = dx / d;
    ny = dy / d;
    depth = circle.r - d;
    px = cx;
    py = cy;
  } else {
    // Centre inside the box: push out through the nearest face.
    const left = local.x + hw;
    const right = hw - local.x;
    const top = local.y + hh;
    const bottom = hh - local.y;
    const m = Math.min(left, right, top, bottom);
    if (m === left) { nx = -1; ny = 0; depth = left + circle.r; px = -hw; py = local.y; }
    else if (m === right) { nx = 1; ny = 0; depth = right + circle.r; px = hw; py = local.y; }
    else if (m === top) { nx = 0; ny = -1; depth = top + circle.r; px = local.x; py = -hh; }
    else { nx = 0; ny = 1; depth = bottom + circle.r; px = local.x; py = hh; }
  }
  const nWorld = turn(nx, ny, box.angle);
  const pWorld = turn(px, py, box.angle);
  return {
    a: box, b: circle,
    nx: nWorld.x, ny: nWorld.y,
    depth,
    points: [{ x: box.x + pWorld.x, y: box.y + pWorld.y }],
  };
}

/** The four corners of a box body in world space. */
function cornersOf(body) {
  const hw = body.w / 2;
  const hh = body.h / 2;
  const local = [
    { x: -hw, y: -hh }, { x: hw, y: -hh }, { x: hw, y: hh }, { x: -hw, y: hh },
  ];
  return local.map((p) => {
    const w = turn(p.x, p.y, body.angle);
    return { x: body.x + w.x, y: body.y + w.y };
  });
}

/** Box against box by separating axes, with vertex contacts. */
function boxVsBox(a, b) {
  const ca = cornersOf(a);
  const cb = cornersOf(b);
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle);
    const s = Math.sin(body.angle);
    axes.push({ x: c, y: s });
    axes.push({ x: -s, y: c });
  }
  let bestDepth = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
    for (const p of ca) { const d = p.x * axis.x + p.y * axis.y; if (d < minA) minA = d; if (d > maxA) maxA = d; }
    for (const p of cb) { const d = p.x * axis.x + p.y * axis.y; if (d < minB) minB = d; if (d > maxB) maxB = d; }
    const depth = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (depth <= 0) return null;
    if (depth < bestDepth) { bestDepth = depth; bestAxis = axis; }
  }
  let nx = bestAxis.x;
  let ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
  // Contact points: corners of either box that sit inside the other.
  const points = [];
  const inside = (p, body) => {
    const l = turn(p.x - body.x, p.y - body.y, -body.angle);
    return Math.abs(l.x) <= body.w / 2 + 0.5 && Math.abs(l.y) <= body.h / 2 + 0.5;
  };
  for (const p of ca) if (inside(p, b)) points.push(p);
  for (const p of cb) if (inside(p, a)) points.push(p);
  if (points.length === 0) {
    // Edge crossing without a corner inside: use the midpoint of the
    // centres pushed to the contact plane so the solver still has a point.
    points.push({ x: (a.x + b.x) / 2 + nx * bestDepth * 0.25, y: (a.y + b.y) / 2 + ny * bestDepth * 0.25 });
  }
  if (points.length > 2) points.length = 2;
  return { a, b, nx, ny, depth: bestDepth, points };
}

function collide(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') return circleVsCircle(a, b);
  // circleVsBox always reports the pair as (box, circle) with the normal
  // pointing from the box toward the circle — internally consistent for
  // the solver whichever order the caller passed them in.
  if (a.shape === 'circle' && b.shape === 'box') return circleVsBox(a, b);
  if (a.shape === 'box' && b.shape === 'circle') return circleVsBox(b, a);
  return boxVsBox(a, b);
}

export class World {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.events = [];
    this.time = 0;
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
    for (const joint of this.joints) {
      if (joint.a === body || joint.b === body) joint.dead = true;
    }
  }

  /** Every live body whose shape contains the world point. */
  bodiesAt(x, y) {
    const found = [];
    for (const body of this.bodies) {
      if (body.dead) continue;
      const local = turn(x - body.x, y - body.y, -body.angle);
      if (body.shape === 'circle') {
        if (local.x * local.x + local.y * local.y <= body.r * body.r) found.push(body);
      } else if (Math.abs(local.x) <= body.w / 2 && Math.abs(local.y) <= body.h / 2) {
        found.push(body);
      }
    }
    return found;
  }

  /** A radial shove: the heart of every bomb and burst in the yard. */
  explode(x, y, radius, power) {
    for (const body of this.bodies) {
      if (body.dead || body.isStatic) continue;
      const dx = body.x - x;
      const dy = body.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > radius + 60) continue;
      const fall = Math.max(0, 1 - d / (radius + 60));
      const strength = power * fall;
      const nx = d > 1 ? dx / d : 0;
      const ny = d > 1 ? dy / d : -1;
      body.wake();
      body.vx += nx * strength * 60 * body.invMass * 0.016 * 60;
      body.vy += (ny * strength - strength * 0.35) * 60 * body.invMass * 0.016 * 60;
      // Deterministic spin jitter from the body id, so staged screenshot
      // scenes replay identically on every take.
      body.va += (((body.id * 37) % 11) - 5) * 0.1 * strength * 0.004;
    }
    this.events.push({ type: 'explosion', x, y, radius });
  }

  step(dt) {
    const sub = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) this.substep(sub);
    this.time += dt;
    // Sweep the dead once per step, not per substep.
    if (this.bodies.some((b) => b.dead)) this.bodies = this.bodies.filter((b) => !b.dead);
    if (this.joints.some((j) => j.dead)) this.joints = this.joints.filter((j) => !j.dead);
  }

  substep(dt) {
    const bodies = this.bodies;
    // Forces: gravity (scaled per body, so balloons rise) and thrusters.
    for (const body of bodies) {
      if (body.dead || body.isStatic || body.sleeping) continue;
      body.vy += PULL * body.gravityScale * dt;
      if (body.thruster && body.thruster.lit) {
        const dir = turn(1, 0, body.angle + (body.thruster.angle || 0));
        const accel = body.thruster.power * body.invMass;
        body.vx += dir.x * accel * dt;
        body.vy += dir.y * accel * dt;
      }
      // A whisper of drag keeps runaway spins and slides sane.
      body.vx *= 0.9995;
      body.vy *= 0.9995;
      body.va *= 0.998;
    }
    // Springs pull before the constraint rounds; they are forces, not rules.
    for (const joint of this.joints) {
      if (joint.dead || joint.kind !== 'spring') continue;
      const pa = joint.endA();
      const pb = joint.endB();
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
      const stretch = d - joint.restLength;
      const force = stretch * joint.stiffness;
      const fx = (dx / d) * force;
      const fy = (dy / d) * force;
      if (!joint.a.isStatic && !joint.a.sleeping) {
        joint.a.vx += fx * joint.a.invMass * dt;
        joint.a.vy += fy * joint.a.invMass * dt;
      }
      if (!joint.b.isStatic && !joint.b.sleeping) {
        joint.b.vx -= fx * joint.b.invMass * dt;
        joint.b.vy -= fy * joint.b.invMass * dt;
      }
    }
    // Integrate positions. Speeds are clamped to a sane ceiling first:
    // a solver hiccup must never be able to feed infinity back in.
    for (const body of bodies) {
      if (body.dead || body.isStatic || body.sleeping) continue;
      const speed = Math.hypot(body.vx, body.vy);
      if (speed > 3200) {
        body.vx = (body.vx / speed) * 3200;
        body.vy = (body.vy / speed) * 3200;
      }
      if (body.va > 40) body.va = 40;
      if (body.va < -40) body.va = -40;
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.angle += body.va * dt;
    }
    // Find the contacts.
    const contacts = [];
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a.dead) continue;
      const ha = a.halfBounds();
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (b.dead) continue;
        if (a.isStatic && b.isStatic) continue;
        if (a.sleeping && b.sleeping) continue;
        const hb = b.halfBounds();
        if (Math.abs(a.x - b.x) > ha.hx + hb.hx || Math.abs(a.y - b.y) > ha.hy + hb.hy) continue;
        const contact = collide(a, b);
        if (contact) contacts.push(contact);
      }
    }
    // Solve joints and contacts together.
    for (let round = 0; round < PASSES; round++) {
      for (const joint of this.joints) if (!joint.dead) this.solveJoint(joint, dt);
      for (const contact of contacts) this.solveContact(contact, round === 0, dt);
    }
    // Positional pass: ease apart whatever is still sunk in.
    for (const contact of contacts) {
      const a = contact.a;
      const b = contact.b;
      const totalInv = a.invMass + b.invMass;
      if (totalInv === 0) continue;
      // Clamped: a deeply overlapped spawn must ooze apart over a few
      // substeps, not detonate in one.
      const push = Math.min(4, Math.max(0, contact.depth - 0.3) * 0.7);
      const mx = contact.nx * push;
      const my = contact.ny * push;
      a.x -= mx * (a.invMass / totalInv);
      a.y -= my * (a.invMass / totalInv);
      b.x += mx * (b.invMass / totalInv);
      b.y += my * (b.invMass / totalInv);
    }
    this.settleBodies(dt, contacts);
    this.checkBreaks(contacts);
  }

  solveJoint(joint, dt) {
    const a = joint.a;
    const b = joint.b;
    if (a.dead || b.dead) return;
    if (joint.kind === 'spring') return; // handled as a force above
    const pa = joint.endA();
    const pb = joint.endB();
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    if (joint.kind === 'rod') {
      const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
      const err = d - joint.restLength;
      if (Math.abs(err) < 0.01) return;
      const nx = dx / d;
      const ny = dy / d;
      const va = a.velocityAt(pa.x, pa.y);
      const vb = b.velocityAt(pb.x, pb.y);
      const rel = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
      const totalInv = a.invMass + b.invMass;
      if (totalInv === 0) return;
      const lambda = (-rel - err * 14) / totalInv;
      a.kick(-nx * lambda, -ny * lambda, pa.x, pa.y);
      b.kick(nx * lambda, ny * lambda, pb.x, pb.y);
      if (joint.breakForce && Math.abs(lambda) / Math.max(dt, 0.001) > joint.breakForce) joint.dead = true;
      return;
    }
    // Pin and weld: a velocity constraint on the two anchors, solved
    // with the true 2x2 effective-mass matrix at the anchor points.
    // Dividing by the plain inverse masses instead would overshoot
    // wildly for a body pinned at its edge — a girder's rim is far
    // easier to swing than its centre — and the chain whips itself
    // apart within a second.
    const va = a.velocityAt(pa.x, pa.y);
    const vb = b.velocityAt(pb.x, pb.y);
    const rax = pa.x - a.x;
    const ray = pa.y - a.y;
    const rbx = pb.x - b.x;
    const rby = pb.y - b.y;
    const kxx = a.invMass + b.invMass + a.invInertia * ray * ray + b.invInertia * rby * rby;
    const kyy = a.invMass + b.invMass + a.invInertia * rax * rax + b.invInertia * rbx * rbx;
    const kxy = -a.invInertia * rax * ray - b.invInertia * rbx * rby;
    const det = kxx * kyy - kxy * kxy;
    if (Math.abs(det) < 1e-9) return;
    // A slop band around the anchor: errors inside it are ignored, so a
    // rolling axle that leads its chassis by a pixel is not braked for it
    // every single round.
    const beta = 0.12;
    const slop = 1.2;
    const errX = Math.abs(dx) > slop ? dx - Math.sign(dx) * slop : 0;
    const errY = Math.abs(dy) > slop ? dy - Math.sign(dy) * slop : 0;
    const biasX = Math.max(-60, Math.min(60, (errX * beta) / dt));
    const biasY = Math.max(-60, Math.min(60, (errY * beta) / dt));
    const cx = -(vb.x - va.x) - biasX;
    const cy = -(vb.y - va.y) - biasY;
    const jx = (cx * kyy - cy * kxy) / det;
    const jy = (cy * kxx - cx * kxy) / det;
    a.kick(-jx, -jy, pa.x, pa.y);
    b.kick(jx, jy, pb.x, pb.y);
    if (joint.motorSpeed) {
      // The motor works inside the rounds, a capped shove per round, so
      // it competes fairly with friction and the pin itself instead of
      // being eaten by them between frames.
      const dv = (joint.motorSpeed - b.va) * 0.4;
      b.va += Math.max(-1.6, Math.min(1.6, dv));
      b.wake();
    }
    if (joint.kind === 'weld') {
      const angleErr = (b.angle - a.angle) - joint.restAngle;
      const invSum = a.invInertia + b.invInertia;
      if (invSum > 0) {
        const wImpulse = (-(b.va - a.va) - angleErr * 4) / invSum * 0.35;
        a.va -= wImpulse * a.invInertia;
        b.va += wImpulse * b.invInertia;
      }
    }
    if (joint.breakForce) {
      const strength = Math.sqrt(jx * jx + jy * jy) / Math.max(dt, 0.001);
      if (strength > joint.breakForce) {
        joint.dead = true;
        this.events.push({ type: 'jointbreak', x: pa.x, y: pa.y });
      }
    }
  }

  solveContact(contact, firstRound, dt) {
    const { a, b, nx, ny } = contact;
    const friction = Math.sqrt(a.friction * b.friction);
    const restitution = Math.max(a.restitution, b.restitution);
    // Baumgarte bias: a penetrating contact aims to separate at a speed
    // proportional to how deep it is sunk, so a loaded stack pushes back
    // instead of slowly melting through itself.
    const bias = Math.min(160, (Math.max(0, contact.depth - 0.4) / Math.max(dt, 0.001)) * 0.3);
    const tx = -ny;
    const ty = nx;
    for (const point of contact.points) {
      const ra = { x: point.x - a.x, y: point.y - a.y };
      const rb = { x: point.x - b.x, y: point.y - b.y };
      const raCN = ra.x * ny - ra.y * nx;
      const rbCN = rb.x * ny - rb.y * nx;
      const massN = a.invMass + b.invMass + a.invInertia * raCN * raCN + b.invInertia * rbCN * rbCN;
      if (massN === 0) continue;
      let va = a.velocityAt(point.x, point.y);
      let vb = b.velocityAt(point.x, point.y);
      const relN = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
      if (firstRound && relN < 0) {
        const impact = -relN;
        if (impact > a.maxImpact) a.maxImpact = impact;
        if (impact > b.maxImpact) b.maxImpact = impact;
        if (impact > 90) this.events.push({ type: 'impact', x: point.x, y: point.y, speed: impact, a, b });
      }
      const target = relN < -60 ? Math.max(bias, -relN * restitution * 0.9) : bias;
      const lambda = (target - relN) / massN;
      a.kick(-nx * lambda, -ny * lambda, point.x, point.y);
      b.kick(nx * lambda, ny * lambda, point.x, point.y);
      // Friction: kill the sideways slide, capped by this round's normal
      // impulse scaled up — the cap is generous because a resting body's
      // per-round impulse is only a fraction of its true normal force.
      va = a.velocityAt(point.x, point.y);
      vb = b.velocityAt(point.x, point.y);
      const relT = (vb.x - va.x) * tx + (vb.y - va.y) * ty;
      const raCT = ra.x * ty - ra.y * tx;
      const rbCT = rb.x * ty - rb.y * tx;
      const massT = a.invMass + b.invMass + a.invInertia * raCT * raCT + b.invInertia * rbCT * rbCT;
      if (massT === 0) continue;
      let lambdaT = -relT / massT;
      const maxFriction = Math.abs(lambda) * friction * 1.6;
      lambdaT = Math.max(-maxFriction, Math.min(maxFriction, lambdaT));
      a.kick(-tx * lambdaT, -ty * lambdaT, point.x, point.y);
      b.kick(tx * lambdaT, ty * lambdaT, point.x, point.y);
    }
  }

  settleBodies(dt, contacts) {
    const touched = new Set();
    for (const contact of contacts) {
      const rel = Math.abs(contact.a.vx - contact.b.vx) + Math.abs(contact.a.vy - contact.b.vy);
      if (rel > 60) {
        touched.add(contact.a);
        touched.add(contact.b);
      }
    }
    // Bodies jointed to a motorized body (a cart's chassis and wheels)
    // are exempt from calm damping: the damping that freezes a finished
    // stack would otherwise brake the cart it is trying to drive.
    const driven = new Set();
    for (const body of this.bodies) if (body.motorized) driven.add(body);
    for (let hop = 0; hop < 2; hop++) {
      for (const joint of this.joints) {
        if (driven.has(joint.a)) driven.add(joint.b);
        if (driven.has(joint.b)) driven.add(joint.a);
      }
    }
    for (const body of this.bodies) {
      if (body.dead || body.isStatic) continue;
      if (touched.has(body)) {
        body.wake();
        body.calmX = body.x;
        body.calmY = body.y;
      }
      if (body.sleeping) continue;
      const speed = Math.sqrt(body.vx * body.vx + body.vy * body.vy);
      // Calm is judged by displacement, not velocity: a resting body in a
      // loaded stack keeps a small solver velocity while barely moving,
      // and it is the barely-moving that should put it to sleep. While a
      // body is calm it also gets extra damping, so micro-creep in a
      // stack dies out instead of walking the bottom parts sideways.
      // Calm = slow and barely spinning right now. A calm body gets a
      // whisper of sideways damping (never vertical — gravity settling
      // is not creep) and falls asleep if it stays calm, which freezes
      // a finished stack solid.
      if (body.calmX === undefined) { body.calmX = body.x; body.calmY = body.y; }
      const drift = Math.hypot(body.x - body.calmX, body.y - body.calmY);
      body.calmX = body.x;
      body.calmY = body.y;
      if (!driven.has(body) && speed < 30 && Math.abs(body.va) < 0.9 && drift < 0.6) {
        body.vx *= 0.94;
        body.va *= 0.92;
        body.sleepTime += dt;
        if (body.sleepTime > DOZE_AFTER) {
          body.sleeping = true;
          body.vx = 0;
          body.vy = 0;
          body.va = 0;
        }
      } else {
        body.sleepTime = 0;
      }
    }
  }

  checkBreaks(contacts) {
    for (const body of this.bodies) {
      if (body.dead || body.isStatic) continue;
      if (body.breakSpeed && body.maxImpact > body.breakSpeed) {
        body.dead = true;
        for (const joint of this.joints) {
          if (joint.a === body || joint.b === body) joint.dead = true;
        }
        this.events.push({ type: 'shatter', body, x: body.x, y: body.y });
      }
      body.maxImpact = 0;
    }
  }
}
