// KESTREL: the swordswoman. A slim duelist with a long blade, a ponytail and a scarf.
// The tip of her blade hits hardest: every sword move has a strong hitbox at the tip and weaker ones near the hand.
// Speeds, jumps and the timing, damage and launch of every move with a Marth counterpart copy Marth in Ultimate
// (docs/smash-reference.md, sections 2 and 3.4). Moves that Marth does not have use Marth-like numbers.
import type { EaseName } from '../sim/math.ts';
import { defaultAnims } from '../sim/anims.ts';
import { type PoseN, basePose, resolvePose } from '../sim/rig.ts';
import type { AnimDef, AnimId, AnimKey, Attributes, CharacterDef, HitboxDef, MoveDef, Pose, RigDef } from '../sim/types.ts';
import { body, hb, reach, standardGrabs, standardThrows } from './common.ts';

const rig: RigDef = { thigh: 3.5, shin: 3.4, torso: 4.6, neck: 0.45, headR: 2.3, upperArm: 2.95, forearm: 2.8, weapon: 7.5 };
const { L, A, T, hs } = body(rig);
/** Blade length, and the hitbox spots along it: the tip (strong) and the middle (weak). */
const W = rig.weapon;
const TIP = W - 0.8;
const MID = W * 0.43;

const attrs: Attributes = {
  weight: 90,
  walk: 1.575,
  walkAccel: 0.16,
  dashInit: 2.255,
  dashFrames: 10,
  run: 1.964,
  runAccel: 0.1342,
  traction: 0.114,
  airSpeed: 1.071,
  airAccel: 0.08,
  airFriction: 0.00375,
  gravity: 0.075,
  fall: 1.58,
  fastFall: 2.528,
  fullHop: 33.66,
  shortHop: 16.26,
  dJump: 33.66,
  jumps: 1,
  height: 16.0,
  width: 3.1,
  landLag: 2,
  shieldR: 11.9,
  rollDist: 24,
};

type P2 = readonly [number, number];
/** Hand target at full reach from the shoulder (0 = forward, 90 = up). */
const R = (hip: P2, torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);

// ---------------------------------------------------------------- blade aiming
// The rig stores the blade as an angle relative to the near forearm. These helpers let a key say where the
// blade points in the body frame instead: `b` is the final angle (0 = forward, 90 = up, -90 = down) after
// body rotation and mirroring; `bl` is the angle before them, so the blade turns with a spinning body.
// Pose rule that keeps the sword arm off the face: the face sits about (77 - torso - 0.85 x head) degrees
// above the near shoulder, so a raised arm stays 20 or more degrees away from that line. Overhead
// wind-ups put the hand behind the head; upward swings lean the body back and tip the head up.

const B0 = basePose(rig);
const wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;

function bladeFor(p: Pose, prev: PoseN, b: number, local: boolean): Pose {
  const n = resolvePose(rig, p, prev);
  const fore = n.aN - n.t + n.eN; // near forearm, degrees from straight down, before rotation
  const want = local ? b : (n.sx < 0 ? 180 - b : b) + n.rot;
  return { ...p, wpn: wrap(want + 90 - fore) };
}

/** A full pose with the blade aimed at `b`. */
const aim = (p: Pose, b: number): Pose => bladeFor(p, B0, b, false);

interface Key {
  f: number;
  p: Pose;
  e?: EaseName;
  b?: number;
  bl?: number;
}

/** Animation keys with blade aiming. Missing pose fields carry over, the same way the engine reads keys. */
function anim(keys: Key[], loop?: number): AnimDef {
  let prev = B0;
  const out: AnimKey[] = [];
  for (const k of keys) {
    let p = k.p;
    if (k.b !== undefined) p = bladeFor(p, prev, k.b, false);
    else if (k.bl !== undefined) p = bladeFor(p, prev, k.bl, true);
    prev = resolvePose(rig, p, prev);
    out.push(k.e ? { f: k.f, p, e: k.e } : { f: k.f, p });
  }
  return loop ? { keys: out, loop } : { keys: out };
}

// ---------------------------------------------------------------- hitboxes

type HitOpts = Omit<HitboxDef, 'f' | 'bone' | 'along' | 'r'>;

/** One sword swing: the tip (sweet spot) first so it wins ties, then the mid blade and the hilt. */
function sword(f: readonly [number, number], tip: HitOpts, sour: HitOpts, size = 1): HitboxDef[] {
  return [
    hb(f, { bone: 'wpn', along: TIP, r: 2.1 * size, fx: 'slash', hitlag: 1.25, sweet: true, ...tip }),
    hb(f, { bone: 'wpn', along: MID, r: 2.5 * size, fx: 'slash', hitlag: 0.7, ...sour }),
    hb(f, { bone: 'handN', r: 2.2 * size, hitlag: 0.7, ...sour }),
  ];
}

// ---------------------------------------------------------------- stock poses

const GH: P2 = [-0.3, hs * 0.9];
const AH: P2 = [0, hs];
const CH: P2 = [-0.6, L * 0.5];

/** Ready guard: a fencer's stance, blade forward and a little up, back arm raised. */
const guardPose = (breathe = 0): Pose =>
  aim({
    hip: [GH[0], GH[1] - breathe], torso: 8, head: -8,
    armN: [3.6, 8.1 - breathe], armF: [-2.9, 11.6 - breathe], bendF: 1,
    legN: [L * 0.42, 0], legF: [-L * 0.4, 0],
    rot: 0, sx: 1, sy: 1,
  }, 22);
const GUARD = guardPose();

const AIR: Pose = aim({
  hip: AH, torso: 6, head: -6,
  armN: [3.3, 8.7], armF: [-2.4, 11.0], bendF: 1,
  legN: [L * 0.28, L * 0.25], legF: [-L * 0.12, L * 0.12],
  rot: 0, sx: 1, sy: 1,
}, -18);

const CROUCH: Pose = aim({
  hip: CH, torso: 26, head: -14,
  armN: [A * 0.7, L * 0.5 + T * 0.45], armF: [A * 0.15, L * 0.5 + T * 0.85],
  legN: [L * 0.38, 0], legF: [-L * 0.36, 0],
  rot: 0, sx: 1, sy: 1,
}, 4);

/** On her back, sword arm along her side, blade flat on the floor toward her feet. */
const LYING: Pose = { hip: [0, 0.4], torso: 0, head: 10, rot: -90, armN: { a: [12, 8] }, armF: { a: [120, 40] }, legN: { a: [8, 15] }, legF: { a: [-6, 30] } };
/** Helpless fall after the up special: limp, blade hanging. */
const HELPLESS: Pose = { hip: AH, torso: -6, head: 12, armN: [2.4, 6.6], armF: [-2.2, 7.6], bendF: 1, legN: [L * 0.1, L * 0.05], legF: [-L * 0.1, L * 0.1], rot: -8, face: 'dizzy' };

// ---------------------------------------------------------------- ground moves

const J1: P2 = [0.4, hs * 0.88];
const J1END: Pose = { hip: J1, torso: 14, head: -10, armN: R(J1, 14, 36, 1.0), armF: [-2.6, 11.0], bendF: 1, legN: [L * 0.52, 0], legF: [-L * 0.4, 0] };
const J2: P2 = [1.0, hs * 0.86];
const FT0: P2 = [-0.5, hs * 0.84];
const FT1: P2 = [1.3, hs * 0.84];
const UT: P2 = [0.6, hs * 0.92];
const DT: P2 = [0.6, L * 0.42];
const DA: P2 = [0.8, hs * 0.8];
const FS0: P2 = [-0.9, hs * 0.86];
const FS1: P2 = [1.7, hs * 0.8];
const US0: P2 = [0.2, L * 0.58];
const US1: P2 = [0, hs * 1.02];
const DS: P2 = [-0.2, L * 0.5];
const DS1: P2 = [0.4, L * 0.47];

