# Night log

One line for each pass: round, what, number before and after, kept or undone.

| Pass | Round | What | Before | After | Kept |
|---|---|---|---|---|---|
| 0 | - | Starting point | - | FEEL 49 of 160 | - |
| 1 | 1 Study | How Smash fills a hit, a stop and an entrance, written in `docs/smooth.md` | - | done | kept |
| 2 | 2 Hits | Shorter freeze (45% of Smash's) and shorter wind-ups in one file, `src/sim/tempo.ts`; the CPU knows the new times | FEEL 49 | FEEL 118 | kept |
| 3 | 2 Hits | The struck fighter flinches and shakes during the freeze (before: a still pose on the lifelike maps); the KO blow holds 9 and 18 steps, not 22 and 34; a camera shake no longer blurs the picture | FEEL 118 | FEEL 119 | kept |
| 4 | 3 Movement | With keys a tap is one short step (Granite 50 to 8 units), a stop takes 5 or 6 steps and a turn 4 to 7; Granite keeps 68% of his ground speed, for keys, sticks and the CPU | FEEL 119 | FEEL 145 | kept |
| 5 | 4 Coming in | Each of the seven fighters acts out an own entrance, one after the other, with sound and light; the camera goes to each and glides back (`src/sim/entrances.ts`); the return platform glides down 34 units | FEEL 145 | FEEL 159 | kept |
| 6 | 5 ROB | TALOS is now ROB: a new toy-robot body in both looks, R.O.B.'s move names, and the rules he lacked: a down throw that buries, a gyro that keeps its charge, spins on the spot and can be picked up, a beam that bends and bounces, a longer spin, fuel that refills in 1.5 seconds. His entrance: the parts fall from the sky and lock together | 114 tests | 120 tests, FEEL 159 | kept |
| 7 | 6 Each fighter | Even fights: KESTREL's hits do 84% and HARRIER's 115% of their damage, ROB's and WRAITH's CPUs attack more (`POWER` in `src/sim/tempo.ts`) | CPU wins 26% to 80% | 37% to 60% | kept |
| 8 | 6 Each fighter | No more jumps between poses when a fighter lands, hits the floor, grabs the edge or a stun ends (found by a fresh helper, measured by `tools/snaps.ts`); the light behind a sword no longer hangs in the air after a landing | worst jump 17.8 units | 13.7, and 178 to 169 jumps over 6 units | kept |
| 9 | 6 Each fighter | On the lifelike maps the drawn body now reaches a blow on the step it counts (before: about 3 steps late on kicks, jabs and head butts). WRAITH's kicks reach their hit area, ROB's Eye Blast and VESPER's Flare have light, GRANITE's fire comes from his mouth. Cards in `night/fighters.md` | 13 faults named by fresh helpers | 11 fixed, 2 left (HARRIER's smashes look alike, KESTREL's flat turn) | kept |
| 10 | 7 NOVA | The sword fighter from the photo: own body, sword with loose threads, KESTREL's moves under new names from a low stance, an entrance on her backpack's jet, map pictures, in the menu. A fresh helper first said NOT YET with five fixes, then MATCH | no fighter | FEEL 184 of 186, CPU wins 59% | kept |
| 11 | 7 TWENTY | The cyborg soldier from the photo: own body, rifle held in both hands, own moves timed after Samus and Mii Gunner, an entrance like a dropped crate, tracers, smoke and empty cases, map pictures, in the menu. A fresh helper said NOT YET with five fixes, then MATCH. Orange embers now follow only BLAZE | no fighter | FEEL 208 of 210, CPU wins 53% | kept |
| 12 | 7 GLYPH | The swordsman made of letters: every letter sits on the robe, stands upright and faces the camera, so nothing flickers; own moves (fast draws, slow to put away) timed after Mythra and Sheik; cuts, sparks and shots in letters; he comes apart and gathers again. A fresh helper said NOT YET with four fixes, then MATCH | no fighter | FEEL 232 of 234, CPU wins 50% | kept |
| 13 | 7 POCKET | The small orange robot from the photo: a body built in code, hands that fly out on hoses, the antenna as a whip, a jet, a face that flashes; moves timed after Kirby and Diddy Kong. A fresh helper said NOT YET with five fixes, then MATCH | no fighter | FEEL 256 of 258, CPU wins 49% | kept |
| 14 | 7 POCKET | Found on the way: ROB and VESPER facing left turned their backs to the camera, because the pictures between two steps rewrote their turn. Fixed in all three machine bodies, menu pictures retaken | back shown | face shown | kept |
| 15 | 7 CIRRUS | The cloud-headed fighter has his own place now: VOLT's finished moves under new names, wind and cloud instead of lightning, an entrance sitting on the air. The cloud has round lumps and trailing wisps, the trousers have rolled cuffs, the shins are hot pink shards. CPU won 19% at first (hits too soft), so he hits 24% harder | no fighter | FEEL 280 of 282, CPU wins 53% | kept |
| 16 | 6 WRAITH | Flame head next to its picture (decision 5): round blue lobes on all sides, orange streaks, no edge between face and fire, the glow stands behind the head. A fresh helper: NOT YET, then MATCH | white patch and pale lobes | match | kept |
| 17 | 8 menus | My tool for map pictures saved the menu itself for VESPER, POCKET and WRAITH (the page reloads when a picture is written). The tool now saves at the end; all 30 pictures looked at | 9 of 30 wrong | 0 wrong | kept |
| 18 | 8 The KO and the end | A KO shows a beam of light from the edge of the screen in the loser's color (before: drawn outside the picture, so nothing). After the last KO the camera goes to the winner. The result screen comes after 2.7 seconds, not 4.3. No round window while fighters still come in | no KO light, tiny winner | done | kept |
| 19 | 8 Win and loss | Each of the ten fighters has an own win pose that keeps moving. The loser stands bent over and tired (before: everyone raised one fist, the loser kept a fight stance) | 1 shared pose | 10 and a loss pose | kept |
| 20 | 8 Drawing speed | Measured in a real window on Neon city with BLAZE against BLAZE: 60 pictures a second held, sharpness lowered by itself to 67 to 82%, while macOS was indexing files. The five new bodies cost no more than BLAZE. The finishing touches of the picture (soft corners, blur, glow) take half the time. Nothing changed | 60 | 60 | looked, left alone |
| 21 | 8 Camera | A fresh helper named the three worst things in filmed fights. First: a fighter low at the edge stood behind the percent boxes or outside the picture. The camera now hurries when someone nears its edge, the boxes turn half clear when someone is behind them, and the background smears half as much | hidden for about 20 steps | both in view in every picture | kept |
| 22 | 8 Hits and light | Second and third: dark fighters got lost on Neon city, and hits looked weaker or cloudier than they are. A thin light on the edge of each fighter there; CIRRUS's cloud on a hit is about half as big and gone sooner; the struck body is in its flinch about 2 steps sooner; POCKET rocks back | flinch full on step 6 | step 4 | kept |
| 23 | 8 Sound | Shots of TWENTY, GLYPH, POCKET and CIRRUS had no sound of their own (a plain beep or a laser). Now a rifle crack, typewriter strokes, a radio chirp, a breath. `tools/sounds.ts` measures loudness and length: every hit gets louder with its damage | 4 borrowed | 4 own | kept |
| 24 | 8 Dust and menu | Dust was so dark it could not be seen. Each map has its own dust color now, and heavy fighters raise more. The map pictures in the menu keep the old picture until the new one is ready | not visible | visible | kept |
| 25 | 8 CPU | Every CPU handles the set situations (shield, punish, return, edge) 18 to 20 times out of 20, except keeping others off the stage: WRAITH 5, VESPER 11. All 12 fighters, 12 games per pair and stage | ROB 36% | 37% (HARRIER) to 61% (KESTREL), ROB 48% | kept |
| 26 | 8 Fresh look | A second fresh helper on four other fights. NOVA was lost in front of the towers: the Rooftop's towers now stand in evening haze, and Neon city is a little dimmer behind the fight. TWENTY's stomp was a stiff standing pose: now he folds over the boot and springs open. Its third point (the small round window for a fighter far off the stage) is Smash's own rule and stays | 3 named | 2 fixed, 1 kept as it is | kept |
| 27 | 6 HARRIER | His three smashes shared one pose (paws over the eyes). Now he points ahead, points at the sky, or lies flat with paws over his head. KESTREL's flat turn, the other fault left from pass 9, looks right since the later changes | 1 pose | 3 poses | kept |
| 28 | The end | On the built game: types, 155 tests, a random match, all 12 checks, smoothness and key response pass. The `training` check failed beside a second Chrome because its own key press was too long; the test now waits for the fight. Old game saved, new game installed in both places, all ten fighters played from the installed file with no error. Report and CLAUDE.md written | FEEL 49 of 160 | 160 of 162 for the same seven, 280 of 282 for twelve | done |

## Decided for Chris
- **The old bronze TALOS body is gone from the classic game too.** ROB looks the same in both. The old file is in git history (`src/render3d/robot-body.ts`).
- **ROB's first color is grey, his second is ivory and dark red.**
- **Opponents cannot pick up ROB's gyro,** as they can in Smash. The game has no items to hold.
- **The scorecard could not see the return to the stage:** its test put a standing fighter below the floor, and the floor put him back. I fixed that test step in `tools/feel.ts`. No pass mark changed.
- **On the lifelike maps fighters come back lower** (54 units up, not 70), so the camera can keep both fighters in the picture.
- **The percent boxes are hidden while the camera is on a fighter coming in.**
- **Wind-ups keep half of what comes after their first 3 steps, smashes about two thirds.** To undo: set both settings in `src/sim/tempo.ts` to 1.
- **Granite is slower for everyone, the CPU too,** so he feels the same whoever plays him. One line in `src/sim/tempo.ts` (`FEET`).
- **A direction key still held after a landing or an attack walks for 7 steps, then runs.** Before, it only walked.
- **In the air, letting go of the direction key slows a fighter down sooner** than in Smash, so he lands where you aim. Sticks are unchanged.
- **KESTREL hits 16% softer, HARRIER 14%, WRAITH 10% and ROB 4% harder** than their Smash models, so CPU fights are even. To undo: `POWER` in `src/sim/tempo.ts`.
- **The new fighters are only in the lifelike game,** not in the classic one, whose menu shows seven. To add them there, move them from `NEW` to `ROSTER` in `src/characters/index.ts`.
- **NOVA's name stays,** and her chest label says NOVA 07 (the photo's own text is not copied).
- **KESTREL's and NOVA's neutral air starts one step earlier** than in Smash, so its low start reaches a foe below.

