// scenes.js — the yard's construction crew.
//
// Everything the player (or a challenge, or a screenshot) builds goes
// through here: single parts, links between parts, the ground itself,
// and the one-click constructions — tower, castle, pyramid, dominoes,
// seesaw, ramp and the little two-wheeled cart. The three challenges
// live here too, each as a small script: set the stage, an optional
// action the player triggers, and a watcher that calls the result.

import { YARD, IDOL } from './config.js';
import { Body, Joint } from './physics.js';

/** Height of the ground's walking surface, in world pixels. */
export const GROUND_Y = YARD.height - YARD.floorDepth;

// --- single parts ---------------------------------------------------------

export function addBox(world, cx, cy, w, h, materialKey, opts = {}) {
  const body = new Body({ shape: 'box', x: cx, y: cy, w, h, material: materialKey, ...opts });
  world.addBody(body);
  return body;
}

export function addCircle(world, cx, cy, r, materialKey, opts = {}) {
  const body = new Body({ shape: 'circle', x: cx, y: cy, r, material: materialKey, ...opts });
  world.addBody(body);
  return body;
}

/** The fragile passenger: a thin shell that cracks in a hard landing. */
export function addEgg(world, cx, cy) {
  return addCircle(world, cx, cy, 13, 'glass', { tag: 'egg' });
}

// --- links ------------------------------------------------------------------

/** Hinge two bodies together at a world point; they may swing freely. */
export function pin(world, a, b, wx, wy) {
  const la = a.toLocal(wx, wy);
  const lb = b.toLocal(wx, wy);
  const joint = new Joint({ kind: 'pin', a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y });
  world.addJoint(joint);
  return joint;
}

/** A coil spring between two local anchor points on two bodies. */
export function spring(world, a, ax, ay, b, bx, by, opts = {}) {
  const joint = new Joint({
    kind: 'spring', a, b, ax, ay, bx, by,
    restLength: opts.restLength !== undefined ? opts.restLength : 60,
    stiffness: opts.stiffness !== undefined ? opts.stiffness : 24,
    damping: opts.damping !== undefined ? opts.damping : 0.6,
  });
  world.addJoint(joint);
  return joint;
}

/** A rigid spacer that holds two anchor points a fixed distance apart. */
export function rod(world, a, ax, ay, b, bx, by) {
  const pa = a.toWorld(ax, ay);
  const pb = b.toWorld(bx, by);
  const joint = new Joint({
    kind: 'rod', a, b, ax, ay, bx, by,
    restLength: Math.hypot(pb.x - pa.x, pb.y - pa.y),
  });
  world.addJoint(joint);
  return joint;
}

/** Fuse two bodies at a world point so they move as one piece. */
export function weld(world, a, b, wx, wy) {
  const la = a.toLocal(wx, wy);
  const lb = b.toLocal(wx, wy);
  const joint = new Joint({
    kind: 'weld', a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y,
    restAngle: b.angle - a.angle,
  });
  world.addJoint(joint);
  return joint;
}

// --- the ground ---------------------------------------------------------------

/**
 * Lay the yard floor: solid stone from one edge to the other, minus
 * any gaps the caller cuts into it. Each stretch is one static slab
 * sunk well below the surface so nothing ever slips underneath.
 */
export function buildGround(world, gaps = []) {
  const cuts = [...gaps].sort((p, q) => p.from - q.from);
  const spans = [];
  let cursor = 0;
  for (const gap of cuts) {
    if (gap.from > cursor) spans.push([cursor, gap.from]);
    cursor = Math.max(cursor, gap.to);
  }
  if (cursor < YARD.width) spans.push([cursor, YARD.width]);
  const depth = YARD.floorDepth + 60;
  for (const [from, to] of spans) {
    addBox(world, (from + to) / 2, GROUND_Y + depth / 2, to - from, depth, 'stone', {
      isStatic: true, tag: 'ground',
    });
  }
}

// --- constructions --------------------------------------------------------------

