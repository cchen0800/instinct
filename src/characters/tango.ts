// TANGO: a stubby orange robot that is mostly one big box with a dark screen for a face, after a picture Chris
// chose (2026-12-29). It is slow and sturdy. Its arms end in black hoses that stretch, so it reaches further
// than it looks, and its canister lifts it back to the stage.
// The moves, timings and numbers were made for this game and follow no other game's character. They are tuned
// by playing CPU games (tools/cpu-test.ts).
import type { Fighter } from '../sim/fighter.ts';
import type { Projectile } from '../sim/match.ts';
import { approach, clamp } from '../sim/math.ts';
import type { AnimDef, AnimId, CharacterDef, MoveDef, MoveScript, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { body, hb, reach, stancePose, standardGrabs, standardThrows } from './common.ts';

const rig: RigDef = { thigh: 1.25, shin: 1.25, torso: 4, neck: 0, headR: 3.6, upperArm: 3.4, forearm: 3.4, weapon: 0 };
const { hs } = body(rig);

type P2 = readonly [number, number];
type Arm = readonly [number, number];
/** A pose from the hip, the lean, and where each arm points: [angle, reach]. 0 is forward, 90 up, 180 back. */
function P(hip: P2, torso: number, n: Arm, f: Arm, more: Pose = {}): Pose {
  return { hip, torso, armN: reach(rig, hip, torso, n[0], n[1]), armF: reach(rig, hip, torso, f[0], f[1], 'F'), ...more };
}
const FEET: Pose = { legN: [0.3, 0], legF: [-0.3, 0] };
const WIDE: Pose = { legN: [1.3, 0], legF: [-1.2, 0] };
const DANGLE: Pose = { legN: { a: [12, 12] }, legF: { a: [-12, 14] } };
const TUCK: Pose = { legN: { a: [40, 70] }, legF: { a: [30, 70] } };

const H0: P2 = [0, hs];
const st: Pose = { ...P(H0, 0, [-76, 0.57], [-80, 0.57]), head: 0, ...FEET, rot: 0, sx: 1, sy: 1 };
const air: Pose = { ...P(H0, 0, [-34, 0.74], [-146, 0.74]), head: 0, ...DANGLE, rot: 0, sx: 1, sy: 1 };
const cr: Pose = { ...P([0, hs * 0.66], 3, [-60, 0.6], [-120, 0.6]), head: 0, ...WIDE, rot: 0, sx: 1, sy: 0.9 };
const HU: P2 = [0, hs * 1.08];

const stock = JSON.stringify(stancePose(rig));
/** Shared moves start and end in the usual boxer's stance. Here that is swapped for TANGO's own. */
function own<K extends string>(rec: Record<K, MoveDef>): Record<K, MoveDef> {
  const out = {} as Record<K, MoveDef>;
  for (const k of Object.keys(rec) as K[]) {
    const mv = rec[k];
    out[k] = { ...mv, anim: { ...mv.anim, keys: mv.anim.keys.map((q) => (JSON.stringify(q.p) === stock ? { ...q, p: st } : q)) } };
  }
  return out;
}

// ---------------------------------------------------------------- the hoses

/** How far the hoses stretch past the arm's own length, by move: [frame, units] points, straight lines between. */
const STRETCH: Record<string, readonly P2[]> = {
  jab1: [[1, 0], [4, 1.6], [8, 1.6], [14, 0]],
  jab2: [[2, 0], [5, 2.2], [10, 2.2], [19, 0]],
  ftilt: [[3, 0], [7, 2.6], [14, 2.6], [24, 0]],
  fair: [[6, 0], [10, 1.8], [16, 1.8], [28, 0]],
  uair: [[4, 0], [7, 3.4], [13, 3.4], [24, 0]],
  usmash: [[6, 0], [11, 3.6], [22, 3.6], [36, 0]],
  sspecial: [[13, 0], [19, 11.5], [24, 11.5], [36, 0]],
  grab: [[4, 0], [7, 1.6], [16, 1.2], [28, 0]],
  dashGrab: [[7, 0], [10, 1.6], [19, 1.2], [32, 0]],
};
/** How far the hoses are out on this frame of a move. The picture and the hits both use it. */
export function stretch(move: string, frame: number): number {
  const at = STRETCH[move];
  if (!at || frame <= at[0][0]) return 0;
  for (let i = 1; i < at.length; i++) {
    const [f1, v1] = at[i], [f0, v0] = at[i - 1];
    if (frame <= f1) return v0 + ((v1 - v0) * (frame - f0)) / (f1 - f0);
  }
  return 0;
}

// ---------------------------------------------------------------- neutral special: a radio wave

/** The wave each TANGO has out. The next one waits until it is gone. */
const out = new WeakMap<Fighter, Projectile>();
const waveOut = (f: Fighter): boolean => {
  const p = out.get(f);
  return !!p && !p.dead && p.owner === f;
};
const wave: ProjectileDef = {
  id: 'tangoWave',
  r: 2.4,
  life: 58,
  speed: 1.25,
  ang: 0,
  look: 'signal',
  color: '#ffd9a0',
  hit: { dmg: 7, ang: 50, bkb: 40, kbg: 52, hitlag: 0.9, sound: 1, fx: 'elec' },
};
const waveScript: MoveScript = (f, frame, m) => {
  if (frame !== 18 || waveOut(f)) return;
  m.spawnProjectile(f, wave);
  const p = m.projectiles[m.projectiles.length - 1];
  p.x = p.px = f.x + f.facing * 5.4;
  p.y = p.py = f.y + 7.6;
  out.set(f, p);
};

// ---------------------------------------------------------------- up special: the canister

/** Frames in which the canister burns. The picture shows its flame in them. */
export const BURN: readonly [number, number] = [11, 32];
const burnScript: MoveScript = (f, frame, m) => {
  if (frame === 1) f.fastFalling = false;
  if (frame < BURN[0]) {
    f.vx *= 0.84;
    f.vy = Math.max(f.vy * 0.5, -0.25);
    return;
  }
  if (frame > BURN[1]) return;
  f.grounded = false;
  // It gathers speed, holds it, and runs out.
  const k = (frame - BURN[0]) / (BURN[1] - BURN[0]);
  f.vy = approach(Math.max(f.vy, 1.2), k < 0.6 ? 2.75 : 1.3, 0.5);
  f.vx = approach(f.vx, clamp(f.input.x, -1, 1) * 1.45, 0.13);
  if (frame % 9 === 2) m.emit({ t: 'sfx', v: f.id, x: f.x, y: f.y, name: 'boost' });
};
function lift(ground: boolean): MoveDef {
  return {
    name: 'Canister',
    special: true,
    len: 46,
    helpless: true,
    helplessLand: 24,
    ledgeFrom: 16,
    drift: 0.5,
    edgeStop: false,
    script: burnScript,
    hit: [
      hb([11, 14], { x: -1, y: 1.4, r: 4.2, dmg: 9, ang: 78, bkb: 58, kbg: 62, fx: 'fire', sweet: true }),
      hb([15, 30], { bone: 'head', y: 0.8, r: 3.9, dmg: 5, ang: 78, bkb: 48, kbg: 54 }),
    ],
    anim: { keys: [
      { f: 0, p: ground ? st : air },
      { f: 8, p: { ...P([0, hs * 0.5], 4, [-60, 0.55], [-120, 0.55]), ...WIDE, sy: 0.84, face: 'closed' }, e: 'out' },
      { f: 11, p: { ...P(HU, 2, [-76, 0.98], [-104, 0.98]), legN: { a: [4, 4] }, legF: { a: [-4, 4] }, sy: 1.1, face: 'shout' }, e: 'out' },
      { f: 30, p: { sy: 1.05, face: 'shout' }, e: 'inOut' },
      { f: 36, p: { ...air, face: 'focus' }, e: 'inOut' },
      { f: 46, p: air },
    ] },
  };
}

// ---------------------------------------------------------------- the moves

/** Frames of the down special in which the limbs are in and the screen is dark. */
export const ASLEEP: readonly [number, number] = [5, 29];
const F1: P2 = [0.8, hs];

const moves: Record<string, MoveDef> = {
  jab1: {
    name: 'Poke',
    len: 20,
    chain: [{ into: 'jab2', from: 8, to: 20, on: 'attack' }],
    hit: [
      hb([4, 5], { bone: 'handN', x: 1.4, r: 2.4, dmg: 3, ang: 72, bkb: 26, kbg: 12 }),
      hb([4, 5], { bone: 'elbowN', x: 0.8, r: 2.4, dmg: 3, ang: 76, bkb: 24, kbg: 12 }),
    ],
    anim: { keys: [
      { f: 0, p: st },
      { f: 2, p: { ...P([-0.5, hs], -5, [-150, 0.6], [-88, 0.66]), face: 'focus' }, e: 'out' },
      { f: 4, p: { ...P(F1, 6, [2, 1.03], [-110, 0.66]), ...WIDE, face: 'focus' }, e: 'out' },
      { f: 10, p: { face: 'focus' } },
      { f: 20, p: st, e: 'inOut' },
    ] },
  },
  jab2: {
    name: 'Poke',
    len: 25,
    hit: [
      hb([5, 7], { bone: 'handF', x: 2, r: 2.7, dmg: 5.5, ang: 42, bkb: 50, kbg: 66, sweet: true }),
      hb([5, 7], { bone: 'elbowF', x: 1, r: 2.5, dmg: 5, ang: 42, bkb: 48, kbg: 64 }),
    ],
    anim: { keys: [
      { f: 0, p: { ...P(F1, 6, [2, 1.03], [-110, 0.66]), ...WIDE } },
      { f: 2, p: { ...P(H0, -5, [-60, 0.7], [-150, 0.6]), face: 'focus' }, e: 'out' },
      { f: 5, p: { ...P([1.1, hs], 9, [-110, 0.7], [3, 1.03]), ...WIDE, face: 'shout' }, e: 'out' },
      { f: 12, p: { face: 'shout' } },
      { f: 25, p: st, e: 'inOut' },
    ] },
  },
  ftilt: {
    name: 'Hose Swing',
    len: 27,
    hit: [
      hb([7, 9], { bone: 'handN', x: 2.2, r: 2.9, dmg: 11, ang: 38, bkb: 42, kbg: 82, sweet: true }),
      hb([7, 9], { bone: 'elbowN', x: 1.2, r: 2.7, dmg: 9, ang: 40, bkb: 40, kbg: 78 }),
    ],
    anim: { keys: [
      { f: 0, p: st },
      { f: 4, p: { ...P([-0.8, hs * 0.94], -10, [176, 0.9], [-70, 0.66]), ...WIDE, face: 'focus' }, e: 'out' },
      { f: 7, p: { ...P([1.2, hs * 0.94], 11, [4, 1.04], [-130, 0.7]), ...WIDE, face: 'shout' }, e: 'out' },
      { f: 15, p: { face: 'shout' } },
      { f: 27, p: st, e: 'inOut' },
    ] },
  },
  utilt: {
    name: 'Antenna',
    len: 26,
    hit: [
      hb([6, 10], { bone: 'head', y: 2.6, r: 3.7, dmg: 8, ang: 90, bkb: 40, kbg: 92, fx: 'elec', sweet: true }),
      // The corner of the box catches a foe who stands right in front.
      hb([6, 8], { x: 4.6, y: 8, r: 2.8, dmg: 6.5, ang: 86, bkb: 40, kbg: 88 }),
    ],
    anim: { keys: [
      { f: 0, p: st },
      { f: 3, p: { ...P([0, hs * 0.6], -4, [-60, 0.6], [-120, 0.6]), ...WIDE, sy: 0.86, face: 'closed' }, e: 'out' },
      { f: 6, p: { ...P(HU, 7, [-40, 0.8], [-140, 0.8]), ...FEET, sy: 1.1, face: 'shout' }, e: 'out' },
      { f: 13, p: { sy: 1.04, face: 'shout' }, e: 'inOut' },
      { f: 26, p: st, e: 'inOut' },
    ] },
  },
  dtilt: {
    name: 'Boot',
    len: 21,
    hit: [
      hb([5, 7], { bone: 'footN', x: 1.6, y: 1, r: 2.4, dmg: 7, ang: 74, bkb: 42, kbg: 50, sweet: true }),
      hb([5, 7], { x: 3, y: 1.8, r: 2.2, dmg: 6, ang: 78, bkb: 40, kbg: 48 }),
    ],
    anim: { keys: [
      { f: 0, p: cr },
      { f: 2, p: { ...P([-0.5, hs * 0.7], -4, [-80, 0.6], [-120, 0.6]), legN: [-0.8, 0.5], legF: [-0.6, 0], face: 'focus' }, e: 'out' },
      { f: 5, p: { ...P([0.4, hs * 0.74], -9, [-110, 0.7], [-140, 0.7]), legN: [2.7, 0.7], legF: [-0.8, 0], face: 'focus' }, e: 'out' },
      { f: 12, p: { face: 'focus' } },
      { f: 21, p: cr, e: 'inOut' },
    ] },
  },
  dashAttack: {
    name: 'Bump',
    len: 35,
    traction: 0.5,
    vel: [{ f: 5, vx: 1.95, set: true }],
    hit: [
      hb([7, 10], { x: 2.6, y: 6.4, r: 4.2, dmg: 11, ang: 46, bkb: 68, kbg: 60, sweet: true }),
      hb([11, 18], { x: 2.2, y: 6.2, r: 3.7, dmg: 7.5, ang: 60, bkb: 58, kbg: 46 }),
    ],
    anim: { keys: [
      { f: 0, p: { ...st, torso: 8 } },
      { f: 4, p: { ...P([-0.5, hs * 0.86], -9, [-150, 0.8], [-160, 0.8]), ...WIDE, face: 'focus' }, e: 'out' },
      { f: 7, p: { ...P([1, hs * 0.92], 22, [-160, 0.95], [-168, 0.95]), legN: [0.8, 0], legF: [-1.5, 0.4], face: 'shout' }, e: 'out' },
      { f: 20, p: { face: 'shout' } },
      { f: 35, p: st, e: 'inOut' },
    ] },
  },
  fsmash: {
    name: 'Face Plant',
    len: 49,
    charge: { f: 8 },
    hit: [
      hb([16, 18], { bone: 'head', x: 0.6, r: 4.0, dmg: 18, ang: 38, bkb: 32, kbg: 98, sweet: true }),
      hb([15, 18], { bone: 'neck', y: 1.2, r: 3.7, dmg: 15, ang: 42, bkb: 32, kbg: 94 }),
      // The floor shakes in front of it.
      hb([17, 20], { x: 13.6, y: 1, r: 2.2, dmg: 7, ang: 78, bkb: 50, kbg: 40, onlyGround: true }),
    ],
    sfx: [[16, 'stomp']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 8, p: { ...P([-0.7, hs * 0.96], -19, [120, 0.8], [130, 0.8]), legN: [0.9, 0.3], legF: [-0.8, 0], face: 'closed' }, e: 'out' },
      { f: 12, p: { ...P([-0.6, hs * 0.98], -22, [124, 0.84], [134, 0.84]), legN: [1, 0.5], face: 'closed' }, e: 'inOut' },
      { f: 16, p: { ...P([1.5, hs * 1.42], 82, [150, 0.9], [160, 0.9]), legN: [0.4, 0], legF: [-0.7, 0.4], face: 'shout' }, e: 'in' },
      { f: 31, p: { face: 'closed' } },
      { f: 49, p: st, e: 'inOut' },
    ] },
  },
  usmash: {
    name: 'Jump Start',
    len: 43,
    charge: { f: 6 },
    hit: [
      hb([11, 16], { y: 16.2, r: 4.4, dmg: 15.5, ang: 88, bkb: 34, kbg: 94, fx: 'elec', sweet: true }),
      hb([11, 13], { bone: 'head', y: 1.4, r: 4.2, dmg: 12, ang: 86, bkb: 34, kbg: 90, fx: 'elec' }),
      hb([9, 12], { x: 5, y: 7, r: 3, dmg: 10, ang: 88, bkb: 42, kbg: 86 }),
    ],
    sfx: [[11, 'elec']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 6, p: { ...P([0, hs * 0.55], 0, [-30, 0.8], [-150, 0.8]), ...WIDE, sy: 0.84, face: 'closed' }, e: 'out' },
      { f: 8, p: { sy: 0.83, face: 'closed' }, e: 'inOut' },
      { f: 11, p: { ...P(HU, 0, [82, 1.04], [98, 1.04]), ...FEET, sy: 1.08, face: 'shout' }, e: 'out' },
      { f: 23, p: { sy: 1.03, face: 'shout' }, e: 'inOut' },
      { f: 43, p: st, e: 'inOut' },
    ] },
  },
  dsmash: {
    name: 'Stomp',
    len: 41,
    charge: { f: 5 },
    hit: [
      ...[1, -1].map((s) => hb([12, 14], { x: s * 4.6, y: 1.8, r: 3.3, dmg: 14, ang: 32, bkb: 36, kbg: 88, dir: 'rel' as const, sweet: true })),
      ...[1, -1].map((s) => hb([15, 18], { x: s * 7.6, y: 1.2, r: 2.4, dmg: 9, ang: 40, bkb: 36, kbg: 74, dir: 'rel' as const })),
    ],
    sfx: [[12, 'quake']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 5, p: { ...P([0, hs * 0.66], 0, [-60, 0.7], [-120, 0.7]), ...WIDE, sy: 0.88, face: 'closed' }, e: 'out' },
      { f: 9, p: { ...P([0, hs * 1.9], 0, [30, 0.85], [150, 0.85]), legN: [1, 2.4], legF: [-1, 2.4], sy: 1.06, face: 'closed' }, e: 'out' },
      { f: 12, p: { ...P([0, hs * 0.6], 0, [-24, 0.95], [-156, 0.95]), legN: [1.6, 0], legF: [-1.6, 0], sy: 0.86, face: 'shout' }, e: 'in' },
      { f: 22, p: { sy: 0.92, face: 'shout' }, e: 'inOut' },
      { f: 41, p: st, e: 'inOut' },
    ] },
  },

  // ---------------------------------------------------------------- air
  // The box turns over once on screen (tango-body.ts). Its hit area stays upright, as the box is about as wide as it is tall.
  nair: {
    name: 'Tumble Dry',
    air: true,
    len: 38,
    landLag: 8,
    autoCancel: [3, 30],
    hit: [
      hb([6, 10], { y: 6.6, r: 6, dmg: 10, ang: 46, bkb: 36, kbg: 76, dir: 'rel', sweet: true }),
      hb([11, 25], { y: 6.6, r: 5.4, dmg: 6, ang: 50, bkb: 28, kbg: 68, dir: 'rel' }),
    ],
    sfx: [[5, 'whirl']],
    anim: { keys: [
      { f: 0, p: air },
      { f: 4, p: { ...P(H0, 0, [-60, 0.5], [-120, 0.5]), ...TUCK, face: 'closed' }, e: 'out' },
      { f: 26, p: { face: 'closed' } },
      { f: 38, p: air, e: 'inOut' },
    ] },
  },
  fair: {
    name: 'Swat',
    air: true,
    len: 36,
    landLag: 10,
    autoCancel: [2, 29],
    hit: [
      hb([10, 13], { bone: 'handN', x: 1.4, r: 3.0, dmg: 13, ang: 40, bkb: 36, kbg: 88, sweet: true }),
      hb([10, 13], { bone: 'elbowN', x: 0.8, r: 2.7, dmg: 10.5, ang: 44, bkb: 34, kbg: 82 }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 7, p: { ...P(H0, -14, [118, 1], [-120, 0.7]), ...DANGLE, face: 'focus' }, e: 'out' },
      { f: 10, p: { ...P(H0, 12, [14, 1.04], [-140, 0.8]), face: 'shout' }, e: 'in' },
      { f: 13, p: { ...P(H0, 17, [-22, 1.04], [-150, 0.8]), face: 'shout' }, e: 'out' },
      { f: 21, p: { face: 'shout' } },
      { f: 36, p: air, e: 'inOut' },
    ] },
  },
  bair: {
    name: 'Back Into It',
    air: true,
    len: 32,
    landLag: 9,
    autoCancel: [3, 24],
    hit: [
      hb([7, 10], { x: -5.4, y: 7, r: 3.5, dmg: 14, ang: 40, bkb: 34, kbg: 90, dir: 'back', sweet: true }),
      hb([11, 15], { x: -5, y: 7, r: 2.9, dmg: 9, ang: 44, bkb: 30, kbg: 80, dir: 'back' }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 4, p: { ...P([0.8, hs], 13, [-30, 0.7], [-60, 0.7]), ...DANGLE, face: 'focus' }, e: 'out' },
      { f: 7, p: { ...P([-1.2, hs], -19, [16, 0.95], [6, 0.95]), legN: { a: [40, 10] }, legF: { a: [30, 10] }, face: 'shout' }, e: 'out' },
      { f: 17, p: { face: 'shout' } },
      { f: 32, p: air, e: 'inOut' },
    ] },
  },
  uair: {
    name: 'Snap',
    air: true,
    len: 32,
    landLag: 8,
    autoCancel: [2, 24],
    hit: [
      hb([7, 10], { y: 15.6, r: 4.1, dmg: 10, ang: 84, bkb: 30, kbg: 96, sweet: true }),
      hb([7, 10], { bone: 'head', y: 2, r: 3.8, dmg: 8, ang: 82, bkb: 28, kbg: 90 }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 4, p: { ...P([0, hs * 0.9], 0, [0, 0.8], [180, 0.8]), ...TUCK, sy: 0.92, face: 'closed' }, e: 'out' },
      { f: 7, p: { ...P(HU, 0, [84, 1.04], [96, 1.04]), ...DANGLE, sy: 1.08, face: 'shout' }, e: 'out' },
      { f: 15, p: { sy: 1.02, face: 'shout' } },
      { f: 32, p: air, e: 'inOut' },
    ] },
  },
  dair: {
    name: 'Both Boots',
    air: true,
    len: 41,
    landLag: 14,
    autoCancel: [2, 34],
    vel: [{ f: 4, vy: 0.6, set: true }],
    hit: [
      hb([13, 15], { y: -0.8, r: 3.6, dmg: 13, ang: 270, bkb: 22, kbg: 82, onlyAir: true, sweet: true }),
      hb([13, 15], { y: -0.8, r: 3.6, dmg: 12, ang: 64, bkb: 44, kbg: 70, onlyGround: true }),
      hb([16, 23], { y: 0, r: 3.1, dmg: 8, ang: 62, bkb: 36, kbg: 62 }),
    ],
    sfx: [[13, 'stomp']],
    anim: { keys: [
      { f: 0, p: air },
      { f: 10, p: { ...P([0, hs * 1.2], 0, [40, 0.8], [140, 0.8]), legN: [0.6, 2], legF: [-0.6, 2], sy: 0.9, face: 'closed' }, e: 'out' },
      { f: 13, p: { ...P([0, hs * 1.1], 0, [70, 0.95], [110, 0.95]), legN: [0.5, -0.6], legF: [-0.5, -0.6], sy: 1.1, face: 'shout' }, e: 'in' },
      { f: 25, p: { sy: 1.03, face: 'shout' } },
      { f: 41, p: air, e: 'inOut' },
    ] },
  },

  // ---------------------------------------------------------------- specials
  nspecial: {
    name: 'Broadcast',
    special: true,
    len: 43,
    drift: 0.6,
    hit: [],
    script: waveScript,
    ready: (f) => !waveOut(f),
    sfx: [[18, 'zap']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 11, p: { ...P([-0.4, hs * 0.9], -8, [-70, 0.7], [-100, 0.7]), ...WIDE, sy: 0.95, face: 'closed' }, e: 'out' },
      { f: 18, p: { ...P([0.5, hs], 5, [-50, 0.85], [-130, 0.85]), sy: 1.04, face: 'shout' }, e: 'out' },
      { f: 27, p: { sy: 1, face: 'shout' } },
      { f: 43, p: st, e: 'inOut' },
    ] },
  },
  sspecial: {
    name: 'Long Reach',
    special: true,
    len: 50,
    drift: 0.3,
    gravity: 0.6,
    landLag: 16,
    // One circle on the fist for every frame it travels, and a weaker one half way down the hose.
    hit: [
      ...[15, 16, 17, 18, 19, 20, 21, 22, 23].map((i) => hb([i, i], { bone: 'handN', x: stretch('sspecial', i), r: 2.6, dmg: i > 17 ? 12 : 9.5, ang: 38, bkb: 48, kbg: i > 17 ? 78 : 66, sweet: i > 17 })),
      hb([17, 22], { bone: 'handN', x: 3.4, r: 2, dmg: 7, ang: 60, bkb: 46, kbg: 50 }),
    ],
    sfx: [[14, 'swingHeavy']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 9, p: { ...P([-0.9, hs * 0.9], -11, [-172, 0.72], [-50, 0.7]), ...WIDE, face: 'closed' }, e: 'out' },
      { f: 13, p: { ...P([-0.9, hs * 0.9], -12, [-172, 0.7], [-50, 0.7]), face: 'closed' } },
      { f: 16, p: { ...P([1, hs * 0.94], 8, [3, 1.03], [-140, 0.8]), ...WIDE, face: 'shout' }, e: 'out' },
      { f: 26, p: { face: 'shout' } },
      { f: 36, p: { ...P([0.2, hs], 2, [-20, 0.8], [-100, 0.7]), face: 'focus' }, e: 'inOut' },
      { f: 50, p: st, e: 'inOut' },
    ] },
  },
  uspecial: lift(true),
  uspecialAir: lift(false),
  dspecial: {
    name: 'Reboot',
    special: true,
    len: 58,
    drift: 0.3,
    armor: { f: [6, 29], max: 15 },
    hit: [
      hb([30, 33], { y: 6.4, r: 8.2, dmg: 12, ang: 48, bkb: 60, kbg: 62, dir: 'rel', fx: 'elec', sweet: true }),
    ],
    sfx: [[5, 'clang'], [30, 'elec']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 5, p: { ...P([0, hs * 0.3], 0, [-60, 0.4], [-120, 0.4]), ...FEET, sy: 0.95, face: 'closed' }, e: 'out' },
      { f: 26, p: { sy: 0.96, face: 'closed' } },
      { f: 30, p: { ...P(HU, 0, [-20, 0.95], [-160, 0.95]), ...WIDE, sy: 1.08, face: 'shout' }, e: 'out' },
      { f: 38, p: { sy: 1.01, face: 'shout' } },
      { f: 58, p: st, e: 'inOut' },
    ] },
  },

  // ---------------------------------------------------------------- grabs, throws, ledge, getup
  ...own(standardGrabs(rig, { grab: [7, 36], dash: [10, 43], reach: 1, pummelDmg: 1.4 })),
  pummel: {
    name: 'Nudge',
    len: 18,
    pummel: { f: 4, dmg: 1.4 },
    hit: [],
    anim: { keys: [
      { f: 0, p: { ...P(H0, 0, [0, 0.9], [4, 0.88]), ...FEET } },
      { f: 4, p: { torso: 13, face: 'shout' }, e: 'out' },
      { f: 18, p: { torso: 0 }, e: 'inOut' },
    ] },
  },
  ...own(standardThrows(rig, {
    f: { f: 15, faf: 34, dmg: 8, ang: 40, bkb: 64, kbg: 58 },
    b: { f: 18, faf: 38, dmg: 11, ang: 42, bkb: 62, kbg: 68 },
    u: { f: 18, faf: 40, dmg: 8, ang: 90, bkb: 66, kbg: 60 },
    d: { f: 20, faf: 40, dmg: 6, ang: 72, bkb: 58, kbg: 44 },
  })),
  ledgeAttack: {
    name: 'Ledge Attack',
    len: 57,
    hit: [hb([26, 29], { x: 3.4, y: 6, r: 4, dmg: 9, ang: 45, bkb: 90, kbg: 20 })],
    anim: { keys: [
      { f: 0, p: { hip: [-1.4, 2.4], torso: 4, armN: [3, 9], armF: [2.4, 9], ...DANGLE } },
      { f: 15, p: { ...P([-1.2, hs * 0.8], 0, [-60, 0.7], [-100, 0.7]), ...FEET }, e: 'out' },
      { f: 22, p: { ...P([-1.2, hs * 0.86], -12, [-140, 0.8], [-150, 0.8]), face: 'closed' }, e: 'inOut' },
      { f: 26, p: { ...P([1.1, hs * 0.92], 20, [-150, 0.9], [-160, 0.9]), ...WIDE, face: 'shout' }, e: 'out' },
      { f: 35, p: { face: 'shout' } },
      { f: 57, p: st, e: 'inOut' },
    ] },
  },
  getupAttack: {
    name: 'Getup Attack',
    len: 47,
    intan: [[1, 24]],
    hit: [1, -1].map((s) => hb([19, 23], { x: s * 5.4, y: 3, r: 3.3, dmg: 7, ang: 48, dir: 'rel' as const, bkb: 80, kbg: 48 })),
    anim: { keys: [
      { f: 0, p: { hip: [0, 1.9], torso: 0, head: 0, rot: -90, armN: { a: [60, 20] }, armF: { a: [40, 30] }, ...DANGLE } },
      { f: 13, p: { ...P([0, hs * 0.7], 0, [-60, 0.6], [-120, 0.6]), rot: 0, ...FEET, sy: 0.9, face: 'focus' }, e: 'out' },
      { f: 19, p: { ...P([0, hs * 0.9], 0, [-16, 1.03], [-164, 1.03]), ...WIDE, sy: 1, face: 'shout' }, e: 'out' },
      { f: 27, p: { face: 'focus' } },
      { f: 47, p: st, e: 'inOut' },
    ] },
  },
};

