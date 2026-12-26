# Night report, 2026-12-26

**The new version is installed and every final check passed.** Click the Instinct icon as usual. The game you left open is the old one: it closes and the new one opens when you click the icon. The old game is saved as `out/before-night.html` (double-click to play it).

All eight rounds of the plan are done. The feel score went from **49 of 160 to 160 of 162** for the seven old fighters, and is 280 of 282 with the five new ones.

## What you will notice
- **Hits are quicker.** The freeze on a hit is less than half as long. Most attacks come out sooner: Blaze's smash hits on step 11 (a step is 1/60 of a second).
- **Granite is under control.** One tap carried him 50 units. Now it is 8, less than half his height. He stops in 6 steps and is the slowest runner.
- **Real entrances.** Each fighter has his own, one after the other, with sound, light and the camera on him. Each also has his own win pose.
- **ROB is ROB:** R.O.B.'s move set from Smash Ultimate, in a new toy-robot body.
- **Five new fighters:** NOVA (sword), TWENTY (cyborg soldier), GLYPH (made of letters), POCKET (orange robot) and CIRRUS (cloud head). WRAITH's flame head is closer to your picture.
- **Clearer fights:** both fighters stay in the picture near the stage, dark fighters have a thin light on their edges, a knock-out shoots a beam of light, and landing raises dust you can see.

Pictures of each new body next to your photo, with ROB at the bottom: [out/night/bodies.jpg](../out/night/bodies.jpg). Win and loss poses: [out/night/ends.jpg](../out/night/ends.jpg). They stay on this Mac.

## Decided for you (all easy to undo)
- **Timing:** both speed settings are in `src/sim/tempo.ts`. Setting them to 1 gives Smash's timing back.
- **Damage was adjusted so CPU fights are even.** Hits harder: CIRRUS 24%, HARRIER 14%, WRAITH and POCKET 10%, ROB 8%. Softer: NOVA 20%, KESTREL 16%. CPU fighters now win between 37% (HARRIER) and 61% (KESTREL) of their fights.
- **The five new fighters are only in the lifelike game,** not in the classic one.
- **Names NOVA, TWENTY, GLYPH and POCKET are working names.** TWENTY's armor says UNIT V where your picture says SPEC OPS.
- **ROB's gyro cannot be picked up by the opponent,** as it can in Smash.

The full list is in [LOG.md](LOG.md).

## Failed, or not checked
- **Two marks are missed on purpose:** WRAITH's forward air is still slow (step 14, the mark is 10). HARRIER's special is one step late.
- **Two CPUs are weak at keeping you off the stage:** WRAITH did it in 28 of 60 tries, VESPER in 39 of 60.
- **No person has played it.** I tested with pressed keys, a pretend controller, CPU fights and pictures. I could measure the sounds but not hear them. Your real PS5 controller was not tried.
- **One check failed at first beside a second Chrome.** The cause was the test, not the game. I fixed the test and it passes.
- **My slip:** once I opened two test pages from another session's server (port 4219). That only read pages and changed nothing.

## What is left
No round is left. Your next step: play ten minutes and say which fighter feels wrong. The work is on the branch `night/feel`, not merged and not pushed. The installed game comes from that branch, so installing from `main` before a merge brings the old game back.
