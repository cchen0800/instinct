# Night loop: make Instinct feel like Smash

Written 2026-12-26 with Chris asleep in mind: this file is the whole brief. Read it again at the start of every round, and after any context summary. `night/LOG.md` says what is already done.

## What Chris asked for (his words, 2026-12-26)
"hits have too much of a delay also, i want to upgrade the way players come in, its not as smooth as smash, can we design an overnight loop to upgrade every aspect of the game, also granite is wayy too sensitive in controls, he moves too much, inspect and eval each character in the loop as well. look at my downloads for the photos of new characters to develop as well, make ROB just straight up rob with the exact same move set as ROB, study smash and see how its so smooth and how we get it to work like that"

Added 2026-12-26, 12:07 AM, with three pictures: "include these two as fighters and i want the ASCII as well, make both the sword guy and a robot cyberpunk guy"

The night before he also said moves should "come out all smoothly and faster".

## What was measured before the first round
- `node tools/feel.ts --check`: **49 of 160** pass marks. The marks and limits are in that file.
- A 3-step tap of D carries Granite 50 units (he is 20 tall) and Blaze 35. Both fighters slide for 25 to 31 steps.
- No fighter moves at all in the entrance (one still pose) or on the return platform.
- Every hit freezes both fighters 8 to 21 steps. That is Smash's real formula, and Chris finds it too long.
- Key presses already act on the next step and show on the next picture (`tools/rooftop/response.ts`). Do not make that worse.