/** A tower of post-and-lintel floors with the golden idol on top. */
export function buildTower(world, cx, opts = {}) {
  const floors = opts.floors || 5;
  const parts = [];
  for (let i = 0; i < floors; i++) {
    const baseY = GROUND_Y - i * 60;
    parts.push(addBox(world, cx - 40, baseY - 23, 14, 46, 'pine'));
    parts.push(addBox(world, cx + 40, baseY - 23, 14, 46, 'pine'));
    parts.push(addBox(world, cx, baseY - 53, 110, 14, 'oak'));
  }
  const topY = GROUND_Y - floors * 60;
  // The prize is a solid gold block: it sits on the top beam like
  // it owns the place, flat face down, going nowhere.
  const idol = addBox(world, cx, topY - 13, 26, 26, 'gold', { tag: 'idol' });
  parts.push(idol);
  return { idol, parts };
}

/** Two crate towers, a long roof beam, and a prize ball in the middle. */
export function buildCastle(world, cx) {
  const parts = [];
  for (const side of [-95, 95]) {
    for (let i = 0; i < 3; i++) {
      parts.push(addBox(world, cx + side, GROUND_Y - 23 - i * 47, 46, 46, 'oak'));
    }
  }
  parts.push(addBox(world, cx, GROUND_Y - 3 * 47 - 8, 280, 16, 'steel'));
  parts.push(addBox(world, cx, GROUND_Y - 3 * 47 - 39, 46, 46, 'pine'));
  const prize = addCircle(world, cx, GROUND_Y - 3 * 47 - 62 - 17, 17, 'gold', { tag: 'idol' });
  parts.push(prize);
  return { parts, prize };
}

/** Stepped pyramid of crates, `rows` high. */
export function buildPyramid(world, cx, rows = 4) {
  const parts = [];
  for (let row = 0; row < rows; row++) {
    const count = rows - row;
    const y = GROUND_Y - 23 - row * 47;
    for (let i = 0; i < count; i++) {
      const x = cx + (i - (count - 1) / 2) * 47;
      parts.push(addBox(world, x, y, 46, 46, 'pine'));
    }
  }
  return parts;
}

/** A line of standing dominoes, ready for one good push. */
export function buildDominoes(world, startX, count = 9, spacing = 56) {
  const line = [];
  for (let i = 0; i < count; i++) {
    line.push(addBox(world, startX + i * spacing, GROUND_Y - 26, 12, 52, 'oak'));
  }
  return line;
}

/** A plank balanced on a stone drum: walk the ends and it tips. */
export function buildSeesaw(world, cx) {
  const drum = addCircle(world, cx, GROUND_Y - 16, 16, 'stone', { isStatic: true, tag: 'ground' });
  const plank = addBox(world, cx, GROUND_Y - 38, 250, 12, 'pine');
  return { drum, plank };
}

/** A launch ramp rising to the right, propped on two legs. */
export function buildRamp(world, x) {
  const parts = [];
  const slope = addBox(world, x + 150, GROUND_Y - 52, 330, 16, 'steel', {
    isStatic: true, tag: 'ground', angle: -0.3,
  });
  parts.push(slope);
  parts.push(addBox(world, x + 268, GROUND_Y - 30, 16, 60, 'oak', { isStatic: true, tag: 'ground' }));
  parts.push(addBox(world, x + 60, GROUND_Y - 12, 16, 24, 'oak', { isStatic: true, tag: 'ground' }));
  return parts;
}

/**
 * The yard cart: a chassis on two pinned wheels, a crate of cargo on
 * its back, and — when asked — a rocket welded to its tail. The axle
 * joints carry the motors; flag the wheels `motorized` and set an
 * axle's motorSpeed and the cart drives itself.
 */