// ---------------------------------------------------------------- moving about

const loop = (len: number, ...poses: Pose[]): AnimDef => ({ loop: len, keys: [...poses, poses[0]].map((p, i) => ({ f: (i * len) / poses.length, p, e: 'inOut' as const })) });
const runLean = P([0.3, hs], 11, [-130, 0.8], [-140, 0.8]);
// The body's own stride (figure.ts) drives a walk and a run on screen. These set where the hits land on it.
const anims: Partial<Record<AnimId, AnimDef>> = {
  idle: loop(110, st, { ...st, ...P([0, hs + 0.04], 0, [-74, 0.57], [-82, 0.57]), sy: 1.008 }),
  entrance: { keys: [{ f: 0, p: st }] },
  walk: loop(30, { ...st, legN: [0.9, 0], legF: [-0.9, 0] }, { ...st, legN: [-0.9, 0], legF: [0.9, 0] }),
  dash: { keys: [
    { f: 0, p: { ...P([-0.3, hs * 0.86], 5, [-110, 0.7], [-120, 0.7]), ...WIDE, face: 'focus' } },
    { f: 3, p: { ...P([0.7, hs * 0.9], 17, [-140, 0.85], [-150, 0.85]), legN: [1.3, 0.3], legF: [-1.3, 0.3], face: 'focus' }, e: 'out' },
    { f: 15, p: { ...runLean, legN: [1.2, 0.2], legF: [-1.2, 0.4], face: 'focus' }, e: 'inOut' },
  ] },
  run: loop(20, { ...runLean, legN: [1.3, 0.2], legF: [-1.3, 0.5] }, { ...runLean, legN: [-1.3, 0.5], legF: [1.3, 0.2] }),
  runBrake: { keys: [
    { f: 0, p: { ...P([-0.6, hs * 0.9], -13, [-20, 0.8], [-34, 0.8]), ...WIDE, face: 'focus' } },
    { f: 8, p: { face: 'focus' } },
    { f: 15, p: st, e: 'inOut' },
  ] },
  turn: { keys: [{ f: 0, p: st }] },
  teeter: loop(34, { ...st, ...P([0.3, hs], 9, [10, 0.9], [170, 0.9]) }, { ...st, ...P([0, hs], -4, [30, 0.9], [150, 0.9]) }),
  crouch: loop(80, cr, { ...cr, sy: 0.89 }),
  jumpSquat: { keys: [{ f: 0, p: { ...st, sy: 0.94 } }, { f: 1, p: { ...P([0, hs * 0.56], 3, [-110, 0.7], [-130, 0.7]), ...WIDE, sy: 0.84, face: 'focus' }, e: 'out' }] },
  jump: { keys: [
    { f: 0, p: { ...P(HU, 2, [-80, 0.9], [-100, 0.9]), legN: { a: [4, 4] }, legF: { a: [-6, 6] }, sy: 1.09 } },
    { f: 5, p: { sy: 1.07 } },
    { f: 15, p: { ...air, sy: 1 }, e: 'out' },
  ] },
  doubleJump: { keys: [
    { f: 0, p: { ...P([0, hs * 0.9], 0, [10, 0.8], [170, 0.8]), ...TUCK, rot: 0, sy: 0.9 } },
    { f: 4, p: { ...P(HU, 0, [-80, 0.9], [-100, 0.9]), ...DANGLE, sy: 1.09 }, e: 'out' },
    { f: 24, p: air, e: 'inOut' },
  ] },
  fall: loop(64, { ...P(H0, 0, [2, 0.8], [178, 0.8]), ...DANGLE }, { ...P(H0, 0, [12, 0.8], [168, 0.8]), ...DANGLE }),
  land: { keys: [
    { f: 0, p: { ...P([0, hs * 0.6], 2, [-30, 0.8], [-150, 0.8]), ...WIDE, sy: 0.85 } },
    { f: 3, p: { sy: 0.87 } },
    { f: 11, p: st, e: 'outBack' },
  ] },
  shield: { keys: [
    { f: 0, p: st },
    { f: 2, p: { ...P([0, hs * 0.6], 0, [-20, 0.62], [-6, 0.62]), ...WIDE, sy: 0.92, face: 'closed' }, e: 'out' },
    { f: 40, p: st, e: 'inOut' },
  ] },
};

