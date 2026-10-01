# Smash reference sheet: Ultimate (main) and Melee (only where it differs)

Built 2026-09-30 to tune an original platform fighter. Numbers only. No Nintendo assets are needed.
Melee and Ultimate appear to share one unit scale (Fox gravity is 0.23 in both). Treat that as (approx).

## 0. How to read this sheet

| Term | Plain meaning |
|---|---|
| u, u/f, u/f^2 | game distance unit; units per frame; units per frame per frame. 60 frames = 1 second. |
| KB | knockback: one number for how hard a hit pushes. Launch speed = 0.03 x KB. |
| BKB | base knockback: the push you get even at 0%. |
| KBG | knockback growth: how fast the push rises as the target's percent rises. |
| FKB | fixed (set) knockback: a push that ignores percent and damage. It still depends on weight unless marked "wi". |
| wi | weight-independent: the formula treats the target as weight 100. |
| Hitlag | both fighters freeze for a few frames when a hit lands. |
| Hitstun | frames the target cannot act after a launch. |
| Tumble | the helpless spinning state. It starts when KB is above 80. |
| FAF | first actionable frame: the first frame you can act again. In this sheet FAF = UFD "total frames" + 1. |
| Start / Active | first frame the hitbox exists / frames the hitbox exists (inclusive). |
| LL | landing lag: frames of lag when you land during an aerial. |
| DI, SDI, LSI | steer the launch / shift your position during hitlag / change launch speed with the stick. |
| sweet, tip, clean / sour, late | strong hitbox / weak hitbox of the same move. |
| Angle * | 361, the "Sakurai angle". Its real direction depends on KB and on ground or air (section 1.5). |
| Angle A | 367, autolink: pulls the target toward the attacker (Fox fair). |

Angles are in degrees. 0 = straight ahead of the attacker, 90 = up, 180 = back toward the attacker, 270 = down.
"(approx)" = I could not confirm it from a source I read. "?" = missing.

Source tags: [SW] SmashWiki, [UFD] ultimateframedata.com, [KH] kuroganehammer.com, [CALC] rubendal SSBU-Calculator
(datamined fighter files and decompiled formulas, last commit 2026-09-06), [DD] dragdown.wiki, [LM] libmelee (Magus420 data),
[SCR] the game's own move scripts, dumped and posted on GitHub (used for Duck Hunt's projectiles).
Full links are at the end.

Data quality notes:
- Timing (start, active, FAF, landing lag) comes from UFD. Damage, angle, BKB, KBG come from [CALC] for Mario, Fox, Marth and from [KH] (patch 3.0.0 era) for Bowser.
- UFD, KH and CALC can differ by 1 to 3 frames of FAF on a few moves (example: Fox nair FAF is 39 in UFD, 40 in CALC, 42 in KH). I used UFD. Where I saw a split I wrote it in Notes.
- Damage values are base damage. In 1v1 Ultimate every damage dealt is multiplied by 1.2 (see 1.1).

---

## 1. Core mechanics (formulas and constants)

### 1.1 Knockback (how hard a hit pushes)

Ultimate and Melee use the same shape:

```
KB = ( ( ( (p/10 + p*d/20) * 1.4 * 200/(w+100) ) + 18 ) * (kbg/100) + bkb ) * r
```

| Symbol | Ultimate | Melee |
|---|---|---|
| p | target percent after the hit's own damage is added: percent before + (damage x stale multiplier). [CALC] adds the hit's own damage before the 1v1 x1.2, so the x1.2 only raises the percent that later hits see (SW does not say) (approx). | floor(percent before + damage of that hit), staling included |
| d | base_damage x (1 - 0.3 x (1 - s)), s = stale multiplier (see 1.8). Only 30% of staling or freshness reaches KB. The 1v1 x1.2 is NOT in d. | base damage with no staling (projectiles do use stale damage) |
| w | target weight (100 if the hit is weight-independent) | same |
| r | product of: rage, crouch cancel x0.85 (approx, [CALC]), launch rate (default 1, range 0.5 to 2), size changes. No smash-charge interrupt bonus. | crouch cancel x0.666667, smash-charge interrupt x1.2, launch rate, no rage |