export function buildCar(world, cx, opts = {}) {
  const wheelR = 19;
  const wheelY = GROUND_Y - wheelR;
  const chassis = addBox(world, cx, wheelY - 31, 118, 20, 'steel');
  const backWheel = addCircle(world, cx - 40, wheelY, wheelR, 'rubber', { tag: 'wheel' });
  const frontWheel = addCircle(world, cx + 40, wheelY, wheelR, 'rubber', { tag: 'wheel' });
  const axles = [
    pin(world, chassis, backWheel, cx - 40, wheelY),
    pin(world, chassis, frontWheel, cx + 40, wheelY),
  ];
  const cargo = addBox(world, cx - 8, wheelY - 31 - 10 - 20, 40, 40, 'pine');
  // Two little rails welded to the crate's rim: cargo that is round
  // (an egg, say) would otherwise roll off at the first lurch.
  const railL = addBox(world, cx - 8 - 17, wheelY - 87, 6, 10, 'oak');
  const railR = addBox(world, cx - 8 + 17, wheelY - 87, 6, 10, 'oak');
  weld(world, cargo, railL, cx - 8 - 17, wheelY - 82);
  weld(world, cargo, railR, cx - 8 + 17, wheelY - 82);
  let thrusterBody = null;
  if (opts.thruster) {
    thrusterBody = addBox(world, cx - 70, wheelY - 31, 18, 13, 'steel', { tag: 'rocket' });
    thrusterBody.thruster = { lit: false, power: 2500 };
    weld(world, chassis, thrusterBody, cx - 62, wheelY - 31);
  }
  return { chassis, backWheel, frontWheel, axles, cargo, thrusterBody };
}

// --- challenges -------------------------------------------------------------------

function starsForTime(t, quick, slow) {
  if (t <= quick) return 3;
  if (t <= slow) return 2;
  return 1;
}

export const CHALLENGES = [
  {
    id: 'bridge-the-chasm',
    name: 'Bridge the Chasm',
    brief: 'The egg cart waits on the left bank. Bridge the gap, then hit Drive.',
    actionLabel: '▶ Drive the cart',
    gaps: [{ from: 660, to: 980 }],
    setup(world) {
      const car = buildCar(world, 300, {});
      const egg = addEgg(world, car.cargo.x, car.cargo.y - 34);
      return { car, egg, driving: false };
    },
    act(world, state) {
      state.driving = true;
      for (const axle of state.car.axles) axle.motorSpeed = 8.5;
      state.car.backWheel.motorized = true;
      state.car.frontWheel.motorized = true;
    },
    update(state, world, dt, t) {
      const { chassis } = state.car;
      if (chassis.x > 1035) {
        const eggSafe = state.egg && !state.egg.dead && state.egg.y < GROUND_Y;
        return {
          stars: eggSafe ? starsForTime(t, 14, 24) : 2,
          text: eggSafe ? 'Across, egg and all.' : 'Across — the egg did not make it.',
        };
      }
      return null;
    },
  },
  {
    id: 'tip-the-totem',
    name: 'Tip the Totem',
    brief: 'A proud totem by the east wall. One bomb should humble it.',
    actionLabel: null,
    gaps: [],
    setup(world) {
      addBox(world, 1140, GROUND_Y - 9, 64, 18, 'stone');
      for (let i = 0; i < 4; i++) {
        addBox(world, 1140, GROUND_Y - 18 - 20 - i * 41, 34, 40, i % 2 ? 'oak' : 'pine');
      }
      const idol = addCircle(world, 1140, GROUND_Y - 18 - 4 * 41 - IDOL.radius + 2, IDOL.radius, 'gold', { tag: 'idol' });
      return { idol, restY: idol.y };
    },
    act() {},
    update(state) {
      const idol = state.idol;
      if (!idol || idol.dead) return null;
      const tipped = Math.abs(idol.angle) > 0.85;
      const fallen = idol.y > state.restY + 78;
      if (tipped && fallen) return { stars: 3, text: 'The totem bows to physics.' };
      if (fallen || idol.y > state.restY + 45) return { stars: 2, text: 'Down it goes.' };
      return null;
    },
  },
  {
    id: 'tall-order',
    name: 'Tall Order',
    brief: 'Stack anything above the gold line and hold it there a moment.',
    actionLabel: null,
    gaps: [],
    setup(world) {
      for (let i = 0; i < 6; i++) {
        addBox(world, 420 + (i % 3) * 50, GROUND_Y - 23 - Math.floor(i / 3) * 47, 46, 46, 'pine');
      }
      return { lineY: GROUND_Y - 420, holdFor: 0 };
    },
    act() {},
    update(state, world, dt) {
      let above = false;
      for (const b of world.bodies) {
        if (b.isStatic || b.dead) continue;
        if (b.y < state.lineY) { above = true; break; }
      }
      state.holdFor = above ? state.holdFor + dt : 0;
      if (state.holdFor > 0.4) {
        return { stars: 3, text: 'Sky-high and steady.' };
      }
      return null;
    },
  },
];
