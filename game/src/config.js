// Toppleworks Yard — the numbers every other file agrees on.
//
// One place for the yard's size, how hard the world pulls down, how the
// fixed-step clock chops time, and the dusk palette the backdrop paints
// with. The physics, the builders and the screenshot staging all import
// from here, so a tweak in one place moves the whole game together.

/** The yard is one fixed logical field; the camera fits it to the window. */
export const YARD = {
  width: 1600,
  height: 900,
  floorDepth: 84,
};

/** Gravity, in pixels per second squared, straight down. */
export const PULL = 1500;

/** The simulation never advances by more than this slice at a time. */
export const TICK = 1 / 60;

/** Substeps inside one tick: the more, the stiffer a stack stands. */
export const SUBSTEPS = 3;

/** Constraint rounds per substep. */
export const PASSES = 9;

/** A body this quiet for this long is allowed to fall asleep. */
export const DOZE_SPEED = 14;
export const DOZE_SPIN = 0.25;
export const DOZE_AFTER = 0.55;

/** Dusk over the yard: deep blue up top, warm haze at the horizon. */
export const SKY = {
  top: '#2e4a6b',
  mid: '#7fa8c9',
  low: '#f2c98a',
  sunX: 1310,
  sunY: 130,
};

export const FLOOR = {
  dirt: '#8a6a48',
  dirtDark: '#6f543a',
  strip: '#5d4630',
  grass: '#7da95c',
  grassDark: '#67914c',
};

/** The golden idol the challenges keep circling around. */
export const IDOL = {
  radius: 21,
  color: '#f5b921',
  trim: '#c78d0e',
};
