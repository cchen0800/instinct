# Instinct

A local platform fighter in the style of Smash Ultimate. Chris plays against CPU fighters on this Mac, with a keyboard or a PS5 controller. All characters and art are original. The movement and attack timing copy Ultimate's real numbers.

## Stack
- Vite and TypeScript. Matches draw in 3D with Three.js (`src/render3d/`) on a canvas behind a 2D canvas. The 2D canvas still draws effects, projectiles, the HUD and every menu. No game engine.
- The look is flat and simple (Chris's choice, 2026-10-01): every fighter is a few bold solid shapes in flat bands of color, posed from the 2D skeleton, so the hitboxes and the body stay together. `src/render3d/shape-body.ts` builds most fighters from their `look` and palette in the character file. TALOS (`robot-body.ts`) and HARRIER (`harrier-body.ts`) have their own bodies. `src/render3d/flat.ts` holds the shared flat materials and lights; use `flatMat` for every new 3D piece. The camera is narrow (14 degrees), so stages look almost flat-on.
- `http://localhost:5199/viewer.html` freezes fighters in a pose for checking the 3D bodies: `?move=fsmash&frame=13`, `?char=kestrel&move=fsmash&every=6`, `?focus=2` for a close-up.
- The simulation (`src/sim/`) is plain TypeScript. It runs at a fixed 60 steps per second and uses no browser features, so it also runs in Node for tests.
- Drawing (`src/render/`), input (`src/game/input.ts`) and sound (`src/audio/`) read the simulation. They never change it.
- Each character is one file in `src/characters/`. A character is data: body sizes, speeds, and a list of moves with frame timings and hit circles. The roster: BLAZE (Mario's numbers), WRAITH (Snake), HARRIER (Duck Hunt), KESTREL (Marth). VOLT (Fox), GRANITE (Bowser) and TALOS (R.O.B.) still sit in `volt.ts`, `granite.ts` and `talos.ts` but are out of the roster.
- Screens live in `src/game/scenes/` (title, menus, character and stage select, battle, results, gauntlet, options, controls). `src/game/app.ts` switches between them and saves settings and records in the browser.
- The CPU player is `src/sim/ai/cpu.ts`. It reads each move's real hit circles and motion from `src/sim/ai/knowledge.ts`, and it sees the game through a delay that shrinks with its level (1 to 9).
- Sound is made live in code (`src/audio/`): hit sounds, effects and the announcer. There are no audio files and no music (Chris had all music removed on 2026-10-05).
- Keyboard: W, A, S and D always move, and W jumps. The four arrow keys are the buttons. `src/game/keys.ts` holds the two layouts and every key label shown on screen. "Four buttons" makes each arrow one button (left attack, down special, right shield, up smash). "Arrows aim" makes left and right attack to that side, up special, down shield. The Controls screen and the Training menu switch between them. Never write a key name into a screen or a guide: use `labels()` or the `{attack}`, `{special}`, `{shield}` marks.
- Training opens in its own stage, the Training Arena (`TRAINING_STAGE` in `src/sim/stage.ts`, a flat floor with a measuring grid, one square is 10 units). The pause menu there sets what the CPU does (stand, jump, shield, or fight at a level), its damage, the game speed, the layout and the stage. R resets.

## Run
- `npm install` once.
- `npm run dev`, then open http://localhost:5199.
- `npm run build` makes one self-contained `dist/index.html` that opens offline.
- `npm test` runs the headless tests. `node tools/smoke.ts` plays a random match and fails on broken numbers.
- `node tools/strip.ts <character> <move>` draws every frame of a move into `out/`, with its hit circles, so you can check an animation by eye.
- `node tools/cpu-test.ts 9 9 6 final wraith harrier` plays CPU against CPU (levels, games, stage, fighters) and prints wins, KOs, self-KOs and the moves each CPU chose.
- `node tools/ai-scenarios.ts 9 20` sets up fixed situations (recover, punish, tech, edgeguard) and counts how often the CPU handles each one. The CPU plays BLAZE unless you name a fighter: `node tools/ai-scenarios.ts 9 20 '' wraith`.
- `node tools/ko-causes.ts wraith kestrel 6 final` prints how every KO in CPU games happened (percent, move, side, frames since the last hit, and whether the hit landed off the stage). Add `TRACE=1` to see the last moves before a failed return to the stage (`TRACE=90` shows 90 lines).
- `tools/round-robin.sh 12` plays every pair of fighters on every stage at CPU level 9 and prints total wins. 12 games per pair per stage gives 144 games per fighter in about 20 seconds. Use 12, not 3: at 3 the totals swing by 4 or more by luck.
- `npm run app` builds the game and installs `~/Applications/Instinct.app`. The app opens the game full screen in its own Chrome window. Run it again after any change.

## Rules for changes
- `docs/smash-reference.md` holds Ultimate's formulas and frame data, with sources. `src/sim/constants.ts` uses those values. Change a number there only with a source.
- Keep the simulation free of randomness that does not come from the match's seeded `Rng`. The same inputs must give the same match.
- Use the personal git identity (cchen0800). This repo is not work.

## Words used in this repo
- **Frame**: one step of 1/60 of a second. All timings count frames.
- **Hitbox**: a circle that hurts whoever it touches. **Hurtbox**: a capsule on the body that can be hurt.
- **Knockback**: how hard a hit launches you. The more damage you have taken, the further you fly.
- **Hitstun**: frames after a hit where you cannot act.
- **FAF** (first actionable frame): the first frame you can act again after a move.
- **Rig**: the stick skeleton that each character's drawing and hitboxes follow.

<!-- context-graph:start (auto-added 2026-09-30) -->
## Context graph
- **Domain:** personal (hobbies) · **Status:** building · **Deploy:** local only (not shipped to the Mac Mini)
- **Repo:** github.com/cchen0800/instinct (private). `origin` points only at GitHub, so a push backs up the code and deploys nothing.
- **Up:** `~/context/personal.md` (hobbies) · **Map:** `~/context/INDEX.md`
<!-- context-graph:end -->
