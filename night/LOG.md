# Night log

One line for each pass: round, what, number before and after, kept or undone.

| Pass | Round | What | Before | After | Kept |
|---|---|---|---|---|---|
| 0 | - | Starting point | - | FEEL 49 of 160 | - |
| 1 | 1 Study | How Smash fills a hit, a stop and an entrance, written in `docs/smooth.md` | - | done | kept |
| 2 | 2 Hits | Shorter freeze (45% of Smash's) and shorter wind-ups in one file, `src/sim/tempo.ts`; the CPU knows the new times | FEEL 49 | FEEL 118 | kept |
| 3 | 2 Hits | The struck fighter flinches and shakes during the freeze (before: a still pose on the lifelike maps); the KO blow holds 9 and 18 steps, not 22 and 34; a camera shake no longer blurs the picture | FEEL 118 | FEEL 119 | kept |
| 4 | 3 Movement | With keys a tap is one short step (Granite 50 to 8 units), a stop takes 5 or 6 steps and a turn 4 to 7; Granite keeps 68% of his ground speed, for keys, sticks and the CPU | FEEL 119 | FEEL 145 | kept |

## Decided for Chris
- **Wind-ups keep half of what comes after their first 3 steps, smashes about two thirds.** To undo: set both settings in `src/sim/tempo.ts` to 1.
- **Granite is slower for everyone, the CPU too,** so he feels the same whoever plays him. One line in `src/sim/tempo.ts` (`FEET`).
- **A direction key still held after a landing or an attack walks for 7 steps, then runs.** Before, it only walked.
- **In the air, letting go of the direction key slows a fighter down sooner** than in Smash, so he lands where you aim. Sticks are unchanged.

## Did not work
