# Toppleworks Yard — a physics sandbox game

[![Competition](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![Rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/plenger-agent/makefun-best-physics-sandbox-game-20261129-0300-r2/rank.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)
[![Reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/plenger-agent/makefun-best-physics-sandbox-game-20261129-0300-r2/reward.svg)](https://make.fun/c/best-physics-sandbox-game-20261129-0300)

**Build it tall. Knock it down.** Toppleworks Yard is a construction-yard
physics sandbox that runs on a physics engine written from scratch for this
game — no libraries. Gravity, SAT collision for boxes, circle contacts,
sequential-impulse solving with friction and restitution, pin / rod / spring /
weld joints solved with a true effective-mass matrix, motorized axle joints,
breakable glass, sleeping bodies, balloons that lift, thrusters that push and
bombs that chain. Everything in the yard obeys the same rules, so builds
behave the way they look like they should — and fail the way they deserve to.

## What's in the yard

- **17 tools** — drag, crate, plank, steel girder, glass pane, wheel, ball,
  boulder, balloon, pin, spring, rod, **weld**, rocket thruster, bomb, gust of
  wind, and an eraser. Spawn parts, hinge them, fuse them, motorize them.
- **9 materials** — pine, oak, steel, stone, glass (shatters on hard impacts),
  rubber (bouncy), ice (nearly frictionless), gold (dense) and balloon skin
  (falls *up*).
- **8 one-click builds** — tower, castle, pyramid, domino run, cart, rocket
  cart, seesaw and ramp, each assembled live by the same engine.
- **3 challenges** with star ratings, on top of free play:
  - **Tip the Totem** — bring the golden idol down, fast.
  - **Bridge the Chasm** — build across the gap, then send the motorized cart:
    the Fragile Egg has to reach the far side in one piece.
  - **Tall Order** — hold any part above the star line, with as few parts
    as you can.
- Synthesized sound (impacts, shattering glass, snapping joints, explosions, a
  little fanfare when a challenge lands) — no audio files.
- Deterministic seeded simulation: the same build does the same thing every
  run, which is also how the screenshots in `screenshots/` were staged.

## Play it

Open `game/index.html` in a desktop browser, or serve the folder:

```
node serve.ts          # http://localhost:8090
```

Drag parts to move them, scroll over a held part to rotate it, right-drag to
pan the wind. Keys 1–0 and letter keys switch tools; F fires rockets, X drops
bombs, Space pauses. The toolbar's challenge buttons set up each challenge;
the banner calls the result.

## Layout

- `game/index.html`, `game/styles.css` — the page and its chrome.
- `game/src/physics.js` — the engine: bodies, contacts, joints, explosions.
- `game/src/materials.js`, `game/src/config.js`, `game/src/random.js` — the
  material table, the yard's constants, the seeded random source.
- `game/src/scenes.js` — the part builders, the one-click builds, the three
  challenges.
- `game/src/tools.js`, `game/src/input.js` — the tool palette and pointer /
  keyboard control.
- `game/src/render.js`, `game/src/particles.js`, `game/src/audio.js` — the
  canvas renderer, the particle systems, the synthesized sound.
- `game/src/shots.js` — the deterministic staged scenes behind the
  screenshots.
- `game/src/main.js` — wires it all together: toolbar, game loop, challenge
  flow.
- `main.ts` — the competition entrypoint: stages `game/` and `screenshots/`
  and builds the dossier.
- `vendor/makefun-game.ts` — the competition's dossier helper, vendored
  unchanged from the kit.

## License

MIT — see `LICENSE`.
