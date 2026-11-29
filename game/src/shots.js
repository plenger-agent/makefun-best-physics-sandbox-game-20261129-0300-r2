// Screenshot staging: the deterministic scenes behind ?shot=<name>.
//
// The screenshots have to be real renders of the game's own code, and
// they have to show the sandbox at its best — so each scene below builds
// a real world with the ordinary builders, runs the ordinary simulation
// forward a fixed number of steps, and freezes. Same seed, same steps,
// same frame, every take. The scenes are chosen to cover what the game
// is: a yard full of built parts in motion, a tower mid-collapse, a
// rocket cart mid-flight, and a bridge being built over the chasm.

import { TICK } from './config.js';
import {
  GROUND_Y, addBox, addCircle, addEgg, buildCar, buildCastle, buildDominoes,
  buildGround, buildPyramid, buildRamp, buildSeesaw, buildTower, pin, spring, weld,
} from './scenes.js';

/** Run the world forward n fixed steps (particles ride along). */
function advance(game, steps) {
  for (let i = 0; i < steps; i++) {
    game.world.step(TICK);
    game.particles.update(TICK);
    game.drainEvents();
  }
}

/** The cover: the whole yard alive at once. */
function stageCover(game) {
  const world = game.world;
  buildGround(world);
  buildTower(world, 300, { floors: 5 });
  buildSeesaw(world, 585);
  const dominoes = buildDominoes(world, 730, 8, 50);
  const car = buildCar(world, 1235, {});
  buildPyramid(world, 1470, 3);
  // A balloon ferrying a crate skyward, tied on with a spring.
  const balloon = addCircle(world, 1010, 300, 21, 'balloon', { tag: 'balloon' });
  const crate = addBox(world, 1010, 392, 40, 40, 'pine');
  spring(world, balloon, 0, 18, crate, 0, -20, { restLength: 52, stiffness: 30 });
  // Set everything in motion, then let it run into the frame.
  dominoes[0].va = 2.4;
  dominoes[0].vx = 30;
  car.backWheel.va = 9;
  car.frontWheel.va = 9;
  const ball = addCircle(world, 880, 420, 17, 'rubber');
  ball.vx = 260;
  ball.vy = -120;
  advance(game, 58);
  game.particles.note(300, 300, 'TOPPLEWORKS YARD', '#ffd34d');
  advance(game, 2);
}

/** The collapse: a bomb at the tower's foot, caught mid-tumble. */
function stageCollapse(game) {
  const world = game.world;
  buildGround(world);
  buildTower(world, 820, { floors: 6 });
  buildPyramid(world, 360, 4);
  buildCastle(world, 1300);
  const bomb = addCircle(world, 782, GROUND_Y - 16, 15, 'rubber', { tag: 'bomb' });
  advance(game, 40); // let the tower settle
  bomb.dead = true;
  world.explode(782, GROUND_Y - 18, 260, 44);
  // The blast takes out the tower's lowest-left post (the erase tool
  // does the same in play): with its base gone the whole tower comes
  // down for real, and the frame catches it mid-fall.
  const post = world.bodies
    .filter((b) => !b.isStatic && b.shape === 'box' && Math.abs(b.x - 820) < 90 && b.y > GROUND_Y - 70)
    .sort((p, q) => p.x - q.x)[0];
  if (post) post.dead = true;
  advance(game, 48);
}

/** The flight: a rocket cart off the ramp, flame out, wheels spinning. */
function stageFlight(game) {
  const world = game.world;
  buildGround(world);
  buildRamp(world, 430);
  buildTower(world, 1380, { floors: 4 });
  const car = buildCar(world, 760, { thruster: true });
  // Pose the cart in the air past the ramp lip, nose up, rocket lit —
  // cargo crate and all, or the crate gets left behind on the ground.
  const lift = -270;
  for (const body of [car.chassis, car.backWheel, car.frontWheel, car.thrusterBody, car.cargo]) {
    if (!body) continue;
    body.y += lift;
    body.x += 130;
    body.angle = -0.28;
    body.vx = 560;
    body.vy = -190;
    body.va = 0;
  }
  car.backWheel.va = 14;
  car.frontWheel.va = 14;
  if (car.thrusterBody) car.thrusterBody.thruster.lit = true;
  advance(game, 7);
  // A trail of exhaust puffs behind the rocket.
  for (let i = 0; i < 16; i++) {
    game.particles.exhaust(810 - i * 13, 505 + i * 4, 1, 0.25);
  }
  advance(game, 1);
}

/** The build: a bridge going over the chasm, one plank still in hand. */
function stageBuild(game) {
  const world = game.world;
  buildGround(world, [{ from: 660, to: 980 }]);
  buildTower(world, 260, { floors: 3 });
  // The bridge: three girders welded end to end across the gap, resting
  // on stone piers sunk into the banks, deck flush with the ground —
  // the same bridge the regression suite drives a cart across — with
  // the cart and its egg halfway over.
  addBox(world, 648, GROUND_Y + 18, 26, 28, 'stone', { isStatic: true });
  addBox(world, 992, GROUND_Y + 18, 26, 28, 'stone', { isStatic: true });
  const deckY = GROUND_Y - 3;
  const g1 = addBox(world, 713, deckY, 150, 14, 'steel');
  const g2 = addBox(world, 863, deckY, 150, 14, 'steel');
  const g3 = addBox(world, 998, deckY, 120, 14, 'steel');
  weld(world, g1, g2, 788, deckY);
  weld(world, g2, g3, 938, deckY);
  const car = buildCar(world, 800, {});
  for (const body of [car.chassis, car.backWheel, car.frontWheel, car.cargo]) {
    body.y -= 10; // up onto the deck
  }
  addEgg(world, car.cargo.x, car.cargo.y - 30);
  advance(game, 30);
  game.particles.note(820, 430, 'IT HOLDS!', '#ffd34d');
  // The player's next plank, hovering at an angle, ghost preview and all.
  game.shotGhost = { shape: 'box', w: 160, h: 14, r: 0, x: 1150, y: 500, angle: -0.32, material: 'pine' };
  advance(game, 1);
}

export const SHOTS = {
  cover: stageCover,
  collapse: stageCollapse,
  flight: stageFlight,
  build: stageBuild,
};

/** Read ?shot= and ?seed= from the page address. */
export function readShotRequest() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('shot');
  if (!name || !SHOTS[name]) return null;
  return { name, seed: Number(params.get('seed') || 1) };
}