Rage (Ultimate only, attacker's percent):
```
rage = 1 + 0.1 * (clamp(attacker_percent, 35, 150) - 35) / 115      (1.00 at 35% or less, 1.10 at 150% or more)
```
Rage does not apply to set KB. It is off in single-player modes. Training Mode applies it only when the Stale Moves option is on.

Set (fixed) KB, weight-dependent (same as the main formula with p = 10 and d = FKB):
```
KB = ( ( (1 + FKB/2) * 1.4 * 200/(w+100) + 18 ) * (kbg/100) + bkb ) * r
```
With "wi", use w = 100. In Ultimate, rage, crouch cancel and launch rate do not change set KB [SW].

Test vectors (no staling):
- Fox usmash (16%, bkb 30, kbg 97) on Mario (w 98) at 80%, so p = 96: KB 166.0, launch speed 4.98, hitstun 65 before the speed-up in 1.2 and 44 after it.
- Marth fsmash tip (18%, bkb 80, kbg 80) on Mario: KB 114.8 at 0%, KB 227.9 at 100%.
- Fox dair loop hit (FKB 20, kbg 100, bkb 0) on w 98: KB 33.6. Mario SJP hit 1 (FKB 150, wi): KB 124.4.

### 1.2 Launch, tumble, hitstun

| Item | Value |
|---|---|
| Launch speed at start | 0.03 x KB (u/f), along the launch angle |
| Launch speed decay | 0.051 u/f every frame, along the same vector, until 0. Melee uses the same 0.03 and 0.051. |
| Tumble threshold | KB above 80 (31 or more frames of hitstun, so the first free frame is 32 or later). At 80 or less the target only flinches: no DI, no LSI, no tech. Same threshold in Melee. |
| Hitstun, Ultimate | floor(0.4 x KB) - 1 frames. Minimum 4 for any flinching hit. Wind boxes give 0. Some moves add or remove frames (Fox dtilt +3, jabs +2 to +14). |
| Hitstun, Melee | 0.4 x KB. No "-1". No hitstun cancel, no balloon effect. |
| Gravity boost (tumble only) | vertical launch speed += 5 x (gravity - 0.075). Fox (0.23) gets +0.78 u/f, Bowser +0.25, Falcon +0.23, Mario +0.06, Marth 0, Jigglypuff -0.11. Not applied to 70 to 110 deg launches or weight-independent hits. Downward launches get slightly slower. [SW, CALC] |
| Vertical launches 70 to 110 deg in tumble (Ultimate) | gravity becomes the fighter's "gravity during vertical launch" (section 2) and max fall speed becomes 1.8. Weight-independent hits do not use this. [SW] |
| Grounded target, launch angle 0 (Ultimate) | launch speed x0.8 [CALC]. If the angle is 0 or 180 and KB is 120 or more, the angle becomes 32 and the x0.8 is dropped [CALC]. |

"Balloon" speed-up (Ultimate only, not for set KB). Big hits play out faster, so hitstun grows slowly above KB 80.
```
FAF   = floor(0.4 * KB)                              # = hitstun + 1
m0    = 1 + 5 * clamp((FAF - 30) / 50, 0, 1)         # 1x to 6x, same as 1 + (FAF-30)/10
f = FAF ; frames = 0
while f > 0:
    m = m0 * max((f - 0.3*FAF) / (0.7*FAF), 0)       # falls from m0 toward 0
    f -= max(m, 1) ; frames += 1                     # each real frame uses up max(1, m) ticks of the old timeline
effective_hitstun = frames - 1
```
The launch angle does not change m. I checked this against the calculator's decompiled code. Results:

| KB | 60 | 80 | 90 | 100 | 110 | 120 | 130 | 145 | 160 | 180 | 200 | 250 | 300 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Old hitstun floor(0.4 KB)-1 | 23 | 31 | 35 | 39 | 43 | 47 | 51 | 57 | 63 | 71 | 79 | 99 | 119 |
| Effective hitstun with balloon | 23 | 31 | 33 | 35 | 36 | 38 | 39 | 41 | 43 | 46 | 49 | 61 | 74 |
| Launch speed at start (0.03 KB) | 1.8 | 2.4 | 2.7 | 3.0 | 3.3 | 3.6 | 3.9 | 4.35 | 4.8 | 5.4 | 6.0 | 7.5 | 9.0 |

Above KB 200 the speed-up stops growing. Hitstun then rises about 0.25 frame per KB.

Hitstun cancel (Ultimate): you can leave tumble early if your current launch speed is low enough.
- Air dodge: after 40 frames of hitstun (first usable frame 41), and launch speed below 2.5.
- Aerial attack: after 45 frames of hitstun (first usable frame 46), and launch speed below 2.0.
- [SW] says "after 40 and 45 frames"; [CALC] gives first usable frames 41 and 46 (1 frame apart). Electric hits add 1. Melee has no hitstun cancel.

KO lines (Ultimate):
- Side and bottom blast zones: crossing the line KOs you in any state.
- Top blast zone: you die only if your upward launch speed is 2.4 u/f or more when you cross it. You also die if you are hit while already above the line and the hit's hitstun is under 32 frames, or if you get 30 u above the line at any speed. Otherwise you pass through the top line alive (Luigi ladder). [CALC]
- Meteor line: a lower line sits 25 u under the camera's bottom edge (Battlefield -105, Final Destination -85, Smashville -75, Pokemon Stadium 2 -75, Town and City -105). If your downward speed (launch plus fall speed) is 3 u/f or more when you cross it, you die before the real bottom blast zone. [SW, CALC]

### 1.3 Hitlag (the freeze on hit)

| | Ultimate | Melee |
|---|---|---|
| Formula | floor( floor( floor( (d x 0.65 + 6) x h x e x s ) x p ) x c ) | floor( floor( floor(d/3 + 3) x e ) x c ) |
| d | damage with staling. Excludes the 1v1 x1.2 and shield damage. | same idea |
| h | per-hitbox hitlag multiplier, default 1. Marth tippers 1.25 to 1.7, his non-tip hits 0.7. | none |
| e | 1.5 for electric hits, for attacker and victim | 1.5 for electric, victim only |
| s | 0.67 when the victim is shielding | none |
| p | player count. p = 1 - ((H - 10) / 20) x (1 - pc), where H is the hitlag so far and pc is: 2P 1.0, 3P 0.925, 4P 0.862, 5P 0.8116, 6P 0.77464, 7P 0.752464, 8P 0.75. Only when H is above 10. 2P matches skip it. [SW] | none |
| c | 0.67 crouch cancel, attacker and victim | 0.666667 crouch cancel, victim only |
| Who freezes | attacker and victim get the same count. Projectile hits freeze only the victim. | attacker and victim; e and c change the victim only |
| Maximum | 30 frames (36 vs a stone-form Kirby) | 20 frames |

Examples (damage -> frames): 5% -> 9 vs 4; 10% -> 12 vs 6; 15% -> 15 vs 8; 20% -> 19 vs 9; 30% -> 25 vs 13 (Ultimate vs Melee).
A hit with 0 damage gives no hitlag. A hit with 0 knockback gives the target none. Perfect shield (parry) adds 14 frames for the attacker and 11 for the defender on direct hits (see 1.7).

### 1.4 Steering a launch: DI, LSI, SDI

| | Ultimate | Melee |
|---|---|---|
| DI max angle | 0.17 rad = 9.74 deg. angle change = 0.17 rad x (the part of the stick tilt that points sideways to the launch direction, 0 to 1). Each stick axis counts as 0 below 24 and as full at 120 (of 127) [CALC]. No DI if the launch is within 9.7 deg of horizontal. Only on tumble hits. Read on the last hitlag frame. | about 18 deg [SW]. Same read timing. |
| LSI (change launch speed) | stick up max x1.095, stick down max x0.92, linear. Off for launch angles 65-115 and 245-295. Tumble hits only. | none |
| SDI (shift during hitlag) | 2 u per input. Next input counts only 4 frames after the last. +15% distance for every 5 hits in a row. Needs 2+ hitlag frames. | 6 u per input |
| ASDI (small shift after hitlag) | only on electric, paralyze, crumple, autoshift hits and 0-hitlag projectiles; not on vertical launches (70-110) | 3 u, any move |
| Shield SDI | 2/3 of an SDI input, sideways only, no 4-frame limit | 0.66 of SDI |

### 1.5 Sakurai angle (361)

| | Grounded target | Aerial target |
|---|---|---|
| Ultimate | 0 deg if KB < 60. Then min((KB-60)/28 x 38 + 1, 38) up to 38 deg at KB 88 or more. | 38 deg |
| Melee | 0 deg if KB < 32. 44 deg from KB 32.1 (sharp step). | 45 deg |

Ultimate also turns a launch angle of 0 into 32 deg when KB is 120 or more [SW]. [CALC] applies this to 180 as well.

### 1.6 Meteor, spike, bounce

- Meteor/spike angles: 230 to 310 deg (the calculator's test). [CALC]
- Grounded target hit downward: it bounces off the floor at once if KB is in tumble range (above 80). Bounce speed loss in Ultimate: 5% [SW] (Melee, Smash 4: 20%; Brawl: 15%). [DD] says a bounce loses 20%. [CALC] uses x0.8 for a grounded meteor bounce. Sources conflict: use a factor of 0.8 to 0.95 (approx).
- If KB is 80 or less, there is no vertical launch. The target gets hitstun only, and weak spikes can lock (repeat-hit jab lock). [SW, CALC]
- Hitstun is not reduced by the bounce on a grounded meteor, so these hits are good combo starters. Other surface bounces cut remaining hitstun to 0.8x. [SW]
- Ultimate: grounded meteors cannot be teched. For other bounces, the [CALC] path code uses x0.95 off a wall or ceiling and x0.9 off a floor (approx).

### 1.7 Shield

| | Ultimate | Melee (full-density shield) |
|---|---|---|
| Max HP | 50 (x1.19 damage taken, so effective HP 42.0) | 60 (x0.7 damage taken, effective 85.7) |
| Drain while held, per frame | 0.15 (9 per second) | 0.28 (16.8 per second) |
| Regrow while not shielding, per frame | 0.08 (4.8 per second) | 0.07 (4.2 per second) |
| Shield size at HP h | full-size radius x ((h/50) x 0.85 + 0.15) | x ((HP x 0.5/60) x 0.85 + 0.15) |
| Hold time before release is allowed | 3 frames | 8 frames |
| Shield drop lag | 11 frames, all fighters | 15 frames |
| Shieldstun (frames you are stuck after a block) | floor(0.8 x d x t x m x p + 2). t = 0.725 smash attacks, 0.33 aerials (not grab aerials or landing hits), else 1. m = per-hit multiplier (default 1; rapid jabs and dash attacks use more). p = 0.29 for projectiles, only when t and m are both 1. d includes staling and the x0.85 short-hop factor. Cap 60. | floor((d x 0.45 + 2) x 200/201) on a full-density shield (light shields in the formula under the table) |
| Defender pushback | (shieldstun + 1) x 0.09, max 1.3 (x0.15 on a parry). Decays by traction. | (d x 0.09 + 0.4) x 0.6, max 2 |
| Attacker pushback | d x 0.04 + 0.025 (attacker traction x1.1 while pushed) | d x 0.07 + 0.02 |
| Perfect shield | Release the shield during the first 5 frames of the 11-frame drop (hold at least 3 frames first, so earliest is frame 4). No shield damage. Defender acts 3 frames sooner than after a normal block and may cancel drop lag with any action. Attacker +14 hitlag, defender +11. | "Power shield": press shield within 4 frames of the hit (2 frames for projectiles). No shield damage. Cancels the 15-frame drop with any attack. Same shieldstun. |
| Shield break launch | upward by the fighter's shield-break height (section 2: Mario 44.1 u, Fox 58.0, Bowser 39.61, Marth 38.0, Falcon 45.3, Jigglypuff 936.84 = self KO) | similar; Jigglypuff 300 KB equivalent |
| Shield break stun | 400 - percent frames (percent at the break). Mash: -3 per stick input, -5.4 per button input. Shield returns at 75% HP. | (400 - percent) + 90 frames. Shield returns at 50% HP. |
| Time to break a full shield by holding | 5.56 s (about 333 frames) | 3.58 s |
| Time to regrow from near zero | 10.39 s | 14.22 s |
| Grab out of shield | the grab box comes out 10 frames after shieldstun ends (standard grab startup + 4; Bowser 12) [UFD, SW] | ? |

Melee shieldstun, any shield density: floor(((d x (a + 0.3)) x 1.5 + 2) x 200/201). The value a is 0 for a fully pressed shield and grows as the shield gets lighter.

### 1.8 Stale-move negation (repeating a move makes it weaker)

The game keeps a queue of your last 9 hits. Damage multiplier = 1 - (sum of the weights of the queue slots that hold this move).
A move that is not in the queue gets x1.05 in Ultimate (no bonus in Melee).

| Slot (1 = newest) | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | Total |
|---|---|---|---|---|---|---|---|---|---|---|
| Ultimate | 0.09 | 0.08545 | 0.07635 | 0.0679 | 0.05945 | 0.05035 | 0.04255 | 0.03345 | 0.025 | 0.5305 |
| Melee | 0.09 | 0.08 | 0.07 | 0.06 | 0.05 | 0.04 | 0.03 | 0.02 | 0.01 | 0.45 |

- Ultimate: a fully stale move deals 0.4695x damage. Hitting a shield also stales the move, with the slot weight x0.85.
- Ultimate: KB sees only 30% of the staling (see 1.1). Melee: KB ignores staling for non-projectile hits.
- Only hits that connect enter the queue. Same move, any charge or angle, counts as one move.

### 1.9 Jump, landing

| Item | Ultimate | Melee |
|---|---|---|
| Jumpsquat | 3 frames for everyone (Kazuya 7, Giga Bowser 15) | Fox 3, Falcon 4, Marth 4, Mario 4, Jigglypuff 5, Bowser 8 |
| Short hop | release the jump button during the jumpsquat. Heights and air times in section 2. | same idea |
| Full hop speed-up | the first 4 frames of a full hop cover 0.55 x the full hop height (section 2 "first 4 frames"). A soft hop (jump within 4 frames of leaving a ledge) turns this off. | none |
| Short-hop aerial penalty | damage dealt x0.85. The KB formula still uses the unreduced base damage. | none |
| Normal landing lag | soft landing 2 frames; hard landing 4 frames (Bowser 6) [KH numbers; the game parameter is 1 lower]. Hard landing happens after falling at max fall speed for 4 frames (Bowser 7). | about 4 frames |
| Aerial landing lag | per move (section 3) | halved by L-cancel (press shield up to 7 frames before landing) |
| Air dodge landing lag | 10 frames (neutral), up to 19 (directional; UFD lists 11-19, SW says 19) | ? (Melee air dodge ends in helpless fall) |

### 1.10 Dodges

Ultimate, fresh (not stale). Intangible frames are inclusive. Totals come from UFD (FAF = total + 1).

| Fighter | Spot dodge: intangible / attack-cancel frame / FAF | Roll forward: intangible / FAF | Roll back: intangible / FAF | Neutral air dodge: intangible / total | Directional air dodge: intangible / total (side, up, down) |
|---|---|---|---|---|---|
| Mario | 3-17 / 21 / 26 | 4-15 / 30 | 5-16 / 35 | 3-29 / 52 | 3-21 / 87, 116, 71 |
| Fox | 3-14 / 19 / 24 | 4-12 / 27 | 4-14 / 33 | 2-26 / 38 | 2-19 / 64, 75, 54 |
| Bowser | 3-18 / 24 / 29 | 4-16 / 33 | 5-17 / 38 | 4-32 / 46 | 4-22 / 75, 95, 63 |
| Marth | 3-17 / 21 / 26 | 4-15 / 30 | 5-16 / 35 | 3-29 / 52 | 3-21 / 85, 116, 69 |
| Jigglypuff | 3-17 / 22 / 27 | 4-15 / 31 | 5-16 / 36 | 4-32 / 63 | 4-22 / 106, 158, 85 |
| Captain Falcon | 3-17 / 22 / 27 | 4-15 / 31 | 5-16 / 36 | 3-30 / 42 | 3-21 / 72, 94, 62 |

- Fully stale (Mario values): spot dodge 6-17, forward roll 8-14, back roll 9-14, neutral air dodge 6-27, directional air dodge 6-20. Rule: intangibility starts 3 frames later (4 for rolls) and ends about the same time.
- Directional air dodge move: a small slingshot the opposite way first, then 4.2 u/f for 20 u total (stale: 2.8 u/f, 13.33 u), ending at 1.3 u/f. Same for every fighter. [CALC] Neutral air dodge keeps your momentum and adds none.
- One air dodge per airtime. It resets when you land, get hit, or grab the ledge. You cannot do a neutral one after a directional one, or the reverse.
- Dodge staling: the penalty P rises 0.06 per spot dodge or forward roll (max 0.30, so 5 uses) and 0.1 per back roll (max 0.5). Time before you can act = D x (1 + P), plus 1 frame for a stale spot dodge. P resets after about 1 second with no dodge. Fully stale: spot dodge and air dodge intangibility starts 3 frames later, rolls 4 frames later. Air dodges gain no extra lag. [SW]
- Directional air dodge may grab the ledge only after its first 24 frames.
- Melee: air dodge intangible frames 4-29 (Mario, Fox, Falcon, Marth), 3-29 for Bowser, animation 48 to 49 frames, then you are helpless. Spot dodge: Mario and Fox 2-15 (22 total), Marth 2-18 (27), Jigglypuff 2-15 (27), Falcon 3-20 (32), Bowser 4-24 (42). Roll: intangible 4-19 with 31 total for Mario, Fox, Falcon; Marth 4-19 forward and 4-23 back, 35 total; Jigglypuff 34; Bowser 39.

### 1.11 Ledge

| Item | Ultimate | Melee |
|---|---|---|
| Grab box | at the upper front of the body. Range behind you is 40% shorter than in front. Per-fighter box size: ? | cannot grab a ledge you face away from (some exceptions) |
| Cannot grab | holding down, attacking, air dodging, 45 frames after being hit, about 1 second after letting go [DD], after 6 grabs without landing or hitstun | no such limit |
| Grab animation | 19 frames. Options start on frame 20. Regrab slowdown on the animation speed: grab 3 x0.9375, grab 4 x0.875, grab 5 x0.8125, grab 6 x0.75. | 7 frames (Link 3) |
| Intangibility on grab (first grab) | (60 x airtime/300) + (44 - 44 x percent/120) frames, plus the 19 animation frames. Airtime in frames, cap 300. Percent cap 120. Range 23 to 123. Example: low percent and low airtime = 63. Regrab without landing or hitstun: none. Dropping off ends it at once. | 30 frames plus the animation. Kept after you drop (ledge stall). |
| Getup options (fresh) | neutral getup: 30 to 34 frames total, 1 vulnerable frame. Roll: 45 total. Attack: 55 total (Mario ledge attack 9%, 45 deg, BKB 90, KBG 20, active 24-26, intangible 1-26). Jump: 12 to 14 total, intangible except the last 2 frames. All give intangibility from frame 1. Exact intangible counts per fighter: ? [DD, CALC] | similar; intangibility carries over |
| After regrabs | getup intangibility x0.8 after 1 regrab, x0.5 after 2, none from the 3rd | none |
| Max grabs | 6, reset by landing or hitstun | unlimited |
| Hang time | 6.5 seconds (390 frames), any percent. Then you fall into tumble. | 11 s under 100%, 8 s at 100% or more |
| Ledge trump | grabbing an occupied ledge knocks the occupant off; they cannot act for a moment. To avoid it, buffer attack, jump or roll on grab. Getup and drop cannot be buffered. | ledge hogging works |
| 2-frame | grabbing from below leaves you hittable for the first 2 frames | n/a |

### 1.12 Grab

| Item | Ultimate | Melee |
|---|---|---|
| Startup and FAF | section 3 per fighter. Typical: standing grab frame 6 start, FAF 35. Dash grab frame 9, FAF 43. Pivot grab frame 10, FAF 37. | similar |
| Hold time | floor(90 + 1.7 x victim percent at grab time) frames | floor(76 + 1.6 x percent - 15 x rank_gap) |
| Mashing | stick: -8 frames per input. Button: -14.4 per input. Hold time never drops below 19 frames. | -6 per input |
| After release | grab immunity for 60 frames | none |
| Pummel | 1.0 to 1.6% each. Total 15 to 21 frames, including 10 to 14 hitlag frames. | similar |
| Throw intangibility | the grabber is fully intangible from the start of a throw until the victim is launched [DD] | similar |
| Priority | grabs beat shields. A hitbox beats a grab (grabber takes the hit). Grab vs grab clanks. | the grab beats the hitbox |

### 1.13 Tech and knockdown

| Item | Ultimate | Melee |
|---|---|---|
| Tech window | press shield up to 11 frames before touching the surface. You may hold shield longer and still tech on the ground. Hitlag buffering works. | 20 frames |
| Lockout after a tech press | 40 frames | 40 frames |
| Cannot tech if | launch speed at contact is 6 u/f or more on a wall or ceiling [SW], or above 3 u/f on a floor [CALC]. Grounded meteors cannot be teched. | none |
| Tech in place / roll | frame counts: ? | intangible 1-20; 26 frames total in place; 40 total for a roll (approx, from a Smashboards snippet) |
| Missed tech | knockdown, then getup in place, roll, or attack. Frame counts: ? Known: getup attack FAF 46 for Mario and Marth (7%, 48 deg, BKB 80, KBG 48); trip getup attack FAF 50; ledge attack FAF 56. | 6 frames vulnerable at the end of a tech animation (2 for Pikachu and Pichu) |
| Wall and ceiling tech | allowed. Wall tech jump works for every fighter. | allowed |

### 1.14 Respawn

- The revival platform appears above the stage. You stay intangible on it for up to 5 seconds (300 frames) and it ends when you act. [SW]
- After you leave the platform you stay invincible for 120 frames. In Ultimate this shrinks in proportion to the time you waited, with a minimum of 60 frames. [SW]
- Respawn point, Ultimate: Battlefield, Pokemon Stadium 2, Smashville (x 0, y 70); Town and City (0, 65); Final Destination y 50. [CALC]

### 1.15 Other numbers

- Smash attack charge: damage x (1 + frames/150), up to 60 frames (x1.4). You can then hold 120 more frames. [CALC, DD]
- 1v1 mode (2 players, Ultimate): damage dealt x1.2. It raises percent but does not enter "d" in the KB formula. [CALC]
- Crouch cancel: Ultimate KB x0.85 (approx) and hitlag x0.67 for both fighters. Melee KB x0.666667.

### 1.16 Quick Melee-vs-Ultimate differences (the rest are in the tables above)

| Mechanic | Ultimate | Melee |
|---|---|---|
| Hitstun | floor(0.4 KB) - 1, balloon speed-up, hitstun cancel at frame 40/45 | 0.4 KB, none of those |
| Bounce | speed x0.95 [SW] or x0.8 [DD] (approx) | speed x0.8 off walls and ceilings; floors cut only the vertical part |
| Rage | yes, up to x1.1 | no |
| Staling | 9 slots, sum 0.5305, fresh bonus x1.05, KB sees 30% | 9 slots, sum 0.45, no bonus, KB ignores it |
| Hitstun on landing (not tumble) | hitstun carries into the landing | if launch speed is above 0.5 the landing animation (about 4 frames) replaces hitstun |
| Air dodge | one per airtime; neutral or directional | one per airtime because you become helpless |
| Aerial landing lag | no L-cancel | L-cancel halves it |
| Meteor cancel | none | yes |

---

## 2. Character attributes (Ultimate, exact values from the fighter files [CALC], checked against [SW] and [UFD])

Units: u/f for speeds, u/f^2 for accelerations, u for heights.

| Attribute | Mario | Fox | Bowser | Marth | Jigglypuff | Captain Falcon | R.O.B. | Snake | Duck Hunt |
|---|---|---|---|---|---|---|---|---|---|
| Weight | 98 | 77 | 135 | 90 | 68 | 104 | 106 | 106 | 86 |
| Walk speed | 1.155 | 1.523 | 0.901 | 1.575 | 0.735 | 0.987 | 1.178 | 0.882 | 1.213 |
| Initial dash speed | 1.936 | 2.09 | 2.255 | 2.255 | 1.65 | 1.98 | 2.002 | 1.76 | 1.76 |
| Run speed | 1.76 | 2.402 | 1.971 | 1.964 | 1.271 | 2.552 | 1.725 | 1.595 | 1.793 |
| Run accel base + additional | 0.044 + 0.10978 | 0.044 + 0.12221 | 0.044 + 0.07128 | 0.044 + 0.0902 | 0.044 + 0.09119 | 0.11 + 0.066 | 0.044 + 0.12408 | 0.044 + 0.12694 | 0.044 + 0.10978 |
| Initial dash length (frames) / pivot dash | 10 / 12 | 10 / 12 | 13 / 15 | 10 / 12 | 13 / 15 | 15 / 17 | ? | ? | 10 / 12 [SW] |
| Traction (ground friction) | 0.102 | 0.115 | 0.104 | 0.114 | 0.087 | 0.105 | 0.105 | 0.116 | 0.09 |
| Air speed (max sideways) | 1.208 | 1.11 | 1.155 | 1.071 | 1.332 | 1.218 | 1.134 | 0.987 | 1.155 |
| Air accel base / additional (sum) | 0.01 / 0.07 (0.08) | 0.01 / 0.08 (0.09) | 0.01 / 0.04 (0.05) | 0.01 / 0.07 (0.08) | 0.05 / 0.08 (0.13) | 0.01 / 0.065 (0.075) | 0.04 / 0.045 (0.085) | 0.01 / 0.02 (0.03) | 0.01 / 0.07 (0.08) |
| Air friction | 0.015 | 0.015 | 0.0075 | 0.00375 | 0.0375 | 0.0075 | 0.015 | 0.005 | 0.015 |
| Gravity | 0.087 | 0.23 | 0.125 | 0.075 | 0.053 | 0.12 | 0.09 | 0.08 | 0.076 |
| Fall speed | 1.5 | 2.1 | 1.77 | 1.58 | 0.98 | 1.865 | 1.6 | 1.73 | 1.65 |
| Fast fall speed | 2.4 | 3.36 | 2.832 | 2.528 | 1.568 | 2.984 | 2.56 | 2.768 | 2.64 |
| Gravity during vertical launch (max fall 1.8 for all) | 0.074928 | 0.067872 | 0.08736 | 0.07224 | 0.064848 | 0.076944 | 0.077616 | 0.077616 | 0.070896 |
| Jumpsquat (frames) | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 |
| Full hop height | 36.33 | 35.0 | 33.0 | 33.66 | 19.79 | 37.31 | 38.0 | 21.62 | 34.0 |
| Full hop: height covered in first 4 frames | 19.98 | 19.25 | 18.15 | 18.51 | 10.88 | 20.52 | ? | ? | 18.7 |
| Short hop height | 17.54 | 16.4 | 15.7 | 16.26 | 11.26 | 17.98 | 18.38 | 13.69 | 16.48 |
| Midair jump height | 36.33 | 37.0 | 32.61 | 33.66 | 19.79 ([SW] says 24.87, conflict) | 37.31 | 38.0 | 34.07 | 33.8 |
| Midair jumps | 1 | 1 | 1 | 1 | 5 | 1 | 1 | 1 | 1 |
| Air time SH / FH / SH-fast-fall / FH-fast-fall (frames) [UFD] | 40 / 56 / 28 / 39 | 24 / 36 / 17 / 27 | 31 / 45 / 22 / 31 | 41 / 55 / 28 / 38 | 41 / 51 / 29 / 35 | 34 / 48 / 24 / 34 | 40 / 56 / 28 / 38 | 37 / 42 / 23 / 28 | 46 / 56 / 31 / 38 |
| Soft / hard landing lag (frames) | 2 / 4 | 2 / 4 | 2 / 6 | 2 / 4 | 2 / 4 | 2 / 4 | 2 / 4 | 2 / 4 | 2 / 4 |
| Aerial landing lag N / F / B / U / D | 6 / 17 / 6 / 6 / 15 | 7 / 18 / 9 / 13 / 17 | 15 / 14 / 24 / 17 / 34 | 7 / 10 / 10 / 8 / 14 | 9 / 9 / 8 / 9 / 12 | 7 / 18 / 10 / 10 / 12 | 7 / 9 / 13 / 13 / 13 | 16 / 19 / 19 / 15 / 20 | 10 / 9 / 14 / 11 / 15 |
| Wall jump / crawl | yes / no | yes / no | no / yes | no / no | no / no | yes / no | no / no | no / yes | yes / yes |
| Wall jump height, first jump (u) [SW] | 31.563 | 25.35 | n/a | n/a | n/a | 41.6 | n/a | n/a | 30.072 |
| Crawl speed forward / back (u/f) [SW] | n/a | n/a | 0.7 / 0.5 | n/a | n/a | n/a | n/a | ? | 0.7 / 0.5 (the default) |
| Body size multiplier | 1.0 | 1.08 | 0.82 | 0.95 | 1.0 | 1.03 | 1.0 | 0.97 | 1.0 |
| Shield radius at full HP (u) | 9.7 | 9.2 | 18.5 | 11.9 | 9.6 | 11.1 | 13.4 | 12.3 | 9.7 |
| Shield break launch height (u) | 44.1 | 58.0 | 39.61 | 38.0 | 936.84 | 45.3 | 41.0 | 39.0 | 40.0 |

Melee, same six fighters (for comparison; from the SmashWiki ranking tables):

| Attribute | Mario | Fox | Bowser | Marth | Jigglypuff | Captain Falcon |
|---|---|---|---|---|---|---|
| Weight | 100 | 75 | 117 | 87 | 60 | 104 |
| Walk speed | 1.1 | 1.6 | 0.65 | 1.6 | 0.7 | 0.85 |
| Initial dash / run speed | 1.5 / 1.5 | 1.9 / 2.2 | 1.0 / 1.5 | 1.5 / 1.8 | 1.4 / 1.1 | 2.0 / 2.3 |
| Initial dash length (frames) | 10 | 11 | 13 | 15 | 13 | 15 |
| Traction | 0.06 | 0.08 | 0.06 | 0.06 | 0.09 | 0.08 |
| Air speed | 0.86 | 0.83 | 0.8 | 0.9 | 1.35 | 1.12 |
| Air accel base + additional | 0.02 + 0.025 | 0.02 + 0.06 | 0.02 + 0.03 | 0.02 + 0.03 | 0.19 + 0.09 | 0.02 + 0.04 |
| Gravity | 0.095 | 0.23 | 0.13 | 0.085 | 0.064 | 0.13 |
| Fall speed | 1.7 | 2.8 | 1.9 | 2.2 | 1.3 | 2.9 |
| Jumpsquat (frames) | 4 | 3 | 8 | 4 | 5 | 4 |

---

## 3. Frame data (Ultimate)

Columns: Start = first hitbox frame. Active = hitbox frames. FAF = first actionable frame. LL = landing lag. AC = auto-cancel (landing during these frames gives only normal landing lag).
For multi-hitbox moves the order is clean/sweet first, then late/sour (or body first, then tip for Marth). Notes list the exceptions.

### 3.1 Mario

Ground

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Jab 1 | 2 | 2-3 | 20 | 2.2 | * (180 inner) | 20 (15 inner) | 30 (20 inner) | hitlag x1.8; jab 2 from frame 5 |
| Jab 2 | 2 | 2-3 | 22 | 1.7 | * | 20 (15 inner) | 30 (15 inner) | hitlag x1.2; jab 3 from frame 6 |
| Jab 3 | 3 | 3-4 | 34 | 4.0 | * | 60 | 80 | hitlag x2 |
| Ftilt | 5 | 5-7 | 26 | 7.0 | * | 55 | 70 | angled up and down are identical |
| Utilt | 5 | 5-11 | 30 | 5.5 | 96 | 28 | 130 | |
| Dtilt | 5 | 5-7 | 28 | 7.0 clean / 5.0 sour | 80 | 35 | 80 | |
| Dash attack | 6 | 6-9 clean, 10-25 late | 38 | 8.0 / 6.0 | 50 / 48 | 100 / 100 | 43 / 30 | hitlag x1.25 |
| Fsmash | 15 | 15-17 | 48 | 17.8 sweet / 14.7 sour | * | 25 | 99-101 sweet / 105 sour | UFD shows 17.7 / 14.6; charge hold starts frame 5 |
| Usmash | 9 | 9-12 | 40 | 14.0 | 83 | 32 | 94 | head intangible 9-12; charge hold frame 6 |
| Dsmash | 5 / 14 | 5-6 / 14 | 44 | 10.0 front / 12.0 back | 32 / 30 | 30 / 30 | 100 / 100 | charge hold frame 2 |

Aerials

| Move | Start | Active | FAF | LL | AC | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Nair | 3 | 3-5 early, 6-27 late | 46 | 6 | 1-2, 39+ | 8.0 / 5.0 | * | 20 / 13 | 100 / 90 | |
| Fair | 16 | 16 / 17-20 / 21 | 60 | 17 | 1-2, 43+ | 12.0 / 14.0 / 10.0 | * / 280 / * | 30 / 32 / 20 | 80 / 78 / 80 | middle hit is the meteor spike |
| Bair | 6 | 6-7 clean, 8-10 late | 34 | 6 | 1-5, 19+ | 10.5 / 7.0 | * | 12 / 7 | 106 / 90 | |
| Uair | 4 | 4-7 | 31 | 6 | 17+ | 7.0 | 75 | 10 | 135 | |
| Dair | 5, 7, 9, 11, 13 loops; 23 final | 2 frames per loop hit; 23 | 38 | 15 | 1-4, 33+ | 1.4 x5 / 5.5 | 94 / 75 | 50 or 25 (wi) / 80 | 15 / 100 | UFD shows 1.3; landing hit frames 1-2: 2.0%, FKB 60, angle * |

Grabs and throws

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Standing grab | 6 | 6-7 | 35 | | | | | |
| Dash grab | 9 | 9-10 | 43 | | | | | |
| Pivot grab | 10 | 10-11 | 37 | | | | | |
| Pummel | 1 | | 20 | 1.3 | * | FKB 30 | 100 | hitlag x2.1 (14 frames); total includes hitlag |
| Fthrow | release 13 | | 28 | 8.0 | 45 | 60 | 65 | |
| Bthrow | release 44 | | 60 | 11.0 | 45 | 70 | 66 | back hit frames 13-39: 8.0%, 50, 100/70 |
| Uthrow | release 18 | | 40 | 7.0 | 90 | 70 | 72 | |
| Dthrow | release 18 | | 40 | 5.0 | 68 | 40 | 90 | |

Specials

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Fireball (neutral B) | 17 | 17-21; fireball lives to frame 88 | 50 | 5.0 early / 4.0 late (after frame 30) | * | 35 -> 28 -> 22 | 20 -> 15 -> 10 | hitlag x0.6; shield damage -2.5 |
| Cape (side B) | 12 | 12-14 | 36 | 7.0 | 110 | FKB 80 | 100 | reflects frames 9-20; turns the target around |
| Super Jump Punch (up B) | 3 | hit 1: 3-6; loop: 7-16; final: 17-18 | landing lag 30 | 5.0 / 0.6 each / 3.0 | 60-100 / 60 or 92 / 60 | FKB 150-160 (wi) / FKB 110-180 (wi) / 50 | 100 / 100 / 145 | intangible 3-6; loop rehit every 2 frames |
| F.L.U.D.D. (down B) | 21 when charged (2 from the charge state; 19 to enter it) | 21+ | 49 cancelled / 68 full | 0 | 55 | FKB 70 | 100 | pushes only; full charge takes 100 frames |

### 3.2 Fox

Ground

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Jab 1 | 2 | 2 | 18 | 1.8 | * (180 inner) | 20 (15 inner) | 35 / 33 / 20 | hitlag x1.8; jab 2 from frame 5 |
| Jab 2 | 2 | 2 | 21 | 1.0 | * (180 inner) | 20 | 35 / 33 / 20 | rapid jab from frame 6 |
| Rapid jab | 5, 7, 9... | 1 frame each | n/a | 0.6 | * | 7 | 20 | hitlag x0.5 |
| Rapid jab finisher | 3 | 3-4 | 39 | 2.0 | * | 55 | 130 | hitlag x3; CALC FAF 38 |
| Ftilt | 6 | 6-8 | 24 | 6.0 (7.0 angled) | * | 40 | 80 | |
| Utilt | 3 | 3-5 early, 6-7 late | 28 | 6-8 early / 5-6 late | 110 (84 air-only) | 20 | 125 / 110 | |
| Dtilt | 7 | 7-8 | 28 | 8.0 / 7.0 | 77 / 75 / 72 | 70 | 50 | +3 hitstun frames |
| Dash attack | 4 | 4-7 clean, 8-15 late | 32 | 6.0 / 4.0 | 70 | 55 / 40 | 90 | hitlag x1.15 |
| Fsmash | 13 | 13-14 clean, 15-16 late | 46 | 14.0 / 11.0 | * | 28 / 30 | 100 | charge hold frame 4 |
| Usmash | 8 | 8-9 clean, 10-11 late | 56 | 16.0 / 11.0 | 80 / * | 30 / 10 | 97 / 100 | charge hold frame 2 |
| Dsmash | 6 | 6-7 | 53 | 14.0 / 12.0 | 25 / * | 30 | 75 | legs intangible 6-7; low angle |

Aerials

| Move | Start | Active | FAF | LL | AC | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Nair | 4 | 4-6 clean, 7-23 late | 39 | 7 | 1-3, 32+ | 9.0 / 6.0 | * | 10 / 0 | 100 | CALC FAF 40, KH 42 |
| Fair | 7, 11, 16, 21, 26 | 2 frames each | 44 | 18 | 46+ | 1.7 to 1.8, 1.2, 1.7, 2.7, 4.8 [UFD, SW]; CALC and old KH list 1.8, 1.3, 1.8, 2.8, 4.8 (approx) | A (airborne target) or 75 (grounded); last hit 70 | FKB 120 (air) or 50 (ground); last hit 60 | 100 to 130; last hit 103 | hitlag x0.66 on loop hits; landing hit frame 1: 2.0%, 60, 100/35 |
| Bair | 9 | 9-11 | 49 | 9 | 1-6, 18+ | 13.0 | 30 | 20 | 88 | |
| Uair | 9 / 12 | 9-10 / 12-13 | 36 | 13 | 1-8, 25+ | 5.0 / 10.0 | 92 / 85 | FKB 30 (hit 1) / BKB 30 (hit 2) | 130 / 108 | |
| Dair | 5, 8, 11, 14, 17, 20 loops; 23 final | 2 frames each; 23 | 50 | 17 | 1-4, 28+ | 1.4 x6 / 3.0 | 325 (FKB 20) plus 110 (BKB 15, KBG 30) / 60 | FKB 20 / 50 | 100 / 140 | landing hit frames 1-2: 1.0%, 45, 20/150 |

Grabs and throws

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Standing grab | 6 | 6-7 | 37 | | | | | CALC and KH say 38 |
| Dash grab | 10 | 10-11 | 45 | | | | | CALC and KH say 46 |
| Pivot grab | 11 | 11-12 | 40 | | | | | CALC and KH say 41 |
| Pummel | 1 | | 16 | 1.0 | * | FKB 30 | 100 | hitlag x1.7; total includes 10 hitlag frames |
| Fthrow | release 11 | | 34 | 3.0 (plus 4.0 hit at frame 10) | 40 | 35 | 130 | the frame-10 hit: 48 deg, FKB 140 + BKB 10, KBG 100 |
| Bthrow | release 10 | | 50 | 2.0 (plus 3 blaster shots, 2% each) | 56 | 80 | 85 | |
| Uthrow | release 7 | | 50 | 2.0 (plus 3 blaster shots) | 90 | 75 | 110 | |
| Dthrow | release 34 | | 55 | 1.0 (plus 3 blaster shots) | 60 | 85 | 100 | |

Specials

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Blaster (neutral B) | 11 ground / 9 air | shots from frame 11 (ground) | 37 ground / 35 air | 3.0 / 2.0 / 1.4 by range | * | 0 | 0 | flinch only; one shot every 10 frames |
| Fox Illusion (side B) | 25 | 25-29 | 56 ground / 73 air | 8.0 ground / 5.0 air | 85 / 60 | 35 / 15 | 110 / 148 | air landing lag 16; Fox gets no hitlag from it |
| Fire Fox (up B) | 20 | hits at 20, 22 ... 32 (7 hits); final 43-46 clean, 47-72 late | 92 on ground; air landing lag 20 | 1.8 each / 16.0 / 10.0 | 105 / 60 / 60 | 20 / 70 / 85 | 20 / 60 / 50 | hitlag x0.8 on loop hits; shield damage 5 on final |
| Reflector (down B) | 3 | shine; reflects from frame 4 | 37 | 2.0 | 10 / 24 | 66 | 32 / 45 | intangible 2-3; reflect window frames 4-23; reflected damage x1.4 |

### 3.3 Bowser

Timing from UFD. Damage, angle, BKB, KBG from KH patch 3.0.0. The [SW] update history lists no later change to Bowser's damage or knockback (4.0.0 and 6.0.0 changed moves only, 7.0.0 made his shield 1.075x bigger). The calculator has no move data for Bowser.

Ground

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Jab 1 | 7 | 7-8 | 26 | 4.0 | * (180 inner) | 40 / 35 / 30 | 18 | arm intangible 7-8; jab 2 from frame 10 |
| Jab 2 | 9 | 9-11 | 26 | 7.0 | * | 50 | 100 | arm intangible 9-11 |
| Ftilt | 10 | 10-14 | 38 | 13.0 | * | 45 | 83 | armor (blocks hits under 4%) frames 7-9; arm intangible |
| Utilt | 11 | 11-16 | 41 | 11.0 | 100 | 55 | 97 | armor frames 8-10 |
| Dtilt | 10 / 15 | 10-12 / 15-17 | 46 | 7.0 / 8.0 | * (130 inner) / * | 50 / 20 | 100 / 111 | armor frames 7-9 |
| Dash attack | 11 | 11-14 clean, 15-20 late | 56 | 12.0 / 10.0 | 80 | 110 / 80 | 35 / 30 | |
| Fsmash | 22 | 22-23 clean, 24-27 late | 70 | 23.0 feet / 20.0 body; late 17.0 / 14.0 | * | 25 / 10 | 98 / 103 | armor (10%) 17-19 [UFD] (KH: 17-21); legs intangible 20-25 |
| Usmash | 16 | 16-23 | 58 | 22.0 spikes / 16.0 sides; landing hit frame 37: 12.0 | 90 / 85; landing 70 | 23; landing 30 | 90 / 100; landing 70 | armor (8%) 11-13 and 28-31 [UFD] (KH: 11-15); shell intangible 14-27 |
| Dsmash | 12 / 28 | 12-14 / 28-30 | 73 | 16.0 / 15.0 | 40 | 60 | 86 / 92 | armor (8%) 5-11; KH FAF 72 |

Aerials

| Move | Start | Active | FAF | LL | AC | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Nair | 8, 14, 18, 18 | 8-29 (4 hits) | 48 | 15 | 1-3, 41+ | 6.0 each | 75 | 20 / 20 / 60 / 60 | 50 / 100 / 90 / 90 | |
| Fair | 11 | 11-14 | 42 | 14 | 1-3, 31+ | 13.0 hand / 12.0 arm / 11.0 body | * | 40 | 80 | |
| Bair | 9 | 9-11 | 45 | 24 | 1-2, 31+ | 19.0 | 35 | 20 | 88 | |
| Uair | 9 | 9-13 | 45 | 17 | 1-2, 40+ | 15.0 | 85 | 35 | 85 | head intangible 3-13 |
| Dair | 17 | 17-24 spike, 25-49 late | 78 | 34 | 1-13, 70+ | 16.0 / 16.0 | 275 / 56 | 30 / 30 | 100 / 100 | limbs intangible 14-60; landing hit frames 1-6: 2.0%, 20, 60/30 |

Grabs and throws

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Standing grab | 8 | 8-10 | 41 | | | | | |
| Dash grab | 11 | 11-13 | 49 | | | | | |
| Pivot grab | 12 | 12-14 | 44 | | | | | |
| Pummel | 2 | | 22 | 1.6 | ? | ? | ? | total includes 14 hitlag frames |
| Fthrow | release 36 | | 59 | 12.0 | 45 | 60 | 66 | |
| Bthrow | release 19 | | 39 | 12.0 | 45 | 60 | 66 | |
| Uthrow | hits from 21 to 57 | | 75 | 0.5 x7, 2.0, then 6.0 (about 13.8 total) | 82 (final hit) | 25 | 180 | |
| Dthrow | 35 / 37 | | 85 | 10.0 then 4.0 | 50 | 90 | 80 | |

Specials

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Fire Breath (neutral B) | 23 | stream from frame 23; hits every 7 frames | 78 (shortest use) | 1.8 each | 55 | 20 | 30 | endlag 31 after release; weakens with use |
| Flying Slam (side B) | 6 | 6 (grab) | 53 on whiff | throw 18.0 up to 23.4 | 60 | 80 | 60 | 23 frames intangible after the grab; 40 frames endlag after the slam |
| Whirling Fortress (up B, ground) | 6 | 6-38 loop (rehit 5), final hit frame 39 | 82; UFD lists landing lag 18 | 1.0 each / 6.0 final | 160-240 loop / 55 | FKB 50-120 (wi) / 50 | 50 / 140 | |
| Whirling Fortress (up B, air) | 6 | 6-51: first hit 6-7 (7.0%), then 10 loops (1.0%), last hit 48-51 (2.0%) | air landing lag 36 | 7.0 / 1.0 / 2.0 | A / A / 60 | 50 | 0 / 20 / 180 | mash special for more height |
| Bowser Bomb (down B, ground) | 11 headbutt; 37 pound | | 67 | 4.0 / 20.0 | 80-100 / 290 | FKB 60 / 13 | 100 / 65 | |
| Bowser Bomb (down B, air) | 31 | 31-32 spike, 33+ late | landing lag 55 | 20.0 spike / 20.0 late | 290 / 76 | 13 / 45 | 65 / 75 | landing hit frames 1-2: 11.0%, 76, 60/72 |

### 3.4 Marth

Release frames for the throws below come from [CALC]. [UFD] lists later release frames for three of them (Fthrow 18, Bthrow 19, Dthrow 20; Uthrow 13 matches).

Format for hits: body (non-tip) / tip. The tip (end of the sword) is the strong spot and has more hitlag (x1.25 to x1.7).

Ground

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Jab 1 | 5 | 5-6 | 26 | 3.0 / 5.0 | * (tip also 180) | 30 | 15 / 12 | jab 2 from frame 11 |
| Jab 2 | 4 | 4-5 | 29 | 4.0 / 6.0 | 45 | 62 | 75 | |
| Dash attack | 13 | 13-16 | 50 | 10.0 / 9.0 hilt / 13.0 tip | 45 / * / 45 | 70 / 35 / 93 | 55 / 60 / 58 | |
| Ftilt | 8 | 8-11 | 34 | 9.0 / 12.0 | * | 30 / 55 | 70 / 85 | |
| Utilt | 6 | 6-8 early, 9-12 late | 34 | 5-6 / 10.0 | 100 early; 85-100 late | 65 / 52 | 100 | |
| Dtilt | 7 | 7-8 | 24 | 7.0 / 10.0 | 30 | 40 / 50 | 40 | |
| Fsmash | 10 | 10-13 | 52 | 13.0 / 18.0 | * | 48 / 80 | 75 / 80 | charge hold frame 3 |
| Usmash | 13 | launcher 13-14; sword 13-17 | 59 | launcher 3.0; sword 13.0 / 17.0 | launcher 125; sword 89-90 | launcher FKB 155 (wi); sword 45 / 40 | 100; 90 / 95 | charge hold frame 5 |
| Dsmash | 6 / 21 | 6-7 / 21-23 | 56 | hit 1: 8.0 / 12.0; hit 2: 12.0 / 17.0 | * | 60 / 57; 40 / 50 | 88; 88 / 92 | charge hold frame 4 |

Aerials

| Move | Start | Active | FAF | LL | AC | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Nair | 6 / 15 | 6-7 / 15-21 | 50 | 7 | 47+ | hit 1: 3.5 / 5.0; hit 2: 7.0 / 9.5 | 75-90; * | hit 1 (wi): 45 / 35; hit 2: 50 / 60 | hit 1 (wi): 50; hit 2: 90 / 100 | |
| Fair | 6 | 6-8 | 38 | 10 | 36+ | 8.0 / 11.5 | * | 40 | 80 | |
| Bair | 7 | 7-11 | 40 | 10 | 1-2, 32+ | 9.0 / 12.5 | * | 40 | 85 / 94 | turns Marth around |
| Uair | 5 | 5-9 | 46 | 8 | 1-2, 38+ | 9.5 / 13.0 | 80 / 90 | 40 | 80 / 84 | |
| Dair | 9 / 11 | 9-13 / 11 | 60 | 14 | 1-2, 55+ | body 12.0 / tip 14.0; tip meteor 15.0 on frame 11 | * ; 270 | 30 / 20; 20 | 70 / 80; 80 | the frame-11 tip hit is the spike |

Grabs and throws

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Standing grab | 6 | 6-7 | 35 | | | | | |
| Dash grab | 9 | 9-10 | 43 | | | | | |
| Pivot grab | 10 | 10-11 | 38 | | | | | |
| Pummel | 1 | | 20 | 1.3 | * | FKB 30 | 100 | hitlag x2.1 (13 frames) |
| Fthrow | release 15 | | 35 | 4.0 | 50 | 100 | 50 | |
| Bthrow | release 16 | | 45 | 4.0 | 140 | 80 | 60 | CALC FAF 48 |
| Uthrow | release 13 | | 45 | 5.0 | 93 | 70 | 102 | |
| Dthrow | release 16 | | 47 | 4.0 | 100 | 95 | 57 | |

Specials

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Shield Breaker (neutral B) | 19 uncharged; 8 after release of a charge | 19-20 | 51 uncharged; 111 at full charge | 8.0 / 9.0 tip (22.0 / 24.0 at full charge) | * | 30 / 60 | 90 / 100 | shield damage 25 (50 at full charge); hitlag x1.4 / x2 |
| Dancing Blade 1 (side B) | 9 | 9-11 | 40 ground (30 air) | 2.5 / 3.0 | * / 90 | 25 (wi) | 30 | combo steps below; neutral chain shown |
| Dancing Blade 2 | 5 | 5-7 | 39 | 2.5 / 3.0 | * | 30 (wi) | 25 | up and down variants change angle and damage |
| Dancing Blade 3 | 4 | 4-6 | 44 | 3.0 / 4.0 | 50-55 | 55 (wi) | 30 | |
| Dancing Blade 4 | 7 | 7-9 | 56 | 4.0 / 6.0 tip | * | 74 / 85 | 103 / 125 | |
| Dolphin Slash (up B) | 5 | 5-6 early (11.0), 6-11 late (7.0) | landing lag 24 | 11.0 / 7.0 | 74 or * | 70 / 20 | 74 / 90 | intangible 4-5 on the ground, 1-5 in the air |
| Counter (down B) | 6 | counter window 6-27 | 65 on whiff | counter hit: 8% minimum, or x1.2 of the blocked hit | * | 90 | 60 | counter hit starts frame 4 after trigger, FAF 41; intangible 1-7 plus freeze frames |

### 3.5 R.O.B.

Timing (start, active, FAF, landing lag, auto-cancel) from [UFD]. Damage, angle, BKB, KBG from [KH] (patch 3.1.0 page). Attributes in section 2 come from [CALC] `Data/robot/data.json`, which holds fighter parameters only and no move data for R.O.B. Special-move behavior (fuel, charge levels, reflect) from [UFD], [KH] and [SW] (R.O.B._(SSBU), Robo_Burner, Robo_Beam, Gyro, Arm_Rotor pages). Where UFD and KH differ by 1 frame of FAF I used UFD.

Ground

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Jab 1 | 3 | 3-4 | 21 | 3.0 | * / * / 180 / * | 18 / 18 / 40 / 18 | 15 | jab 2 from frame 11; no rapid jab |
| Jab 2 | 3 | 3-4 | 21 | 3.0 | * | 40 | 120 | |
| Ftilt | 7 | 7-9 | 34 | 7.0 body / 8.0 arm / 10.0 tip | * | 48 | 77 | can be angled; KH FAF 34, UFD total 33 |
| Utilt | 4 / 6 | 4-5 / 6-7 | 27 | hit 1: 3.0; hit 2: 5.0 tip / 6.0 middle | hit 1: 90 / 105 / 105; hit 2: 90 | hit 1: FKB 60 / 50 / 50; hit 2: 55 | 100 / 80 | |
| Dtilt | 3 | 3 | 15 | 5.0 | * | 2 | 100 | 20% trip chance [KH] |
| Dash attack | 7 | 7-8 | 32 | 7.0 | 60 | 70 / 65 | 70 | |
| Fsmash | 16 | 16-17 | 55 | 15.0 close / 11.5 far / 6.0 farther | 41 | 32 | 105 / 110 / 110 | charge hold frame 6; can be angled; [SW] text says frame 19, UFD and KH say 16 |
| Usmash | 10 / 14 | launcher 10-11; flames 14-18 | 49 | launcher 3.0; flames 14.0 close / 13.0 far | launcher 111; flames 80 / 85 | launcher FKB 135; flames 40 | 100; 98 | launcher hits grounded targets only; charge hold frame 7 |
| Dsmash | 7 / 11 / 16 | 7-8 / 11-12 / 16 | 46 | 3.5 / 3.0 / 5.0 | 170 / 170 / 33 | 20 / 20 / 37 | 20 / 20 / 160 | charge hold frame 3; the last hit launches behind R.O.B. [SW] |

Aerials

| Move | Start | Active | FAF | LL | AC | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Nair | 14 | 14-32 | 48 | 7 | 33+ | 7.5 body / 9.5 tip | 70 / 60 | 52 / 48 | 83 / 90 | |
| Fair | 6 | 6-8 | 36 | 9 | 25+ | 7.0 | * | 30 | 90 | |
| Bair | 19 | 19-23 clean, 24-32 late | 53 | 13 | 46+ | 15.0 / 13.0; late 9.0 / 7.5 | 35 | 41 / 35; late 35 | 87 / 83; late 76 / 74 | pushes R.O.B. forward a little [SW] |
| Uair | 7, 9, 13, 17; 23 | 1 frame each; 23-24 | 52 | 13 | 40+ | 1.5 x4 / 4.0 | 120 or 240 / 70 | 70 or 25 / 45 | 20 / 180 | |
| Dair | 20 | 20-21 clean, 22-26 late | 70 | 13 | 45+ | clean 12.0 / 11.0 / 11.0 / 6.0; late 8.0 / 11.0 / 8.0 / 6.0 | clean 80 / 280 / 45 / *; late * / 280 / * / * | clean 10 / 20 / 30 / 10; late 30 / 20 / 30 / 10 | 100 / 110 / 100 / 100 | order: close, middle on aerial targets (meteor), middle on grounded targets, far |

Grabs and throws

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Standing grab | 6 | 6-7 | 38 | | | | | |
| Dash grab | 9 | 9-10 | 46 | | | | | |
| Pivot grab | 10 | 10-11 | 41 | | | | | |
| Pummel | 1 | | 19 | 1.3 | | | | total includes 13 hitlag frames |
| Fthrow | release 11 | | 24 | 8.0 | 45 | 60 | 65 | |
| Bthrow | release 12 | | 27 | 10.0 | 45 | 60 | 65 | |
| Uthrow | release 59 | | 82 | 12.0 | 80 | 60 | 70 | UFD release 58 |
| Dthrow | release 50 | | 76 | 5.0 | ? | ? | ? | buries: 30 + 0.4 x percent before the throw frames [KH] |

Specials

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Robo Beam (neutral B), no charge | 25 | 25-27 | 50 | 7.0 | * | 40 | 95 | a short burst at the eye only; the same burst comes out with every beam |
| Robo Beam, charged | 25 | beam 25-43 | 50 | 4.5 beam; 11.5 point blank (burst + beam) | 60 | 70 | 40 | needs 160 frames since the last shot; the counter starts at 300 at match start [KH]; pierces and ricochets [SW] |
| Super Robo Beam | 25 | beam 25-66 | 50 | 15.0 beam; 22.0 point blank | 45 | 50 | 43 | needs 860 frames (14.3 s) since the last shot [KH, SW] |
| Arm Rotor (side B) | 13 | loop 13, 14-37 (rehit 5); final 44 | 86 | 1.5 loop / 3.0 final | 367 loop / 45 final | FKB 40-50 loop / 40 final | 65-70 / 210 | reflects frames 13-35 (x1.5 [SW]); mashing extends the loop to 107 frames total [UFD] |
| Robo Burner (up B) | | | can act on frame 25 | | | | | fuel lasts up to 143 frames [UFD]; refills on the ground in about 1.5 s [SW]; not helpless; intangible 2-4 on the ground; flight speed: ? |
| Gyro (down B) | 9 (uncharged; 3 after the 6-frame start into the charge) | | 37 (43 at full charge) | 6.1-8.7 uncharged, 7.2-10.8 full charge [SW] (UFD 3.6-10.7) | ? | ? | ? | full charge on frame 98 [UFD] (KH 90); damage depends on the top's speed; one top at a time; it becomes an item |

Ledge attack 9%, getup attacks 7% (trip 5%) [SW]. Their frames: ?

### 3.6 Snake

Timing (start, active, FAF, landing lag, auto-cancel) from [UFD], checked against [KH] (patch 1.1.0 page, timing only; its damage columns are empty). Damage, angle, BKB, KBG, set knockback and hitbox places from the SmashWiki hitbox tables [SW] (pages "Snake (SSBU)/<move>", which list the datamined values). Attributes in section 2 come from [CALC] `Data/snake/data.json`, which holds fighter parameters only. Special-move behavior from [SW] (Hand_Grenade, Remote_Missile, Cypher, C4 pages and their "Snake (SSBU)/... special" timing tables), [UFD] and [KH]. Where UFD and KH differ by 1 frame of FAF I used UFD. "air only" and "ground only" mark hitboxes that hit only aerial or only grounded targets. Places are (forward, up) from the feet in units.

Ground

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Jab 1 | 3 | 3-4 | 16 | 2.5 | * / * / 180 | 25 / 20 / 26 | 25 / 25 / 20 | jab 2 from frame 6; places (5.5, 10.8) r1.9, (7.5, 10.6) r2.1, (11.5, 10.4) r2.3 |
| Jab 2 | 4 | 4-5 | 25 | 2.5 | * | 28 / 25 / 25 | 25 | jab 3 from frame 7; places (4, 10) r2.6, (6.5, 10) r2.6, (10.5, 10) r3.5 |
| Jab 3 | 8 | 8-9 | 47 | 6.0 | * | 70 | 58 | a side kick; places (4, 11.5) r3.3, (7.8, 11.2) r3.8, (13, 10.8) r4.3 |
| Ftilt 1 | 4 | 4-5 | 32 | 4.0 | 78 air only / 65 ground only | 42 / 20 | 10 | a knee, r4.5; ftilt 2 from frame 10 |
| Ftilt 2 | 8 | 8 | 40 | 9.0 close / 11.0 far, air / 10.0 far, ground | * | 85 | 62 | a downward double fist; close (4, 8.5) r4.5, far (10, 10) r6 |
| Utilt | 6 | 6-8 clean, 9-13 late | 38 | 14.5 / late 13.5 | 95 | 65 / late 50 | 82 / late 88 | a high kick from low in front to overhead |
| Dtilt | 6 | 6-7 | 31 | 12.0 | 80 / 75 / 70 | 60 | 62 | a long low kick; frame 6 at (16, 2.3) r5, (10.5) r4, (5.5) r3.5; frame 7 a little shorter |
| Dash attack | 5 | 5-8 clean, 9-12 late | 42 | 11.0 / 9.0; late 8.0 / 6.0 | 45; late 110 | 95; late 40 | 45; late 75 | head and arms intangible 5-12 [UFD] |
| Fsmash | 41 | 41-43 | 74 | 22.0 | * | 66 | 75 | a rocket launcher; charge hold frame 38; blast at (16, 3): r12 air only, r7 ground only |
| Usmash | 11 / 35 | launcher 11-12; shell 35-100, blast 101-104 | 55 | launcher 4.0 / blast 14.0 | 96 / 65 | FKB 120 / 87 | 100 / 60 | launcher air only; charge hold frame 24; charging fires the shell higher, not harder; the shell lands in front and never hurts Snake [SW]; FAF 51 before patch 3.0.0 |
| Dsmash | 8 / 20 | 8-10 / 20-22 | 45 | 12.0 / 14.0 | 25 / 20 | 30 | 87 / 88 | front kick, then back kick; charge hold frame 5 |

Aerials

| Move | Start | Active | FAF | LL | AC | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Nair | 10, 18, 26; 36 | 10-11, 18-19, 26-27; 36-38 | 60 | 16 | 1-3, 50+ | 3.0 x3 / 12.0 | 367 ground or 90 air / * | FKB 30 or 50 / 25 | 100 / 90 | multi hits at (4 to 11, 7 to 9) r4; last hit (7, 11) r7.5 |
| Fair | 23 | 23-26 | 70 | 19 | 1-3, 63+ | 15.0 foot and shin / 14.0 thigh | 269 / 80 | 35 | 90 | a heel drop; the foot and shin are a meteor |
| Bair | 7 | 7-9 clean, 10-26 late | 43 | 19 | 40+ | 16.0 far / 14.0 close; late 10.0 / 9.0 | * | 43 / 42; late 25 | 72; late 85 | far (-10, 4) r5.4, close (-4, 3) r4.5 |
| Uair | 10 | 10-12 clean, 13-23 late | 48 | 15 | 1-4, 36+ | 14.0 / late 10.0 | 80 / late 70 | 65 / late 10 | 72 / late 95 | (0, 15), (0, 18), (0, 21) r4 |
| Dair | 3, 10, 17; 25 | 3-4, 10-11, 17-18; 25-26 | 60 | 20 | 54+ | 4.0, 3.0, 3.0 / 10.0 | 266 air, 80 or 70 ground / * | FKB 50, 35, 25 / 50 | 100 / 80 | stomps at (3, -1) r5.5 and (1.5, 5) r4.5; last (3, -1) r7, (1.5, 5) r6; a small lift [SW] |

Grabs and throws

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Standing grab | 8 | 8-9 | 35 | | | | | |
| Dash grab | 11 | 11-12 | 43 | | | | | |
| Pivot grab | 9 | 9-10 | 38 | | | | | |
| Pummel | 1 | | 19 | 1.3 | | | | total includes 13 hitlag frames |
| Fthrow | release 21 | | 40 | 9.0 | 40 | 60 | 65 | |
| Bthrow | release 20 | | 31 | 9.0 | 140 | 65 | 65 | 140 = 40 degrees up and behind |
| Uthrow | release 23 | | 48 | 4.0 | 90 | 55 | 130 | a 7.0 hitbox also hits others [SW] |
| Dthrow | release 35 | | 42 | 9.0 | 270 | 0 | 0 | lays the foe on the floor for a time that grows with percent [SW] |

Specials

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Hand Grenade (neutral B), pull | 1 | | 22 | | | | | grenade made on frame 1; it explodes 150 frames after the pull (2.5 s); Snake can hold it the whole time and walk; at most 2 out; shield drops it [SW] |
| Grenade throw: neutral / forward / back | 8 / 10 / 9 | | 28 / 32 / 26 | contact 2.0-3.1, no flinch | | | | neutral lands under half of a flat stage away; forward flies far and nearly flat; back lobs high [SW] |
| Grenade explosion | | 2 frames | | 9.0 | 80 | 60 | 69 | r12 on frame 1, r20 on frame 2; hurts Snake too; shield damage -4.5 [SW] |
| Remote Missile (side B) | 41 | until it hits | 36 after it ends | 7.0 weak / 14.0 strong | 50 | 50 / 75 | 90 / 70 | weak r9, strong r13; body r2 / r3.5; stick up and down steer, any tilt slows it; shield lets go (27 frames to act [UFD]); start animation 47 frames [SW]; fuel and speed: ? |
| Cypher (up B) | | | can let go from 47 | 6.0 (the rotor after he lets go) | 42 | 63 | 17 | damage-based armor 7-94 (7% in doubles, 8.4% in a 1v1); not helpless, but uses up the midair jump; can grab the ledge; flight speed: ? |
| C4 (down B), plant | 9 | | 25 | | | | | sticks to the floor, a wall or a nearby foe; explodes by itself after 1600 frames [KH] |
| C4 detonate | 25 | 25-27 | 33 | 17.0 | 80 | 40 | 90 | r17; hurts Snake too [SW] |

Ledge attack 10%, angle 45, BKB 90, KBG 20, active 25-27, FAF 56 [SW]. Getup attacks: ?

### 3.7 Duck Hunt

Timing (start, active, FAF, landing lag, auto-cancel) from [UFD], checked against the SmashWiki timing tables [SW]; the two agree on every normal move except the rapid jab finisher (UFD 5, SW 4). Damage, angle, BKB, KBG, set knockback and hitbox places from [CALC] `Data/duckhunt/data.json`, which for Duck Hunt holds the full move data, not only fighter parameters. These match the SmashWiki hitbox tables [SW] (pages "Duck Hunt (SSBU)/<move>"). Attributes in section 2 come from the same file. The projectiles (the can, the clay pigeon, the shots at them, the gunman bullets) come from the game's move scripts [SCR] (folder `lua2cpp_duckhunt`), checked against [CALC] and [DD]. Special-move behavior from [SW] (Trick_Shot, Clay_Shooting, Duck_Jump, Wild_Gunman pages), [UFD] and [DD]. [KH] has no Ultimate page for Duck Hunt (the link answers "not found"), so no KH numbers appear here. Where UFD and CALC differ on FAF I used UFD. [CALC] lists each last hitbox frame 1 higher than UFD and SW (its end frame is not part of the hitbox), and gives the smash attacks' start as the frame the target mark appears. "air only" and "ground only" mark hitboxes that hit only aerial or only grounded targets. Places are (forward, up) from the feet in units; "a to b" is a capsule (a circle swept from point a to point b). A hitbox fixed to a body part (the duck's head, a knee) moves with the animation, so only its radius is given.

Who does what: the dog is the body on the ground. The duck rides on the dog's back and does most pecks. An unseen shooter with a light gun fires the smash attacks and the shots in the specials. A target mark appears on the spot 5 frames before each shot, and the hitbox exists only on the shot frames [SW]. Duck Hunt lands hard (4 frames) only after 7 frames at max fall speed (most fighters need 4) [CALC].

Ground

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Jab 1 | 4 | 4 | 26 | 1.5 | * / * / 180 | 20 | 30 / 30 / 20 | the dog swipes a paw; jab 2 from frame 7; hitlag x1.6; places (6, 4) r1.8, (8.5, 4) r1.8, tip (11.5, 4) r2.0; the 180 tip hits fighters only (other targets get angle * there) |
| Jab 2 | 5 | 5-6 | 28 | 1.5 | * | 30 / 25 | 30 / 25 | the dog headbutts; jab 3 from frame 8, rapid jab from frame 7; hitlag x1.2; places (2, 3.5) r3, (5.5, 7.5) r5 |
| Jab 3 | 6 | 6-7 | 34 | 5.0 | 60 | 50 | 125 | the dog kicks with both hind feet from a headstand; hitlag x2; (1.5 to 8.5, 4.5 to 5.5) r5 |
| Rapid jab | 5, 7, 9 ... 19, then the loop restarts [SW] | 1 frame each | n/a | 0.4 | * | 16 / 12 | 15 / 10 | the duck pecks fast; hitlag x0.5; +2 hitstun frames; SDI x0.4; shieldstun x5; places (4.5, 7.5) r4.5 and (14 to 6.5, 7.5) r6.5; it starts if attack was pressed 3 times and released 2 times since jab 1 began [SW] |
| Rapid jab finisher | 5 | 5 | 46 | 3.0 | 74 | 70 | 140 | the duck thrusts wings and beak forward; hitlag x2; places (7, 6.5), (12, 6.5), (17, 6.5) r5.5; SW lists the hit on frame 4; CALC FAF 42 |
| Ftilt | 8 | 8-11 | 32 | 8.0 | * (48 angled up, 30 angled down) | 35 | 100 | the dog pushes his rear forward and the duck pecks; r3.5 capsule on the duck's head |
| Utilt | 7 | 7-11 | 28 | 7.0 | 93 | 95 | 40 | the duck headbutts upward; (0, 15 to 11) r5, straight above the dog, so it often misses grounded foes beside him [SW]; the launch side follows the target's side |
| Dtilt | 6 | 6-7 | 28 | 8.0 | 25 | 50 | 60 | the duck pecks low in front; (13 to 7, 2) r3.5; CALC FAF 35 |
| Dash attack | 10 | 10-13 clean, 14-19 late | 44 | 10.0 / 7.0 | 60 / 110 | 100 | 40 | the dog slides and the duck pecks; clean (9 to 2, 7) r4, late (8 to 2, 7) r3; 110 sends the target over and behind Duck Hunt |
| Fsmash | 17 / 23 / 29 | 17-18 / 23-24 / 29-30 | 67 | 4.0 / 4.0 / 9.0 | 45 / 30 / * | FKB 66 / FKB 60 / 50 | 100 / 100 / 125 | three shots in front at (10, 6) r4.7, (18, 6) r6.9, (26, 6) r7.8; hitlag x0.75 / x0.5 / x1; charge hold frame 5; target marks appear on 12, 18, 24; charging moves the marks up to 1.3x farther; each mark's height shifts at random by up to 4 u (up to 6 u between marks, no shift after a shot hits); can be angled |
| Usmash | 12 / 20 / 28 | 12-13 / 20-21 / 28-29 | 58 | 2.5 / 2.5 / 10.0 | 368 / 368 / 85 | 0 / 0 / 45 | 100 / 100 / 120 | three shots above at (9, 11) r5.3, (-8, 15) r6.3, (0, 21) r7.8; 368 pulls the target for 8 frames toward a set point from Duck Hunt, hit 1 to (-7, 10), hit 2 to (0, 17), so it meets the next shot [SW]; charge hold frame 5 |
| Dsmash | 12 / 20 / 28 | 12-13 / 20-21 / 28-29 | 58 | 5.0 / 5.0 / 6.0 | 368 / 368 / 150 | 0 / 0 / 37 | 100 / 100 / 155 | three low shots: in front (10, 4) r4.5, behind (-10, 5) r6.1, in front (14, 7) r7.8; pulls: hit 1 to (-9, 2), hit 2 to (12, 3); the last shot launches behind Duck Hunt; charge hold frame 2 |

Aerials

| Move | Start | Active | FAF | LL | AC | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Nair | 6 | 6-8 clean, 9-37 late | 56 | 10 | 1-3, 44+ | 11.0 / 5.0 | * | 30 / 22 | 86 / 90 | the dog does a cartwheel; clean (1, 10) r7 covers the whole body; late r2.5 on both knees and both arms |
| Fair | 7 | 7 body only; 8-9 body and beak; 10-11 beak only (late) | 45 | 9 | 1-5, 46+ | body 6.5; beak 10.0, late 7.5 | 48 | body 40; beak 30 | 80 | the duck corkscrews forward and pecks; body (9, 8) r4; beak (16 to 19, 8) r3.9, hitlag x1.2; there is a gap close to the duo late in the move [SW] |
| Bair | 7 | 7-8 clean, 9-10 late | 42 | 14 | 1-3, 35+ | body 10.0 / beak 12.5; late: beak 12.5 only | * | 40 / 30 | 90 | the duck pecks behind; body (-4, 6) r4, beak (-13 to -10, 6) r3.9, hitlag x1.2; always launches away behind Duck Hunt |
| Uair | 6 / 12 / 20 | 6-7 / 12-13 / 20-21 | 40 | 11 | 1, 32+ | 3.0 / 3.0 / 6.0 | 95 / 363 / 91 | FKB 50 / FKB 50 / 50 | 100 / 100 / 120 | the duck pecks up three times and carries the dog; hit 1 (5 to -2, 18.5) r6, hit 2 (4 to -5, 21.5) r6, hit 3 (-3 to 3, 22.5) r8.5; hitlag x0.5 on hits 1-2; 363 sends the target the way Duck Hunt moves, with no speed change [SW]; UFD lists AC 32+ only |
| Dair | 14 / 20 | 14-15 / 20-21 | 50 | 15 | 1-3, 45+ | 5.0 / 10.0 | hit 1: 130 and 255; hit 2: 270 air only, 70 ground only | 20 / 10 | 20 / 80 (90 ground only) | the dog flips and headbutts down, then the duck flips and pecks down; hit 1 (0, -4) r4 at 130 and (0, -2) r5.5 at 255; hit 2 (0, -8 to -5) r6.5, a meteor on aerial targets; the two hits do not always link [SW] |

Grabs and throws

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Standing grab | 6 | 6-7 | 35 | | | | | the dog bites; box (4 to 11.2, 6.6) r3.3 for grounded targets, (2.35 to 12.85, 6.6) r1.65 for aerial targets |
| Dash grab | 9 | 9-10 | 43 | | | | | (4 to 12.9, 6.6) r2.6 grounded; (2.7 to 14.2, 6.6) r1.3 aerial |
| Pivot grab | 10 | 10-11 | 38 | | | | | (-4 to -18.5, 6.6) r3.3 grounded; (-2.35 to -20.15, 6.6) r1.65 aerial |
| Pummel | 1 | | 20 | 1.3 | * | FKB 30 | 100 | the duck headbutts; hitlag x2.1; UFD total 19 includes 13 hitlag frames; (10, 8) r5 |
| Fthrow | release 18 | | 30 | 8.0 | 45 | 60 | 65 | the dog swings his head forward |
| Bthrow | release 15 | | 40 | 9.0 | 45 | 62 | 50 | the dog spins and throws behind; he turns around on frame 15 |
| Uthrow | release 18 | | 48 | 6.0 | 88 | 70 | 80 | the dog kicks up from a handstand; frame 17 adds 6 hitlag frames that UFD and SW do not count |
| Dthrow | release 24 | | 50 | 5.0 | 80 | 70 | 50 | the dog slams the foe down with his head; frame 23: a 4.0 hit at (12, 4) r7 (angle 50, BKB 50, KBG 70) for bystanders only; frame 23 adds 8 hitlag frames that UFD and SW do not count |

Specials (summary; details follow)

| Move | Start | Active | FAF | Dmg | Angle | BKB | KBG | Notes |
|---|---|---|---|---|---|---|---|---|
| Trick Shot (neutral B) | can appears on frame 1; the dog kicks it on 16 | the can stays until it explodes | 42 | flying can 2.0; explosion 10.0 | 80; explosion 60 | 50; explosion 40 | 40; explosion 100 | FAF 46 before patch 2.0.0 [SW] |
| Trick Shot, each later press | ? | ? | | 1.8 | 60 | 30 | 100 | the shot at the can, r6; one shot per 12 frames at most; 8 shots per can |
| Clay Shooting (side B) | 17 | the pigeon flies from 17 | 65 | pigeon 2.0 | 75 | 20 | 50 | UFD total 64; the [SW] update list says FAF 64 |
| Clay Shooting, each later press | shot lands 4 frames after the press | ? | | 1.8 | 60 | 10 | 10 | the shot at the pigeon, r4.3; it misses while the pigeon flies fast |
| Clay pigeon break | hits 5, 14, 23 frames after the press [UFD] | | | 2.5 / 2.5 / 3.0 | 60 / 100 / 60 | FKB 20 / FKB 20 / 30 | 100 | three waves, see below |
| Duck Jump (up B) | | | attack or air dodge from 51 | | | | | no hitbox; helpless landing lag 30 [UFD, DD] |
| Wild Gunman (down B) | the gunman appears on frame 6 | | 42 | 8.0 to 11.0 | 50 to 70 | 30 | 105 or 112 | five gunmen, table below |

Trick Shot (neutral B) in detail:
- **Can**: appears on frame 1 next to the dog, so the move works as a combo escape [SW, UFD]. The dog kicks it forward in an arc on frame 16 [SCR, UFD]. Ultimate cans fly farther than Smash 4 cans [SW].
- **Can speed and gravity**: ?. The game reads them from Duck Hunt's special-move file (values named initial_speed_x, initial_speed_y, fall_accel_y, fall_max_speed_y) [SCR]; no source I found prints the values.
- **Each later press**: the unseen shooter hits the can. The shot pops the can up and a short way forward, in the direction it was kicked [SW, DD]. No source says the stick steers it. A hit from the other side (anyone's attack) turns the remaining shots around [SW].
- **Shot rules**: at most one shot per 12 frames [UFD, DD]; 8 shots per can. Each shot makes the can fall faster and arc lower [SW]. Shot hitbox at the can: 1.8%, angle 60, BKB 30, KBG 100, r6, shield damage -0.9. It hurts foes near the can, never Duck Hunt [SCR, SW].
- **After the 8th shot**: the can smokes and flashes, its contact radius grows from 2.8 to 3.5, and it explodes 76 frames later; it can still be moved until then [UFD, SCR]. [SW] counts this as 9 presses (1 to make the can, then 8 shots).
- **Flying can contact**: 2.0%, angle 80, BKB 50, KBG 40, r2.8, shield damage -1; it cannot hit the same foe again for 50 frames [SCR, CALC]. It explodes on the frame after it touches a foe [UFD]. [SW] lists contact damage of 1.8 to 4.4%, so it may grow with the can's speed (approx).
- **Explosion**: 10.0%, angle 60, BKB 40, KBG 100, r13, lasts 2 frames, fire, shield damage -5, then a short push of wind. It also hurts Duck Hunt [SCR, CALC, SW]. The scripts set 10.0 every time. [SW]'s Trick Shot page says 9 to 12% by number of shots and the in-game tip says shots boost its power; any rise per shot: ? (that page text may date from Smash 4).
- **Resting can**: on the floor it carries a 0% hitbox that causes no flinch, r1.0 [SCR]. Any attack from either fighter hits it like a fighter and sends it flying; projectiles push it too [SW, DD]. Tilts are the usual way to aim it [SW].
- **Lifetime if never shot**: ? frames; it explodes after a time [SW], and the file holds a "life" value [SCR].
- **Duck Hunt while the can is out**: free to act from frame 42. The special button still shoots the can while Duck Hunt grabs, is grabbed, or uses Duck Jump [SW, DD]. One can at a time: a press with a can out fires a shot instead (approx). If a clay pigeon is also out, the shot goes to the pigeon [SW]. In the air the move can grab the ledge from frame 40 [SCR].
- **Opponents**: they can hit the can (also in midair) and reflect it [SW, CALC].

Clay Shooting (side B) in detail:
- **Throw**: the dog throws a clay pigeon on frame 17 [UFD]. Two paths [SW]: moving during the input gives a slower, higher arc; standing still gives a faster, flatter path. Gravity starts on the pigeon 10 frames after the throw [SCR]. It can land and sit on the floor until shot or hit [SW]. Speed, arc height and range: ?
- **Pigeon contact**: 2.0%, angle 75, BKB 20, KBG 50, r1.0, hitlag x2, no SDI, passes through other attacks without clanking, shield damage -1 [SCR, DD]. A hit slows the pigeon down [SW].
- **Each later press**: the unseen shooter fires one shot, which lands 4 frames after the press [UFD]. Shot hitbox: 1.8%, angle 60, BKB 10, KBG 10, r4.3, hitlag x2, shield damage -0.9 [SCR]. A shot misses while the pigeon flies fast; it hits once the pigeon is still or bouncing after a hit [UFD]. [DD] says the third shot always hits.
- **Break wave 1** (frame 1 of the break): 2.5%, angle 60, FKB 20, KBG 100, r6, hitlag x0.5, shield damage -1.3; it can hit the same foe again after 7 frames [SCR].
- **Break wave 2** (frame 6): 2.5%, angle 100 (60 if the pigeon was reflected), FKB 20, KBG 100, r10, hitlag x0.5, shield damage -1.3, rehit after 7 frames [SCR].
- **Break wave 3** (frame 12): 3.0%, angle 60, BKB 30, KBG 100, hitlag x0.2, shield damage -1.5; three shards r3 around the pigeon: (-6, 9) to (6, -9), (-11, 0.5) to (11, -1.1), (-8, -8) to (8, 8) [SCR].
- **Break timing conflict**: [UFD] times the hits 5, 14, 23 frames after the press (9 frames apart); the script waves start 5 and 6 frames apart. [SW] lists the string as 1.8, then 2.5 three times, then 3.0.
- **Other breaks**: hitting a wall gives the same burst [SCR]. If a foe breaks the pigeon, the shards can hurt Duck Hunt [SW].
- **Limits**: FAF 65 (UFD total 64; [SW] update list: 64; it was 61 before patch 2.0.0). One pigeon at a time: a press with a pigeon out shoots it (approx). In the air the move can grab the ledge from frame 40 [SCR].

Duck Jump (up B) in detail:
- **Look**: the duck flies up and carries the dog. No hitbox [SW].
- **Steering**: the pair keeps flying the way it faces; turning around changes direction but costs speed and distance [SW] (text from the Smash 4 era (approx)). Top sideways speed, rise height and flight time: ?. The flap sound in the script loops 13 times, 12 frames apart (156 frames), which hints at the flight time (approx) [SCR].
- **Acting out**: attack, air dodge or wall jump from frame 51 [UFD, DD]. [SW] says "after 50 frames"; the script raises the cancel flag on frame 45 of the flying part [SCR].
- **Helpless**: with no cancel, the duck tires and the pair falls helpless [SW]. Helpless landing lag 30 [UFD, DD]. After a cancel the sources disagree: [SW] says Duck Hunt becomes helpless; [UFD] says the cancel mostly avoids the helpless fall and its landing lag; [DD] says it delays the helpless fall.
- **Ledge grab**: Smash 4 allowed it from frame 40 [SW, Smash 4 page]; Ultimate: ?
- **Other specials during it**: the special button still shoots a can or pigeon that is out, and Duck Jump goes on; a side-special input throws a new pigeon and ends Duck Jump [DD].

Wild Gunman (down B) in detail:
- **Call**: the dog calls one flat pixel-art gunman [SW]. The gunman appears on frame 6; Duck Hunt can act from frame 42, before any shot [UFD, SW]. Where the gunman stands (distance from the dog): ?
- **Order**: random, but each of the five appears once before any repeats [SW].
- **Shot**: each gunman waits, his eyes flash, then he fires one bullet forward, the way the dog faced [SW]. Bullet hitlag x1.5, SDI x0.5, can be reflected [SCR]. Bullet speed and range: ? (the tall cowboy reaches farthest, the sombrero gunman least [SW]).
- **Hits on the gunman**: 5% or more knocks him down and he does not fire [SW]. Smaller hits stun him for a moment [SW, DD] (the SW text dates from Smash 4 (approx)). A downed gunman keeps a hurtbox, so he still blocks attacks [SW].
- **Limits**: after a gunman falls, Duck Hunt waits a short time before calling the next one [SW]. One gunman at a time (approx).

| Gunman | Fires on frame | Gone on frame | Dmg | Angle | BKB | KBG | Bullet radius | Notes |
|---|---|---|---|---|---|---|---|---|
| Leader (brown coat) | 55 | 151 | 10.0 | 65 | 30 | 105 | 4.0 | fastest |
| Black suit | 67 | 163 | 9.0 | 50 | 30 | 105 | 1.2 | the shot flies too high to hit a can resting on the floor [SW] |
| Sombrero | 73 | 170 | 11.0 | 70 | 30 | 105 | 4.0 | fire effect; shortest range [SW] |
| Short cowboy (big head) | 79 | 175 | 8.0 | 65 | 30 | 105 | 1.2 | |
| Tall cowboy (white shirt) | 91 | 187 | 8.0 | 65 | 30 | 112 | 1.2 | longest range [SW] |

Frames count from the start of the move [UFD]. Damage, angle, BKB, KBG and radius from [CALC] and [SCR]; the Smash 4 hitbox table [SW] names which gunman uses which hitbox.

Ledge attack 9.0%, angle 45, BKB 90, KBG 20, active 18-20, FAF 56, (12 to 0, 5) r5; the dog climbs up and the duck pecks; intangible 1-20 on the first ledge grab, 1-16 on the second, 1-10 on the third [SW, CALC]. Getup attacks (lying face up or face down): 7.0%, angle 48, BKB 80, KBG 48, behind on 16-17 then in front on 22-23, (-15.2 to -5, 5) and (15.2 to 5, 5) r5, FAF 46, intangible 1-23. Trip getup attack: 5.0%, angle *, BKB 60, KBG 50, behind on 18-19 then in front on 30-31, (-11.5 to -4, 4.5) and (11.5 to 4, 4.5) r4.5, FAF 50, intangible 1-7. The duck pecks in all three getup attacks [SW, CALC].

---

## 4. Stages

Coordinates are in game units. x = 0 is the center. y = 0 is the main platform top. Blast zones are left / right / top / bottom.

### 4.1 Ultimate [CALC level files, cross-checked with KH]

| Stage | Main platform top | Ledge x (left / right) | Platforms (height y; x range; width) | Blast zones L / R / T / B | Camera L / R / T / B | Respawn |
|---|---|---|---|---|---|---|
| Battlefield | y 0; flat x -80 to 80 (160 wide); underside down to y -40 | -79.99 / 79.99 | left y 24.12, x -59.42 to -24.79 (34.63); right y 24.12, x 24.79 to 59.42; top y 47.19, x -17.32 to 17.32 (34.63) | -240 / 240 / 192.0 / -140.0 | -170 / 170 / 130 / -80 | (0, 70) |
| Final Destination | y 0; flat x -80 to 80 (160) | -80 / 79.99 | none | -240 / 240 / 180 / -140 | -180 / 180 / 130 / -60 | y 50 |
| Smashville | y 0.1; flat x -69.05 to 70.25 (139.3) | -69.05 / 70.25 | one moving platform, y 28.8, width 47.68 (path not captured; start x 92.9 to 140.6) | -229 / 230 / 190 / -115 | -159 / 160 / 140 / -50 | (0, 70) |
| Pokemon Stadium 2 | y 0; flat x -93.78 to 93.78 (187.55) | -93.78 / 93.78 | left y 27.08, x -56.13 to -25.16 (30.97); right y 27.08, x 25.16 to 56.13 | -250 / 250 / 180 / -125 | -180 / 180 / 130 / -50 | (0, 70) |
| Town and City | y 0; flat x -81.78 to 83.22 (165) | -81.78 / 83.22 | town layout: moving center platform y 27.52 (38.5 wide); side platforms y 41.54, x -98.5 to -60.0 and 60.6 to 99.1 (38.5 wide); city layout: two moving platforms y -10.79 (38.5 wide) | -230 / 230 / 190 / -123 (KH says top 195, bottom -118; the two sources differ) | -160 / 160 / 105 / -80 | (0, 65) |

### 4.2 Melee [LM, from Magus420 data]

| Stage | Ledge-hang x (+/-) | Standing edge x (+/-) | Side platforms | Top platform | Blast zones L / R / T / B |
|---|---|---|---|---|---|
| Battlefield | 71.31 | 68.40 | y 27.2; x 20 to 57.6 each side | y 54.4; x -18.8 to 18.8 | -224 / 224 / 200 / -108.8 |
| Final Destination | 88.47 | 85.57 | none | none | -246 / 246 / 188 / -140 |
| Yoshi's Story | 58.91 | 56.0 | y 23.45; x 28 to 59.5 each side | y 42.0; x -15.75 to 15.75 | -175.7 / 173.6 / 168 / -91 |
| Dream Land | 80.18 | 77.27 | y 30.14 left (x -61.39 to -31.73), y 30.24 right (x 31.70 to 63.07) | y 51.43; x -19.02 to 19.02 | -255 / 255 / 250 / -123 |
| Fountain of Dreams | 66.26 | 63.35 | moving heights; x 21 to 49.5 each side | y 42.75; x -14.25 to 14.25 | -198.75 / 198.75 / 202.5 / -146.25 |
| Pokemon Stadium | 90.66 | 87.75 | y 25.0; x 25 to 55 each side | none | -230 / 230 / 180 / -111 |

---

## Sources

- SmashWiki: https://www.ssbwiki.com/ pages Knockback, Hitlag, Hitstun, Rage, Directional_influence, Smash_directional_influence, Sakurai_angle, Shield, Shieldstun, Stun, Perfect_shield, Stale_Moves, Jump, Lag, L-canceling, Crouch_cancel, Air_dodge, Spot_dodge, Roll, Ledge, Grab, Tech, Meteor_smash, Blast_line, Revival_platform, Initial_dash, Weight, Traction, Gravity, Falling_speed, Air_speed, Air_acceleration, Walk_speed, Wall_jump, Crawl, Landing_lag, Mario_(SSBU), Fox_(SSBU), Bowser_(SSBU), R.O.B._(SSBU), Robo_Burner, Robo_Beam, Gyro, Arm_Rotor, Snake_(SSBU) and its move subpages (Snake_(SSBU)/Neutral_attack/Hit_1 to Down_special), Hand_Grenade, Remote_Missile, Cypher, C4, Duck_Hunt_(SSBU) and its move subpages (Duck_Hunt_(SSBU)/Neutral_attack/Hit_1, Hit_2, Hit_3, Infinite, Forward_tilt, Up_tilt, Down_tilt, Dash_attack, Forward_smash, Up_smash, Down_smash, Neutral_aerial, Forward_aerial, Back_aerial, Up_aerial, Down_aerial, Grab, Pummel, Forward_throw, Back_throw, Up_throw, Down_throw, Edge_attack, Floor_attack_(front), Floor_attack_(back), Floor_attack_(trip); it has no Ultimate special-move subpages), Trick_Shot, Clay_Shooting, Duck_Jump, Wild_Gunman, Duck_Hunt_(SSB4)/Neutral_special/Default, Side_special/Default, Up_special, Down_special/Default (Smash 4 data, used only to name the gunmen and the Smash 4 ledge frame), Dash, Crawling, Autolink_angle.
- Ultimate Frame Data: https://ultimateframedata.com/ (mario, fox, bowser, marth, captain_falcon, jigglypuff, rob, snake, duck_hunt). Its hitbox pages (https://ultimateframedata.com/hitboxes/duck_hunt/...) are images only, with no numbers.
- Kurogane Hammer: https://kuroganehammer.com/Ultimate/Fox, /Bowser, /Marth, /R.O.B, /Snake, /Stages (use the host without "www"; the www host has a bad certificate). /Ultimate/Duck%20Hunt answers "not found" (checked 2026-10-01; the web archive holds only error answers for it, 2018 to 2025).
- SSBU-Calculator (datamined fighter parameters, hitboxes, stage level files, decompiled formulas): https://github.com/rubendal/SSBU-Calculator (Data/<fighter>/data.json, including Data/robot/data.json for R.O.B., Data/snake/data.json for Snake and Data/duckhunt/data.json for Duck Hunt (full move data), Data/Stages/ssbustagedata.json, js/formulas.js, js/knockback.js)
- Dumped game scripts [SCR]: https://github.com/WuBoytH/SSBU-Dumped-Scripts (smashline/lua2cpp_duckhunt: duckhunt_can, duckhunt_clay, duckhunt_reticle, duckhunt_gunmanbullet, duckhunt_gunman, and duckhunt/Special*.txt); https://github.com/Coolsonickirby/SSBU-Dumped-Status-Scripts (lua2cpp_duckhunt.nro/duckhunt/can/status); https://github.com/ultimate-research/param-labels (ParamLabels.csv, to read the names of the can's parameters)
- Dragdown: https://dragdown.wiki/wiki/SSBU/System_Mechanics/Ledge, /Knockdown, /Defense, /Attacks, https://dragdown.wiki/wiki/SSBU/Duck_Hunt
- libmelee: https://github.com/altf4/libmelee/blob/master/melee/stages.py (Melee stage numbers, originally from Magus420 on Smashboards)
- Smashboards (search snippet only, not opened): Melee tech frames, https://smashboards.com/threads/techs-missed-techs-everything-you-need-to-know.286855/

Gaps: Ultimate tech-in-place, tech-roll and getup frame counts; per-fighter ledge grab box sizes and ledge getup intangibility counts; Smashville platform path; Bowser and Jigglypuff have no current-patch hitbox file (Bowser uses KH 3.0.0, Jigglypuff has attributes only); Town and City blast zones differ between sources; surface bounce speed loss conflicts between sources; Melee frame data for specific moves (not requested); Duck Hunt's projectile physics (can and clay pigeon speeds, gravity, unshot can lifetime, bullet speed and range, gunman spawn distance) and Duck Jump's speed, height, duration and ledge-grab frame, because no source prints the special-move parameter file.
