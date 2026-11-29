// Scene builders: the yard's prefabricated constructions and challenges.
//
// Two kinds of code live here. The builders (buildTower, buildCastle,
// buildCar and friends) assemble a construction from parts and joints at
// a given spot — the demo scenes and the one-click "Build:" buttons in
// the toolbar both use them, so what the player sees in a screenshot is
// the same code path a player can reproduce by hand. The challenges wrap
// a builder in a goal: tip the idol, bridge the chasm, stack to the star.

import { YARD } from './config.js';
import { Body, Joint } from './physics.js';

export const GROUND_Y = YARD.height - YARD.floorDepth;

/** One rectangular part. Returns the body so callers can joint to it. */
export function addBox(world, x, y, w, h, material, options = {}) {
  const body = new Body({ shape: 'box', x, y, w, h, material, ...options });
  world.addBody(body);
  return body;
}

/** One round part: boulder, wheel, ball or balloon. */
export function addCircle(world, x, y, r, material, options = {}) {
  const body = new Body({ shape: 'circle', x, y, r, material, ...options });
  world.addBody(body);
  return body;
}

/** The golden idol: a heavy gold disc with a face the renderer draws. */
export function addIdol(world, x, y) {
  return addCircle(world, x, y, 21, 'gold', { tag: 'idol', label: 'Golden Idol' });
}

/** The fragile egg: glass-hearted cargo that shatters on a hard landing. */
export function addEgg(world, x, y) {
  return addCircle(world, x, y, 16, 'glass', { tag: 'egg', label: 'Fragile Egg', breakSpeed: 300 });
}