const groundMoves: Record<string, MoveDef> = {
  jab1: {
    name: 'Flick Cut',
    len: 25,
    chain: [{ into: 'jab2', from: 11, to: 25, on: 'attack' }],
    hit: [
      hb([5, 6], { bone: 'wpn', along: TIP, r: 2.1, dmg: 5, ang: 361, bkb: 30, kbg: 12, hitlag: 1.25, fx: 'slash', sweet: true }),
      // The very end of the tip pulls far targets in so the second cut connects.
      hb([5, 6], { bone: 'wpn', along: W + 0.8, r: 1.3, dmg: 5, ang: 180, bkb: 30, kbg: 12, hitlag: 1.25, fx: 'slash', sweet: true }),
      hb([5, 6], { bone: 'wpn', along: MID, r: 2.4, dmg: 3, ang: 361, bkb: 30, kbg: 15, hitlag: 0.7, fx: 'slash' }),
      hb([5, 6], { bone: 'handN', r: 2.1, dmg: 3, ang: 361, bkb: 30, kbg: 15, hitlag: 0.7 }),
    ],
    trail: { bone: 'wpn', f: [4, 8] },
    anim: anim([
      { f: 0, p: GUARD },
      { f: 3, p: { hip: [0, hs * 0.9], torso: 10, head: -8, armN: R([0, hs * 0.9], 10, -35, 0.82), armF: [-2.6, 11.4], bendF: 1, legN: [L * 0.45, 0], legF: [-L * 0.38, 0], face: 'focus' }, b: -50, e: 'out' },
      { f: 5, p: { hip: J1, torso: 18, head: -14, armN: R(J1, 18, -6, 1.04), legN: [L * 0.52, 0], face: 'focus' }, b: -4 },
      { f: 6, p: { armN: R(J1, 18, 16, 1.04), face: 'focus' }, b: 26 },
      { f: 9, p: { ...J1END, face: 'focus' }, b: 56, e: 'out' },
      { f: 15, p: { face: 'focus' } },
      { f: 25, p: GUARD, e: 'inOut' },
    ]),
  },
  jab2: {
    name: 'Return Cut',
    len: 28,
    hit: sword([4, 5], { dmg: 6, ang: 45, bkb: 62, kbg: 75 }, { dmg: 4, ang: 45, bkb: 62, kbg: 75 }),
    trail: { bone: 'wpn', f: [3, 7] },
    anim: anim([
      { f: 0, p: J1END, b: 56 },
      { f: 2, p: { hip: [0.6, hs * 0.92], torso: 4, head: -10, armN: R([0.6, hs * 0.92], 4, 50, 0.98), face: 'shout' }, b: 104, e: 'out' },
      { f: 4, p: { hip: J2, torso: 20, head: -14, armN: R(J2, 20, 20, 1.04), legN: [L * 0.58, 0], legF: [-L * 0.42, 0], face: 'shout' }, b: 14 },
      { f: 5, p: { armN: R(J2, 20, -10, 1.04), face: 'shout' }, b: -20 },
      { f: 8, p: { torso: 24, armN: R(J2, 24, -34, 1.0), face: 'shout' }, b: -42, e: 'out' },
      { f: 16, p: { face: 'shout' } },
      { f: 28, p: GUARD, e: 'inOut' },
    ]),
  },
  ftilt: {
    name: 'Rising Arc',
    len: 33,
    hit: sword([8, 11], { dmg: 12, ang: 361, bkb: 55, kbg: 85 }, { dmg: 9, ang: 361, bkb: 30, kbg: 70 }),
    trail: { bone: 'wpn', f: [7, 13] },
    anim: anim([
      { f: 0, p: GUARD },
      { f: 4, p: { hip: FT0, torso: 2, head: -4, armN: R(FT0, 2, -58, 0.84), armF: [-3.0, 10.6], bendF: 1, legN: [L * 0.4, 0], legF: [-L * 0.44, 0], face: 'focus' }, b: -38, e: 'out' },
      { f: 7, p: { hip: [0.6, hs * 0.86], torso: 8, head: -6, armN: R([0.6, hs * 0.86], 8, -42, 1.0), legN: [L * 0.55, 0], face: 'focus' }, b: -34, e: 'in' },
      { f: 8, p: { hip: FT1, torso: 12, head: -10, armN: R(FT1, 12, -22, 1.04), armF: [-3.4, 10.4], legN: [L * 0.64, 0], legF: [-L * 0.46, 0], face: 'shout' }, b: -16 },
      { f: 9, p: { armN: R(FT1, 12, 0, 1.04), face: 'shout' }, b: 10 },
      { f: 10, p: { torso: 10, armN: R(FT1, 10, 18, 1.04), face: 'shout' }, b: 38 },
      { f: 11, p: { torso: 8, armN: R(FT1, 8, 32, 1.04), face: 'shout' }, b: 62 },
      { f: 14, p: { torso: 6, armN: R(FT1, 6, 40, 1.0), face: 'shout' }, b: 82, e: 'out' },
      { f: 21, p: { face: 'focus' } },
      { f: 33, p: GUARD, e: 'inOut' },
    ]),
  },
  utilt: {
    name: 'Sky Arc',
    len: 33,
    hit: [
      ...sword([6, 8], { dmg: 10, ang: 100, bkb: 52, kbg: 100 }, { dmg: 6, ang: 100, bkb: 65, kbg: 100 }),
      ...sword([9, 12], { dmg: 10, ang: 90, bkb: 52, kbg: 100 }, { dmg: 5, ang: 90, bkb: 65, kbg: 100 }),
    ],
    trail: { bone: 'wpn', f: [5, 13] },
    anim: anim([
      { f: 0, p: GUARD },
      { f: 4, p: { hip: [0.3, hs * 0.84], torso: 16, head: -6, armN: R([0.3, hs * 0.84], 16, -28, 0.9), armF: [-2.2, 10.0], bendF: 1, legN: [L * 0.38, 0], legF: [-L * 0.38, 0], face: 'focus' }, b: -20, e: 'out' },
      { f: 6, p: { hip: UT, torso: 4, head: -10, armN: R(UT, 4, 30, 1.04), armF: [-3.0, 8.6], legN: [L * 0.34, 0], legF: [-L * 0.36, 0], face: 'shout' }, b: 40 },
      { f: 7, p: { torso: -6, head: -14, armN: R(UT, -6, 55, 1.04), face: 'shout' }, b: 72 },
      { f: 8, p: { torso: -14, head: -16, armN: R(UT, -14, 74, 1.04), face: 'shout' }, b: 100 },
      { f: 9, p: { torso: -20, head: -18, armN: R(UT, -20, 85, 1.04), face: 'shout' }, b: 124 },
      { f: 10, p: { torso: -24, head: -20, armN: R(UT, -24, 90, 1.04), face: 'shout' }, b: 146 },
      { f: 12, p: { torso: -26, head: -20, armN: R(UT, -26, 92, 1.04), face: 'shout' }, b: 168 },
      { f: 16, p: { torso: -22, armN: R(UT, -22, 92, 0.98), face: 'shout' }, b: 188, e: 'out' },
      { f: 22, p: { face: 'focus' } },
      { f: 33, p: GUARD, e: 'inOut' },
    ]),
  },
  dtilt: {
    name: 'Low Lunge',
    len: 23,
    hit: sword([7, 8], { dmg: 10, ang: 30, bkb: 50, kbg: 40 }, { dmg: 7, ang: 30, bkb: 40, kbg: 40 }),
    trail: { bone: 'wpn', f: [6, 9] },
    anim: anim([
      { f: 0, p: CROUCH },
      { f: 4, p: { hip: [-0.5, L * 0.46], torso: 30, head: -14, armN: R([-0.5, L * 0.46], 30, -100, 0.72), armF: [-1.0, 7.6], legN: [L * 0.42, 0], legF: [-L * 0.42, 0], face: 'focus' }, b: -8, e: 'out' },
      { f: 7, p: { hip: DT, torso: 38, head: -24, armN: R(DT, 38, -22, 1.04), armF: [-2.8, 6.8], legN: [L * 0.66, 0], legF: [-L * 0.5, 0], face: 'shout' }, b: -11, e: 'out' },
      { f: 8, p: { armN: R(DT, 38, -25, 1.04), face: 'shout' }, b: -13 },
      { f: 13, p: { face: 'shout' } },
      { f: 23, p: CROUCH, e: 'inOut' },
    ]),
  },
  dashAttack: {
    name: 'Swallow Rush',
    len: 49,
    edgeStop: true,
    traction: 0.8,
    vel: [{ f: 1, vx: 1.9, set: true }],
    hit: [
      hb([13, 16], { bone: 'wpn', along: TIP, r: 2.2, dmg: 13, ang: 45, bkb: 93, kbg: 58, hitlag: 1.25, fx: 'slash', sweet: true }),
      hb([13, 16], { bone: 'wpn', along: MID, r: 2.5, dmg: 10, ang: 45, bkb: 70, kbg: 55, hitlag: 0.7, fx: 'slash' }),
      hb([13, 16], { bone: 'handN', r: 2.3, dmg: 9, ang: 361, bkb: 35, kbg: 60, hitlag: 0.7 }),
    ],
    trail: { bone: 'wpn', f: [12, 20] },
    // A deep running lunge with the blade low, then a rising cut that carries her up onto the front toes.
    anim: anim([
      { f: 0, p: { hip: [0.6, hs * 0.86], torso: 20, head: -16, armN: [4.2, 7.6], armF: [-2.8, 9.8], bendF: 1, legN: [L * 0.5, 0], legF: [-L * 0.5, L * 0.3] }, b: -16 },
      { f: 8, p: { hip: [0.4, hs * 0.7], torso: 24, head: -14, armN: R([0.4, hs * 0.7], 24, -60, 0.9), armF: [-3.2, 8.4], legN: [L * 0.78, 0], legF: [-L * 0.62, 0], face: 'focus' }, b: -24, e: 'out' },
      { f: 12, p: { hip: [0.6, hs * 0.72], torso: 22, head: -14, armN: R([0.6, hs * 0.72], 22, -46, 1.0), face: 'focus' }, b: -30, e: 'in' },
      { f: 13, p: { hip: DA, torso: 16, armN: R(DA, 16, -24, 1.04), armF: [-3.0, 9.8], legN: [L * 0.72, 0], legF: [-L * 0.56, 0], face: 'shout' }, b: -16 },
      { f: 14, p: { torso: 10, armN: R(DA, 10, 2, 1.04), face: 'shout' }, b: 18 },
      { f: 15, p: { hip: [0.9, hs * 0.86], torso: 4, armN: R([0.9, hs * 0.86], 4, 22, 1.04), face: 'shout' }, b: 52 },
      { f: 16, p: { hip: [1.0, hs * 0.94], torso: -2, head: -16, armN: R([1.0, hs * 0.94], -2, 38, 1.04), legN: [L * 0.42, 0], legF: [-L * 0.85, L * 0.36], face: 'shout' }, b: 84 },
      { f: 21, p: { hip: [1.0, hs * 0.97], torso: -6, head: -18, armN: R([1.0, hs * 0.97], -6, 48, 1.0), legN: [L * 0.32, 0], legF: [-L * 0.8, L * 0.52], face: 'shout' }, b: 100, e: 'out' },
      { f: 34, p: { hip: [0.4, hs * 0.86], torso: 8, head: -10, armN: [3.6, 9.4], armF: [-2.8, 10.4], legN: [L * 0.42, 0], legF: [-L * 0.4, 0], face: 'focus' }, b: 50, e: 'inOut' },
      { f: 49, p: GUARD, e: 'inOut' },
    ]),
  },
  fsmash: {
    name: 'Falling Talon',
    len: 51,
    charge: { f: 3 },
    hit: sword([10, 13], { dmg: 18, ang: 361, bkb: 80, kbg: 80, hitlag: 1.5 }, { dmg: 13, ang: 361, bkb: 48, kbg: 75 }, 1.1),
    trail: { bone: 'wpn', f: [9, 15], width: 3 },
    anim: anim([
      { f: 0, p: GUARD },
      // The hand drops and swings back past the hip, so the blade circles behind her into the wind-up.
      { f: 1, p: { hip: [-0.5, hs * 0.88], torso: 4, head: 0, armN: R([-0.5, hs * 0.88], 4, -150, 1.0), face: 'focus' }, b: 200 },
      { f: 3, p: { hip: FS0, torso: 8, head: 6, armN: R(FS0, 8, 122, 1.04), armF: [2.4, 9.2], bendF: -1, legN: [L * 0.45, 0], legF: [-L * 0.48, 0], face: 'focus' }, b: 195, e: 'out' },
      { f: 8, p: { hip: [-1.1, hs * 0.85], torso: 6, armN: R([-1.1, hs * 0.85], 6, 128, 1.04), face: 'focus' }, b: 205, e: 'inOut' },
      { f: 9, p: { hip: [0.3, hs * 0.83], torso: 22, head: 6, armN: R([0.3, hs * 0.83], 22, 100, 1.04), face: 'shout' }, b: 150 },
      { f: 10, p: { hip: FS1, torso: 22, head: -20, armN: R(FS1, 22, 42, 1.04), armF: [-3.2, 8.6], bendF: 1, legN: [L * 0.8, 0], legF: [-L * 0.5, 0], face: 'shout' }, b: 62 },
      { f: 11, p: { torso: 24, armN: R(FS1, 24, 12, 1.04), face: 'shout' }, b: 18 },
      { f: 12, p: { torso: 28, armN: R(FS1, 28, -14, 1.04), face: 'shout' }, b: -14 },
      { f: 13, p: { torso: 30, armN: R(FS1, 30, -30, 1.04), face: 'shout' }, b: -30 },
      { f: 17, p: { torso: 30, armN: R(FS1, 30, -34, 1.0), face: 'shout' }, b: -32, e: 'out' },
      { f: 32, p: { face: 'focus' } },
      { f: 51, p: GUARD, e: 'inOut' },
    ]),
  },
  usmash: {
    name: 'Skyward Pierce',
    len: 58,
    charge: { f: 5 },
    hit: [
      hb([13, 17], { bone: 'wpn', along: TIP, r: 2.4, dmg: 17, ang: 90, bkb: 40, kbg: 95, hitlag: 1.5, fx: 'slash', sweet: true }),
      hb([13, 17], { bone: 'wpn', along: MID, r: 2.7, dmg: 13, ang: 89, bkb: 45, kbg: 90, hitlag: 0.7, fx: 'slash' }),
      hb([13, 17], { bone: 'handN', r: 2.4, dmg: 13, ang: 89, bkb: 45, kbg: 90, hitlag: 0.7 }),
      // Launcher at her feet: pops a close target up into the blade.
      hb([13, 14], { x: 3.6, y: 2.2, r: 3.4, dmg: 3, ang: 125, bkb: 0, kbg: 100, fkb: 155, wi: true, group: 1, fx: 'wind' }),
    ],
    trail: { bone: 'wpn', f: [11, 17], width: 3 },
    anim: anim([
      { f: 0, p: GUARD },
      { f: 5, p: { hip: US0, torso: 22, head: -8, armN: R(US0, 22, -40, 0.8), armF: [A * 0.1, L * 0.58 + 3.4], legN: [L * 0.42, 0], legF: [-L * 0.42, 0], face: 'focus' }, b: -24, e: 'out' },
      { f: 10, p: { hip: [0.2, L * 0.56], torso: 24, armN: R([0.2, L * 0.56], 24, -42, 0.8), face: 'focus' }, b: -22, e: 'inOut' },
      { f: 12, p: { hip: [0.1, hs * 0.94], torso: 14, head: 2, armN: R([0.1, hs * 0.94], 14, 30, 1.0), armF: [-2.6, 9.0], legN: [L * 0.25, 0], legF: [-L * 0.3, 0], face: 'shout' }, b: 70 },
      { f: 13, p: { hip: US1, torso: 16, head: 4, armN: R(US1, 16, 96, 1.04), armF: [-2.8, 8.8], legN: [L * 0.18, 0], legF: [-L * 0.22, 0], sy: 1.04, face: 'shout' }, b: 90 },
      { f: 17, p: { armN: R(US1, 16, 97, 1.04), sy: 1, face: 'shout' }, b: 91 },
      { f: 27, p: { face: 'shout' } },
      // The sword snaps down in one frame, so the arm never crosses her face on a drawn frame.
      { f: 28, p: { armN: R(US1, 16, 97, 1.04), face: 'shout' }, b: 91 },
      { f: 29, p: { hip: [0, hs * 0.96], torso: 15, head: 8, armN: R([0, hs * 0.96], 15, 28, 0.98), face: 'focus' }, b: 66 },
      { f: 32, p: { hip: [0, hs * 0.94], torso: 14, head: 10, armN: R([0, hs * 0.94], 14, 24, 0.95), face: 'focus' }, b: 64, e: 'inOut' },
      { f: 42, p: { hip: [0, hs * 0.92], torso: 8, head: -8, armN: [3.4, 9.6], face: 'focus' }, b: 50, e: 'inOut' },
      { f: 58, p: GUARD, e: 'inOut' },
    ]),
  },
  dsmash: {
    name: 'Twin Sweep',
    len: 55,
    charge: { f: 4 },
    hit: [
      ...sword([6, 7], { dmg: 12, ang: 361, bkb: 57, kbg: 88, hitlag: 1.5 }, { dmg: 8, ang: 361, bkb: 60, kbg: 88 }),
      ...sword([21, 23], { dmg: 17, ang: 361, bkb: 50, kbg: 92, hitlag: 1.5, dir: 'back', group: 1 }, { dmg: 12, ang: 361, bkb: 40, kbg: 88, dir: 'back', group: 1 }),
    ],
    trail: { bone: 'wpn', f: [5, 24] },
    anim: anim([
      { f: 0, p: GUARD },
      { f: 4, p: { hip: DS, torso: 30, head: -16, armN: R(DS, 30, -55, 0.86), armF: [-2.6, 7.4], legN: [L * 0.5, 0], legF: [-L * 0.48, 0], face: 'focus' }, b: -16, e: 'out' },
      { f: 6, p: { hip: DS1, torso: 36, head: -20, armN: R(DS1, 36, -30, 1.04), legN: [L * 0.6, 0], face: 'shout' }, b: -8 },
      { f: 7, p: { armN: R(DS1, 36, -14, 1.04), face: 'shout' }, b: 2 },
      { f: 11, p: { armN: R(DS1, 36, -6, 1.0), face: 'shout' }, b: 8, e: 'out' },
      // Turn around (the mirror squeezes through zero) and sweep the other side.
      { f: 14, p: { hip: DS, torso: 30, armN: R(DS, 30, -55, 0.86), sx: 0.2, face: 'focus' }, bl: -16, e: 'inOut' },
      { f: 17, p: { sx: -1, face: 'focus' }, bl: -16, e: 'out' },
      { f: 20, p: { face: 'focus' } },
      { f: 21, p: { hip: DS1, torso: 36, head: -20, armN: R(DS1, 36, -30, 1.04), legN: [L * 0.6, 0], face: 'shout' }, bl: -8 },
      { f: 22, p: { armN: R(DS1, 36, -20, 1.04), face: 'shout' }, bl: -3 },
      { f: 23, p: { armN: R(DS1, 36, -12, 1.04), face: 'shout' }, bl: 2 },
      { f: 28, p: { armN: R(DS1, 36, -6, 1.0), face: 'shout' }, bl: 8, e: 'out' },
      { f: 40, p: { hip: [0, hs * 0.8], torso: 18, armN: [3.4, 7.8], armF: [-2.4, 10.0], bendF: 1, legN: [L * 0.4, 0], legF: [-L * 0.4, 0], sx: -1, face: 'focus' }, bl: 10, e: 'inOut' },
      { f: 46, p: { sx: 0.1 }, e: 'in' },
      { f: 50, p: { ...GUARD, sx: 1 }, e: 'out' },
      { f: 55, p: GUARD },
    ]),
  },
};

