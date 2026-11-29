// Seeded randomness for the yard.
//
// Texture wobble, particle scatter and demo scenes all want a little
// chaos, but a screenshot staged twice must come out identical — so
// nothing in the game is allowed to call Math.random. Everything takes a
// generator from here, seeded by whoever owns the scene, and the same
// seed always replays the same world.

/** mulberry32: small, fast, plenty random enough for a toy yard. */
export function makeRandom(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [low, high) from the given generator. */
export function range(next, low, high) {
  return low + next() * (high - low);
}

/** A whole number in [low, high] from the given generator. */
export function rangeInt(next, low, high) {
  return Math.floor(range(next, low, high + 1));
}

/** One entry of the list, picked by the generator. */
export function pick(next, list) {
  return list[Math.floor(next() * list.length) % list.length];
}
