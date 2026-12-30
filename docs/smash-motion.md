# How Smash Ultimate moves, picture by picture

Timed on 2026-12-29 because Chris found our fighters "a little choppy and not as smooth as Smash". The source is one tournament set, stepped one picture at a time in the browser at 1080p and 60 pictures a second: [Hurt (Snake) against NoTag (Mario), LMBM 2025](https://www.youtube.com/watch?v=wuNMqRINYDQ). Nothing was downloaded and no art was copied. The numbers below are counts read off the pictures, so each can be one picture off.

The picture `docs/rooftop/motion-before-after.jpg` shows one game step per frame: the dash before and now, then a short hop before and now.

## The rule behind it

A new pose arrives within 1 to 3 pictures. Then it is held, almost still, while the body travels. Then the next pose snaps in. Our bodies did the opposite: they drifted from pose to pose at one even speed and were rarely in a clear pose at all. That read as choppy, although the game drew a steady 60 pictures a second.

## What the footage shows, and what we do now

| Moment | Smash Ultimate | Ours before | Ours now | Seen at (seconds into the video) |
|---|---|---|---|---|
| Dash from standing | full lunge by picture 2, one long stride held about 10 | legs start after 5 to 6 pictures, trunk upright | full lunge by picture 2 to 3, held to the end of the dash | 100.3 (Mario), 101.4 (Snake) |
| Dash the other way | 3 pictures planted, facing the camera, feet wide; 2 to turn; then the lunge | slid backward at full speed while turning over 8 | the same 3, 2 and lunge. The fight rule changed too: no travel for 3 steps, and the dash is 2 longer | 101.2, 100.6, 136.2 |
| Before a jump | 3 pictures in a deep crouch | 2 pictures, hardly bent | 3 pictures, deep. The fight rule had been one step short | 98.2, 136.5 |
| Leaving the ground | straight stretch, arm up, 3 to 5 pictures, then a tuck | drifted into one sitting pose for the whole jump | the stretch, the tuck, and a separate pose for the fall | 98.2 |
| Landing | deep crouch on the first picture, held, up again in 2 | a slow small dip | deep on picture 1 to 2, held 4, up over 7 | 99.75 |
| Hit, both frozen | the struck fighter folds at once and shakes side to side; the attacker holds the blow | the struck fighter kept standing in guard | folds on picture 1 to 2 and shakes, fading out | 82.2, 133.5 |
| Hard launch | body nearly flat within 1 to 2 pictures, limbs trailing | floated away upright | flat within 2 to 3 pictures, then the tumble | 133.7 |
| Camera after a launch | hurries to keep the fighter in view | lost the fighter for over 25 pictures | back in view after about 18 | 133.7 |

## How far the body gets on each picture after a key press

Share of the way to the final pose, averaged over ten actions with BLAZE (`node tools/rooftop/response.ts`):

| Picture | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| Before | 14% | 31% | 49% | 66% |
| Now | 52% | 89% | 100% | 98% |

## Choices that are ours, not measured

- The poses themselves are original, set by eye for a person's build. Snake was the model for the dash, as Mario's legs are too short to copy.
- The share of speed left during the planted steps (30% each step) is a guess. The footage shows only a short skid.
- The landing gets up more slowly than Smash's (7 pictures against 2). A person of this build looked jerky at 2.
- Run cycles, smash attacks and grabs were not timed against footage. The set has few clean ones.

## Check it again

`node tools/rooftop/film.ts <folder> dash,turn,jump,hop,hit` presses the real keys and lays one picture per game step in a strip.