// ---------------------------------------------------------------- aerials

const airMoves: Record<string, MoveDef> = {
  nair: {
    name: 'Gale Wheel',
    air: true,
    len: 49,
    landLag: 7,
    autoCancel: [1, 46],
    hit: [
      ...sword([6, 7], { dmg: 5, ang: 80, bkb: 35, kbg: 50, wi: true }, { dmg: 3.5, ang: 80, bkb: 45, kbg: 50, wi: true }),
      ...sword([15, 21], { dmg: 9.5, ang: 361, bkb: 60, kbg: 100, group: 1 }, { dmg: 7, ang: 361, bkb: 50, kbg: 90, group: 1 }),
    ],
    trail: { bone: 'wpn', f: [5, 22] },
    anim: anim([
      { f: 0, p: AIR },
      { f: 4, p: { hip: AH, torso: 10, head: -6, armN: R(AH, 10, -50, 0.9), armF: [-2.6, 10.6], bendF: 1, legN: [L * 0.35, L * 0.3], legF: [-L * 0.1, L * 0.2], face: 'focus' }, b: -60, e: 'out' },
      { f: 6, p: { torso: 4, armN: R(AH, 4, -12, 1.04), face: 'shout' }, b: -4 },
      { f: 7, p: { torso: 0, armN: R(AH, 0, 26, 1.04), face: 'shout' }, b: 40 },
      { f: 10, p: { torso: -4, armN: R(AH, -4, 40, 1.0), face: 'shout' }, b: 64, e: 'out' },
      // Second hit: a backflip with the blade held out, so the tip draws a full circle.
      { f: 14, p: { torso: 8, armN: R(AH, 8, 24, 1.04), legN: [L * 0.42, L * 0.5], legF: [L * 0.18, L * 0.4], rot: 0, face: 'focus' }, b: 32, e: 'inOut' },
      { f: 16, p: { rot: -80, face: 'shout' } },
      { f: 18, p: { rot: -180, face: 'shout' } },
      { f: 20, p: { rot: -280, face: 'shout' } },
      { f: 22, p: { rot: -360, face: 'shout' } },
      { f: 27, p: { torso: 6, armN: R(AH, 6, 0, 0.95), legN: [L * 0.3, L * 0.28], legF: [-L * 0.1, L * 0.14], rot: -360, face: 'focus' }, b: 10, e: 'out' },
      { f: 49, p: { ...AIR, rot: -360 }, e: 'inOut' },
    ]),
  },
  fair: {
    name: 'Crescent',
    air: true,
    len: 37,
    landLag: 10,
    autoCancel: [1, 35],
    hit: sword([6, 8], { dmg: 11.5, ang: 361, bkb: 40, kbg: 80 }, { dmg: 8, ang: 361, bkb: 40, kbg: 80 }),
    trail: { bone: 'wpn', f: [5, 10] },
    anim: anim([
      { f: 0, p: AIR },
      { f: 3, p: { hip: AH, torso: 6, head: 6, armN: R(AH, 6, 118, 1.04), armF: [2.4, 9.0], bendF: -1, legN: [L * 0.36, L * 0.32], legF: [-L * 0.14, L * 0.14], face: 'focus' }, b: 190, e: 'out' },
      { f: 5, p: { torso: 8, head: 0, armN: R(AH, 8, 110, 1.04), face: 'focus' }, b: 150 },
      { f: 6, p: { torso: 12, head: -20, armN: R(AH, 12, 48, 1.04), armF: [-2.6, 9.6], bendF: 1, face: 'shout' }, b: 66 },
      { f: 7, p: { torso: 16, armN: R(AH, 16, 10, 1.04), face: 'shout' }, b: 10 },
      { f: 8, p: { torso: 18, armN: R(AH, 18, -26, 1.04), face: 'shout' }, b: -38 },
      { f: 11, p: { torso: 16, armN: R(AH, 16, -44, 1.0), legN: [L * 0.32, L * 0.22], legF: [-L * 0.2, L * 0.16], face: 'shout' }, b: -56, e: 'out' },
      { f: 22, p: { face: 'focus' } },
      { f: 37, p: AIR, e: 'inOut' },
    ]),
  },
  bair: {
    name: 'Turning Crescent',
    air: true,
    len: 39,
    landLag: 10,
    autoCancel: [3, 31],
    // She swings behind herself and ends the move facing that way.
    script: (f, frame) => {
      if (frame === 12) f.facing = f.facing === 1 ? -1 : 1;
    },
    hit: sword([7, 11], { dmg: 12.5, ang: 361, bkb: 40, kbg: 94, dir: 'back' }, { dmg: 9, ang: 361, bkb: 40, kbg: 85, dir: 'back' }),
    trail: { bone: 'wpn', f: [6, 13] },
    anim: anim([
      { f: 0, p: AIR },
      // Keys from frame 5 are drawn mirrored (sx -1): the swing is written as if forward and lands behind her.
      { f: 3, p: { hip: AH, torso: 6, head: 6, armN: R(AH, 6, 118, 1.04), armF: [2.4, 9.0], bendF: -1, legN: [L * 0.34, L * 0.34], legF: [-L * 0.1, L * 0.16], sx: 0.15, face: 'focus' }, bl: 190, e: 'in' },
      { f: 5, p: { sx: -1, face: 'focus' }, bl: 190, e: 'out' },
      // The arm passes her face between frames 6 and 7, the same way as the forward air.
      { f: 6, p: { torso: 8, head: 0, armN: R(AH, 8, 110, 1.04), face: 'focus' }, bl: 150 },
      { f: 7, p: { torso: 12, head: -20, armN: R(AH, 12, 50, 1.04), armF: [-2.6, 9.6], bendF: 1, face: 'shout' }, bl: 66 },
      { f: 8, p: { torso: 14, head: -16, armN: R(AH, 14, 24, 1.04), face: 'shout' }, bl: 26 },
      { f: 9, p: { torso: 16, armN: R(AH, 16, -6, 1.04), face: 'shout' }, bl: -12 },
      { f: 10, p: { torso: 16, armN: R(AH, 16, -30, 1.04), face: 'shout' }, bl: -42 },
      { f: 11, p: { torso: 16, armN: R(AH, 16, -44, 1.04), face: 'shout' }, bl: -58 },
      // Facing flips on frame 12 (script); the mirror flips back on the same frame, so nothing jumps.
      { f: 12, p: { sx: 1, face: 'shout' }, e: 'step' },
      { f: 16, p: { torso: 14, armN: R(AH, 14, -50, 1.0), face: 'shout' }, bl: -64, e: 'out' },
      { f: 26, p: { face: 'focus' } },
      { f: 39, p: AIR, e: 'inOut' },
    ]),
  },
  uair: {
    name: 'Halo Arc',
    air: true,
    len: 45,
    landLag: 8,
    autoCancel: [3, 37],
    hit: sword([5, 9], { dmg: 13, ang: 90, bkb: 40, kbg: 84 }, { dmg: 9.5, ang: 80, bkb: 40, kbg: 80 }),
    trail: { bone: 'wpn', f: [4, 11] },
    anim: anim([
      { f: 0, p: AIR },
      { f: 3, p: { hip: AH, torso: 10, head: -4, armN: R(AH, 10, 0, 0.95), armF: [-2.4, 9.8], bendF: 1, legN: [L * 0.38, L * 0.34], legF: [-L * 0.1, L * 0.18], face: 'focus' }, b: 6, e: 'out' },
      { f: 5, p: { torso: -2, head: -12, armN: R(AH, -2, 34, 1.04), rot: -4, face: 'shout' }, b: 44 },
      { f: 6, p: { torso: -10, head: -16, armN: R(AH, -10, 58, 1.04), rot: -8, face: 'shout' }, b: 76 },
      { f: 7, p: { torso: -16, head: -18, armN: R(AH, -16, 76, 1.04), rot: -12, face: 'shout' }, b: 106 },
      { f: 8, p: { torso: -22, head: -20, armN: R(AH, -22, 86, 1.04), rot: -14, face: 'shout' }, b: 134 },
      { f: 9, p: { torso: -26, head: -20, armN: R(AH, -26, 92, 1.04), rot: -16, face: 'shout' }, b: 160 },
      { f: 13, p: { torso: -24, armN: R(AH, -24, 94, 0.98), rot: -14, face: 'shout' }, b: 182, e: 'out' },
      { f: 26, p: { torso: 2, head: -6, armN: [2.8, 9.8], rot: 0, face: 'focus' }, b: 30, e: 'inOut' },
      { f: 45, p: AIR, e: 'inOut' },
    ]),
  },
  dair: {
    name: 'Talon Drop',
    air: true,
    len: 59,
    landLag: 14,
    autoCancel: [3, 54],
    hit: [
      // Frame 11: the tip points straight down and spikes.
      hb([11, 11], { bone: 'wpn', along: TIP, r: 2.2, dmg: 15, ang: 270, bkb: 20, kbg: 80, hitlag: 1.4, fx: 'slash', sweet: true }),
      ...sword([9, 13], { dmg: 14, ang: 361, bkb: 20, kbg: 80 }, { dmg: 12, ang: 361, bkb: 30, kbg: 70 }),
    ],
    trail: { bone: 'wpn', f: [8, 15] },
    anim: anim([
      { f: 0, p: AIR },
      { f: 5, p: { hip: AH, torso: -6, head: -2, armN: R(AH, -6, 30, 0.95), armF: [-2.6, 10.4], bendF: 1, legN: [L * 0.48, L * 0.58], legF: [L * 0.26, L * 0.5], face: 'focus' }, b: 70, e: 'out' },
      { f: 8, p: { torso: 2, armN: R(AH, 2, -18, 1.04), face: 'focus' }, b: -10 },
      { f: 9, p: { torso: 6, head: 8, armN: R(AH, 6, -42, 1.04), face: 'shout' }, b: -40 },
      { f: 10, p: { torso: 6, armN: R(AH, 6, -66, 1.04), face: 'shout' }, b: -66 },
      { f: 11, p: { torso: 4, armN: R(AH, 4, -90, 1.04), face: 'shout' }, b: -90 },
      { f: 12, p: { torso: 0, armN: R(AH, 0, -114, 1.04), face: 'shout' }, b: -116 },
      { f: 13, p: { torso: -4, armN: R(AH, -4, -136, 1.04), face: 'shout' }, b: -140 },
      { f: 17, p: { torso: -6, armN: R(AH, -6, -150, 0.98), face: 'shout' }, b: -162, e: 'out' },
      { f: 34, p: { face: 'focus' } },
      { f: 59, p: AIR, e: 'inOut' },
    ]),
  },
};