## Decisions already made. Do not reopen them.
1. **Shorter than Smash is allowed.** Chris wants less delay than Smash's own numbers. Keep Smash's numbers in the character files, and shorten them in ONE new file, `src/sim/tempo.ts`, with one setting for the freeze on a hit and one for wind-ups. Setting both to 1 must give Smash's timing back. Order stays: jab, then tilt, then smash; heavy fighters slower than light ones; stronger moves slower than weaker ones. Take the same steps off the recovery, so combos do not get worse. The drawn move must speed up with the hit.
2. **TALOS becomes ROB.** The name on screen is ROB. The move set is R.O.B.'s in Smash Ultimate, move for move, checked against `docs/smash-reference.md` section 3.5 and SmashWiki. The inside name stays `talos`, so saved choices still work. On the lifelike maps he gets a robot body built here in Blender or Three.js. Never download or copy a model, texture or sound from a Nintendo game.
3. **The cloud-headed body (Cirrus) moves to its own fighter,** CIRRUS, with the finished moves in `src/characters/volt.ts` (Fox's numbers), renamed and dressed for him.
4. **New fighter from the photo:** `references/39fa8c416e46547d57e2c2bb1fdd4886.jpg`, a small round orange robot with a dark glass face, two bead eyes, a backpack, an antenna and red boots. Working name POCKET. Match the photo as closely as possible. He is short, sturdy and quick on his feet, with his own moves that use the antenna, the backpack jet, the hose and the glass face.
5. **The flame head** (`references/2bf0b0feecc5c890ea47f90c7c7c775d.jpg`) is already in the game as WRAITH's body. Compare them side by side and close the biggest differences. Do not make a second one.
6. **Three more new fighters, one for each picture Chris sent at 12:07 AM.** Match each picture as closely as possible. The names are working names.
   - **NOVA, the sword fighter** (`references/nova-sword.jpg`): a clear bubble helmet with a headset over a pale face and dark hair, a slate-blue wrap jacket with very wide sleeves, black straps, a chest pack with an orange label, a backpack, black gloves, wide white trousers with big rounded knee armor, white and orange boots, and a long thin sword with loose red threads. Use KESTREL's finished sword moves (`src/characters/kestrel.ts`, Marth's numbers) under new names. The blade's tip hits hardest. KESTREL stays as she is in the classic game.
   - **TWENTY, the cyborg soldier** (`references/twenty-cyborg.jpg`): a huge matte black armored body, a cracked bone-white face plate with a red triangle, hoses at the neck, a red camera light beside the head, round bolts, "20" in white on the shoulder and thigh, a red triangle on the chest, a rifle at his side. Heavy, close to Granite's weight, and a shooter: short rifle bursts, a rifle-butt smash, a grenade and a shoulder charge. His own moves. Take timing from a heavy shooter in Smash, with sources. He must not feel like WRAITH or HARRIER.
   - **GLYPH, the ASCII swordsman** (`references/glyph-ascii.webp`, also as `.png`): a wide round straw hat that hides the face, a long robe with wide sleeves, a thin cane sword. **His whole body is drawn in letters** (N, Z, #, S, s, =, +, ;), bright on the lit side and thin on the dark side, on the lifelike maps too. Start from `src/render3d/ascii.ts` and `inLetters` in `src/render3d/flat.ts`. Only he is in letters: the map and the other fighter stay lifelike. The letters must stay steady as he moves, with no flicker, and his outline must read clearly in front of every map. Slow walk, very fast draw cuts, his own moves, clearly different from NOVA. In the classic "3D" look WRAITH is the one fighter in letters now. Leave that alone.
7. `references/` is private and ignored by git. Never upload the photos, use them as textures, or name this project in a web request.

## The rounds, in this order
Each is one or more passes of the loop below. Commit after each pass that ends better than it began.

1. **Study.** Read how Smash does it and write what applies here in `docs/smooth.md`, with links: Sakurai's "hit stop" video (8 techniques) and his column (sourcegaming.info, 2015-11-11), SmashWiki on Hitlag, On-screen appearance, Revival platform, Initial dash, Turnaround, Buffer. Cover the freeze and shake on a hit, launch speed, camera, blending between motions, entrances, and landing.
2. **Hits.** Less freeze, quicker wind-ups, and a stronger feel from what is left: the victim shakes, the attacker barely does, the launch starts fast, sound and spark land on the exact step. Also shorten the whole-game freeze on a KO blow (`src/game/battle.ts`: 22 and 34 steps).
3. **Movement, Granite first.** A tap is a short step, a hold is a run. Fighters stop and turn quickly. Granite covers less ground than anyone and feels heavy, never slippery. Controller sticks keep Smash's dash.
4. **Coming in.** Each fighter gets an own entrance of 45 to 100 steps that ends exactly in the standing pose, with sound and light, played one after the other during the countdown. The return after a lost life glides down and is steady under the feet. The camera helps both. No pop, no still pose. Both looks (lifelike and classic).
5. **ROB.** Decision 2, then his entrance.
6. **Each fighter in turn:** Blaze, Vesper, Wraith, ROB, Granite, Harrier, Kestrel. Use the fighter checklist below.
7. **The new fighters, one at a time, in this order: NOVA, TWENTY, GLYPH, POCKET, CIRRUS.** For each: the body first, compared with its picture from the same side, then moves only once a fresh helper calls the body a match, then the fighter checklist. Finish one before starting the next. A half-finished fighter stays out of the menus.
8. **Everything else:** camera, landing and run dust, sound of each kind of hit, the KO, the result screen, menus, map pictures for every new body (`tools/rooftop/menu-pics.ts`), the CPU with the new timing, and drawing speed on Neon city.

This is more than one night of work. Good beats many: do not rush a fighter to reach the next one. What is left goes into the report, and the same `/goal` pasted again on another night goes on from `night/LOG.md`.

## One pass of the loop
1. Pick the worst thing left in the current round. Write it in `night/LOG.md` as one line, with its number now.
2. Change that one thing.
3. Run `bash night/check.sh`. Look at the pictures too: `tools/strip.ts` for a move, `tools/rooftop/shots.ts` or a short set of frames for a motion. Numbers alone never prove that something looks right.
4. Better, and nothing else worse: commit. Worse or no change after two tries: undo it, write down why, take the next thing.
5. Every fourth pass, a fresh helper that has not seen the work looks at the pictures and the numbers and names the three worst things. Those come next.

## Fighter checklist
For each fighter, write a short card in `night/fighters.md` with pictures in `out/night/`:
- Moves like its weight: tap, run, stop, turn, short hop, full hop, fall.
- All 17 attacks: the wind-up is readable, the hit lands where the limb is drawn, the recovery flows back to standing with no snap.
- The three specials that matter most work in a fight against a level 5 CPU.
- Entrance, return, win and loss poses.
- Feels different from the others. Say how in one line.
- CPU against CPU (`tools/round-robin.sh 12`, extended to every fighter in the menus): wins between 35% and 65%.

## Rules
- Work only in `/Users/cchen/instinct-night`, on the branch `night/feel`. Commit often, own files by name. No push, no merge, no pull request.
- Read `CLAUDE.md`. It holds, except where a decision above says otherwise. Update it at the end.
- The fight stays deterministic: only the match's seeded `Rng`.
- When a changed rule makes an old test wrong, change the test and say so in the log. Never loosen a test or a pass mark to make a number go up.
- Never change a limit in `tools/feel.ts`. Add new fighters to it.
- At most 2 Chromes at once, 1 when measuring speed. Stop only what you started, by process number. Do not touch other apps, other sessions' servers (ports 4219 and 5219) or `/Users/cchen/instinct-rooftop` and `/Users/cchen/instinct-characters`. Use port 4233.
- Free or self-made art and sound only, noted in `docs/rooftop-assets.md`. No accounts, no purchases, nothing sent anywhere.
- Need a choice? Take the one that is easiest to undo, write it in the log under "Decided for Chris", and go on.
- Allowance: check it every round (`get_usage`). Above 85% of the 5-hour limit, wait for the reset. Stop at 60% of the weekly limit.

## The end (all rounds done, 6:30 AM, or the weekly limit)
1. Run everything once: unit tests, type check, `tools/smoke.ts`, all 12 checks of `tools/rooftop/check.ts`, `smooth.ts` and `response.ts`.
2. Only if all pass: copy the installed game to `out/before-night.html`, run `npm run app`, and open nothing. If anything fails, do not install, and say so first in the report.
3. Write `night/REPORT.md`: the FEEL number before and after, what changed in plain words, what was decided for Chris, what failed or was not checked, a picture of each new body next to its photo, and which rounds are left. One page. Then stop.