- **TWENTY says UNIT V where the photo says SPEC OPS.** His weight (124) lies between ROB and GRANITE.
- **NOVA hits 20% softer than KESTREL's Smash model** (was 16%), because she won 65% with TWENTY in the group.

- **GLYPH comes apart into letters for his up and side specials** and has no counter, so he plays unlike NOVA.

- **POCKET hits 10% harder** than his Smash model, so CPU fights are even.

- **CIRRUS hits 24% harder** than Fox's numbers and ROB 8%, so CPU fights are even.
- **CIRRUS's effects are pale cloud with a hint of rose,** no longer strong pink light that covered both fighters.

- **Two marks stay missed on purpose.** WRAITH's forward air hits on step 14 (mark 10): it is his slowest and strongest air attack, 23 in Smash. HARRIER's special acts on step 17 (mark 16), and he is only in the classic game.

## Did not work

## Tools and notes for whoever carries on
- **My dev server** runs on port 4233 (`npx vite --port 4233 --strictPort`). Its process number is in the scratchpad file `vite.pid`. Start it again if it is gone.
- **`tools/film.ts`** films one motion as a sheet of pictures. Read its first lines. `INTRO=1` films the entrances, `HUD=1` shows the percent boxes, `quick&char=..` in the address shows the classic look, `city=neon` or `city=la` another map.
- **`tools/moves-sheet.ts <fighter> <out.jpg>`** puts all 17 attacks on one sheet, with the hit circles.
- **`tools/round-robin.sh 12 [fighters]`** plays every pair of CPUs and prints the share of wins (about 45 seconds).
- **Entrances** are data: `src/sim/entrances.ts`. A new fighter can bring its own with `enter` in its character file.
- **Machine bodies** share `src/render3d/machine.ts` (worn metal, a kit of parts, pictures between steps). `rob-body.ts` is the model to copy for POCKET. `src/rooftop/world.ts` (`Actor`) picks the body for the lifelike maps, `src/render3d/fighter-view.ts` for the classic look.
- **The cloud-headed body** is ready under the id `cirrus` (`src/rooftop/human.ts`, `attack-fx.ts`, `particles.ts`). It needs a fighter with that id, made from `src/characters/volt.ts`.
- **Balance now** (CPU 9 against CPU 9): kestrel 60%, vesper 60, blaze 54, granite 51, wraith 46, ROB 42, harrier 37. The goal is 35 to 65 for each.
- **New human-shaped bodies** (as NOVA): cloth and hard parts in `tools/rooftop/<name>.py` with the helpers in `sewing.py`, built with `python3 tools/rooftop/build_fighter.py assets/models/mh src/assets/rooftop --<name>` (the model names are listed at its top). Materials and things in the hand: `src/rooftop/outfits.ts`. In `src/rooftop/human.ts` add the model to `models`, and its way of moving to `STYLE`, `BUILD` and `HELD`. `node tools/rooftop/look.ts <fighter> <photo> <background>` puts the body next to its photo. Unfinished fighters go in `DRAFTS` in `src/characters/index.ts`, finished ones in `NEW` and in `FIGHTERS` in `src/game/scenes/lifelike.ts`.
- **One command hung for 45 minutes at 12:55 AM** (cause unknown, the Mac did not sleep). Put `timeout 60` before anything that drives Chrome.