// ---------------------------------------------------------------- specials

const NB0: P2 = [-1.4, hs * 0.84];
const NB1: P2 = [2.4, hs * 0.72];
/** Neutral special: shield damage that the engine's charge does not scale. Added by the move script. */
const NB_SHIELD_EXTRA = 46;

/** Side special parts: holding up or down when pressing special picks the high or low next part. */
const dance = (next: string, from: number, to: number) => [
  { into: next + 'Hi', from, to, on: 'special' as const, dir: 'up' as const },
  { into: next + 'Lo', from, to, on: 'special' as const, dir: 'down' as const },
  { into: next, from, to, on: 'special' as const },
];
const SB: P2 = [0.6, hs * 0.88];
const SBL: P2 = [0.6, L * 0.6];
const SBH: P2 = [0.4, hs * 0.96];
const sbAir = { gravity: 0.6, drift: 0.5 };

/** Light ground step for each dance part. */
const sbStep = (k: number): MoveDef['script'] => (f, frame) => {
  if (frame === 2 && f.grounded) f.vx = 0.7 * k * f.facing;
};

const SB1_END: Pose = { hip: SB, torso: 8, head: -10, armN: R(SB, 8, 40, 1.0), armF: [-2.8, 10.8], bendF: 1, legN: [L * 0.5, 0], legF: [-L * 0.42, 0] };
const SB2_END: Pose = { hip: SB, torso: 22, head: -14, armN: R(SB, 22, -36, 1.0), armF: [-2.8, 10.0], bendF: 1, legN: [L * 0.52, 0], legF: [-L * 0.42, 0] };
const SB3_END: Pose = { hip: SB, torso: 6, head: -10, armN: R(SB, 6, 40, 1.0), armF: [-2.8, 10.8], bendF: 1, legN: [L * 0.5, 0], legF: [-L * 0.42, 0] };

function sbPart1(len: number): MoveDef {
  return {
    name: 'Gale Dance I',
    special: true,
    len,
    ...sbAir,
    chain: dance('sspecial2', 12, Math.min(32, len)),
    hit: [
      hb([9, 11], { bone: 'wpn', along: TIP, r: 2.1, dmg: 3, ang: 90, bkb: 25, kbg: 30, wi: true, hitlag: 1.25, fx: 'slash', sweet: true }),
      hb([9, 11], { bone: 'wpn', along: MID, r: 2.5, dmg: 2.5, ang: 361, bkb: 25, kbg: 30, wi: true, hitlag: 0.7, fx: 'slash' }),
      hb([9, 11], { bone: 'handN', r: 2.2, dmg: 2.5, ang: 361, bkb: 25, kbg: 30, wi: true, hitlag: 0.7 }),
    ],
    trail: { bone: 'wpn', f: [8, 12] },
    anim: anim([
      { f: 0, p: GUARD },
      { f: 6, p: { hip: [0, hs * 0.86], torso: 14, head: -10, armN: R([0, hs * 0.86], 14, -45, 0.88), armF: [-2.6, 10.8], bendF: 1, legN: [L * 0.45, 0], legF: [-L * 0.4, 0], face: 'focus' }, b: -50, e: 'out' },
      { f: 9, p: { hip: SB, torso: 16, head: -12, armN: R(SB, 16, -24, 1.04), legN: [L * 0.52, 0], face: 'shout' }, b: -22 },
      { f: 10, p: { torso: 12, armN: R(SB, 12, 4, 1.04), face: 'shout' }, b: 12 },
      { f: 11, p: { torso: 10, armN: R(SB, 10, 26, 1.04), face: 'shout' }, b: 42 },
      { f: 14, p: { ...SB1_END, face: 'focus' }, b: 64, e: 'out' },
      { f: len, p: GUARD, e: 'inOut' },
    ]),
  };
}

const COUNTER_STANCE: Pose = { hip: [-0.6, hs * 0.86], torso: 2, head: -4, armN: [3.4, 9.4], armF: [-2.6, 9.0], bendF: 1, legN: [L * 0.36, 0], legF: [-L * 0.42, 0] };

