// GRANITE: the heavyweight. A stone golem with glowing magma cracks. Slow wind-ups, huge hits,
// super armor on the big swings, a magma breath, a lunging grab that slams, a spinning fortress
// to recover, and a ground pound that cracks the floor on both sides.
// Speeds, jumps and the timing, damage and launch of every normal move copy Bowser in Ultimate
// (docs/smash-reference.md, sections 2 and 3.3).
import { endings } from './endings.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Match } from '../sim/match.ts';
import { approach, clamp } from '../sim/math.ts';
import type { AnimDef, CharacterDef, HitboxDef, MoveDef, Pose, ProjectileDef, RigDef, ThrowDef } from '../sim/types.ts';
import { airPose, body, crouchPose, hb, kick, reach, stancePose, standardGetupAttack, standardGrabs, standardLedgeAttack } from './common.ts';

// About 1.35x the size of BLAZE, with a short neck, a long torso and long, thick arms.
const rig: RigDef = { thigh: 4.1, shin: 3.9, torso: 7.0, neck: -0.6, headR: 2.9, upperArm: 4.0, forearm: 3.8, weapon: 0 };
const { L, A, hs, sh } = body(rig);
const air = airPose(rig);
const cr = crouchPose(rig);
const S = sh(hs);
const DEG = Math.PI / 180;

