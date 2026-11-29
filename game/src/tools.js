// The toolbar: every tool the player's hand can hold.
//
// Tools come in four families. Spawn tools drop a new part into the yard
// (a crate, a plank, a wheel, a balloon...). Joint tools link two parts
// the player clicks in turn (a pin, a spring, a rod, a weld). The
// thruster tool straps a rocket onto a part. And the hand tools act
// directly: drag throws things around, wind blows, the bomb goes off,
// erase tidies up. The one-click builds at the bottom assemble a whole
// construction from the scene builders, for players who want a tower
// *now*.

import { buildCastle, buildDominoes, buildPyramid, buildRamp, buildSeesaw, buildTower, buildCar } from './scenes.js';

export const TOOLS = [
  { id: 'drag', name: '✋ Drag', key: 'V', hint: 'Grab a part and throw it' },
  { id: 'crate', name: '📦 Crate', key: '1', hint: 'A pine crate, the yard staple', spawn: { shape: 'box', w: 46, h: 46, material: 'pine' } },
  { id: 'plank', name: '🪵 Plank', key: '2', hint: 'A long pine plank', spawn: { shape: 'box', w: 160, h: 14, material: 'pine' } },
  { id: 'beam', name: '🔩 Girder', key: '3', hint: 'A heavy steel girder', spawn: { shape: 'box', w: 180, h: 16, material: 'steel' } },
  { id: 'glass', name: '🪟 Glass', key: '4', hint: 'A glass pane — beautiful, brittle', spawn: { shape: 'box', w: 96, h: 62, material: 'glass' } },
  { id: 'wheel', name: '🛞 Wheel', key: '5', hint: 'A rubber wheel; pin it to a chassis', spawn: { shape: 'circle', r: 20, material: 'rubber', tag: 'wheel' } },
  { id: 'ball', name: '🏀 Ball', key: '6', hint: 'A bouncy rubber ball', spawn: { shape: 'circle', r: 17, material: 'rubber' } },
  { id: 'boulder', name: '🪨 Boulder', key: '7', hint: 'A wrecking-grade stone boulder', spawn: { shape: 'circle', r: 25, material: 'stone' } },
  { id: 'balloon', name: '🎈 Balloon', key: '8', hint: 'It floats up and lifts what it is tied to', spawn: { shape: 'circle', r: 21, material: 'balloon', tag: 'balloon' } },
  { id: 'pin', name: '📌 Pin', key: '9', hint: 'Click two parts to hinge them together', joint: 'pin' },
  { id: 'spring', name: '🌀 Spring', key: '0', hint: 'Click two parts to spring them together', joint: 'spring' },
  { id: 'rod', name: '📏 Rod', key: 'R', hint: 'Click two parts to hold them a fixed distance apart', joint: 'rod' },
  { id: 'weld', name: '🔩 Weld', key: 'W', hint: 'Click two parts to fuse them into one rigid piece', joint: 'weld' },
  { id: 'thruster', name: '🚀 Rocket', key: 'T', hint: 'Click a part to strap a rocket to it; hold F to fire all rockets' },
  { id: 'bomb', name: '💣 Bomb', key: 'B', hint: 'Click to place a bomb; click a placed bomb (or press X) to set them off' },
  { id: 'wind', name: '💨 Gust', key: 'G', hint: 'Drag across the yard to blow a gust that way' },
  { id: 'erase', name: '🧹 Erase', key: 'E', hint: 'Click a part to take it out of the yard' },
];

export function toolById(id) {
  return TOOLS.find((t) => t.id === id) || TOOLS[0];
}

/** One-click constructions for the Build row of the toolbar. */
export const BUILDS = [
  { id: 'tower', name: '🗼 Tower', run: (world, x) => buildTower(world, x, { floors: 5 }) },
  { id: 'castle', name: '🏰 Castle', run: (world, x) => buildCastle(world, x) },
  { id: 'pyramid', name: '🔺 Pyramid', run: (world, x) => buildPyramid(world, x, 4) },
  { id: 'dominoes', name: '🎲 Dominoes', run: (world, x) => buildDominoes(world, x - 200, 9) },
  { id: 'car', name: '🚗 Cart', run: (world, x) => buildCar(world, x, {}) },
  { id: 'rocketcar', name: '🏎️ Rocket Cart', run: (world, x) => buildCar(world, x, { thruster: true }) },
  { id: 'seesaw', name: '⚖️ Seesaw', run: (world, x) => buildSeesaw(world, x) },
  { id: 'ramp', name: '🛝 Ramp', run: (world, x) => buildRamp(world, x - 130) },
];