const specials: Record<string, MoveDef> = {
  nspecial: {
    name: 'Shatterpoint',
    special: true,
    len: 50,
    charge: { f: 11, max: 60 },
    chargeMult: 2.7,
    shieldMult: 3.9,
    gravity: 0.6,
    drift: 0.4,
    // A full charge breaks any shield: the engine scales damage with charge but not shield damage, so add the rest here.
    script: (f, frame, m) => {
      if (frame === 18 && f.grounded) f.vx = 0.9 * f.facing;
      if (frame !== 21 || f.chargeFrames <= 0) return;
      const k = Math.min(1, f.chargeFrames / 60);
      for (const o of m.fighters) {
        if (o === f || o.state !== 'shieldStun' || !f.hitList.has(o.id)) continue;
        o.shield -= NB_SHIELD_EXTRA * k;
        if (o.shield <= 0) o.breakShield(m);
      }
    },
    hit: [
      hb([19, 20], { bone: 'wpn', along: TIP, r: 2.2, dmg: 9, ang: 361, bkb: 60, kbg: 100, hitlag: 2, fx: 'slash', sweet: true }),
      hb([19, 20], { bone: 'wpn', along: MID, r: 2.4, dmg: 8, ang: 361, bkb: 30, kbg: 90, hitlag: 1.4, fx: 'slash' }),
      hb([19, 20], { bone: 'handN', r: 2.2, dmg: 8, ang: 361, bkb: 30, kbg: 90, hitlag: 1.4 }),
    ],
    trail: { bone: 'wpn', f: [17, 21], width: 2.6 },
    anim: anim([
      { f: 0, p: GUARD },
      { f: 7, p: { hip: NB0, torso: -6, head: -2, armN: [-0.4, 8.9], armF: [-3.6, 11.2], bendF: 1, legN: [L * 0.42, 0], legF: [-L * 0.5, 0], face: 'focus' }, b: 4, e: 'out' },
      { f: 11, p: { hip: [-1.7, hs * 0.82], torso: -10, armN: [-1.0, 9.0], face: 'focus' }, b: 6, e: 'inOut' },
      { f: 17, p: { hip: [0, hs * 0.8], torso: 8, head: -8, armN: R([0, hs * 0.8], 8, 0, 0.75), face: 'shout' }, b: 0, e: 'in' },
      { f: 19, p: { hip: NB1, torso: 24, head: -18, armN: R(NB1, 24, -4, 1.04), armF: [-4.4, 8.8], legN: [L * 1.0, 0], legF: [-L * 0.55, 0], face: 'shout' }, b: -3 },
      { f: 21, p: { armN: R(NB1, 24, -4, 1.04), face: 'shout' }, b: -3 },
      { f: 34, p: { hip: [1.2, hs * 0.78], torso: 16, armN: [4.6, 7.4], face: 'focus' }, b: -10, e: 'inOut' },
      { f: 50, p: GUARD, e: 'inOut' },
    ]),
  },
  sspecial: { ...sbPart1(39), script: sbStep(1) },
  // In the air part 1 ends sooner, and the first use per airtime lifts her a little.
  sspecialAir: {
    ...sbPart1(29),
    script: (f, frame) => {
      if (frame === 1 && !f.grounded && !f.usedOnce.has('kestrel:dance')) {
        f.usedOnce.add('kestrel:dance');
        f.vy = Math.max(f.vy, 0.9);
        f.fastFalling = false;
      }
    },
  },
  sspecial2: {
    name: 'Gale Dance II',
    special: true,
    len: 38,
    ...sbAir,
    script: sbStep(0.8),
    chain: dance('sspecial3', 8, 31),
    hit: sword([5, 7], { dmg: 3, ang: 361, bkb: 30, kbg: 25, wi: true }, { dmg: 2.5, ang: 361, bkb: 30, kbg: 25, wi: true }),
    trail: { bone: 'wpn', f: [4, 8] },
    anim: anim([
      { f: 0, p: SB1_END, b: 64 },
      { f: 3, p: { torso: 4, armN: R(SB, 4, 50, 0.98), face: 'focus' }, b: 104, e: 'out' },
      { f: 5, p: { torso: 14, armN: R(SB, 14, 26, 1.04), face: 'shout' }, b: 36 },
      { f: 6, p: { torso: 18, armN: R(SB, 18, -2, 1.04), face: 'shout' }, b: -4 },
      { f: 7, p: { torso: 22, armN: R(SB, 22, -24, 1.04), face: 'shout' }, b: -30 },
      { f: 10, p: { ...SB2_END, face: 'focus' }, b: -46, e: 'out' },
      { f: 38, p: GUARD, e: 'inOut' },
    ]),
  },
  sspecial2Hi: {
    name: 'Gale Dance II (High)',
    special: true,
    len: 38,
    ...sbAir,
    script: sbStep(0.6),
    chain: dance('sspecial3', 8, 31),
    hit: sword([5, 7], { dmg: 3, ang: 80, bkb: 30, kbg: 25, wi: true }, { dmg: 2.5, ang: 80, bkb: 30, kbg: 25, wi: true }),
    trail: { bone: 'wpn', f: [4, 8] },
    anim: anim([
      { f: 0, p: SB1_END, b: 64 },
      { f: 3, p: { torso: 18, armN: R(SB, 18, -20, 0.95), face: 'focus' }, b: -30, e: 'out' },
      { f: 5, p: { hip: SBH, torso: 4, head: -14, armN: R(SBH, 4, 30, 1.04), face: 'shout' }, b: 46 },
      { f: 6, p: { torso: -6, head: -18, armN: R(SBH, -6, 52, 1.04), face: 'shout' }, b: 80 },
      { f: 7, p: { torso: -12, head: -20, armN: R(SBH, -12, 66, 1.04), face: 'shout' }, b: 102 },
      { f: 10, p: { torso: -14, head: -20, armN: R(SBH, -14, 70, 1.0), face: 'focus' }, b: 112, e: 'out' },
      { f: 38, p: GUARD, e: 'inOut' },
    ]),
  },
  sspecial2Lo: {
    name: 'Gale Dance II (Low)',
    special: true,
    len: 38,
    ...sbAir,
    script: sbStep(0.8),
    chain: dance('sspecial3', 8, 31),
    hit: sword([5, 7], { dmg: 3, ang: 20, bkb: 30, kbg: 25, wi: true }, { dmg: 2.5, ang: 20, bkb: 30, kbg: 25, wi: true }),
    trail: { bone: 'wpn', f: [4, 8] },
    anim: anim([
      { f: 0, p: SB1_END, b: 64 },
      { f: 3, p: { hip: SBL, torso: 20, armN: R(SBL, 20, 30, 0.95), legN: [L * 0.55, 0], legF: [-L * 0.5, 0], face: 'focus' }, b: 50, e: 'out' },
      { f: 5, p: { torso: 30, armN: R(SBL, 30, -6, 1.04), face: 'shout' }, b: -4 },
      { f: 6, p: { torso: 34, armN: R(SBL, 34, -26, 1.04), face: 'shout' }, b: -18 },
      { f: 7, p: { torso: 36, armN: R(SBL, 36, -38, 1.04), face: 'shout' }, b: -26 },
      { f: 10, p: { torso: 36, armN: R(SBL, 36, -44, 1.0), face: 'focus' }, b: -30, e: 'out' },
      { f: 38, p: GUARD, e: 'inOut' },
    ]),
  },
  sspecial3: {
    name: 'Gale Dance III',
    special: true,
    len: 43,
    ...sbAir,
    script: sbStep(0.8),
    chain: dance('sspecial4', 7, 34),
    hit: sword([4, 6], { dmg: 4, ang: 52, bkb: 55, kbg: 30, wi: true }, { dmg: 3, ang: 52, bkb: 55, kbg: 30, wi: true }),
    trail: { bone: 'wpn', f: [3, 7] },
    anim: anim([
      { f: 0, p: SB2_END, b: -46 },
      { f: 2, p: { torso: 20, armN: R(SB, 20, -50, 0.95), face: 'focus' }, b: -56, e: 'out' },
      { f: 4, p: { torso: 14, armN: R(SB, 14, -14, 1.04), face: 'shout' }, b: -8 },
      { f: 5, p: { torso: 10, armN: R(SB, 10, 12, 1.04), face: 'shout' }, b: 26 },
      { f: 6, p: { torso: 8, armN: R(SB, 8, 30, 1.04), face: 'shout' }, b: 50 },
      { f: 9, p: { ...SB3_END, face: 'focus' }, b: 66, e: 'out' },
      { f: 43, p: GUARD, e: 'inOut' },
    ]),
  },
  sspecial3Hi: {
    name: 'Gale Dance III (High)',
    special: true,
    len: 43,
    ...sbAir,
    script: sbStep(0.6),
    chain: dance('sspecial4', 7, 34),
    hit: sword([4, 6], { dmg: 4, ang: 80, bkb: 55, kbg: 30, wi: true }, { dmg: 3, ang: 80, bkb: 55, kbg: 30, wi: true }),
    trail: { bone: 'wpn', f: [3, 7] },
    anim: anim([
      { f: 0, p: SB2_END, b: -46 },
      { f: 2, p: { hip: SBH, torso: 14, armN: R(SBH, 14, -10, 1.0), face: 'focus' }, b: 0, e: 'out' },
      { f: 4, p: { torso: 0, head: -16, armN: R(SBH, 0, 40, 1.04), face: 'shout' }, b: 60 },
      { f: 5, p: { torso: -12, head: -20, armN: R(SBH, -12, 66, 1.04), face: 'shout' }, b: 96 },
      { f: 6, p: { torso: -20, head: -22, armN: R(SBH, -20, 80, 1.04), face: 'shout' }, b: 124 },
      { f: 9, p: { torso: -22, head: -22, armN: R(SBH, -22, 84, 1.0), face: 'focus' }, b: 140, e: 'out' },
      { f: 43, p: GUARD, e: 'inOut' },
    ]),
  },
  sspecial3Lo: {
    name: 'Gale Dance III (Low)',
    special: true,
    len: 43,
    ...sbAir,
    script: sbStep(0.8),
    chain: dance('sspecial4', 7, 34),
    hit: sword([4, 6], { dmg: 4, ang: 30, bkb: 50, kbg: 30, wi: true }, { dmg: 3, ang: 30, bkb: 50, kbg: 30, wi: true }),
    trail: { bone: 'wpn', f: [3, 7] },
    anim: anim([
      { f: 0, p: SB2_END, b: -46 },
      { f: 2, p: { hip: SBL, torso: 26, armN: R(SBL, 26, 16, 0.95), legN: [L * 0.58, 0], legF: [-L * 0.5, 0], face: 'focus' }, b: 30, e: 'out' },
      { f: 4, p: { torso: 34, armN: R(SBL, 34, -10, 1.04), face: 'shout' }, b: -6 },
      { f: 5, p: { torso: 38, armN: R(SBL, 38, -26, 1.04), face: 'shout' }, b: -16 },
      { f: 6, p: { torso: 38, armN: R(SBL, 38, -36, 1.04), face: 'shout' }, b: -24 },
      { f: 9, p: { torso: 36, armN: R(SBL, 36, -42, 1.0), face: 'focus' }, b: -28, e: 'out' },
      { f: 43, p: GUARD, e: 'inOut' },
    ]),
  },
  sspecial4: {
    name: 'Gale Dance IV',
    special: true,
    len: 55,
    ...sbAir,
    script: sbStep(1.2),
    hit: sword([7, 9], { dmg: 6, ang: 361, bkb: 85, kbg: 125, hitlag: 1.6 }, { dmg: 4, ang: 361, bkb: 74, kbg: 103 }, 1.1),
    trail: { bone: 'wpn', f: [6, 11], width: 3 },
    anim: anim([
      { f: 0, p: SB3_END, b: 66 },
      { f: 1, p: { hip: [-0.2, hs * 0.87], torso: 8, head: -6, armN: R([-0.2, hs * 0.87], 8, -40, 1.0), face: 'focus' }, b: -20 },
      { f: 2, p: { hip: [-0.5, hs * 0.87], torso: 6, head: 0, armN: R([-0.5, hs * 0.87], 6, -150, 1.0), face: 'focus' }, b: 200 },
      { f: 3, p: { hip: [-0.6, hs * 0.86], torso: 6, head: 6, armN: R([-0.6, hs * 0.86], 6, 118, 1.04), armF: [2.4, 9.2], bendF: -1, face: 'focus' }, b: 192, e: 'out' },
      { f: 6, p: { hip: [-0.8, hs * 0.85], torso: 4, armN: R([-0.8, hs * 0.85], 4, 124, 1.04), face: 'focus' }, b: 200, e: 'inOut' },
      { f: 7, p: { hip: [1.4, hs * 0.82], torso: 14, head: -18, armN: R([1.4, hs * 0.82], 14, 44, 1.04), armF: [-3.0, 9.0], bendF: 1, legN: [L * 0.72, 0], legF: [-L * 0.48, 0], face: 'shout' }, b: 60 },
      { f: 8, p: { torso: 22, armN: R([1.4, hs * 0.82], 22, 8, 1.04), face: 'shout' }, b: 6 },
      { f: 9, p: { torso: 28, armN: R([1.4, hs * 0.82], 28, -22, 1.04), face: 'shout' }, b: -28 },
      { f: 13, p: { torso: 28, armN: R([1.4, hs * 0.82], 28, -30, 1.0), face: 'shout' }, b: -32, e: 'out' },
      { f: 30, p: { face: 'focus' } },
      { f: 55, p: GUARD, e: 'inOut' },
    ]),
  },
  sspecial4Hi: {
    name: 'Gale Dance IV (High)',
    special: true,
    len: 55,
    ...sbAir,
    script: sbStep(0.6),
    hit: sword([7, 9], { dmg: 6.5, ang: 88, bkb: 80, kbg: 112, hitlag: 1.6 }, { dmg: 5, ang: 88, bkb: 70, kbg: 100 }, 1.1),
    trail: { bone: 'wpn', f: [6, 11], width: 3 },
    anim: anim([
      { f: 0, p: SB3_END, b: 66 },
      { f: 4, p: { hip: [0.2, L * 0.6], torso: 24, head: -10, armN: R([0.2, L * 0.6], 24, -36, 0.92), legN: [L * 0.48, 0], legF: [-L * 0.46, 0], face: 'focus' }, b: -26, e: 'out' },
      { f: 7, p: { hip: [0.4, hs * 0.98], torso: 2, head: -14, armN: R([0.4, hs * 0.98], 2, 30, 1.04), legN: [L * 0.3, 0], legF: [-L * 0.3, 0], face: 'shout' }, b: 44 },
      { f: 8, p: { torso: -12, head: -20, armN: R([0.4, hs * 0.98], -12, 62, 1.04), face: 'shout' }, b: 92 },
      { f: 9, p: { torso: -22, head: -22, armN: R([0.4, hs * 0.98], -22, 84, 1.04), face: 'shout' }, b: 128 },
      { f: 13, p: { torso: -24, head: -22, armN: R([0.4, hs * 0.98], -24, 88, 1.0), face: 'shout' }, b: 146, e: 'out' },
      { f: 30, p: { face: 'focus' } },
      { f: 55, p: GUARD, e: 'inOut' },
    ]),
  },
  sspecial4Lo: {
    name: 'Gale Dance IV (Low)',
    special: true,
    len: 59,
    ...sbAir,
    hit: [
      ...[7, 10, 13, 16].map((f, i) => hb([f, f + 1], { bone: 'wpn', along: TIP, r: 2.2, dmg: 1, ang: 361, bkb: 0, kbg: 0, link: true, group: i, fx: 'slash' })),
      ...[7, 10, 13, 16].map((f, i) => hb([f, f + 1], { bone: 'wpn', along: MID, r: 2.4, dmg: 1, ang: 361, bkb: 0, kbg: 0, link: true, group: i, fx: 'slash' })),
      hb([21, 22], { bone: 'wpn', along: TIP, r: 2.3, dmg: 5, ang: 361, bkb: 70, kbg: 110, hitlag: 1.5, fx: 'slash', sweet: true, group: 4 }),
      hb([21, 22], { bone: 'wpn', along: MID, r: 2.5, dmg: 3.5, ang: 361, bkb: 60, kbg: 100, hitlag: 0.7, fx: 'slash', group: 4 }),
    ],
    trail: { bone: 'wpn', f: [6, 23] },
    anim: anim([
      { f: 0, p: SB3_END, b: 66 },
      { f: 4, p: { hip: SBL, torso: 26, head: -14, armN: [1.0, 5.6], bendN: 1, armF: [-2.4, 8.6], legN: [L * 0.55, 0], legF: [-L * 0.5, 0], face: 'focus' }, b: -6, e: 'out' },
      // Each stab shoots out in one frame from the drawn-back arm, so the bent elbow never flips on screen.
      { f: 6, p: { armN: [1.6, 5.6], bendN: 1, face: 'focus' }, b: -6 },
      ...[7, 10, 13, 16].flatMap((f): Key[] => [
        { f, p: { torso: 30, armN: R(SBL, 30, -12, 1.04), face: 'shout' }, b: -8 },
        { f: f + 2, p: { torso: 26, armN: [1.6, 5.6], bendN: 1, face: 'shout' }, b: -6 },
      ]),
      { f: 20, p: { torso: 26, armN: [1.6, 5.6], bendN: 1, face: 'shout' }, b: -6 },
      { f: 21, p: { hip: [1.2, L * 0.58], torso: 34, armN: R([1.2, L * 0.58], 34, -8, 1.04), legN: [L * 0.7, 0], face: 'shout' }, b: -6 },
      { f: 26, p: { face: 'shout' } },
      { f: 59, p: GUARD, e: 'inOut' },
    ]),
  },
  uspecial: rise([[4, 5]]),
  uspecialAir: rise([[1, 5]]),
  dspecial: {
    name: 'Still Wind',
    special: true,
    len: 64,
    gravity: 0.6,
    drift: 0.4,
    // Countered hits deal 8%, or 1.2x the blocked hit if that is more (counterHit dmg 8 x max(1, hit x 1.5 / 10)).
    counter: { f: [6, 27], into: 'counterHit', mult: 1.5 },
    hit: [],
    anim: anim([
      { f: 0, p: GUARD },
      { f: 5, p: { ...COUNTER_STANCE, face: 'focus' }, b: 84, e: 'out' },
      { f: 27, p: { hip: [-0.7, hs * 0.85], face: 'focus' }, b: 86 },
      { f: 40, p: { hip: [-0.4, hs * 0.88], torso: 6, armN: [3.4, 8.8], face: 'normal' }, b: 40, e: 'inOut' },
      { f: 64, p: GUARD, e: 'inOut' },
    ]),
  },
  counterHit: {
    name: 'Returning Gale',
    special: true,
    len: 40,
    intan: [[1, 7]],
    gravity: 0.5,
    drift: 0.3,
    sfx: [[3, 'wind']],
    hit: [
      hb([4, 6], { bone: 'wpn', along: TIP, r: 2.6, dmg: 8, ang: 361, bkb: 90, kbg: 60, fx: 'wind', sweet: true }),
      hb([4, 6], { bone: 'wpn', along: MID, r: 2.8, dmg: 8, ang: 361, bkb: 90, kbg: 60, fx: 'slash' }),
      hb([4, 6], { bone: 'handN', r: 2.6, dmg: 8, ang: 361, bkb: 90, kbg: 60, fx: 'slash' }),
    ],
    trail: { bone: 'wpn', f: [3, 8], width: 3 },
    anim: anim([
      { f: 0, p: { ...COUNTER_STANCE, face: 'focus' }, b: 84 },
      { f: 2, p: { hip: [-0.4, hs * 0.86], torso: 2, head: -6, armN: R([-0.4, hs * 0.86], 2, 22, 0.9), face: 'shout' }, b: 100, e: 'out' },
      { f: 4, p: { hip: [1.4, hs * 0.82], torso: 14, head: -16, armN: R([1.4, hs * 0.82], 14, 42, 1.04), armF: [-3.0, 9.0], bendF: 1, legN: [L * 0.7, 0], legF: [-L * 0.48, 0], face: 'shout' }, b: 58 },
      { f: 5, p: { torso: 22, armN: R([1.4, hs * 0.82], 22, 8, 1.04), face: 'shout' }, b: 6 },
      { f: 6, p: { torso: 26, armN: R([1.4, hs * 0.82], 26, -22, 1.04), face: 'shout' }, b: -28 },
      { f: 10, p: { torso: 26, armN: R([1.4, hs * 0.82], 26, -30, 1.0), face: 'shout' }, b: -30, e: 'out' },
      { f: 22, p: { face: 'focus' } },
      { f: 40, p: GUARD, e: 'inOut' },
    ]),
  },
};

