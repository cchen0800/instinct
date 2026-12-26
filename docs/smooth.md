# What makes Smash feel smooth, and what we do about it

Notes for the night of 2026-12-26. Numbers with a link come from that page. "Not stated" means the page gives no number, so ours is our own choice.

## The freeze on a hit
- **How long.** Ultimate freezes both fighters for `floor(damage x 0.65 + 6)` steps, at most 30 ([SmashWiki, Hitlag](https://www.ssbwiki.com/Hitlag)). A 15% hit is 15 steps, a quarter of a second. Electric hits last 1.5 times as long, and hits on a shield 0.67 times.
- **Why it feels heavy in Smash and late here.** In Smash the freeze is never a still picture. Sakurai's column ([part one, translated](https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/)) describes what fills it:
  - The struck fighter is put in the first frame of the flinch, blended in over four steps.
  - The struck fighter shakes: side to side on the ground, up and down in the air. The shake starts large and shrinks.
  - The attacker shakes only slightly and keeps creeping forward at a tiny speed.
  - Only the picture shakes. The places where a hit can land stay still.
  - Shots freeze the fighters less than blows do.
- **What we do.** Keep 45% of the freeze (`src/sim/tempo.ts`), because Chris finds Smash's own too long. Fill it with the flinch and the shake (`src/render/shake.ts`). Before tonight the struck fighter kept its old pose for the whole freeze and did not shake at all on the lifelike maps.
- **Sound and sparks.** Neither page says when they start. SmashWiki says sparks go on moving during the freeze. Ours start on the step the hit lands.

## Launch
- Hitstun is 0.4 steps for each point of knockback, less one. Big launches play up to 6 times as fast at first and slow down ([SmashWiki, Hitstun](https://www.ssbwiki.com/Hitstun)). The fight already does this (`balloonTicks`), so a launch starts fast and hangs at the end.

## Starting, stopping and turning
- Ultimate has high traction on every fighter ([SmashWiki, Traction](https://www.ssbwiki.com/Traction)): Fox 0.115, Marth 0.114. A dash is a fixed burst of 10 to 15 steps before the run begins ([SmashWiki, Dash](https://www.ssbwiki.com/Dash)).
- On a stick a short push is a walk, so a player can move a little. **A key has no short push.** Every tap of D gave a full dash of 35 to 50 units. That is why Granite "moves too much".
- **What we do.** With keys a tap is a short step that stops when the key comes up, and a hold runs. Sticks keep the dash.

## Pressing early
- Ultimate remembers a button for 9 steps before a move ends, and longer while it is held ([SmashWiki, Buffer](https://www.ssbwiki.com/Buffer)). The fight has the same 9 steps.

## Landing
- A light landing takes 2 steps, a heavy one up to 6 ([SmashWiki, Lag](https://www.ssbwiki.com/Lag)). The fight uses the same idea. The body's own dip and dust carry the weight, not lost control.

## From one motion to the next
- Never cut. Each motion starts from the pose that is on screen and arrives in 1 to 8 steps: quick for anything a key began, slow for coming to rest. The lifelike bodies add weight on top (`src/rooftop/motion.ts`).

## Coming in
- Each Smash fighter has an own entrance, one after the other, lowest player first: Mario leaves a pipe, Star Fox jumps out of a ship ([SmashWiki, On-screen appearance](https://www.ssbwiki.com/On-screen_appearance)). The page gives no lengths, so ours (45 to 100 steps) is our choice. Each must end in exactly the standing pose.
- After a lost life the fighter comes back on a platform over the middle, cannot be hit, and may wait 5 seconds. Moving ends it. Safety then lasts 120 steps, less the time waited, and at least 60 ([SmashWiki, Revival platform](https://www.ssbwiki.com/Revival_platform)). How fast the platform comes down is not stated.

## Not read
- Sakurai's video "Eight Hit Stop Techniques" (youtube.com/watch?v=tycbMSjDDLg) could not be played here. The page that lists the eight points refused to open. The column above covers the same ground.