/** A world point expressed in one body's local frame. */
function toLocal(body, worldX, worldY) {
  const dx = worldX - body.x;
  const dy = worldY - body.y;
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/** Pin two bodies together at world points (converted to local anchors). */
export function pin(world, a, b, worldX, worldY, options = {}) {
  const la = toLocal(a, worldX, worldY);
  const lb = toLocal(b, worldX, worldY);
  const joint = new Joint({ kind: 'pin', a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y, ...options });
  world.addJoint(joint);
  return joint;
}

/** Weld two bodies together at a world point: a pin that also locks
 *  their relative angle, so welded girders form one rigid deck. */
export function weld(world, a, b, worldX, worldY, options = {}) {
  const la = toLocal(a, worldX, worldY);
  const lb = toLocal(b, worldX, worldY);
  const joint = new Joint({ kind: 'weld', a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y, ...options });
  world.addJoint(joint);
  return joint;
}

/** A spring between two local anchor points, one on each body. */
export function spring(world, a, ax, ay, b, bx, by, options = {}) {
  const pa = { x: a.x + ax, y: a.y + ay };
  const pb = { x: b.x + bx, y: b.y + by };
  const rest = options.restLength !== undefined
    ? options.restLength
    : Math.hypot(pb.x - pa.x, pb.y - pa.y);
  const joint = new Joint({
    kind: 'spring', a, b, ax, ay, bx, by,
    restLength: rest, stiffness: options.stiffness || 26, breakForce: options.breakForce || 0,
  });
  world.addJoint(joint);
  return joint;
}

/** A rigid rod holding two bodies a fixed distance apart. */
export function rod(world, a, ax, ay, b, bx, by, options = {}) {
  const pa = { x: a.x + ax, y: a.y + ay };
  const pb = { x: b.x + bx, y: b.y + by };
  const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
  const joint = new Joint({ kind: 'rod', a, b, ax, ay, bx, by, restLength: rest, ...options });
  world.addJoint(joint);
  return joint;
}

/** The yard floor and its side fences, optionally with chasm gaps. */
export function buildGround(world, gaps = []) {
  const spans = [];
  let cursor = 0;
  const sorted = [...gaps].sort((p, q) => p.from - q.from);
  for (const gap of sorted) {
    if (gap.from > cursor) spans.push([cursor, gap.from]);
    cursor = Math.max(cursor, gap.to);
  }
  if (cursor < YARD.width) spans.push([cursor, YARD.width]);
  for (const [from, to] of spans) {
    addBox(world, (from + to) / 2, GROUND_Y + YARD.floorDepth / 2, to - from, YARD.floorDepth, 'stone', { isStatic: true, tag: 'ground' });
  }
  // Fences keep runaway parts in the yard.
  addBox(world, -20, YARD.height / 2, 40, YARD.height * 2, 'stone', { isStatic: true, tag: 'wall' });
  addBox(world, YARD.width + 20, YARD.height / 2, 40, YARD.height * 2, 'stone', { isStatic: true, tag: 'wall' });
  return spans;
}

/** A wobbling tower of crates and planks with the idol on top. */
export function buildTower(world, baseX, options = {}) {
  const floors = options.floors || 5;
  let y = GROUND_Y;
  let top = null;
  for (let i = 0; i < floors; i++) {
    const w = 118 - i * 9;
    addBox(world, baseX - w / 2 + 14, y - 21, 28, 42, i % 2 ? 'oak' : 'pine');
    addBox(world, baseX + w / 2 - 14, y - 21, 28, 42, i % 2 ? 'pine' : 'oak');
    top = addBox(world, baseX, y - 48, w + 26, 13, 'pine');
    y -= 55.5;
  }
  const idol = addIdol(world, baseX, y - 22);
  return { top, idol, topY: y };
}

/** A little castle: two turrets, a wall and a glass window. */
export function buildCastle(world, baseX) {
  const base = GROUND_Y;
  for (let level = 0; level < 3; level++) {
    addBox(world, baseX - 120, base - 24 - level * 48, 44, 48, 'stone');
    addBox(world, baseX + 120, base - 24 - level * 48, 44, 48, 'stone');
  }
  addBox(world, baseX - 120, base - 156, 58, 14, 'oak');
  addBox(world, baseX + 120, base - 156, 58, 14, 'oak');
  addBox(world, baseX, base - 132, 196, 34, 'oak');
  addBox(world, baseX, base - 96, 150, 40, 'glass');
  addBox(world, baseX, base - 44, 170, 62, 'stone');
  return addIdol(world, baseX, base - 176);
}

/** A pyramid of crates, the oldest stacking demo there is. */
export function buildPyramid(world, baseX, rows = 4) {
  const size = 40;
  for (let row = 0; row < rows; row++) {
    const count = rows - row;
    for (let i = 0; i < count; i++) {
      const x = baseX + (i - (count - 1) / 2) * (size + 2);
      const y = GROUND_Y - size / 2 - row * (size + 1);
      addBox(world, x, y, size, size, row % 2 ? 'pine' : 'oak');
    }
  }
}

/** A row of domino planks waiting for a push. */
export function buildDominoes(world, startX, count = 9, spacing = 52) {
  const made = [];
  for (let i = 0; i < count; i++) {
    made.push(addBox(world, startX + i * spacing, GROUND_Y - 42, 13, 84, i % 2 ? 'pine' : 'steel'));
  }
  return made;
}

/**
 * A working car: an oak chassis, two rubber wheels pinned at their axles,
 * a crate of cargo, and optionally a thruster strapped to the back.
 */
export function buildCar(world, x, options = {}) {
  // The chassis must clear the wheels' tops (centre minus radius) or the
  // spawn overlap resolves sideways and the cart rolls off on its own.
  const groundClear = 37;
  const chassisY = GROUND_Y - groundClear - 13;
  const chassis = addBox(world, x, chassisY, 128, 22, 'oak', { tag: 'car' });
  const backWheel = addCircle(world, x - 42, GROUND_Y - 19, 19, 'rubber', { tag: 'wheel' });
  const frontWheel = addCircle(world, x + 42, GROUND_Y - 19, 19, 'rubber', { tag: 'wheel' });
  // The axle pin must pass through each wheel's centre, or the wheel
  // swings on its own rim like a pendulum and the cart drives itself
  // in circles.
  const backAxle = pin(world, chassis, backWheel, x - 42, GROUND_Y - 19);
  const frontAxle = pin(world, chassis, frontWheel, x + 42, GROUND_Y - 19);
  const cargo = addBox(world, x - 6, chassisY - 24, 52, 26, 'pine', { tag: 'cargo' });
  let thrusterBody = null;
  if (options.thruster) {
    thrusterBody = addBox(world, x - 82, chassisY - 2, 30, 16, 'steel', {
      tag: 'thruster',
      thruster: { power: 2600, angle: 0, lit: false },
    });
    pin(world, chassis, thrusterBody, x - 66, chassisY - 2);
  }
  return { chassis, backWheel, frontWheel, thrusterBody, cargo, axles: [backAxle, frontAxle] };
}

/** A ramp: a static steel wedge faked from a rotated plank and a prop. */
export function buildRamp(world, x, angle = -0.42, length = 260) {
  const cx = x + (length / 2) * Math.cos(angle);
  const cy = GROUND_Y - (length / 2) * Math.sin(-angle) - 8;
  const plank = addBox(world, cx, cy, length, 14, 'steel', { isStatic: true, tag: 'ramp', angle });
  addBox(world, x + length * Math.cos(angle) - 12, GROUND_Y - 26, 18, 52, 'stone', { isStatic: true });
  return plank;
}

/** A seesaw: a plank balanced on a stone fulcrum, pinned at the middle. */
export function buildSeesaw(world, x) {
  const fulcrum = addBox(world, x, GROUND_Y - 18, 36, 36, 'stone', { isStatic: true });
  const plank = addBox(world, x, GROUND_Y - 44, 300, 13, 'pine');
  pin(world, fulcrum, plank, x, GROUND_Y - 38);
  return plank;
}


// ---------------------------------------------------------------------------
// Challenges: a builder, a goal, and a star rating for finishing well.
// Each challenge's update runs once a frame and returns null while the
// goal is open, or { stars, message } the moment it is met (or failed).
// ---------------------------------------------------------------------------

function starsForTime(elapsed, fast, ok) {
  if (elapsed <= fast) return 3;
  if (elapsed <= ok) return 2;
  return 1;
}

export const CHALLENGES = [
  {
    id: 'tip-the-totem',
    name: 'Tip the Totem',
    brief: 'The Golden Idol sits on top of the tower. Get it down to the ground — any way you like.',
    gaps: [],
    setup(world) {
      const { idol } = buildTower(world, 1150, { floors: 5 });
      buildPyramid(world, 420, 3);
      return { idol, startY: idol.y };
    },
    update(state, world, dt, elapsed) {
      if (state.idol.dead) return null;
      // Down means down: on the ground, or buried in the rubble of its
      // own tower — either way it fell most of the tower's height.
      if (state.idol.y > GROUND_Y - 34 || state.idol.y > state.startY + 170) {
        return { stars: starsForTime(elapsed, 10, 30), message: 'The idol is down!' };
      }
      return null;
    },
  },
  {
    id: 'bridge-the-chasm',
    name: 'Bridge the Chasm',
    brief: 'Build across the chasm, then send the cart: the Fragile Egg has to reach the far side in one piece.',
    gaps: [{ from: 660, to: 980 }],
    setup(world) {
      const pedestal = addBox(world, 560, GROUND_Y - 20, 90, 40, 'stone');
      const egg = addEgg(world, 560, GROUND_Y - 58);
      // The delivery plate is a fixture, flush with a good deck's top,
      // so a cart that made the crossing rolls straight onto it.
      addBox(world, 1090, GROUND_Y - 5, 150, 10, 'steel', { tag: 'target', isStatic: true });
      return { egg, pedestal, cart: null, cartSent: false, failed: false };
    },
    // The toolbar's challenge button calls this: roll the cart out.
    act(world, state) {
      if (state.cartSent) return;
      state.cartSent = true;
      // The egg's pedestal stands in the cart's road; sending the cart
      // clears it away (the crew hauls it off with the egg picked up).
      if (state.pedestal) state.pedestal.dead = true;
      const car = buildCar(world, 300, {});
      state.cart = car.chassis;
      state.cartWheels = [car.backWheel, car.frontWheel];
      state.cartAxles = car.axles;
      // The egg rides in a nest on the cargo crate: two little guard
      // blocks pinned to the crate keep it from rolling off under way,
      // so it breaks only when the ride itself gets violent.
      const cargoTop = car.cargo.y - 13;
      for (const side of [-1, 1]) {
        const guard = addBox(world, car.cargo.x + side * 25, cargoTop - 9, 12, 18, 'pine');
        pin(world, car.cargo, guard, car.cargo.x + side * 25, cargoTop - 9);
      }
      state.egg.x = car.cargo.x;
      state.egg.y = cargoTop - 21;
      state.egg.vx = 0;
      state.egg.vy = 0;
      state.egg.wake();
    },
    update(state, world, dt, elapsed) {
      if (state.failed) return null;
      if (state.egg.dead) {
        state.failed = true;
        return { stars: 0, message: 'The egg shattered! Reset and try a gentler bridge.' };
      }
      // The cart's axle motors roll it right while it is on the near
      // side, trusting the player's bridge to hold it up.
      if (state.cart && !state.cart.dead) {
        const driving = state.cart.x < 1000;
        for (const axle of state.cartAxles || []) axle.motorSpeed = driving ? 9 : 0;
        for (const wheel of state.cartWheels) wheel.motorized = driving;
      }
      if (state.egg.x > 1030 && state.egg.y > GROUND_Y - 130) {
        const upright = state.cart ? Math.abs(state.cart.angle) < 0.6 : false;
        return {
          stars: upright ? starsForTime(elapsed, 45, 90) : 1,
          message: upright ? 'Egg delivered, cart and all!' : 'The egg made it across!',
        };
      }
      return null;
    },
  },
  {
    id: 'tall-order',
    name: 'Tall Order',
    brief: 'Stack parts until one of them rests above the star line — and stays there for a breath.',
    gaps: [],
    setup(world) {
      buildSeesaw(world, 420);
      return { lineY: GROUND_Y - 430, hold: 0 };
    },
    update(state, world, dt) {
      let resting = false;
      for (const body of world.bodies) {
        if (body.isStatic || body.dead || body.tag === 'idol') continue;
        const top = body.y - (body.shape === 'circle' ? body.r : body.h / 2);
        const speed = Math.hypot(body.vx, body.vy);
        if (top < state.lineY && speed < 40 && body.x > 800) { resting = true; break; }
      }
      state.hold = resting ? state.hold + dt : 0;
      if (state.hold > 1.5) {
        const parts = world.bodies.filter((b) => !b.isStatic).length;
        return {
          stars: parts <= 9 ? 3 : parts <= 14 ? 2 : 1,
          message: `Above the line with ${parts} loose parts in the yard!`,
        };
      }
      return null;
    },
  },
];