/** Up special: a rising crescent slash. Strong on the first frames, weaker after. */
function rise(intan: [number, number][]): MoveDef {
  const H0: P2 = [0, L * 0.6];
  return {
    name: 'Rising Crescent',
    special: true,
    len: 38,
    helpless: true,
    helplessLand: 24,
    ledgeFrom: 14,
    drift: 0.5,
    gravity: 2.5,
    intan,
    edgeStop: false,
    vel: [{ f: 5, vy: 3.8, set: true }, { f: 5, vx: 0.5, set: true }],
    sfx: [[5, 'wind']],
    hit: [
      hb([5, 6], { bone: 'wpn', along: TIP, r: 2.4, dmg: 11, ang: 74, bkb: 70, kbg: 74, fx: 'slash', sweet: true }),
      hb([5, 6], { bone: 'wpn', along: MID, r: 2.6, dmg: 11, ang: 74, bkb: 70, kbg: 74, fx: 'slash' }),
      hb([5, 6], { bone: 'handN', r: 2.6, dmg: 11, ang: 74, bkb: 70, kbg: 74, fx: 'slash' }),
      hb([6, 11], { bone: 'wpn', along: TIP, r: 2.2, dmg: 7, ang: 361, bkb: 20, kbg: 90, fx: 'wind' }),
      hb([6, 11], { bone: 'wpn', along: MID, r: 2.4, dmg: 7, ang: 361, bkb: 20, kbg: 90, fx: 'wind' }),
    ],
    trail: { bone: 'wpn', f: [4, 16], width: 3 },
    anim: anim([
      { f: 0, p: GUARD },
      { f: 3, p: { hip: H0, torso: 22, head: -10, armN: R(H0, 22, -40, 0.9), armF: [-2.4, L * 0.6 + 3.2], legN: [L * 0.42, 0], legF: [-L * 0.4, 0], face: 'focus' }, b: -30, e: 'out' },
      { f: 5, p: { hip: AH, torso: 6, head: -14, armN: R(AH, 6, 16, 1.04), armF: [-2.6, 9.4], legN: [L * 0.2, -0.4], legF: [-L * 0.2, L * 0.3], face: 'shout' }, b: 26 },
      { f: 6, p: { torso: -6, head: -18, armN: R(AH, -6, 46, 1.04), face: 'shout' }, b: 62 },
      { f: 8, p: { torso: -16, head: -20, armN: R(AH, -16, 72, 1.04), face: 'shout' }, b: 96 },
      { f: 11, p: { torso: -22, head: -22, armN: R(AH, -22, 86, 1.04), face: 'shout' }, b: 120 },
      { f: 18, p: { torso: -24, head: -22, armN: R(AH, -24, 90, 1.0), rot: -10, face: 'shout' }, b: 132, e: 'out' },
      { f: 27, p: { torso: -20, head: -18, armN: R(AH, -20, 30, 0.95), rot: -6, face: 'focus' }, b: 50, e: 'inOut' },
      { f: 38, p: { ...HELPLESS, rot: 0 }, b: -70, e: 'inOut' },
    ]),
  };
}

// ---------------------------------------------------------------- grabs, throws, ledge, getup

/** Give a stock move's keys blade angles, one per key (the last angle repeats). */
function rebladeMove(mv: MoveDef, angles: number[]): MoveDef {
  return { ...mv, anim: anim(mv.anim.keys.map((k, i) => ({ f: k.f, p: k.p, e: k.e, b: angles[Math.min(i, angles.length - 1)] }))) };
}

const grabs = standardGrabs(rig, { grab: [6, 35], dash: [9, 43] });
const throws = standardThrows(rig, {
  f: { f: 15, faf: 35, dmg: 4, ang: 50, bkb: 100, kbg: 50 },
  // The sheet's 140 is measured from her facing; the engine mirrors 'back' throws, so 180 - 140.
  b: { f: 16, faf: 45, dmg: 4, ang: 40, bkb: 80, kbg: 60 },
  u: { f: 13, faf: 45, dmg: 5, ang: 93, bkb: 70, kbg: 102 },
  d: { f: 16, faf: 47, dmg: 4, ang: 100, bkb: 95, kbg: 57 },
});

/** Holding a grabbed opponent by the collar with the sword hand (the stock grab hold), blade hanging down. */
const HOLD: Pose = { hip: [-0.3, hs * 0.9], torso: 2, head: -6, armN: [A * 0.8, hs + T * 0.85 - A * 0.3], armF: [A * 0.7, hs + T * 0.85 - A * 0.15], legN: [L * 0.35, 0], legF: [-L * 0.35, 0], rot: 0, sx: 1 };
/** The engine keeps the held opponent at the sword hand, so every throw moves that hand. Hip spots for the throws: */
const FT: P2 = [1.0, hs * 0.84];
const BT: P2 = [0.6, hs * 0.84];
const UTH: P2 = [0.2, hs];
const DTH: P2 = [0.8, L * 0.6];

/** A stock throw (release frame, damage, launch) with her own animation. */
const throwAnim = (mv: MoveDef, name: string, keys: Key[]): MoveDef => ({ ...mv, name, anim: anim(keys) });

/** Hanging from the ledge by the free hand, sword hand low. */
const HANG: Pose = { hip: [-0.4, L * 0.98], torso: 12, head: -16, armN: [1.6, L * 0.98 + 1.6], armF: [3.1 * 0.9 - 0.8, 16.0 * 0.93], legN: { a: [12, 18] }, legF: { a: [-4, 30] } };
const LA: P2 = [-0.4, L * 0.55];
const GU: P2 = [0, L * 0.4];

