# Instinct handoff (2026-09-30)

Read this first, then the repo's `CLAUDE.md`. `CLAUDE.md` explains the code layout, the tools, and the words this repo uses (frame, hitbox, knockback, hitstun).

## Goal

Chris wants his own Smash Bros. Ultimate on this Mac. It must be fun and engaging, and he plays it against CPU opponents with a keyboard or a PS5 controller. He picked the Ultimate feel and the name Instinct. His rules:

- **Original characters and art.** No Nintendo names or art.
- **Ultimate's real numbers.** Movement, attack timing, damage and launch values come from `docs/smash-reference.md`, which lists its sources.
- **Local only.** The game runs on this MacBook. It is not deployed to the Mac Mini.

## Current progress

The game is complete and playable. All work is committed and pushed (latest commit 5bdc4a7), except three things: this file, `tools/ko-causes.ts`, and the line about that tool in `CLAUDE.md`.

- **Fighters:** BLAZE (Mario's numbers), VOLT (Fox), GRANITE (Bowser), KESTREL (Marth). One file each in `src/characters/`.
- **Stages:** proving, final, skyline, forge.
- **Screens and modes:** title, main menu, fighter select, stage select, battle, pause, results, gauntlet (a run of CPU fights, including 2 against 1), training, options, controls.
- **CPU:** levels 1 to 9, in `src/sim/ai/cpu.ts`.
- **Sound:** music, hit sounds and an announcer, all made in code (`src/audio/`). There are no audio files.
- **Mac app:** `npm run app` builds the game and installs `~/Applications/Instinct.app`. The app opens the game full screen in its own Chrome window, so Google Chrome must stay installed. Saves live in that window's Chrome profile at `~/Library/Application Support/Instinct/chrome`.
- **Backup:** private GitHub repo `cchen0800/instinct`. `origin` points only at GitHub, so a push deploys nothing.

Checks that pass on the latest commit:

- `npx tsc --noEmit` is clean, `npm test` passes 12 of 12, and `node tools/smoke.ts` is OK.
- Scenario scores at CPU level 9, 20 tries each (`node tools/ai-scenarios.ts 9 20 '' <fighter>`). Use these as the baseline to spot a regression:

| Situation | BLAZE | VOLT | GRANITE | KESTREL |
|---|---|---|---|---|
| Block a close forward smash | 19 | 15 | 19 | 17 |
| Punish a missed forward smash | 18 | 18 | 13 | 18 |
| All four recovery tests and the ledge test | 20 | 20 | 20 | 20 |
| Hit a falling opponent again (juggle) | 20 | 20 | 19 | 20 |
| Hit an opponent who is coming back to the stage | 16 | 20 | 16 | 19 |
| Catch yourself when slammed into the floor (tech) | 18 | 18 | 18 | 18 |

- CPU against CPU, both at level 9, 3 games for every pair of fighters on every stage (36 games per fighter): KESTREL won 34, BLAZE 15, GRANITE 15, VOLT 8. No fighter fell off the stage with nobody's help, and no game ran out of time.

## WRAITH replaces VOLT (2026-10-01, not committed yet)

WRAITH is a new fighter with Snake's Ultimate numbers (`src/characters/wraith.ts`, sources in `docs/smash-reference.md` sections 2 and 3.6). He takes VOLT's roster slot. `volt.ts` stays on disk, like `granite.ts`.

- **His specials:** a grenade he can hold and cook (it blows up in his hand at 150 frames), a missile he steers with up and down while he stands still, a rotor pack that lifts him about 92 units without leaving him helpless, and a charge he sticks on the floor or on a foe and sets off with a second press.
- **New engine pieces, small and shared:** `m.explode()` makes a round blast that can also hit its owner; projectiles can have a `tick` (fuses, steering) and `noHit` (bombs that only hurt when they go off); moves can have `cpuSteer` (how the CPU drives a missile or a held grenade); an `AiProfile` can have a `tactic` (the CPU sets off the charge when the foe stands on it). New projectile looks `bomb` and `shell`, a `blast` event drawn as an explosion, and a `boom` sound.
- **Checks on this version:** recovery tests and the ledge test 20 of 20; round robin at 12 games: KESTREL 127, BLAZE 70, WRAITH 67, TALOS 24, no timeouts, no WRAITH self-KOs.
- **Guesses, marked (approx) in the file:** the missile's speed and fuel, the rotor pack's flight path, and the throw speeds of the grenade. The sources give none.

## HARRIER replaces TALOS (2026-10-01, not committed yet)

HARRIER is a hound with a bird on its head. It uses Duck Hunt's Ultimate numbers (`src/characters/harrier.ts`, sources in `docs/smash-reference.md` sections 2 and 3.7). It takes TALOS's roster slot. `talos.ts` stays on disk. The 3D body is `src/render3d/harrier-body.ts`. There is no gun anywhere: the shots come from off screen and show only as flashes.

- **Its specials:** the hound kicks a gourd, and each special press shoots it along (it blows up on a foe or after the 8th shot). A clay disc that a second press shoots, and a slow disc bursts into shards. The bird carries the hound up about 77 units and across about 98, then the duo falls helpless. A ghost archer appears in front and fires one arrow after a delay (five kinds, picked by the match's seeded Rng).
- **Shared changes:** the CPU no longer starts an air projectile with no jump left unless it lands over the stage (`cpu.ts`, the projectile part of `search`). This stopped a WRAITH grenade self-KO. The updraft has its own `cpuSteer` that holds the duo outside the stage edge, so it never climbs into the underside.
- **Checks on this version:** recovery tests and the ledge test 20 of 20; round robin at 12 games: KESTREL 126, WRAITH 70, BLAZE 65, HARRIER 27, no timeouts, no HARRIER self-KOs.
- **Still open:** one KESTREL self-KO (forge, against WRAITH, game 4). She falls too deep after a back air and her up special hits the underside. It happened before HARRIER existed. HARRIER deals as much damage as BLAZE but gets fewer KOs, like Duck Hunt.
- **Guesses, marked (approx) in the file:** gourd and disc speeds and lifetimes, the updraft's flight path, the archer's arrow speed and place. The header lists every simplification.

## Keyboard layouts, Training Arena, no music (2026-10-05, not committed yet)

Chris asked for Smash-like controls on W, A, S, D plus the arrow keys only, and a place to practice.

- **Two layouts with a switch** (his choice, so he can feel both): "Four buttons" and "Arrows aim". The layout lives in `src/game/keys.ts` and in the saved settings. He has not picked a winner yet. Ask him which one he kept before you remove the other.
- **Keyboard help in `src/game/input.ts`:** an attack, special or smash press with no direction held waits 2 frames, so a direction key that lands just after still aims the move. A key tapped faster than one frame still counts once.
- **Engine rules for the keyboard (`src/sim/fighter.ts`):** W also jumps, so up and attack together give an up tilt, and up and special on the same frame give the up special. An input can carry `aim` (the side an arrow points to); the fighter turns to that side first. CPUs and controllers never send these, and the round robin totals did not change (KESTREL 126, WRAITH 70, BLAZE 65, HARRIER 27).
- **Limits of "Arrows aim":** a smash needs the direction key and the arrow within 5 frames. There is no up tilt from the ground, and a forward tilt needs Shift (walk).
- **Training Arena:** see `CLAUDE.md`. The settings (`TRAIN` in `battle-scene.ts`) last until the game closes. A partner that does not fight returns to its set damage 2 seconds after the last hit.
- **Music is gone:** `music.ts`, `tracks.ts`, `score.ts` and `instruments.ts` were deleted. They are in git history before this change.
- **Checks on this version:** `npm test` passes 22 of 22 (10 new tests for the keyboard rules), and both layouts were played in the browser with real key presses.

## What worked

- **Characters as data.** A fighter is body sizes, speeds, and a list of moves with frame timings and hit circles. One builder agent can make a whole fighter alone in one file.
- **Testing with no screen.** The game logic runs in Node, so these tools test it fast:
  - `tools/cpu-test.ts` plays CPU against CPU and prints wins, KOs and the moves each CPU chose.
  - `tools/ai-scenarios.ts` sets up one situation many times. The 4th argument picks the CPU's fighter.
  - `tools/ko-causes.ts` (new) prints how every KO happened: percent, move, side, and frames since the last hit. With `TRACE=1` it also prints the last states before each failed return to the stage. This tool found all the recovery bugs listed below.
  - `tools/strip.ts` draws every frame of a move, so you can check an animation by eye.
- **The full round robin in parallel.** Run this with bash, not zsh (zsh counts arrays from 1). It finishes all 72 games in a few minutes. Each output file has one line that starts with `{"wins"` and holds the totals as JSON.

```bash
C=(blaze volt talos kestrel)
for s in proving final skyline forge; do
  for ((i = 0; i < 4; i++)); do for ((j = i + 1; j < 4; j++)); do
    node tools/cpu-test.ts 9 9 3 "$s" "${C[$i]}" "${C[$j]}" > "out/rr-$s-${C[$i]}-${C[$j]}.txt" 2>&1 &
  done; done
  wait
done
```

- **Fixing the engine, not the character.** KESTREL's builder worked around an engine bug inside her move script. Fixing the engine rule instead fixed it for every fighter.
- **GitHub on the personal account without switching.** The active `gh` account on this Mac is the work account (scchen080). Prefix one command with `GH_TOKEN="$(gh auth token -u cchen0800)"` to run it as the personal account. `git push` works without this, because both tokens are in the macOS keychain.
- **A quick start link.** Add `?quick&char=kestrel&foe=volt&stage=final&level=9` to the game's URL to start a fight at once.

## What didn't work (do not repeat)

- **Recovery tests with BLAZE only.** `ai-scenarios` used to put every CPU on BLAZE. All recovery tests passed, while CPU VOLT and KESTREL fell to their deaths in real games. Test each fighter, and run `ko-causes` on real matches.
- **The CPU's old recovery rules.** Commit 5bdc4a7 fixed three bugs:
  - The CPU used any side special to cover distance. VOLT's side special leaves him unable to act until he lands, and KESTREL's barely moves her. Now the CPU uses a side special like VOLT's only when it reaches the ledge, and KESTREL has `sideBRecovery: false`.
  - While a move ran off the stage, the recovery code held the stick flat toward the stage. So VOLT's rocket always fired flat, under the ledge. Now the move's own aiming code (`duringMove` in `cpu.ts`) steers.
  - The "too fast to tech" limit counted the fighter's own falling speed. Fast fallers like VOLT could almost never tech. The reference says only the launch speed counts, and the code now does that.
- **Charge and counter power left out.** `applyHit` in `src/sim/match.ts` ignored charge and counter power for shield damage and launch power. This is fixed.
- **The browser pane as a live view.** When the pane is not focused, the game loop runs in slow motion, and screenshots can show old frames. Step the game by hand in the page: call `window.app.tick()` many times, then `window.app.draw()`, then take the screenshot.
- **Loops with no limit in the browser's JavaScript tool.** They return "Internal error". Always cap the loop count.
- **`rm` with a wildcard.** A safety check blocks it. Write test output into a new folder with a timestamp in its name instead.
- **One shell variable holding two words.** The shell is zsh, so `$p` holding "volt kestrel" stays one argument. Use `for a b in volt kestrel talos blaze; do ...; done` for pairs.
- **Making every CPU smarter to close KESTREL's lead (tried 2026-09-30, reverted).** Chris chose this over weakening her. Three changes, measured with `tools/round-robin.sh 12` (288 games, 144 per fighter; KESTREL won 128 before):
  - Fear of attacks that leave the CPU open inside the opponent's reach, plus waiting just outside a longer reach. KESTREL 129, BLAZE fell from 55 to 41 wins, and the "punish a missed forward smash" score dropped from 18 to 12.
  - Dodging or hitting back while coming back to the stage, and mixing high and low aim when the ledge is guarded. GRANITE's failed returns fell from 39 to 25, but KESTREL rose to 135, because she uses the same brain.
  - Lesson: any change to the shared CPU also makes KESTREL better, so her lead stays near 90%. The diff is saved at `out/smarter-cpu-experiment-2026-09-30.patch`.
  - Key finding: VOLT and GRANITE lose most stocks to hits that land while they are off the stage (VOLT 51 of 71 deaths, GRANITE 52 of 67). `ko-causes` now marks these "(hit while off the stage)".
- **Realistic 3D models (2026-10-01, removed).** Quaternius human models in armor, with shiny metal and a 24 degree camera. Chris said it looked "a little too 3D" and chose simple-shape fighters in flat colors. The old code (looks.ts, models.ts, retarget.ts, the .glb files, tools/pack-models.sh) is in git history before this change. A first try at the simple shapes had big round eyes, white gloves and a large head; it read as a cartoon kid, which Chris dislikes, so the bodies use slit eyes, a smaller head and darker gloves.
- **Narrow camera and far scenery.** A narrower camera makes far things fill more of the screen. Push far scenery back in depth only (`SPREAD` in backdrop.ts). Scaling sideways too pushes it off screen, and scaling its size makes it huge.
- **The preview tool's config.** `preview_start` reads `~/.claude/launch.json`, not the repo's `.claude/launch.json`. The `instinct` dev server entry (port 5199) lives there.

## Next steps

1. **Ask Chris about balance.** KESTREL wins 34 of 36 CPU games. Her moves and body stats match Marth's exactly. Do not change her numbers unless Chris chooses even fights over exact Ultimate numbers. If he wants balance, these are better levers than her data:
   - Teach the other CPUs to respect sword reach. They approach with risky dash-into-up-smash moves and walk into her forward smash and down tilt.
   - Look at VOLT's way back to the stage. His rocket charges for 42 frames, so KESTREL hits him out of it at the ledge. `ko-causes` lists these KOs as "falling", because the KO comes long after the hit.
2. **Commit the three uncommitted files** with the personal identity. End the commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, then push.
3. **Fix small known problems if there is time.** None of them breaks the game.
   - KESTREL's neutral special (Shatterpoint) breaks a full shield after about 5 frames of charge. Ultimate needs about 12. It uses `shieldMult: 3.6` (`src/characters/kestrel.ts:544`) as an approximation.
   - The counter math (`src/sim/match.ts:361`) divides by a fixed 10. KESTREL's `mult: 1.5` makes her counter deal 1.2 times the blocked hit. A second fighter with a counter needs this to use its own counter hit's damage.
   - A held opponent sits at KESTREL's sword hand (`holdVictim`, `src/sim/fighter.ts:1458`). It looks odd but does not change play.
   - `tools/strip.ts` cuts off long blades at the cell edge and skips move scripts. So KESTREL's back air shows a jump at frame 12 that the game does not have.
   - On a few KESTREL frames her arm nearly covers her face: up tilt 9 to 13, up air 8 to 10, up special 15 to 18, forward smash 10, back air 7. On turn-around frames she squeezes side-on and the blade crosses her head: back air 3, down smash 14 to 17, get-up attack 19 to 21, back throw 9 and 28.
4. **After any change,** run the checks in "Current progress", then `npm run app` so the installed game updates.

## Chris's rules for this work

- Plain words, active voice, no em dashes anywhere. Reply in one short paragraph.
- File decisions and findings into `~/context/` and memory without asking, then say what you saved in one line. This project's entries: the Instinct row in `~/context/INDEX.md`, the hobbies line in `~/context/personal.md`, and the memory file `instinct-fighting-game.md`.
- Use the personal git identity (cchen0800) only. Never the work identity.