export const TANGO: CharacterDef = {
  id: 'tango',
  name: 'TANGO',
  tagline: 'Slow and sturdy. Reaches far with its hoses.',
  rig,
  attrs: {
    weight: 112,
    walk: 1.05,
    walkAccel: 0.12,
    dashInit: 1.95,
    dashFrames: 13,
    run: 1.7,
    runAccel: 0.12,
    traction: 0.12,
    airSpeed: 1.12,
    airAccel: 0.08,
    airFriction: 0.012,
    gravity: 0.09,
    fall: 1.6,
    fastFall: 2.56,
    fullHop: 33,
    shortHop: 16,
    dJump: 35,
    jumps: 1,
    height: 13.4,
    width: 4.2,
    landLag: 3,
    shieldR: 10.8,
    rollDist: 23,
  },
  look: { head: 'block', chest: 3.3, waist: 3.3, limb: 1.5, hand: 1.2, foot: 1.5, parts: [], eyes: 'normal' },
  // accent: boots and the band on the canister. skin: the canister. eye: the lights behind the screen. glow: the heart.
  palettes: [
    { name: 'Orange', main: '#e07a28', accent: '#cc4020', skin: '#e6e0d4', dark: '#141212', light: '#ffd9a0', eye: '#ffe6c4', glow: '#ff3b2e' },
    { name: 'Slate', main: '#5f7f96', accent: '#e58a2e', skin: '#dfe3e6', dark: '#111417', light: '#bfe6ff', eye: '#d4f1ff', glow: '#5fd0ff' },
    { name: 'Mint', main: '#7fb79a', accent: '#e0674a', skin: '#efeadf', dark: '#121614', light: '#d0ffe4', eye: '#e2fff0', glow: '#ff5a48' },
    { name: 'Bone', main: '#d8d0c0', accent: '#d9502c', skin: '#3a3d42', dark: '#161413', light: '#fff1d6', eye: '#fff3df', glow: '#ff4a30' },
    { name: 'Cherry', main: '#b8352f', accent: '#2c2f36', skin: '#eae4da', dark: '#130f0f', light: '#ffc6b0', eye: '#ffe0d2', glow: '#ffd23a' },
    { name: 'Graphite', main: '#43474e', accent: '#e5b02e', skin: '#d8d4ca', dark: '#0d0e10', light: '#ffe9a8', eye: '#fff0b8', glow: '#ffc02e' },
  ],
  anims,
  moves,
  ai: { aggression: 0.55, range: 12, zoner: false, upBx: 22, upBy: 46, sideBRecovery: false },
};