const holdMoves: Record<string, MoveDef> = {
  grab: rebladeMove(grabs.grab, [22, -30, -45, -45, 22]),
  dashGrab: rebladeMove(grabs.dashGrab, [22, -30, -45, -45, 22]),
  // Marth's pummel lands on frame 1 and ends on frame 19: a knee to the held opponent.
  pummel: {
    ...grabs.pummel,
    name: 'Knee Strike',
    len: 19,
    pummel: { f: 1, dmg: 1.3 },
    anim: anim([
      { f: 0, p: HOLD, b: -80 },
      { f: 2, p: { torso: 10, legN: [L * 0.55, L * 0.6], face: 'shout' }, b: -80, e: 'out' },
      { f: 5, p: { torso: 8, legN: [L * 0.6, L * 0.62], face: 'shout' }, b: -80 },
      { f: 19, p: HOLD, b: -80, e: 'inOut' },
    ]),
  },
  // Pull in, then shove her forward with both hands.
  fthrow: throwAnim(throws.fthrow, 'Shove', [
    { f: 0, p: HOLD, b: -80 },
    { f: 9, p: { hip: [-0.9, hs * 0.88], torso: -4, head: -6, armN: [3.4, 8.7], armF: [3.0, 9.3], legN: [L * 0.34, 0], legF: [-L * 0.46, 0], face: 'focus' }, b: -86, e: 'out' },
    { f: 15, p: { hip: FT, torso: 22, head: -12, armN: R(FT, 22, 4, 1.04), armF: R(FT, 22, 10, 0.98, 'F'), legN: [L * 0.62, 0], legF: [-L * 0.46, 0], face: 'shout' }, b: -64, e: 'out' },
    { f: 20, p: { torso: 24, armN: R(FT, 24, 2, 1.0), face: 'shout' }, b: -60 },
    { f: 34, p: GUARD, e: 'inOut' },
  ]),
  // Pivot on the spot, swing the opponent around behind her and let go. She turns back to the front after.
  bthrow: throwAnim(throws.bthrow, 'Pivot Toss', [
    { f: 0, p: HOLD, b: -80 },
    { f: 5, p: { hip: [-0.2, hs * 0.88], torso: -6, head: -8, armN: [3.6, 9.0], armF: [3.2, 9.4], legN: [L * 0.4, 0], legF: [-L * 0.38, 0], face: 'focus' }, bl: -85, e: 'out' },
    { f: 9, p: { sx: 0.15, face: 'focus' }, bl: -85, e: 'in' },
    { f: 13, p: { hip: [0.2, hs * 0.86], torso: 12, head: -10, armN: R([0.2, hs * 0.86], 12, 0, 0.95), armF: [2.6, 9.6], legN: [L * 0.5, 0], legF: [-L * 0.42, 0], sx: -1, face: 'shout' }, bl: -70, e: 'out' },
    { f: 16, p: { hip: BT, torso: 22, head: -12, armN: R(BT, 22, 12, 1.04), armF: R(BT, 22, 14, 0.96, 'F'), legN: [L * 0.6, 0], legF: [-L * 0.44, 0], sx: -1, face: 'shout' }, bl: -50, e: 'out' },
    { f: 24, p: { torso: 18, armN: R(BT, 18, 4, 1.0), sx: -1, face: 'focus' }, bl: -40, e: 'inOut' },
    { f: 28, p: { sx: 0.12 }, e: 'in' },
    { f: 32, p: { ...GUARD, sx: 1 }, e: 'out' },
    { f: 44, p: GUARD },
  ]),
  // Dip, then heave her straight up with the sword hand; the blade follows through overhead.
  uthrow: throwAnim(throws.uthrow, 'Updraft Heave', [
    { f: 0, p: HOLD, b: -80 },
    { f: 6, p: { hip: [0, hs * 0.8], torso: 18, head: -8, armN: R([0, hs * 0.8], 18, -35, 1.0), armF: [3.2, 9.0], legN: [L * 0.46, 0], legF: [-L * 0.44, 0], face: 'focus' }, b: -40, e: 'out' },
    { f: 10, p: { hip: [0.1, hs * 0.92], torso: 2, head: -12, armN: R([0.1, hs * 0.92], 2, 14, 1.04), face: 'shout' }, b: 36, e: 'in' },
    { f: 13, p: { hip: UTH, torso: -14, head: -22, armN: R(UTH, -14, 50, 1.04), armF: [-2.2, 10.0], bendF: 1, legN: [L * 0.2, 0], legF: [-L * 0.24, 0], sy: 1.03, face: 'shout' }, b: 96, e: 'out' },
    { f: 19, p: { torso: -18, head: -24, armN: R(UTH, -18, 62, 1.04), sy: 1, face: 'shout' }, b: 112, e: 'out' },
    { f: 30, p: { hip: [0, hs * 0.94], torso: 6, head: -8, armN: [3.4, 9.4], armF: [-2.6, 10.6], legN: [L * 0.36, 0], legF: [-L * 0.36, 0], face: 'focus' }, b: 50, e: 'inOut' },
    { f: 44, p: GUARD, e: 'inOut' },
  ]),
  // Lift her up, then slam her into the floor in front.
  dthrow: throwAnim(throws.dthrow, 'Grounding Slam', [
    { f: 0, p: HOLD, b: -80 },
    { f: 8, p: { hip: [-0.5, hs * 0.97], torso: -8, head: -10, armN: R([-0.5, hs * 0.97], -8, 42, 1.0), armF: [1.8, 11.2], legN: [L * 0.3, 0], legF: [-L * 0.36, 0], face: 'focus' }, b: 60, e: 'out' },
    { f: 13, p: { hip: [0.4, hs * 0.8], torso: 22, head: -14, armN: R([0.4, hs * 0.8], 22, -10, 1.04), armF: [-2.4, 9.6], bendF: 1, legN: [L * 0.5, 0], legF: [-L * 0.44, 0], face: 'shout' }, b: 20, e: 'in' },
    { f: 16, p: { hip: DTH, torso: 38, head: -22, armN: R(DTH, 38, -40, 1.04), legN: [L * 0.62, 0], legF: [-L * 0.5, 0], face: 'shout' }, b: -10, e: 'out' },
    { f: 24, p: { face: 'shout' } },
    { f: 46, p: GUARD, e: 'inOut' },
  ]),
  ledgeAttack: {
    name: 'Ledge Sweep',
    len: 55,
    hit: sword([24, 26], { dmg: 9, ang: 45, bkb: 90, kbg: 20, hitlag: 1 }, { dmg: 9, ang: 45, bkb: 90, kbg: 20, hitlag: 1 }),
    trail: { bone: 'wpn', f: [22, 27] },
    anim: anim([
      { f: 0, p: HANG, b: -80 },
      { f: 12, p: { hip: [-1.2, L * 0.55], torso: 35, head: -15, armN: [A * 0.5, L * 0.3], armF: [A * 0.3, L * 0.3], legN: [L * 0.4, L * 0.5], legF: [-L * 0.3, 0] }, b: 4, e: 'out' },
      { f: 20, p: { hip: [-0.8, L * 0.52], torso: 30, armN: R([-0.8, L * 0.52], 30, -70, 0.8), armF: [-1.0, 6.4], legN: [L * 0.36, 0], legF: [-L * 0.42, 0] }, b: -16, e: 'inOut' },
      { f: 24, p: { hip: LA, torso: 36, head: -16, armN: R(LA, 36, -24, 1.04), legN: [L * 0.6, 0], face: 'shout' }, b: -8 },
      { f: 26, p: { armN: R(LA, 36, -4, 1.04), face: 'shout' }, b: 10 },
      { f: 32, p: { face: 'shout' } },
      { f: 55, p: GUARD, e: 'inOut' },
    ]),
  },
  getupAttack: {
    name: 'Rising Sweep',
    len: 45,
    intan: [[1, 23]],
    hit: [
      hb([17, 18], { bone: 'wpn', along: TIP, r: 2.4, dmg: 7, ang: 48, dir: 'rel', bkb: 80, kbg: 48, fx: 'slash' }),
      hb([17, 18], { bone: 'wpn', along: MID, r: 2.6, dmg: 7, ang: 48, dir: 'rel', bkb: 80, kbg: 48, fx: 'slash' }),
      hb([22, 23], { bone: 'wpn', along: TIP, r: 2.4, dmg: 7, ang: 48, dir: 'rel', bkb: 80, kbg: 48, fx: 'slash', group: 1 }),
      hb([22, 23], { bone: 'wpn', along: MID, r: 2.6, dmg: 7, ang: 48, dir: 'rel', bkb: 80, kbg: 48, fx: 'slash', group: 1 }),
    ],
    trail: { bone: 'wpn', f: [15, 24] },
    anim: anim([
      { f: 0, p: { ...LYING }, b: 0 },
      { f: 10, p: { hip: GU, torso: 40, head: -12, rot: 0, armN: R(GU, 40, -50, 0.8), armF: [-1.0, 4.0], legN: [L * 0.42, 0], legF: [-L * 0.4, 0], face: 'focus' }, b: -12, e: 'out' },
      { f: 17, p: { armN: R(GU, 40, -18, 1.04), face: 'shout' }, b: -4, e: 'out' },
      { f: 19, p: { armN: R(GU, 40, -40, 0.8), sx: 0.2, face: 'shout' }, bl: -12, e: 'inOut' },
      { f: 21, p: { sx: -1, face: 'shout' }, bl: -12 },
      { f: 22, p: { armN: R(GU, 40, -18, 1.04), face: 'shout' }, bl: -4, e: 'out' },
      { f: 26, p: { face: 'shout' } },
      { f: 32, p: { hip: [0, L * 0.6], torso: 24, armN: [3.4, 6.8], sx: 0.1 }, bl: 10, e: 'inOut' },
      { f: 37, p: { ...GUARD, sx: 1 }, e: 'out' },
      { f: 45, p: GUARD },
    ]),
  },
};

// ---------------------------------------------------------------- animations

const DEF = defaultAnims({ rig, attrs } as unknown as CharacterDef);

/** A stock animation with the blade aimed at one angle on every key (`local` turns it with the body). */
function reblade(a: AnimDef, b: number, local = false): AnimDef {
  return anim(a.keys.map((k) => (local ? { f: k.f, p: k.p, e: k.e, bl: b } : { f: k.f, p: k.p, e: k.e, b })), a.loop);
}

/**
 * A stock roll with the blade turned back along her forearm (a reverse grip) on the middle keys, so the
 * blade stays inside her curl while she spins instead of cutting through her head or the floor.
 */
function rollTucked(a: AnimDef, first?: Pose): AnimDef {
  return anim(a.keys.map((k, i): Key => ({ f: k.f, p: { ...(i === 0 && first ? first : k.p), wpn: 180 }, e: k.e })), a.loop);
}

const RH = hs * 0.86;
const runKey = (f: number, legN: P2, legF: P2, hy: number): Key => ({
  f,
  p: { hip: [0.6, hy], torso: 20, head: -16, armN: [4.2, 7.6 + (hy - RH) * 0.6], armF: [-2.8, 9.8], bendF: 1, legN, legF },
  b: -16,
});


