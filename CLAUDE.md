# Instinct

A local platform fighter in the style of Smash Ultimate. Chris plays against CPU fighters on this Mac, with a keyboard or a PS5 controller. All characters and art are original. The movement and attack timing copy Ultimate's real numbers.

## Two games in one
- **Lifelike game (the default since 2026-12-25, Chris: "make this now the original game"):** you against a CPU on three lifelike maps (Garden, Neon city, Rooftop), with its own start, pause, training and result menus. The code is `src/rooftop/` and `src/game/scenes/lifelike.ts`. The rules, moves and hits are the same simulation; only the picture differs. It keeps its choices under `instinct.lifelike` in the browser. The credits for its pictures and models are in `docs/rooftop-assets.md`.
- **Fighters in the lifelike game:** Blaze, VESPER, WRAITH, TALOS and GRANITE (all since 2026-12-25), picked in the start menu for you and the opponent. The last three have new bodies on these maps, called Flare, Cirrus and Veil in the art notes. Their moves are unchanged. The second player's body has other colors (`swapColors` in `src/rooftop/flare.ts`).
- **Map pictures in the start menu:** one for each map and fighter in `src/assets/menu/`. The menu joins the left side of your fighter's picture to the right side of the opponent's. After changing a body or a map, take them again with `node tools/rooftop/menu-pics.ts <fantasy|neon|la>`, one map at a time. VESPER is an original floating robot with its own moves (`src/characters/vesper.ts`) and body (`src/render3d/vesper-body.ts`), used in both games. It is a lit, worn machine: `metal()` fades the enamel through three palette colors and adds chips and grime. `LAMP_BOOST` in `src/rooftop/world.ts` sets only its light beam.
- **How the lifelike picture moves:** bodies are drawn partway between the last two steps of the fight (`Between` in `src/render/renderer.ts`, `Battle.show`), so slow motion and screens that are not 60 Hz stay smooth. Anything new that moves on these maps must go through `keep()` and `show()`, or it will stutter.
- **Poses snap, then hold (since 2026-12-29):** Chris found the movement "a little choppy and not as smooth as Smash", so real matches were timed picture by picture (`docs/smash-motion.md`). A new pose arrives in 1 to 3 pictures and is then held while the body travels. `src/rooftop/keys.ts` holds the bold poses (dash, turn, skid, jump, landing, being struck, being launched). `src/rooftop/motion.ts` carries the body there. `node tools/rooftop/film.ts <folder> dash,turn,jump,hit` makes a strip to compare. Do not smooth these out again.
- **Classic game (`?classic`, or "Classic game" in the start menu):** all seven fighters, Gauntlet, Training, five stages and the dark menus. Everything below about looks, menus and stages describes this one.
- `src/rooftop/mode.ts` lists every address option. `node tools/rooftop/check.ts <same|switch|pad|others|fallback|file|normal|menu|training|window|keys|swap>` tests the built game in Chrome (start `npx vite preview --port 4219` first). `same` proves a full match plays out identically in both looks.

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
- Keyboard: W, A, S and D always move, and W jumps. `src/game/keys.ts` holds four layouts and every key label shown on screen. "WASD aims" is the default since 2026-12-25 (Chris: "WASD is the joy stick, up is smash attack and down arrow is special, left right arrows are tilts, q is shield and e is grab"): W, A, S and D aim every attack, and both side arrows together are the jab. Space also jumps. In the air the same keys give the matching air attacks: a side arrow is the forward or back air even with W still down from the jump, the up arrow alone is the neutral air, and W or S with it is the up or down air. The three older layouts ("Arrows hit", "Four buttons", "Arrows aim") stay as choices. The Controls screen and the Training menu switch between them. Never write a key name into a screen or a guide: use `labels()` or the `{attack}`, `{special}`, `{shield}`, `{dair}` marks.
- Every fighter follows the same move rules, and `tests/moves.test.ts` plays them all to check: tilts cannot be charged, a smash is stronger than its tilt and can be charged, a down smash hits both sides, and each air attack hits the side it is named for. The one exception is WRAITH's up smash, a mortar that does a little less damage than his up tilt, as Snake's does. `tests/keys.test.ts` presses real keys, and `tests/rules.test.ts` holds a test for each fight fault fixed on 2026-12-25.
- The look has three settings (Options, "LOOK"). "3D" is the default since 2026-12-22: lit 3D fighters over a photo of the sky (Chris's own cloud pictures from his Jarvis screensavers, in `src/assets/bg/`, drawn at half brightness with slate-grey stone so fighters stand out), and one fighter, WRAITH, drawn in letters (`inLetters` in `src/render3d/flat.ts`). Chris tried everything in letters on 2026-12-21 and found it "too intense": "I just want it for like one character". "All letters" (`src/render3d/ascii.ts`) and the flat look stay as choices.
- Speed: the fighters' numbers are Smash Ultimate's and were checked again on 2026-12-22 when Chris said fighters felt "a tad bit too fast". The cause found was the game loop in `src/main.ts`: it could play more than 60 steps a second when frames came unevenly. It now tracks real time against game time and cannot run fast. Options has "GAME SPEED" (80% to 100%) if he still wants it slower. Do not change speed numbers in character files to slow the game.
- The roster has seven fighters since VESPER joined on 2026-12-25. Before that, on 2026-12-22, GRANITE (Bowser's numbers) and TALOS (R.O.B.'s) came back as the heavy fighters ("add heavys like bowser"). VOLT is still out.
- Menus and the match display follow one style since 2026-12-21 (Chris: "futuristic looking with modern ui", from a design guide he supplied): near-black ground `#0e0e0e`, 1 pixel `#202020` rules, square corners, panels that touch and share edges, Geist at regular weight, small capital labels in Geist Mono, white square buttons with black text for the chosen thing, green `#85ed75` only for small status marks, at most one yellow `#e3ff50` panel per screen. `src/render/ui.ts` is the kit (`panel`, `label`, `rule`, `button`, `dot`, `text`, `hints`, `logo`); use it for every new screen. Both typefaces are built into the game (`src/render/fonts.ts`). No colored bar on the edge of a card or row.
- `node tools/combos.ts blaze 0,40,80` lists the combos that truly connect (the next hit lands before the target can act), played with the "arrows hit" keys.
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
- **Fast response to keys (Chris, 2026-12-25: "it feels like there is lag when i input a move"):** a key press acts on the next step and must show on the next picture. Three things keep it so. An unaimed attack starts at once, and a direction key up to 3 steps later still aims it (`lateAim` in `src/sim/fighter.ts`). A move that acts on its very first step is marked `instant` and waits one step instead. The lifelike body follows the game's pose quickly at the start of anything a key began (`quickness` in `src/rooftop/motion.ts`, `Fighter.ahead`). `node tools/rooftop/response.ts` measures both. The wind-up of each move is still Smash Ultimate's.
- **Drawing speed:** the lifelike maps draw 1080 lines by default (`balanced`), because 1440 (`?quality=high`) held only 33 to 49 pictures a second on this MacBook with another game running. The game lowers its own sharpness when pictures come late and remembers it (`instinct.sharp` in the browser).
- The launcher opens one game only: a second click on the icon shows the window already open, unless that copy is older than the last update.
- **Exit game** is the last row of the start, pause and result menus in both games (`src/game/exit.ts`). It closes the window, and the app's launcher then quits its copy of Chrome. A browser refuses to close a window that has an earlier page to go back to, so move between pages with `location.replace`, never `location.assign`.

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

## Page copy
**No slogan copy: write pages like documentation (Chris, 2026-12-09).** Page and app copy reads like Microsoft Learn: plain, factual, neutral. A heading names the topic ("Email check", "Buyer stages", "Exchange Online limits"). The line under it says what the section covers or what to do ("Select a step to see the tasks of each team."). Never write teaser or slogan copy: no "Six steps. Click through.", no "Will this email get through?", no "Set up the send you have in mind.", no "From buyer list to winning bid." No questions as headings, no punchy fragments, no ad voice. Chris finds it fake and corny.