type P2 = readonly [number, number];
/** Hand target at full reach from the shoulder (0 = forward, 90 = up, 180 = back, -90 = down). */
const R = (hip: P2, torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);
/** Foot target at full reach from the hip (0 = forward, -90 = down, 180 = back). */
const K = (hip: P2, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => kick(rig, hip, ang, ext, side);

const AIR_HIP: P2 = [0, hs];

/** Golem stance: hunched over, knees bent wide, heavy fists hanging low in front. */
const GH: P2 = [0, 6.3];
const st: Pose = {
  hip: GH,
  torso: 21,
  head: -17,
  armN: R(GH, 21, -45, 0.9),
  armF: R(GH, 21, -22, 0.8, 'F'),
  legN: [L * 0.47, 0],
  legF: [-L * 0.45, 0],
  rot: 0,
  sx: 1,
  sy: 1,
};
const GH2: P2 = [0, 6.05];

/** The shared helpers in common.ts end their moves in the stock stance. Swap in the golem stance. */
const stockStance = JSON.stringify(stancePose(rig));
function restance(mv: MoveDef): MoveDef {
  return { ...mv, anim: { ...mv.anim, keys: mv.anim.keys.map((k) => (JSON.stringify(k.p) === stockStance ? { ...k, p: st } : k)) } };
}
function restanceAll<K extends string>(rec: Record<K, MoveDef>): Record<K, MoveDef> {
  const out = {} as Record<K, MoveDef>;
  for (const k of Object.keys(rec) as K[]) out[k] = restance(rec[k]);
  return out;
}

// ---------------------------------------------------------------- script helpers

/**
 * Leave the ground from inside a move. The engine sets vy to 0 every frame a fighter stands on
 * the ground, so a move that rises has to clear `grounded` itself before it sets vy.
 */
function lift(f: Fighter, vy: number): void {
  f.grounded = false;
  f.vy = vy;
}

/** World position of the mouth (the same point the renderer draws the mouth at). */
function mouth(f: Fighter): { x: number; y: number } {
  const j = f.joints;
  const r = rig.headR;
  const a = j.headAng * DEG;
  const mx = j.head.x + Math.cos(a) * 0.62 * r - Math.sin(a) * 0.42 * r;
  const my = j.head.y - Math.sin(a) * 0.62 * r - Math.cos(a) * 0.42 * r;
  return f.world(mx, my);
}

/** Let go of a held opponent now. Lifts them to floor level first, so a slam never launches them from inside the stage. */
function release(f: Fighter, m: Match, t: ThrowDef): void {
  const v = f.grabbing;
  if (!v) return;
  if (v.y < f.y + 0.2) v.y = f.y + 0.2;
  m.throwRelease(f, v, t);
}

/** Hitbox ring for spins: one circle on the chest and one on each side, at the same frames. */
function spinRing(f: readonly [number, number], o: Omit<HitboxDef, 'f' | 'bone' | 'x' | 'y' | 'r'>, side = 7.2, rc = 4.6, rs = 3.8): HitboxDef[] {
  return [
    hb(f, { bone: 'chest', r: rc, ...o }),
    hb(f, { bone: 'chest', x: side, y: 0.4, r: rs, ...o }),
    hb(f, { bone: 'chest', x: -side, y: 0.4, r: rs, ...o }),
  ];
}

// ---------------------------------------------------------------- neutral special: magma breath

const BREATH_FIRST = 23;
/** The stream frames 43-46 repeat while special is held. */
const BREATH_LOOP_FROM = 43;
const BREATH_LOOP_TO = 46;
/** Longest stream, in frames. */
const BREATH_MAX = 90;
const BREATH_SPEED = 1.55;

const magma: ProjectileDef = {
  id: 'magma',
  r: 1.7,
  life: 18,
  speed: BREATH_SPEED,
  ang: -8,
  // Flames curl upward a little as they fly.
  gravity: -0.012,
  look: 'fireball',
  color: '#ff5a14',
  hit: { dmg: 1.4, ang: 55, bkb: 20, kbg: 30, fx: 'fire', hitlag: 0.5, sound: 0 },
};

// ---------------------------------------------------------------- side special: the slam after the grab

/** Frame of the impact pose. The script jumps here when the slam lands. */
const SLAM_IMPACT = 24;
/** Release frame if the slam never lands (off stage). */
const SLAM_LATE = 34;
const SLAM: ThrowDef = { f: SLAM_LATE, dmg: 18, ang: 60, bkb: 80, kbg: 60, dir: 'fwd', hold: 'handN' };
/** Upward speed for each frame of the hop, from frame 2. */
const SLAM_RISE = [2.8, 2.6, 2.3, 2.0, 1.7, 1.4, 1.1, 0.8, 0.5, 0.2];
const SLAM_DROP_FROM = 18;
/** Dive pose, held until the slam lands. */
const SLAM_DIVE = 20;

// ---------------------------------------------------------------- down throw

const DTHROW_RELEASE = 37;
const DTHROW: ThrowDef = { f: DTHROW_RELEASE, dmg: 4, ang: 50, bkb: 90, kbg: 80, dir: 'fwd', hold: 'handN' };

// ---------------------------------------------------------------- down air landing

/** Down air frame at the moment of landing, per fighter, so the landing move knows if it auto-canceled. */
const dairFrame = new WeakMap<Fighter, number>();
const DAIR_AC: readonly [number, number] = [14, 69];

// ---------------------------------------------------------------- ground up special off stage

/**
 * Fighters whose ground up special carried them off the stage. In Ultimate the ground version
 * then sinks slowly instead of rising, and it does not end in a helpless fall.
 */
const spunOff = new WeakSet<Fighter>();
const SPIN_SINK = -0.35;

// Hip positions reused by a move's keys.
const J1W: P2 = [-0.5, 6.5];
const J1: P2 = [1.0, 6.4];
const J2W: P2 = [0.6, 6.5];
const J2: P2 = [1.6, 6.3];
const FTW: P2 = [-0.9, 6.6];
const FT: P2 = [1.3, 6.2];
const UTW: P2 = [0.4, 5.8];
const UT: P2 = [0, 7.0];
const DT: P2 = [-0.4, 3.9];
const DT2: P2 = [-0.1, 3.8];
const DA0: P2 = [0.2, 5.6];
const DA: P2 = [1.8, 6.4];
const FS0: P2 = [-2.2, 6.2];
const FS1: P2 = [2.6, 6.0];
const US0: P2 = [0, 4.4];
const US1: P2 = [0, 9.0];
const US2: P2 = [0, 5.0];
const DS0: P2 = [0, 6.0];
const DS1: P2 = [0.8, 4.4];
const DS2: P2 = [-0.8, 4.4];
const NB0: P2 = [-0.8, 6.9];
const NB: P2 = [0.9, 6.5];
const SB0: P2 = [0.4, 5.8];
const SB1: P2 = [1.8, 5.6];
const SL0: P2 = [0, 5.2];
const SL1: P2 = [0, 8.0];
const SL2: P2 = [0.6, 4.8];
const UP: P2 = [0, hs];
const DP0: P2 = [0, 4.2];
const DP1: P2 = [0, 8.6];
const DPL: P2 = [0, 4.0];

/** Spinning top pose for up special: arms straight out to both sides, legs tucked. */
const fortress: Pose = {
  hip: UP,
  torso: 4,
  head: 6,
  armN: R(UP, 4, -8, 1.04),
  armF: R(UP, 4, 188, 1.04, 'F'),
  legN: [L * 0.32, L * 0.42],
  legF: [-L * 0.22, L * 0.4],
  face: 'shout',
};

/** Sideways spin: flip the body every `step` frames between frames a and b. */
function spinKeys(a: number, b: number, step: number, face: Pose['face'] = 'shout'): { f: number; p: Pose }[] {
  const out: { f: number; p: Pose }[] = [];
  for (let f = a, i = 0; f <= b; f += step, i++) out.push({ f, p: { sx: i % 2 === 0 ? -1 : 1, face } });
  return out;
}

/** The same anim for the grounded and aerial up special (only the hit timing differs). */
function fortressAnim(spinTo: number, len: number): AnimDef {
  return {
    keys: [
      { f: 0, p: { ...cr, armN: [A * 0.5, L * 0.5 + 2.5], armF: [A * 0.3, L * 0.5 + 3.2] } },
      { f: 4, p: { ...fortress, sx: 1 }, e: 'out' },
      ...spinKeys(6, spinTo, 2),
      { f: spinTo + 2, p: { sx: 1, face: 'shout' } },
      { f: Math.min(len, spinTo + 12), p: { ...air, torso: -6, armN: [A * 0.4, S + A * 0.5], armF: [-A * 0.3, S + A * 0.4], face: 'focus' }, e: 'inOut' },
      { f: len, p: { ...air, torso: -6, armN: [A * 0.3, S + A * 0.6], armF: [-A * 0.3, S + A * 0.5] }, e: 'inOut' },
    ],
  };
}

/** Grab, dash grab and pummel. The stock grab box lasts 2 frames; Ultimate's lasts 3 (8-10, dash 11-13). */
const grabs = restanceAll(standardGrabs(rig, { grab: [8, 41], dash: [11, 49], pummelDmg: 1.6 }));
grabs.grab = { ...grabs.grab, hit: grabs.grab.hit.map((h) => ({ ...h, f: [8, 10] as const })) };
grabs.dashGrab = { ...grabs.dashGrab, hit: grabs.dashGrab.hit.map((h) => ({ ...h, f: [11, 13] as const })) };

/** Opening pose of every throw: the grab hold. */
const HOLD: Pose = { hip: [-0.3, hs * 0.9], torso: 2, head: -6, armN: [A * 0.8, S - A * 0.3], armF: [A * 0.7, S - A * 0.15], legN: [L * 0.35, 0], legF: [-L * 0.35, 0], rot: 0, sx: 1 };

const moves: Record<string, MoveDef> = {
  // ---------------------------------------------------------------- ground
  jab1: {
    name: 'Stone Jab',
    len: 25,
    chain: [{ into: 'jab2', from: 10, to: 25, on: 'attack' }],
    hit: [
      hb([7, 8], { bone: 'handN', r: 3.0, dmg: 4, ang: 361, bkb: 40, kbg: 18 }),
      hb([7, 8], { bone: 'elbowN', r: 2.6, dmg: 4, ang: 361, bkb: 35, kbg: 18 }),
      hb([7, 8], { bone: 'chest', x: 2.5, r: 2.6, dmg: 4, ang: 180, bkb: 30, kbg: 18 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 4, p: { hip: J1W, torso: 6, head: -2, armN: R(J1W, 6, -112, 0.7), armF: [A * 0.5, 12.2], legN: [L * 0.44, 0], legF: [-L * 0.4, 0], face: 'focus' }, e: 'out' },
        { f: 7, p: { hip: J1, torso: 22, head: -18, armN: R(J1, 22, -12, 1.04), armF: [A * 0.12, 10.2], legN: [L * 0.56, 0], legF: [-L * 0.42, 0], face: 'shout' }, e: 'out' },
        { f: 11, p: { face: 'shout' } },
        { f: 25, p: st, e: 'inOut' },
      ],
    },
  },
  jab2: {
    name: 'Hammer Hook',
    len: 25,
    hit: [
      hb([9, 11], { bone: 'handF', r: 3.3, dmg: 7, ang: 361, bkb: 50, kbg: 100, fx: 'rock' }),
      hb([9, 11], { bone: 'elbowF', r: 2.8, dmg: 7, ang: 361, bkb: 50, kbg: 100 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: J1, torso: 22, head: -18, armN: R(J1, 22, -12, 1.0), armF: [A * 0.12, 10.2], legN: [L * 0.56, 0], legF: [-L * 0.42, 0] } },
        { f: 5, p: { hip: J2W, torso: 12, head: -8, armN: [A * 0.45, 10.0], armF: R(J2W, 12, -118, 0.68, 'F'), face: 'focus' }, e: 'out' },
        { f: 9, p: { hip: J2, torso: 28, head: -22, armN: [-A * 0.1, 9.2], armF: R(J2, 28, -10, 1.04, 'F'), legN: [L * 0.62, 0], legF: [-L * 0.44, 0], face: 'shout' }, e: 'out' },
        { f: 13, p: { face: 'shout' } },
        { f: 25, p: st, e: 'inOut' },
      ],
    },
  },
  ftilt: {
    name: 'Rockslide Chop',
    len: 37,
    armor: { f: [7, 9], max: 4 },
    hit: [
      hb([10, 14], { bone: 'handN', r: 3.5, dmg: 13, ang: 361, bkb: 45, kbg: 83, fx: 'rock', sweet: true }),
      hb([10, 14], { bone: 'elbowN', r: 2.9, dmg: 13, ang: 361, bkb: 45, kbg: 83 }),
    ],
    trail: { bone: 'handN', f: [9, 15], color: '#ffd0a0', width: 3 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 7, p: { hip: FTW, torso: -10, head: 8, armN: R(FTW, -10, 140, 0.92), armF: R(FTW, -10, -35, 0.72, 'F'), legN: [L * 0.45, 0], legF: [-L * 0.5, 0], face: 'focus' }, e: 'out' },
        { f: 9, p: { hip: [0.4, 6.4], torso: 12, head: -6, armN: R([0.4, 6.4], 12, 92, 1.03), face: 'shout' }, e: 'in' },
        { f: 10, p: { hip: FT, torso: 28, head: -22, armN: R(FT, 28, 42, 1.05), armF: [-A * 0.3, 9.4], legN: [L * 0.64, 0], legF: [-L * 0.48, 0], face: 'shout' } },
        { f: 12, p: { torso: 32, head: -24, armN: R(FT, 32, 6, 1.05), face: 'shout' } },
        { f: 14, p: { torso: 36, head: -26, armN: R(FT, 36, -32, 1.04), face: 'shout' }, e: 'out' },
        { f: 20, p: { face: 'focus' } },
        { f: 37, p: st, e: 'inOut' },
      ],
    },
  },
  utilt: {
    name: 'Skyward Swat',
    len: 40,
    armor: { f: [8, 10], max: 4 },
    hit: [
      hb([11, 16], { bone: 'handN', r: 3.6, dmg: 11, ang: 100, bkb: 55, kbg: 97, fx: 'rock', sweet: true }),
      hb([11, 16], { bone: 'elbowN', r: 3.0, dmg: 11, ang: 100, bkb: 55, kbg: 97 }),
    ],
    trail: { bone: 'handN', f: [10, 17], color: '#ffd0a0', width: 3 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 8, p: { hip: UTW, torso: 28, head: -8, armN: R(UTW, 28, -72, 0.72), armF: [-A * 0.2, 9.0], legN: [L * 0.46, 0], legF: [-L * 0.44, 0], face: 'focus' }, e: 'out' },
        { f: 11, p: { hip: UT, torso: 8, head: -14, armN: R(UT, 8, 40, 1.04), legN: [L * 0.36, 0], legF: [-L * 0.36, 0], face: 'shout' }, e: 'out' },
        { f: 13, p: { torso: -4, head: -20, armN: R(UT, -4, 88, 1.04), face: 'shout' } },
        { f: 16, p: { torso: -16, head: -12, armN: R(UT, -16, 140, 1.03), face: 'shout' } },
        { f: 24, p: { torso: -10, face: 'focus' }, e: 'inOut' },
        { f: 40, p: st, e: 'inOut' },
      ],
    },
  },
  dtilt: {
    name: 'Rubble Rake',
    len: 45,
    armor: { f: [7, 9], max: 4 },
    hit: [
      hb([10, 12], { bone: 'handN', r: 3.3, dmg: 7, ang: 361, bkb: 50, kbg: 100 }),
      hb([10, 12], { bone: 'elbowN', r: 2.8, dmg: 7, ang: 130, bkb: 50, kbg: 100 }),
      hb([15, 17], { bone: 'handF', r: 3.4, dmg: 8, ang: 361, bkb: 20, kbg: 111, fx: 'rock', group: 1 }),
      hb([15, 17], { bone: 'elbowF', r: 2.8, dmg: 8, ang: 361, bkb: 20, kbg: 111, group: 1 }),
    ],
    anim: {
      keys: [
        { f: 0, p: cr },
        { f: 7, p: { hip: DT, torso: 44, head: -24, armN: R(DT, 44, -150, 0.6), armF: R(DT, 44, -95, 0.7, 'F'), legN: [L * 0.46, 0], legF: [-L * 0.42, 0], face: 'focus' }, e: 'out' },
        { f: 10, p: { armN: R(DT, 44, -14, 1.05), armF: R(DT, 44, -130, 0.65, 'F'), face: 'shout' }, e: 'out' },
        { f: 12, p: { armN: R(DT, 44, -34, 1.04), face: 'shout' } },
        { f: 15, p: { hip: DT2, torso: 46, armN: R(DT2, 46, -120, 0.62), armF: R(DT2, 46, -12, 1.05, 'F'), face: 'shout' }, e: 'out' },
        { f: 17, p: { armF: R(DT2, 46, -32, 1.04, 'F'), face: 'shout' } },
        { f: 19, p: { face: 'shout' } },
        { f: 45, p: cr, e: 'inOut' },
      ],
    },
  },
  dashAttack: {
    name: 'Boulder Rush',
    len: 55,
    edgeStop: true,
    traction: 1.0,
    vel: [{ f: 2, vx: 1.6, set: true }, { f: 10, vx: 1.9, set: true }],
    hit: [
      hb([11, 14], { bone: 'handN', r: 3.5, dmg: 12, ang: 80, bkb: 110, kbg: 35, fx: 'rock', sweet: true }),
      hb([11, 14], { bone: 'chest', x: 2, r: 4.2, dmg: 12, ang: 80, bkb: 110, kbg: 35 }),
      hb([15, 20], { bone: 'handN', r: 3.0, dmg: 10, ang: 80, bkb: 80, kbg: 30 }),
      hb([15, 20], { bone: 'chest', x: 2, r: 3.8, dmg: 10, ang: 80, bkb: 80, kbg: 30 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: [0.6, hs * 0.86], torso: 22, head: -18, legN: [L * 0.5, 0], legF: [-L * 0.5, L * 0.3], armN: [-A * 0.4, S - 3], armF: [A * 0.5, S - 2] } },
        { f: 6, p: { hip: DA0, torso: 34, head: -26, armN: R(DA0, 34, -118, 0.95), armF: R(DA0, 34, -128, 0.92, 'F'), legN: [L * 0.5, 0], legF: [-L * 0.45, 0], face: 'focus' }, e: 'out' },
        { f: 9, p: { hip: [1.2, 6.0], torso: 32, armN: R([1.2, 6.0], 32, -40, 1.0), armF: R([1.2, 6.0], 32, -30, 0.98, 'F'), face: 'shout' }, e: 'in' },
        { f: 11, p: { hip: DA, torso: 30, head: -26, armN: R(DA, 30, 32, 1.05), armF: R(DA, 30, 48, 1.03, 'F'), legN: [L * 0.75, 0.3], legF: [-L * 0.55, 1.2], face: 'shout' }, e: 'out' },
        { f: 20, p: { face: 'shout' } },
        { f: 34, p: { hip: [0.8, 6.2], torso: 18, head: -12, armN: [A * 0.6, S - 2.5], armF: [A * 0.4, S - 2], legN: [L * 0.45, 0], legF: [-L * 0.4, 0] }, e: 'inOut' },
        { f: 55, p: st, e: 'inOut' },
      ],
    },
  },
  fsmash: {
    name: 'Landslide',
    len: 69,
    // Charge hold frame: the sheet has none for this fighter (approx).
    charge: { f: 14 },
    armor: { f: [17, 19], max: 10 },
    hit: [
      hb([22, 23], { bone: 'handN', x: 0.6, r: 3.9, dmg: 23, ang: 361, bkb: 25, kbg: 98, fx: 'rock', sweet: true }),
      hb([22, 23], { bone: 'elbowN', r: 3.2, dmg: 20, ang: 361, bkb: 25, kbg: 98 }),
      hb([24, 27], { bone: 'handN', x: 0.6, r: 3.5, dmg: 17, ang: 361, bkb: 10, kbg: 103 }),
      hb([24, 27], { bone: 'elbowN', r: 3.0, dmg: 14, ang: 361, bkb: 10, kbg: 103 }),
    ],
    sfx: [[22, 'quake']],
    trail: { bone: 'handN', f: [19, 24], color: '#ffb36b', width: 4 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 8, p: { hip: [-1.4, 6.4], torso: -16, head: 10, armN: R([-1.4, 6.4], -16, -130, 0.78), armF: R([-1.4, 6.4], -16, 8, 0.9, 'F'), legN: [L * 0.48, 0], legF: [-L * 0.55, 0], face: 'focus' }, e: 'out' },
        { f: 14, p: { hip: FS0, torso: -26, head: 16, armN: R(FS0, -26, -150, 0.85), armF: R(FS0, -26, 14, 0.95, 'F'), face: 'focus' }, e: 'inOut' },
        { f: 18, p: { hip: [-0.4, 6.2], torso: 2, head: -4, armN: R([-0.4, 6.2], 2, -84, 0.95), armF: R([-0.4, 6.2], 2, -40, 0.85, 'F'), face: 'shout' }, e: 'in' },
        { f: 22, p: { hip: FS1, torso: 32, head: -28, armN: R(FS1, 32, -6, 1.06), armF: [-A * 0.45, 8.6], legN: [L * 0.8, 0], legF: [-L * 0.5, 0], face: 'shout' }, e: 'out' },
        { f: 30, p: { face: 'shout' } },
        { f: 46, p: { hip: [1.4, 6.5], torso: 16, head: -10, armN: [A * 0.7, 9.5], armF: [A * 0.2, 10.5], legN: [L * 0.6, 0], legF: [-L * 0.45, 0] }, e: 'inOut' },
        { f: 69, p: st, e: 'inOut' },
      ],
    },
  },
  usmash: {
    name: 'Eruption',
    len: 57,
    // Charge hold frame: the sheet has none for this fighter (approx).
    charge: { f: 8 },
    armor: { f: [11, 13], max: 8 },
    // Ultimate: shell intangible 14-27. Here the whole body is.
    intan: [[14, 27]],
    hit: [
      hb([16, 23], { bone: 'handN', r: 3.9, dmg: 22, ang: 90, bkb: 23, kbg: 90, fx: 'fire', sweet: true }),
      hb([16, 23], { bone: 'handF', r: 3.5, dmg: 22, ang: 90, bkb: 23, kbg: 90, fx: 'fire' }),
      hb([16, 23], { bone: 'chest', x: 3.0, r: 3.6, dmg: 16, ang: 85, bkb: 23, kbg: 100 }),
      hb([16, 23], { bone: 'chest', x: -3.0, r: 3.6, dmg: 16, ang: 85, bkb: 23, kbg: 100 }),
      hb([37, 38], { x: 6.5, y: 1.6, r: 4.2, dmg: 12, ang: 70, bkb: 30, kbg: 70, dir: 'rel', fx: 'rock', group: 1 }),
      hb([37, 38], { x: -6.5, y: 1.6, r: 4.2, dmg: 12, ang: 70, bkb: 30, kbg: 70, dir: 'rel', fx: 'rock', group: 1 }),
    ],
    sfx: [[16, 'fire'], [37, 'quake']],
    trail: { bone: 'handN', f: [14, 22], color: '#ff9a3a', width: 4 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 8, p: { hip: US0, torso: 30, head: -12, armN: [A * 0.38, 2.6], armF: [A * 0.2, 3.0], legN: [L * 0.48, 0], legF: [-L * 0.44, 0], face: 'focus' }, e: 'out' },
        { f: 12, p: { hip: [0, 4.6], torso: 26, face: 'focus' } },
        { f: 14, p: { hip: [0, 6.6], torso: 10, head: -12, armN: R([0, 6.6], 10, 20, 1.0), armF: R([0, 6.6], 10, 30, 0.98, 'F'), legN: [L * 0.3, 0], legF: [-L * 0.3, 0], face: 'shout' }, e: 'in' },
        { f: 16, p: { hip: US1, torso: -4, head: -20, armN: R(US1, -4, 86, 1.05), armF: R(US1, -4, 96, 1.03, 'F'), legN: [L * 0.18, 0], legF: [-L * 0.2, 0], sy: 1.04, face: 'shout' }, e: 'out' },
        { f: 23, p: { hip: [0, 8.8], sy: 1, face: 'shout' } },
        { f: 31, p: { hip: [0, 7.4], torso: 4, armN: R([0, 7.4], 4, 60, 0.95), armF: R([0, 7.4], 4, 75, 0.92, 'F'), legN: [L * 0.3, 0], legF: [-L * 0.3, 0] }, e: 'inOut' },
        { f: 37, p: { hip: US2, torso: 24, head: -14, armN: R(US2, 24, -62, 1.02), armF: R(US2, 24, -75, 1.0, 'F'), legN: [L * 0.5, 0], legF: [-L * 0.48, 0], sy: 0.94, face: 'shout' }, e: 'in' },
        { f: 42, p: { sy: 1, face: 'shout' } },
        { f: 57, p: st, e: 'inOut' },
      ],
    },
  },
  dsmash: {
    name: 'Fault Line',
    len: 72,
    // Charge hold frame: the sheet has none for this fighter (approx).
    charge: { f: 4 },
    armor: { f: [5, 11], max: 8 },
    hit: [
      hb([12, 14], { bone: 'handN', r: 4.0, dmg: 16, ang: 40, bkb: 60, kbg: 86, fx: 'rock', sweet: true }),
      hb([12, 14], { bone: 'handF', r: 3.6, dmg: 16, ang: 40, bkb: 60, kbg: 86, fx: 'rock' }),
      hb([12, 14], { bone: 'elbowN', r: 3.0, dmg: 16, ang: 40, bkb: 60, kbg: 86 }),
      hb([28, 30], { bone: 'handN', r: 4.0, dmg: 15, ang: 40, bkb: 60, kbg: 92, dir: 'back', fx: 'rock', group: 1 }),
      hb([28, 30], { bone: 'handF', r: 3.6, dmg: 15, ang: 40, bkb: 60, kbg: 92, dir: 'back', fx: 'rock', group: 1 }),
      hb([28, 30], { bone: 'elbowN', r: 3.0, dmg: 15, ang: 40, bkb: 60, kbg: 92, dir: 'back', group: 1 }),
    ],
    sfx: [[12, 'quake'], [28, 'quake']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 4, p: { hip: DS0, torso: 4, head: -6, armN: R(DS0, 4, 100, 0.92), armF: R(DS0, 4, 108, 0.9, 'F'), legN: [L * 0.48, 0], legF: [-L * 0.46, 0], face: 'focus' }, e: 'out' },
        { f: 9, p: { hip: [0.3, 5.6], torso: 14, armN: R([0.3, 5.6], 14, 70, 1.0), armF: R([0.3, 5.6], 14, 80, 0.98, 'F'), face: 'focus' }, e: 'in' },
        { f: 12, p: { hip: DS1, torso: 38, head: -26, armN: R(DS1, 38, -55, 1.04), armF: R(DS1, 38, -64, 1.02, 'F'), sy: 0.96, face: 'shout' }, e: 'out' },
        { f: 15, p: { sy: 1, face: 'shout' } },
        // Turn around (mirror the body) and slam the same way behind.
        { f: 20, p: { hip: [0, 5.8], torso: 4, head: -4, armN: R([0, 5.8], 4, 95, 0.95), armF: R([0, 5.8], 4, 102, 0.92, 'F'), legN: [L * 0.48, 0], legF: [-L * 0.46, 0], sx: 1, face: 'focus' }, e: 'inOut' },
        { f: 24, p: { torso: 10, sx: -1, face: 'focus' }, e: 'inOut' },
        { f: 26, p: { hip: [0.3, 5.6], torso: 14, armN: R([0.3, 5.6], 14, 70, 1.0), armF: R([0.3, 5.6], 14, 80, 0.98, 'F'), sx: -1, face: 'shout' }, e: 'in' },
        { f: 28, p: { hip: DS1, torso: 38, head: -26, armN: R(DS1, 38, -55, 1.04), armF: R(DS1, 38, -64, 1.02, 'F'), sy: 0.96, sx: -1, face: 'shout' }, e: 'out' },
        { f: 31, p: { sy: 1, sx: -1, face: 'shout' } },
        { f: 44, p: { hip: [0.2, 5.8], torso: 18, head: -10, armN: [A * 0.55, 7.5], armF: [A * 0.35, 8.0], sx: -1 }, e: 'inOut' },
        { f: 56, p: { sx: 1 }, e: 'inOut' },
        { f: 72, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- air
  nair: {
    name: 'Grindstone',
    air: true,
    len: 47,
    landLag: 15,
    autoCancel: [4, 40],
    hit: [
      ...spinRing([8, 9], { dmg: 6, ang: 75, bkb: 20, kbg: 50 }, 7.5, 4.4, 3.6),
      ...spinRing([14, 15], { dmg: 6, ang: 75, bkb: 20, kbg: 100, group: 1 }, 7.5, 4.4, 3.6),
      ...spinRing([18, 29], { dmg: 6, ang: 75, bkb: 60, kbg: 90, group: 2, fx: 'rock' }, 7.5, 4.4, 3.6),
    ],
    sfx: [[7, 'whirl']],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 5, p: { hip: AIR_HIP, torso: 4, head: -4, armN: R(AIR_HIP, 4, -4, 1.04), armF: R(AIR_HIP, 4, 184, 1.04, 'F'), legN: [L * 0.3, L * 0.5], legF: [-L * 0.25, L * 0.45], sx: 1, face: 'shout' }, e: 'out' },
        ...spinKeys(8, 29, 3),
        { f: 31, p: { sx: 1, face: 'shout' } },
        { f: 38, p: { torso: 6, armN: [A * 0.55, S + 0.5], armF: [-A * 0.4, S + 0.8], face: 'focus' }, e: 'inOut' },
        { f: 47, p: air, e: 'inOut' },
      ],
    },
  },
  fair: {
    name: 'Rockfall',
    air: true,
    len: 41,
    landLag: 14,
    autoCancel: [4, 30],
    hit: [
      hb([11, 14], { bone: 'handN', r: 3.7, dmg: 13, ang: 361, bkb: 40, kbg: 80, fx: 'rock', sweet: true }),
      hb([11, 14], { bone: 'elbowN', r: 3.1, dmg: 12, ang: 361, bkb: 40, kbg: 80 }),
      hb([11, 14], { bone: 'chest', x: 1.5, r: 3.6, dmg: 11, ang: 361, bkb: 40, kbg: 80 }),
    ],
    trail: { bone: 'handN', f: [10, 15], color: '#ffd0a0', width: 3 },
    anim: {
      keys: [
        { f: 0, p: air },
        // Both fists locked together: a two-handed hammer from overhead.
        { f: 7, p: { hip: AIR_HIP, torso: -16, head: 10, armN: R(AIR_HIP, -16, 125, 0.95), armF: R(AIR_HIP, -16, 118, 0.93, 'F'), legN: [L * 0.35, L * 0.3], legF: [-L * 0.2, L * 0.2], face: 'focus' }, e: 'out' },
        { f: 11, p: { torso: 14, head: -8, armN: R(AIR_HIP, 14, 40, 1.05), armF: R(AIR_HIP, 14, 46, 1.03, 'F'), face: 'shout' }, e: 'in' },
        { f: 12, p: { torso: 22, head: -14, armN: R(AIR_HIP, 22, 12, 1.05), armF: R(AIR_HIP, 22, 18, 1.03, 'F'), legN: [L * 0.45, L * 0.25], face: 'shout' } },
        { f: 14, p: { torso: 30, head: -18, armN: R(AIR_HIP, 30, -30, 1.04), armF: R(AIR_HIP, 30, -24, 1.02, 'F'), face: 'shout' } },
        { f: 22, p: { torso: 16, armN: [A * 0.55, S - 3], armF: [A * 0.35, S - 2.5], face: 'focus' }, e: 'inOut' },
        { f: 41, p: air, e: 'inOut' },
      ],
    },
  },
  bair: {
    name: 'Mule Kick',
    air: true,
    len: 44,
    landLag: 24,
    autoCancel: [3, 30],
    hit: [
      hb([9, 11], { bone: 'footN', r: 3.8, dmg: 19, ang: 35, bkb: 20, kbg: 88, dir: 'back', fx: 'rock', sweet: true }),
      hb([9, 11], { bone: 'footF', r: 3.6, dmg: 19, ang: 35, bkb: 20, kbg: 88, dir: 'back' }),
      hb([9, 11], { bone: 'kneeN', r: 3.0, dmg: 19, ang: 35, bkb: 20, kbg: 88, dir: 'back' }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 6, p: { hip: AIR_HIP, torso: 26, head: -16, legN: [L * 0.1, L * 0.65], legF: [-L * 0.05, L * 0.55], armN: [A * 0.55, S - 0.5], armF: [A * 0.35, S + 0.3], face: 'focus' }, e: 'out' },
        { f: 9, p: { torso: 42, head: -30, legN: K(AIR_HIP, 186, 1.05), legF: K(AIR_HIP, 176, 1.03, 'F'), armN: [A * 0.7, S - 2.0], armF: [A * 0.55, S - 1.2], face: 'shout' }, e: 'out' },
        { f: 13, p: { face: 'shout' } },
        { f: 26, p: { torso: 14, legN: [-L * 0.3, L * 0.45], legF: [-L * 0.2, L * 0.3] }, e: 'inOut' },
        { f: 44, p: air, e: 'inOut' },
      ],
    },
  },
  uair: {
    name: 'Capstone',
    air: true,
    len: 44,
    landLag: 17,
    autoCancel: [3, 39],
    hit: [
      hb([9, 13], { bone: 'head', y: 1.0, r: 4.4, dmg: 15, ang: 85, bkb: 35, kbg: 85, fx: 'rock', sweet: true }),
      hb([9, 13], { bone: 'neck', r: 3.4, dmg: 15, ang: 85, bkb: 35, kbg: 85 }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 6, p: { hip: AIR_HIP, torso: 30, head: 24, legN: [L * 0.35, L * 0.45], legF: [-L * 0.1, L * 0.4], armN: [A * 0.4, S - 1.5], armF: [A * 0.2, S - 1.0], face: 'focus' }, e: 'out' },
        { f: 9, p: { torso: -12, head: -32, legN: K(AIR_HIP, -82, 1.0), legF: K(AIR_HIP, -98, 1.0, 'F'), armN: R(AIR_HIP, -12, -118, 0.98), armF: R(AIR_HIP, -12, -66, 0.98, 'F'), sy: 1.07, face: 'shout' }, e: 'out' },
        { f: 14, p: { sy: 1, face: 'shout' } },
        { f: 26, p: { torso: 4, head: -6, legN: [L * 0.28, L * 0.25], legF: [-L * 0.12, L * 0.12], armN: [A * 0.45, S + 0.5], armF: [-A * 0.3, S + 0.4] }, e: 'inOut' },
        { f: 44, p: air, e: 'inOut' },
      ],
    },
  },
  dair: {
    name: 'Bedrock Stomp',
    air: true,
    len: 77,
    landLag: 34,
    autoCancel: DAIR_AC,
    landInto: 'dairLand',
    script: (f, frame) => {
      dairFrame.set(f, frame);
    },
    hit: [
      hb([17, 24], { bone: 'footN', r: 3.7, dmg: 16, ang: 275, bkb: 30, kbg: 100, fx: 'rock', sweet: true }),
      hb([17, 24], { bone: 'footF', r: 3.5, dmg: 16, ang: 275, bkb: 30, kbg: 100, fx: 'rock' }),
      hb([25, 49], { bone: 'footN', r: 3.4, dmg: 16, ang: 56, bkb: 30, kbg: 100 }),
      hb([25, 49], { bone: 'footF', r: 3.2, dmg: 16, ang: 56, bkb: 30, kbg: 100 }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 12, p: { hip: AIR_HIP, torso: -6, head: 4, legN: [L * 0.3, L * 0.75], legF: [L * 0.1, L * 0.7], armN: R(AIR_HIP, -6, 70, 0.9), armF: R(AIR_HIP, -6, 110, 0.9, 'F'), face: 'focus' }, e: 'out' },
        { f: 17, p: { torso: 4, head: 10, legN: K(AIR_HIP, -86, 1.05), legF: K(AIR_HIP, -94, 1.04, 'F'), armN: R(AIR_HIP, 4, 115, 1.0), armF: R(AIR_HIP, 4, 130, 1.0, 'F'), face: 'shout' }, e: 'out' },
        { f: 24, p: { face: 'shout' } },
        { f: 49, p: { torso: 2, legN: K(AIR_HIP, -84, 1.02), legF: K(AIR_HIP, -96, 1.0, 'F'), face: 'focus' } },
        { f: 62, p: { ...air, torso: 0 }, e: 'inOut' },
        { f: 77, p: air, e: 'inOut' },
      ],
    },
  },
  dairLand: {
    name: 'Bedrock Stomp',
    len: 34,
    script: (f, frame, m) => {
      // Landing inside the auto-cancel window is a normal landing, not this lag.
      if (frame !== 1) return;
      const df = dairFrame.get(f) ?? DAIR_AC[0];
      if (df < DAIR_AC[0] || df > DAIR_AC[1]) {
        f.go('land');
        f.landLen = f.attrs.landLag;
        return;
      }
      m.emit({ t: 'sfx', v: f.id, x: f.x, y: f.y, name: 'stomp' });
    },
    hit: [
      hb([1, 6], { x: 4.8, y: 1.4, r: 4.0, dmg: 2, ang: 20, bkb: 60, kbg: 30, dir: 'rel', fx: 'rock' }),
      hb([1, 6], { x: -4.8, y: 1.4, r: 4.0, dmg: 2, ang: 20, bkb: 60, kbg: 30, dir: 'rel', fx: 'rock' }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: [0, 6.4], torso: 4, head: 10, legN: [L * 0.2, 0], legF: [-L * 0.2, 0], armN: R([0, 6.4], 4, 115, 1.0), armF: R([0, 6.4], 4, 130, 1.0, 'F') } },
        { f: 3, p: { hip: [0, 4.4], torso: 22, head: -12, legN: [L * 0.5, 0], legF: [-L * 0.48, 0], armN: [A * 0.55, 5.5], armF: [A * 0.3, 6.5], sy: 0.94, face: 'shout' }, e: 'out' },
        { f: 10, p: { sy: 1, face: 'focus' } },
        { f: 34, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- specials
  nspecial: {
    name: 'Magma Breath',
    special: true,
    len: 77,
    drift: 0.4,
    hit: [],
    shoot: [23, 27, 31, 35, 39, 43].map((f) => [f, magma] as const),
    sfx: [[23, 'roar'], [23, 'fire']],
    script: (f, frame, m) => {
      // Keep the fire sound going for as long as the stream lasts.
      if (frame > BREATH_FIRST && frame <= BREATH_LOOP_TO && (f.sf - BREATH_FIRST) % 8 === 0) {
        const at = mouth(f);
        m.emit({ t: 'sfx', v: f.id, x: at.x, y: at.y, name: 'fire' });
      }
      if (frame >= BREATH_FIRST && frame <= BREATH_LOOP_TO && (frame - BREATH_FIRST) % 4 === 0) {
        // The shoot entry just made a flame at the hand. Move it to the mouth, aim it with the
        // stick, and make it weaker and shorter the longer the breath goes on.
        const p = m.projectiles[m.projectiles.length - 1];
        if (p && p.owner === f && p.age === 0) {
          const fuel = 1 - clamp((f.sf - BREATH_FIRST) / BREATH_MAX, 0, 1);
          const at = mouth(f);
          const aim = (-8 + clamp(f.input.y, -1, 1) * 16) * DEG;
          p.x = p.px = at.x + Math.cos(aim) * f.facing * 1.2;
          p.y = p.py = at.y + Math.sin(aim) * 1.2;
          p.vx = Math.cos(aim) * BREATH_SPEED * f.facing;
          p.vy = Math.sin(aim) * BREATH_SPEED;
          p.life = Math.round(12 + 7 * fuel);
          p.dmgMult = 0.7 + 0.3 * fuel;
        }
      }
      // Hold special to keep breathing: replay frames 43-46 until the fuel runs out.
      if (frame === BREATH_LOOP_TO && f.input.special && f.sf - BREATH_FIRST < BREATH_MAX - 4) f.mf = BREATH_LOOP_FROM - 1;
    },
    anim: {
      keys: [
        { f: 0, p: st },
        // Breathe in: lean back, chest up, fists pulled back to the hips.
        { f: 12, p: { hip: NB0, torso: -14, head: 14, armN: R(NB0, -14, -118, 0.82), armF: R(NB0, -14, -128, 0.8, 'F'), legN: [L * 0.42, 0], legF: [-L * 0.42, 0], sy: 1.03, face: 'closed' }, e: 'out' },
        { f: 20, p: { hip: [-1.0, 6.9], torso: -18, head: 18, armN: R([-1.0, 6.9], -18, -124, 0.84), armF: R([-1.0, 6.9], -18, -132, 0.82, 'F'), sy: 1.04, face: 'closed' }, e: 'inOut' },
        { f: 23, p: { hip: NB, torso: 24, head: -10, armN: R(NB, 24, -52, 0.9), armF: R(NB, 24, -70, 0.85, 'F'), legN: [L * 0.56, 0], legF: [-L * 0.46, 0], sy: 1, face: 'shout' }, e: 'out' },
        { f: 43, p: { hip: NB, torso: 24, head: -10, face: 'shout' } },
        { f: 44, p: { hip: [0.95, 6.4], torso: 25.5, head: -11, face: 'shout' } },
        { f: 45, p: { hip: [0.85, 6.45], torso: 23, head: -9, face: 'shout' } },
        { f: 46, p: { hip: NB, torso: 24, head: -10, face: 'shout' } },
        { f: 52, p: { torso: 18, head: -6, face: 'focus' }, e: 'inOut' },
        { f: 77, p: st, e: 'inOut' },
      ],
    },
  },
  sspecial: {
    name: 'Quarry Grip',
    special: true,
    len: 52,
    oncePerAir: true,
    drift: 0.3,
    traction: 2.0,
    commandGrab: 'sspecialSlam',
    vel: [{ f: 4, until: 13, vx: 1.5, set: true }],
    script: (f, frame) => {
      // In the air the lunge also hops a little.
      if (frame === 4 && !f.grounded) f.vy = Math.max(f.vy, 1.2);
    },
    hit: [
      hb([6, 16], { bone: 'handN', r: 3.6, dmg: 0, ang: 0, bkb: 0, kbg: 0, grab: true }),
      hb([6, 16], { bone: 'handF', r: 3.2, dmg: 0, ang: 0, bkb: 0, kbg: 0, grab: true }),
      hb([6, 16], { bone: 'chest', x: 4, r: 3.6, dmg: 0, ang: 0, bkb: 0, kbg: 0, grab: true }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 4, p: { hip: SB0, torso: 26, head: -16, armN: R(SB0, 26, 60, 0.9), armF: R(SB0, 26, 80, 0.88, 'F'), legN: [L * 0.45, 0], legF: [-L * 0.5, 0], face: 'focus' }, e: 'out' },
        { f: 6, p: { hip: SB1, torso: 42, head: -32, armN: R(SB1, 42, -8, 1.06), armF: R(SB1, 42, 2, 1.04, 'F'), legN: [L * 0.55, 0], legF: [-L * 0.75, 0.3], face: 'shout' }, e: 'out' },
        { f: 16, p: { face: 'shout' } },
        { f: 26, p: { hip: [1.2, 5.8], torso: 36, head: -20, armN: R([1.2, 5.8], 36, -40, 0.9), armF: R([1.2, 5.8], 36, -30, 0.88, 'F'), face: 'focus' }, e: 'inOut' },
        { f: 52, p: st, e: 'inOut' },
      ],
    },
  },
  sspecialSlam: {
    name: 'Quarry Slam',
    special: true,
    len: SLAM_IMPACT + 40,
    gravity: 0,
    drift: 0,
    edgeStop: false,
    throw: SLAM,
    script: (f, frame, m) => {
      if (f.grabbing) {
        if (frame >= 3 && f.grounded) {
          // Landed: slam. Jump the animation to the impact pose.
          release(f, m, SLAM);
          f.mf = SLAM_IMPACT;
          m.emit({ t: 'land', v: f.id, x: f.x, y: f.y, hard: true });
          m.emit({ t: 'sfx', v: f.id, x: f.x, y: f.y, name: 'quake' });
          return;
        }
        f.vx = 0;
        if (frame === 2) lift(f, SLAM_RISE[0]);
        else if (frame > 2 && frame < 2 + SLAM_RISE.length) f.vy = SLAM_RISE[frame - 2];
        else if (frame < SLAM_DROP_FROM) f.vy = 0.05;
        else if (frame === SLAM_DROP_FROM && m.groundYBelow(f.x, f.y) === null) {
          // Nothing below (off stage): throw from the top of the hop instead of diving to a KO.
          release(f, m, SLAM);
          f.vy = 0;
        } else {
          f.vy = -3.8;
          // Hold the dive pose until the floor comes.
          if (frame > SLAM_DIVE) f.mf = SLAM_DIVE;
          if (f.sf > 90) release(f, m, SLAM);
        }
        return;
      }
      // After the slam: normal gravity (the move turns it off for the hop).
      if (!f.grounded) f.vy = Math.max(f.vy - f.attrs.gravity, -f.attrs.fall);
    },
    hit: [],
    anim: {
      keys: [
        { f: 0, p: { hip: SB1, torso: 42, head: -32, armN: R(SB1, 42, -8, 1.06), armF: R(SB1, 42, 2, 1.04, 'F'), legN: [L * 0.55, 0], legF: [-L * 0.75, 0.3] } },
        { f: 2, p: { hip: SL0, torso: 20, head: -12, armN: [A * 0.7, 10.0], armF: [A * 0.6, 10.5], legN: [L * 0.45, 0], legF: [-L * 0.45, 0], face: 'focus' }, e: 'out' },
        { f: 6, p: { hip: SL1, torso: -6, head: -16, armN: R(SL1, -6, 80, 1.0), armF: R(SL1, -6, 86, 0.98, 'F'), legN: [L * 0.25, L * 0.25], legF: [-L * 0.2, L * 0.2], face: 'shout' }, e: 'out' },
        { f: 12, p: { torso: -14, head: -10, armN: R(SL1, -14, 100, 1.02), armF: R(SL1, -14, 106, 1.0, 'F'), legN: [L * 0.35, L * 0.4], legF: [-L * 0.1, L * 0.35], face: 'shout' }, e: 'inOut' },
        { f: 17, p: { torso: 10, head: -14, armN: R(SL1, 10, 45, 1.04), armF: R(SL1, 10, 52, 1.02, 'F'), face: 'shout' }, e: 'in' },
        { f: SLAM_DIVE, p: { torso: 30, head: -24, armN: R(SL1, 30, -20, 1.04), armF: R(SL1, 30, -14, 1.02, 'F'), legN: [L * 0.25, 0], legF: [-L * 0.2, 0], face: 'shout' } },
        { f: SLAM_IMPACT, p: { hip: SL2, torso: 48, head: -30, armN: R(SL2, 48, -55, 1.05), armF: R(SL2, 48, -62, 1.03, 'F'), legN: [L * 0.5, 0], legF: [-L * 0.5, 0], sy: 0.95, face: 'shout' }, e: 'out' },
        { f: SLAM_IMPACT + 8, p: { sy: 1, face: 'shout' } },
        { f: SLAM_IMPACT + 24, p: { hip: [0.2, 6.2], torso: 20, head: -10, armN: [A * 0.6, 8.5], armF: [A * 0.4, 9.0], legN: [L * 0.42, 0], legF: [-L * 0.42, 0] }, e: 'inOut' },
        { f: SLAM_IMPACT + 40, p: st, e: 'inOut' },
      ],
    },
  },
  uspecial: {
    name: 'Rampart Spin',
    special: true,
    len: 81,
    helpless: true,
    helplessLand: 18,
    ledgeFrom: 12,
    drift: 0,
    edgeStop: false,
    script: (f, frame, m) => {
      const g = f.attrs.gravity;
      if (frame === 1) spunOff.delete(f);
      if (frame === 6) lift(f, 0.6 + g);
      if (frame >= 6 && !f.grounded && m.groundYBelow(f.x, f.y) === null) spunOff.add(f);
      const off = spunOff.has(f);
      if (frame >= 6 && frame <= 38) {
        // Low rise and fast sideways travel, steered with the stick.
        f.vx = approach(f.vx, f.facing * 1.1 + clamp(f.input.x, -1, 1) * 0.6, 0.14);
        if (frame > 6) f.vy = (off ? SPIN_SINK : 0.12) + g;
      } else if (frame === 39) f.vy = (off ? SPIN_SINK : 0.8) + g;
      else if (frame > 39 && !f.grounded) {
        f.vx *= 0.9;
        if (off) f.vy = SPIN_SINK + g;
      }
      // Off stage, the move ends in a normal fall: the jump and the air up special stay usable.
      if (off && frame >= 81 && !f.grounded) f.go('air');
    },
    hit: [
      ...[6, 11, 16, 21, 26, 31, 36].flatMap((a, i) => spinRing([a, a + 1], { dmg: 1, ang: 90, bkb: 0, kbg: 0, link: true, group: i })),
      ...spinRing([39, 40], { dmg: 6, ang: 55, bkb: 50, kbg: 140, dir: 'rel', fx: 'rock', group: 7 }, 7.4, 5.0, 4.2),
    ],
    sfx: [[6, 'whirl']],
    anim: fortressAnim(38, 81),
  },
  uspecialAir: {
    name: 'Rampart Spin',
    special: true,
    len: 59,
    helpless: true,
    helplessLand: 36,
    ledgeFrom: 12,
    drift: 0,
    edgeStop: false,
    script: (f, frame) => {
      const g = f.attrs.gravity;
      if (frame === 1) f.vy = Math.max(f.vy, -0.4);
      if (frame >= 6 && frame <= 51) {
        // Big rise that slows down; sideways speed follows the stick.
        f.vy = 2.2 * Math.pow(0.93, frame - 6) + g;
        f.vx = approach(f.vx, clamp(f.input.x, -1, 1) * 0.85, 0.06);
      } else if (frame > 51) f.vx *= 0.92;
    },
    hit: [
      ...spinRing([6, 7], { dmg: 7, ang: 90, bkb: 0, kbg: 0, link: true, fx: 'rock' }),
      ...[9, 13, 17, 21, 25, 29, 33, 37, 41, 45].flatMap((a, i) => spinRing([a, a + 1], { dmg: 1, ang: 90, bkb: 0, kbg: 0, link: true, group: i + 1 })),
      ...spinRing([48, 51], { dmg: 2, ang: 60, bkb: 50, kbg: 180, dir: 'rel', fx: 'rock', group: 11 }, 7.4, 5.0, 4.2),
    ],
    sfx: [[6, 'whirl']],
    anim: fortressAnim(49, 59),
  },
  dspecial: {
    name: 'Meteor Pound',
    special: true,
    len: 140,
    gravity: 0,
    drift: 0,
    landInto: 'dspecialLand',
    script: (f, frame) => {
      if (frame < 10) return;
      if (frame === 10) lift(f, 2.5);
      else if (frame < 32) {
        f.vy -= 0.13;
        f.vx = approach(f.vx, clamp(f.input.x, -1, 1) * 0.45, 0.05);
      } else {
        f.vy = -4.0;
        f.vx = 0;
      }
    },
    hit: [
      hb([10, 13], { bone: 'head', r: 4.0, dmg: 4, ang: 90, bkb: 0, fkb: 60, kbg: 100 }),
      hb([10, 13], { bone: 'chest', x: 2.5, r: 4.2, dmg: 4, ang: 90, bkb: 0, fkb: 60, kbg: 100 }),
      hb([32, 140], { bone: 'footN', r: 4.0, dmg: 20, ang: 290, bkb: 13, kbg: 65, fx: 'rock', group: 1, sweet: true }),
      hb([32, 140], { bone: 'footF', r: 3.8, dmg: 20, ang: 290, bkb: 13, kbg: 65, fx: 'rock', group: 1 }),
      hb([32, 140], { bone: 'hip', r: 4.4, dmg: 20, ang: 290, bkb: 13, kbg: 65, fx: 'rock', group: 1 }),
    ],
    sfx: [[10, 'whirl']],
    trail: { bone: 'footN', f: [32, 140], color: '#ff8a2a', width: 4 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 8, p: { hip: DP0, torso: 30, head: -10, armN: [A * 0.45, 3.0], armF: [A * 0.25, 3.4], legN: [L * 0.45, 0], legF: [-L * 0.45, 0], face: 'focus' }, e: 'out' },
        { f: 11, p: { hip: DP1, torso: -4, head: -22, armN: R(DP1, -4, -110, 1.0), armF: R(DP1, -4, -70, 1.0, 'F'), legN: [L * 0.1, -0.2], legF: [-L * 0.1, 0], face: 'shout' }, e: 'out' },
        { f: 22, p: { hip: AIR_HIP, torso: 10, head: 6, legN: [L * 0.35, L * 0.6], legF: [L * 0.15, L * 0.55], armN: [A * 0.45, S - 1.5], armF: [A * 0.25, S - 1.0], face: 'focus' }, e: 'inOut' },
        { f: 30, p: { torso: 0, head: 12, legN: [L * 0.3, L * 0.8], legF: [L * 0.15, L * 0.75], armN: R(AIR_HIP, 0, 75, 0.95), armF: R(AIR_HIP, 0, 105, 0.95, 'F'), face: 'focus' }, e: 'inOut' },
        { f: 33, p: { torso: 2, head: 10, legN: K(AIR_HIP, -88, 1.05), legF: K(AIR_HIP, -94, 1.04, 'F'), armN: R(AIR_HIP, 2, 100, 1.02), armF: R(AIR_HIP, 2, 112, 1.0, 'F'), sy: 1.04, face: 'shout' }, e: 'out' },
        { f: 140, p: { face: 'shout' } },
      ],
    },
  },
  dspecialAir: {
    name: 'Meteor Pound',
    special: true,
    len: 140,
    gravity: 0,
    drift: 0,
    landInto: 'dspecialAirLand',
    script: (f, frame) => {
      if (frame === 3) f.vy = 1.5;
      else if (frame < 30) {
        f.vy = Math.max(f.vy - 0.13, -f.attrs.fall);
        f.vx = approach(f.vx, 0, 0.04);
      } else {
        f.vy = -4.0;
        f.vx = 0;
      }
    },
    hit: [
      hb([31, 32], { bone: 'footN', r: 4.0, dmg: 20, ang: 290, bkb: 13, kbg: 65, fx: 'rock', sweet: true }),
      hb([31, 32], { bone: 'footF', r: 3.8, dmg: 20, ang: 290, bkb: 13, kbg: 65, fx: 'rock' }),
      hb([31, 32], { bone: 'hip', r: 4.4, dmg: 20, ang: 290, bkb: 13, kbg: 65, fx: 'rock' }),
      hb([33, 140], { bone: 'footN', r: 3.8, dmg: 20, ang: 76, bkb: 45, kbg: 75, fx: 'rock' }),
      hb([33, 140], { bone: 'hip', r: 4.2, dmg: 20, ang: 76, bkb: 45, kbg: 75, fx: 'rock' }),
    ],
    trail: { bone: 'footN', f: [30, 140], color: '#ff8a2a', width: 4 },
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 5, p: { hip: AIR_HIP, torso: -4, head: -16, armN: R(AIR_HIP, -4, 95, 1.0), armF: R(AIR_HIP, -4, 105, 1.0, 'F'), legN: [L * 0.2, 0.4], legF: [-L * 0.15, 0.6], face: 'shout' }, e: 'out' },
        { f: 18, p: { torso: 10, head: 6, legN: [L * 0.35, L * 0.6], legF: [L * 0.15, L * 0.55], armN: [A * 0.45, S - 1.5], armF: [A * 0.25, S - 1.0], face: 'focus' }, e: 'inOut' },
        { f: 27, p: { torso: 0, head: 12, legN: [L * 0.3, L * 0.8], legF: [L * 0.15, L * 0.75], armN: R(AIR_HIP, 0, 75, 0.95), armF: R(AIR_HIP, 0, 105, 0.95, 'F'), face: 'focus' }, e: 'inOut' },
        { f: 31, p: { torso: 2, head: 10, legN: K(AIR_HIP, -88, 1.05), legF: K(AIR_HIP, -94, 1.04, 'F'), armN: R(AIR_HIP, 2, 100, 1.02), armF: R(AIR_HIP, 2, 112, 1.0, 'F'), sy: 1.04, face: 'shout' }, e: 'out' },
        { f: 140, p: { face: 'shout' } },
      ],
    },
  },
  dspecialLand: {
    name: 'Meteor Pound',
    len: 29,
    hit: [
      hb([1, 2], { r: 4.6, y: 2.0, dmg: 11, ang: 76, bkb: 60, kbg: 72, dir: 'rel', fx: 'rock' }),
      hb([1, 2], { x: 8.5, y: 1.8, r: 5.0, dmg: 11, ang: 76, bkb: 60, kbg: 72, dir: 'rel', fx: 'rock' }),
      hb([1, 2], { x: -8.5, y: 1.8, r: 5.0, dmg: 11, ang: 76, bkb: 60, kbg: 72, dir: 'rel', fx: 'rock' }),
    ],
    sfx: [[1, 'quake']],
    anim: {
      keys: [
        { f: 0, p: { hip: [0, 7.8], torso: 2, head: 10, legN: [L * 0.1, 0], legF: [-L * 0.1, 0], armN: R([0, 7.8], 2, 100, 1.0), armF: R([0, 7.8], 2, 112, 1.0, 'F') } },
        { f: 2, p: { hip: DPL, torso: 28, head: -14, legN: [L * 0.55, 0], legF: [-L * 0.55, 0], armN: R(DPL, 28, -48, 1.0), armF: R(DPL, 28, -125, 0.95, 'F'), sy: 0.92, face: 'shout' }, e: 'out' },
        { f: 9, p: { sy: 1, face: 'shout' } },
        { f: 29, p: st, e: 'inOut' },
      ],
    },
  },
  dspecialAirLand: {
    name: 'Meteor Pound',
    len: 55,
    hit: [
      hb([1, 2], { r: 4.6, y: 2.0, dmg: 11, ang: 76, bkb: 60, kbg: 72, dir: 'rel', fx: 'rock' }),
      hb([1, 2], { x: 8.5, y: 1.8, r: 5.0, dmg: 11, ang: 76, bkb: 60, kbg: 72, dir: 'rel', fx: 'rock' }),
      hb([1, 2], { x: -8.5, y: 1.8, r: 5.0, dmg: 11, ang: 76, bkb: 60, kbg: 72, dir: 'rel', fx: 'rock' }),
    ],
    sfx: [[1, 'quake']],
    anim: {
      keys: [
        { f: 0, p: { hip: [0, 7.8], torso: 2, head: 10, legN: [L * 0.1, 0], legF: [-L * 0.1, 0], armN: R([0, 7.8], 2, 100, 1.0), armF: R([0, 7.8], 2, 112, 1.0, 'F') } },
        { f: 2, p: { hip: DPL, torso: 28, head: -14, legN: [L * 0.55, 0], legF: [-L * 0.55, 0], armN: R(DPL, 28, -48, 1.0), armF: R(DPL, 28, -125, 0.95, 'F'), sy: 0.92, face: 'shout' }, e: 'out' },
        { f: 9, p: { sy: 1, face: 'shout' } },
        { f: 30, p: { hip: [0, 4.6], torso: 24, face: 'dizzy' }, e: 'inOut' },
        { f: 55, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- grabs, throws, ledge, getup
  ...grabs,
  fthrow: {
    name: 'Boulder Heave',
    len: 58,
    throw: { f: 36, dmg: 12, ang: 45, bkb: 60, kbg: 66, dir: 'fwd', hold: 'handN' },
    hit: [],
    anim: {
      keys: [
        { f: 0, p: HOLD },
        { f: 14, p: { hip: [-0.4, 7.0], torso: -6, head: -14, armN: R([-0.4, 7.0], -6, 88, 1.0), armF: R([-0.4, 7.0], -6, 95, 0.98, 'F'), legN: [L * 0.42, 0], legF: [-L * 0.42, 0], face: 'focus' }, e: 'out' },
        { f: 30, p: { hip: [-1.2, 6.8], torso: -20, head: -4, armN: R([-1.2, 6.8], -20, 125, 1.0), armF: R([-1.2, 6.8], -20, 130, 0.98, 'F'), legN: [L * 0.5, 0], legF: [-L * 0.45, 0], face: 'focus' }, e: 'inOut' },
        { f: 36, p: { hip: [1.4, 6.4], torso: 26, head: -24, armN: R([1.4, 6.4], 26, 20, 1.05), armF: R([1.4, 6.4], 26, 28, 1.03, 'F'), legN: [L * 0.65, 0], legF: [-L * 0.45, 0], face: 'shout' }, e: 'in' },
        { f: 44, p: { face: 'shout' } },
        { f: 58, p: st, e: 'inOut' },
      ],
    },
  },
  bthrow: {
    name: 'Rock Toss',
    len: 38,
    throw: { f: 19, dmg: 12, ang: 45, bkb: 60, kbg: 66, dir: 'back', hold: 'handN' },
    hit: [],
    anim: {
      keys: [
        { f: 0, p: HOLD },
        { f: 6, p: { hip: [-0.2, 6.0], torso: 14, head: -10, armN: R([-0.2, 6.0], 14, -20, 0.9), armF: R([-0.2, 6.0], 14, -14, 0.88, 'F'), legN: [L * 0.45, 0], legF: [-L * 0.42, 0], face: 'focus' }, e: 'out' },
        { f: 13, p: { hip: [0, 7.2], torso: -8, head: -16, armN: R([0, 7.2], -8, 90, 1.02), armF: R([0, 7.2], -8, 96, 1.0, 'F'), face: 'shout' }, e: 'inOut' },
        { f: 19, p: { hip: [-0.6, 6.6], torso: -26, head: 10, armN: R([-0.6, 6.6], -26, 160, 1.04), armF: R([-0.6, 6.6], -26, 166, 1.02, 'F'), legN: [L * 0.5, 0], legF: [-L * 0.5, 0], face: 'shout' }, e: 'out' },
        { f: 24, p: { face: 'shout' } },
        { f: 38, p: st, e: 'inOut' },
      ],
    },
  },
  uthrow: {
    name: 'Grindstone Heave',
    len: 74,
    throw: { f: 57, dmg: 6, ang: 82, bkb: 25, kbg: 180, dir: 'fwd', hold: 'handN' },
    script: (f, frame, m) => {
      // Grind the held opponent overhead: seven small hits, one bigger squeeze, then the heave.
      const v = f.grabbing;
      if (!v) return;
      const dmg = frame === 51 ? 2 : [21, 25, 29, 33, 37, 41, 45].includes(frame) ? 0.5 : 0;
      if (dmg > 0) {
        m.pummel(f, v, dmg);
        f.hitlag = 0;
        v.hitlag = 0;
      }
    },
    hit: [],
    anim: {
      keys: [
        { f: 0, p: HOLD },
        { f: 12, p: { hip: [0, 7.0], torso: -6, head: -14, armN: R([0, 7.0], -6, 84, 1.0), armF: R([0, 7.0], -6, 92, 0.98, 'F'), legN: [L * 0.4, 0], legF: [-L * 0.4, 0], face: 'focus' }, e: 'out' },
        // Grind: twist the held opponent from side to side overhead.
        ...[21, 25, 29, 33, 37, 41, 45, 49].map((f, i) => {
          const k = i % 2 === 0 ? 1 : -1;
          const hip: P2 = [0, 7.0 - (k > 0 ? 0.3 : 0)];
          const t = -6 - 8 * k;
          return { f, p: { hip, torso: t, armN: R(hip, t, 90 + 16 * k, 0.98), armF: R(hip, t, 90 - 16 * k, 0.96, 'F'), face: 'shout' as const } as Pose };
        }),
        { f: 52, p: { hip: [0, 6.2], torso: 4, armN: R([0, 6.2], 4, 80, 0.9), armF: R([0, 6.2], 4, 88, 0.88, 'F'), sy: 0.96, face: 'focus' }, e: 'out' },
        { f: 57, p: { hip: [0, 8.0], torso: -10, head: -22, armN: R([0, 8.0], -10, 92, 1.05), armF: R([0, 8.0], -10, 96, 1.03, 'F'), legN: [L * 0.2, 0], legF: [-L * 0.2, 0], sy: 1.03, face: 'shout' }, e: 'out' },
        { f: 63, p: { sy: 1, face: 'shout' } },
        { f: 74, p: st, e: 'inOut' },
      ],
    },
  },
  dthrow: {
    name: 'Hammer Down',
    len: 84,
    // The script lets go on frame 37 (with the opponent kept above the floor); this is a fallback.
    throw: { ...DTHROW, f: DTHROW_RELEASE + 1 },
    script: (f, frame, m) => {
      const v = f.grabbing;
      if (!v) return;
      if (frame === 35) {
        m.pummel(f, v, 10);
        f.hitlag = 0;
        v.hitlag = 0;
      }
      if (frame === DTHROW_RELEASE) release(f, m, DTHROW);
    },
    hit: [],
    sfx: [[35, 'quake']],
    anim: {
      keys: [
        { f: 0, p: HOLD },
        { f: 14, p: { hip: [-0.6, 7.0], torso: -10, head: 6, armN: [A * 0.85, S - A * 0.25], armF: R([-0.6, 7.0], -10, 120, 0.95, 'F'), legN: [L * 0.42, 0], legF: [-L * 0.42, 0], face: 'focus' }, e: 'out' },
        { f: 28, p: { hip: [-0.8, 7.1], torso: -16, head: 10, armF: R([-0.8, 7.1], -16, 130, 1.0, 'F'), face: 'focus' }, e: 'inOut' },
        { f: 35, p: { hip: [0.6, 5.6], torso: 34, head: -24, armN: [A * 0.95, S - A * 0.35], armF: R([0.6, 5.6], 34, -30, 1.05, 'F'), legN: [L * 0.55, 0], legF: [-L * 0.45, 0], sy: 0.95, face: 'shout' }, e: 'in' },
        { f: 37, p: { armN: R([0.6, 5.6], 34, -4, 1.04), sy: 1, face: 'shout' }, e: 'out' },
        { f: 48, p: { face: 'shout' } },
        { f: 84, p: st, e: 'inOut' },
      ],
    },
  },
  ledgeAttack: restance(standardLedgeAttack(rig, 10)),
  getupAttack: restance(standardGetupAttack(rig, 8)),
};

export const GRANITE: CharacterDef = {
  id: 'granite',
  name: 'GRANITE',
  tagline: 'Living rock. Slow to start, impossible to stop.',
  rig,
  attrs: {
    weight: 135,
    walk: 0.901,
    walkAccel: 0.12,
    dashInit: 2.255,
    dashFrames: 13,
    run: 1.971,
    runAccel: 0.115,
    traction: 0.104,
    airSpeed: 1.155,
    airAccel: 0.05,
    airFriction: 0.0075,
    gravity: 0.125,
    fall: 1.77,
    fastFall: 2.832,
    fullHop: 33,
    shortHop: 15.7,
    dJump: 32.61,
    jumps: 1,
    height: 20,
    width: 5.0,
    landLag: 2,
    shieldR: 12.5,
    rollDist: 25,
  },
  look: {
    head: 'block',
    chest: 4.4,
    waist: 3.0,
    limb: 2.1,
    hand: 2.3,
    foot: 2.1,
    parts: [{ kind: 'shoulders', size: 2.3 }, { kind: 'cracks' }, { kind: 'belt' }],
    eyes: 'glow',
  },
  palettes: [
    { name: 'Granite', main: '#7a7c84', accent: '#ffb347', skin: '#9c9ea6', dark: '#2a2b31', light: '#e3e4e8', eye: '#2a1206', glow: '#ff7a1a' },
    { name: 'Obsidian', main: '#2b2833', accent: '#ff8a2a', skin: '#3f3a49', dark: '#0e0c13', light: '#a59cb8', eye: '#1a0700', glow: '#ff6a12' },
    { name: 'Sandstone', main: '#c39a63', accent: '#ffe7a3', skin: '#d8b47e', dark: '#4b331c', light: '#fff4dc', eye: '#2a1606', glow: '#ffd23a' },
    { name: 'Jade', main: '#3e8c69', accent: '#c8ffe6', skin: '#5aa585', dark: '#103224', light: '#e8fff4', eye: '#05160e', glow: '#62ffc0' },
    { name: 'Basalt Frost', main: '#4a586c', accent: '#b8f4ff', skin: '#66778e', dark: '#131b27', light: '#eaf8ff', eye: '#06111a', glow: '#58dcff' },
    { name: 'Geode', main: '#694a8c', accent: '#ffc2ff', skin: '#8565a8', dark: '#22143a', light: '#f7ecff', eye: '#150820', glow: '#e57bff' },
  ],
  anims: {
    ...endings('granite', rig, st),
    idle: {
      loop: 90,
      keys: [
        { f: 0, p: st, e: 'inOut' },
        { f: 45, p: { ...st, hip: GH2, torso: 23, armN: R(GH2, 23, -48, 0.9), armF: R(GH2, 23, -25, 0.8, 'F') }, e: 'inOut' },
        { f: 90, p: st, e: 'inOut' },
      ],
    },
  },
  moves,
  ai: { aggression: 0.5, range: 15, zoner: false, upBx: 38, upBy: 26, sideBRecovery: false },
};