const anims: Partial<Record<AnimId, AnimDef>> = {
  idle: anim([
    { f: 0, p: guardPose(0), b: 22, e: 'inOut' },
    { f: 40, p: guardPose(0.16), b: 24, e: 'inOut' },
    { f: 80, p: guardPose(0), b: 22, e: 'inOut' },
  ], 80),
  entrance: anim([{ f: 0, p: { ...GUARD, armN: [2.2, 6.6], torso: 2, head: 0 }, b: -55 }]),
  walk: anim([
    { f: 0, p: { hip: [-0.2, hs * 0.9], torso: 8, head: -8, armN: [3.6, 8.2], armF: [-2.8, 11.4], bendF: 1, legN: [L * 0.38, 0], legF: [-L * 0.36, 0] }, b: 20, e: 'inOut' },
    { f: 10, p: { hip: [-0.2, hs * 0.95], armN: [3.6, 8.5], legN: [0, 0], legF: [L * 0.06, L * 0.22] }, b: 20, e: 'inOut' },
    { f: 20, p: { hip: [-0.2, hs * 0.9], armN: [3.6, 8.2], legN: [-L * 0.34, 0], legF: [L * 0.38, 0] }, b: 20, e: 'inOut' },
    { f: 30, p: { hip: [-0.2, hs * 0.95], armN: [3.6, 8.5], legN: [L * 0.06, L * 0.22], legF: [0, 0] }, b: 20, e: 'inOut' },
    { f: 40, p: { hip: [-0.2, hs * 0.9], armN: [3.6, 8.2], legN: [L * 0.38, 0], legF: [-L * 0.36, 0] }, b: 20, e: 'inOut' },
  ], 40),
  run: anim([
    runKey(0, [L * 0.55, L * 0.05], [-L * 0.55, L * 0.42], RH),
    runKey(6, [L * 0.05, 0], [L * 0.3, L * 0.5], hs * 0.94),
    runKey(12, [-L * 0.55, L * 0.42], [L * 0.55, L * 0.05], RH),
    runKey(18, [L * 0.3, L * 0.5], [L * 0.05, 0], hs * 0.94),
    runKey(24, [L * 0.55, L * 0.05], [-L * 0.55, L * 0.42], RH),
  ], 24),
  dash: anim([
    { f: 0, p: { hip: [0.4, hs * 0.8], torso: 26, head: -20, legN: [L * 0.62, L * 0.08], legF: [-L * 0.62, L * 0.15], armN: [4.4, 7.0], armF: [-2.8, 9.6], bendF: 1, face: 'focus' }, b: -20 },
    { f: 6, p: { hip: [0.6, hs * 0.9], torso: 22, head: -18, legN: [L * 0.2, 0], legF: [-L * 0.35, L * 0.45], armN: [4.4, 7.6], face: 'focus' }, b: -14, e: 'out' },
    { f: 12, p: { hip: [0.6, RH], torso: 20, head: -16, legN: [L * 0.5, L * 0.08], legF: [-L * 0.5, L * 0.35], armN: [4.2, 7.6] }, b: -16, e: 'inOut' },
  ]),
  runBrake: reblade(DEF.runBrake, 6),
  // Skid, then pivot. The stock turn swings the near arm behind her; here the sword arm stays in front.
  runTurn: anim([
    { f: 0, p: { hip: [-0.6, hs * 0.72], torso: -16, head: 8, legN: [L * 0.62, 0], legF: [-L * 0.12, 0], armN: [A * 0.75, hs * 0.72 + T * 0.85 + A * 0.1], armF: [-A * 0.6, hs * 0.72 + T * 0.85 + A * 0.25], face: 'focus' }, b: -10 },
    { f: 6, p: { hip: [0, hs * 0.74], torso: 0, head: 0, legN: [L * 0.2, 0], legF: [-L * 0.2, 0], armN: [A * 0.3, hs * 0.74 + T * 0.85 - A * 0.35], armF: [-A * 0.2, hs * 0.74 + T * 0.85 - A * 0.4], face: 'focus' }, b: -50, e: 'inOut' },
    { f: 7, p: { hip: [0.2, hs * 0.76], torso: 14, head: -10, legN: [-L * 0.2, 0], legF: [L * 0.3, 0], armN: [A * 0.5, hs + T * 0.85 - A * 0.45], armF: [-A * 0.4, hs + T * 0.85 - A * 0.3], face: 'focus' }, b: -40, e: 'step' },
    { f: 14, p: { hip: [0.6, hs * 0.86], torso: 22, head: -18, legN: [L * 0.5, L * 0.05], legF: [-L * 0.5, L * 0.38], armN: [4.2, 7.6], armF: [-2.8, 9.8], bendF: 1 }, b: -16, e: 'out' },
  ]),
  turn: { keys: [{ f: 0, p: GUARD }] },
  crouch: anim([
    { f: 0, p: { ...GUARD, hip: [-0.3, hs * 0.8] }, b: 16 },
    { f: 4, p: CROUCH, e: 'out' },
    { f: 40, p: { hip: [CH[0], L * 0.48], armN: [A * 0.7, L * 0.48 + T * 0.45] }, b: 3, e: 'inOut' },
  ], 80),
  jumpSquat: anim([
    { f: 0, p: { ...GUARD, hip: [-0.3, hs * 0.86] }, b: 18 },
    { f: 3, p: { hip: [0, L * 0.55], torso: 18, head: -10, legN: [L * 0.3, 0], legF: [-L * 0.28, 0], armN: [2.6, L * 0.55 + T * 0.5], armF: [-2.4, L * 0.55 + T * 0.7], bendF: 1, sy: 0.94 }, b: -40, e: 'out' },
  ]),
  jump: anim([
    { f: 0, p: { hip: [0, hs * 1.02], torso: 2, head: -2, legN: [L * 0.08, -L * 0.04], legF: [-L * 0.1, -L * 0.02], armN: [2.2, 6.6], armF: [-2.0, 12.6], bendF: 1, sy: 1.08 }, b: -60 },
    { f: 8, p: { ...AIR, legN: [L * 0.3, L * 0.32], legF: [-L * 0.1, L * 0.2], sy: 1 }, b: -24, e: 'out' },
    { f: 30, p: AIR, e: 'inOut' },
  ]),
  doubleJump: anim([
    { f: 0, p: { ...AIR, rot: 0 } },
    { f: 3, p: { hip: AH, torso: 20, head: -5, legN: [L * 0.4, L * 0.62], legF: [L * 0.25, L * 0.5], armN: [2.8, 8.8], armF: [1.4, 9.4], bendF: -1, rot: 40 }, bl: -10, e: 'in' },
    { f: 16, p: { rot: 360 }, e: 'out' },
    { f: 24, p: { ...AIR, rot: 360 }, e: 'inOut' },
  ]),
  fall: anim([
    { f: 0, p: { ...AIR, legN: [L * 0.2, L * 0.12], legF: [-L * 0.16, L * 0.04] }, b: -18, e: 'inOut' },
    { f: 30, p: { armN: [3.3, 9.0], legN: [L * 0.24, L * 0.16], legF: [-L * 0.12, L * 0.08] }, b: -14, e: 'inOut' },
    { f: 60, p: { armN: [3.3, 8.7], legN: [L * 0.2, L * 0.12], legF: [-L * 0.16, L * 0.04] }, b: -18, e: 'inOut' },
  ], 60),
  land: reblade(DEF.land, -8),
  shield: reblade(DEF.shield, -40),
  spotDodge: reblade(DEF.spotDodge, -60),
  roll: rollTucked(DEF.roll),
  rollBack: rollTucked(DEF.rollBack),
  airDodge: anim([
    { f: 0, p: AIR },
    { f: 4, p: { hip: AH, torso: 20, head: 10, legN: [L * 0.35, L * 0.55], legF: [L * 0.15, L * 0.45], armN: [2.2, 6.4], armF: [-1.0, 8.0], bendF: 1, sx: 0.9, face: 'closed' }, b: -40, e: 'out' },
    { f: 30, p: { face: 'closed' } },
    { f: 49, p: AIR, e: 'inOut' },
  ]),
  hurt: reblade(DEF.hurt, 70),
  hurtAir: reblade(DEF.hurtAir, 70),
  tumble: reblade(DEF.tumble, 120, true),
  knockdown: anim([
    { f: 0, p: { ...LYING, hip: [0, 2.5], rot: -70, face: 'hurt' }, b: 10 },
    { f: 6, p: { ...LYING, face: 'hurt' }, b: 0, e: 'in' },
    { f: 12, p: { ...LYING, hip: [0, 1.4], face: 'hurt' }, b: 0, e: 'out' },
    { f: 18, p: { ...LYING, face: 'closed' }, b: 0, e: 'in' },
  ]),
  downWait: anim([
    { f: 0, p: { ...LYING, face: 'closed' }, b: 0, e: 'inOut' },
    { f: 30, p: { ...LYING, torso: 3, face: 'closed' }, b: 0, e: 'inOut' },
    { f: 60, p: { ...LYING, face: 'closed' }, b: 0, e: 'inOut' },
  ], 60),
  getup: anim([
    { f: 0, p: LYING, b: 0 },
    { f: 10, p: { hip: [0, L * 0.45], torso: 30, head: -10, rot: 0, legN: [L * 0.45, 0], legF: [-L * 0.25, 0], armN: [A * 0.6, L * 0.55], armF: [-A * 0.3, L * 0.4] }, b: -6, e: 'out' },
    { f: 30, p: GUARD, e: 'inOut' },
  ]),
  tech: anim([
    { f: 0, p: { ...LYING, rot: -60, face: 'focus' }, b: 0 },
    { f: 5, p: { hip: [0, L * 0.5], torso: 25, head: -10, rot: 0, legN: [L * 0.4, 0], legF: [-L * 0.3, 0], armN: [A * 0.7, L * 0.6], armF: [-A * 0.5, L * 0.6], face: 'focus' }, b: 0, e: 'out' },
    { f: 26, p: GUARD, e: 'inOut' },
  ]),
  techRoll: { keys: [{ f: 0, p: GUARD }] },
  ledgeHang: anim([
    { f: 0, p: HANG, b: -80, e: 'inOut' },
    { f: 45, p: { hip: [-0.5, L * 0.98], torso: 10, head: -14, legN: { a: [8, 24] }, legF: { a: [-8, 26] } }, b: -84, e: 'inOut' },
    { f: 90, p: { hip: [-0.4, L * 0.98], torso: 12, head: -16, legN: { a: [12, 18] }, legF: { a: [-4, 30] } }, b: -80, e: 'inOut' },
  ], 90),
  ledgeClimb: anim([
    { f: 0, p: HANG, b: -80 },
    { f: 12, p: { hip: [-1.2, L * 0.55], torso: 35, head: -15, armN: [A * 0.5, L * 0.3], armF: [A * 0.3, L * 0.3], legN: [L * 0.4, L * 0.5], legF: [-L * 0.3, 0] }, b: 4, e: 'out' },
    { f: 22, p: { hip: [-0.2, hs * 0.85], torso: 15, legN: [L * 0.3, 0], legF: [-L * 0.3, 0], armN: [3.0, 7.6], armF: [A * 0.2, 9.0] }, b: 10, e: 'inOut' },
    { f: 33, p: GUARD, e: 'inOut' },
  ]),
  ledgeRoll: rollTucked(DEF.ledgeRoll, HANG),
  ledgeJump: reblade(DEF.ledgeJump, -30),
  grabHold: reblade(DEF.grabHold, -80),
  // Held by the collar: both hands push at the grabber, legs kick, the blade hangs down out of the way.
  grabbed: anim([
    { f: 0, p: { hip: [0, hs], torso: -8, head: 6, armN: [3.2, 9.2], armF: [2.6, 10.0], legN: { a: [10, 20] }, legF: { a: [-10, 25] }, rot: 0, face: 'hurt' }, b: -80 },
    { f: 10, p: { torso: -5, armN: [3.4, 8.7], armF: [2.8, 9.6], legN: { a: [-5, 30] }, legF: { a: [12, 15] }, face: 'hurt' }, b: -84 },
    { f: 20, p: { torso: -8, armN: [3.2, 9.2], armF: [2.6, 10.0], legN: { a: [10, 20] }, legF: { a: [-10, 25] }, face: 'hurt' }, b: -80 },
  ], 20),
  helpless: anim([
    { f: 0, p: HELPLESS, b: -70, e: 'inOut' },
    { f: 20, p: { rot: 8, face: 'dizzy' }, b: -70, e: 'inOut' },
    { f: 40, p: { rot: -8, face: 'dizzy' }, b: -70, e: 'inOut' },
  ], 40),
  dizzy: reblade(DEF.dizzy, -20),
  respawn: reblade(DEF.respawn, -60),
  taunt: anim([
    { f: 0, p: GUARD },
    // She flicks the blade up, then plants its point at her feet and rests both hands on the pommel.
    { f: 8, p: { hip: [0, hs * 0.94], torso: 4, head: -10, armN: R([0, hs * 0.94], 4, 24, 1.0), armF: [-2.4, 11.0], bendF: 1, legN: [L * 0.3, 0], legF: [-L * 0.3, 0], face: 'focus' }, b: 88, e: 'out' },
    { f: 16, p: { hip: [0, hs * 0.97], torso: 2, head: -4, armN: [3.0, 8.0], armF: [2.6, 8.3], bendF: -1, legN: [L * 0.18, 0], legF: [-L * 0.2, 0], face: 'closed' }, b: -90, e: 'inOut' },
    { f: 52, p: { hip: [0, hs * 0.96], face: 'closed' }, b: -90 },
    { f: 70, p: GUARD, e: 'inOut' },
  ]),
  victory: anim([
    { f: 0, p: GUARD },
    { f: 18, p: { hip: [0, hs], torso: -4, head: -16, armN: R([0, hs], -4, 40, 1.0), armF: [-1.0, 7.0], legN: [L * 0.2, 0], legF: [-L * 0.2, 0], face: 'shout' }, b: 75, e: 'outBack' },
    { f: 60, p: { armN: R([0, hs], -4, 42, 1.0), face: 'normal' }, b: 76, e: 'inOut' },
  ]),
  teeter: { keys: [{ f: 0, p: GUARD }] },
};

export const KESTREL: CharacterDef = {
  id: 'kestrel',
  name: 'KESTREL',
  tagline: 'Precise swordswoman. The tip of her blade hits hardest.',
  rig,
  attrs,
  look: {
    head: 'round',
    chest: 2.0,
    waist: 1.45,
    limb: 1.15,
    hand: 0.95,
    foot: 1.3,
    parts: [
      { kind: 'ponytail', len: 6 },
      { kind: 'scarf', len: 6.5 },
      { kind: 'spikes', n: 4, len: 0.7, color: 'accent' },
      { kind: 'sword' },
      { kind: 'shoulders', size: 1.0 },
      { kind: 'boots' },
      { kind: 'gloves' },
      { kind: 'belt' },
    ],
    eyes: 'normal',
  },
  palettes: [
    { name: 'Kestrel', main: '#3f5c68', accent: '#d8733a', skin: '#f2c9a5', dark: '#1b2329', light: '#f4efe6', eye: '#2a1a10', glow: '#9ff0dc' },
    { name: 'Gale', main: '#eceff1', accent: '#2f9e8f', skin: '#e9b993', dark: '#22313a', light: '#ffffff', eye: '#0e2a26', glow: '#6fffe0' },
    { name: 'Rust', main: '#7a2430', accent: '#f2c14e', skin: '#f0c6a0', dark: '#24141a', light: '#fff2d6', eye: '#2a1206', glow: '#ffd27a' },
    { name: 'Night', main: '#25252f', accent: '#c9cdd8', skin: '#c99272', dark: '#0d0d12', light: '#eef0f6', eye: '#14101e', glow: '#b48cff' },
    { name: 'Petal', main: '#f1d0da', accent: '#7c3d62', skin: '#f6d2b8', dark: '#3a2432', light: '#ffffff', eye: '#3a1028', glow: '#ff8fc8' },
    { name: 'Fern', main: '#2f5a3a', accent: '#e9e1c4', skin: '#a8724f', dark: '#14261a', light: '#f3fff0', eye: '#10200f', glow: '#aaff7a' },
  ],
  anims,
  moves: { ...groundMoves, ...airMoves, ...specials, ...holdMoves },
  ai: { aggression: 0.5, range: 15, zoner: false, upBx: 12, upBy: 38, sideBRecovery: true },
};
