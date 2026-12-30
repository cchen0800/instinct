// OPAL: a small figure in a round hood and a bell gown, after a picture Chris chose (2026-12-29). It is the
// lightest fighter and one of the quickest. Its sleeves swing like bells, its head is heavy, and it flies far
// when hit.
// The moves, timings and numbers were made for this game and follow no other game's character. They are tuned
// by playing CPU games (tools/cpu-test.ts).
import type { Fighter } from '../sim/fighter.ts';
import type { Projectile } from '../sim/match.ts';
import { approach, clamp } from '../sim/math.ts';
import type { AnimDef, AnimId, CharacterDef, MoveDef, MoveScript, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { body, hb, reach, stancePose, standardGrabs, standardThrows } from './common.ts';

const rig: RigDef = { thigh: 1.15, shin: 1.15, torso: 5, neck: 0.1, headR: 3.1, upperArm: 2.45, forearm: 2.45, weapon: 0 };
const { hs } = body(rig);

type P2 = readonly [number, number];
type Arm = readonly [number, number];
/** A pose from the hip, the lean, and where each sleeve points: [angle, reach]. 0 is forward, 90 up, 180 back. */
function P(hip: P2, torso: number, n: Arm, f: Arm, more: Pose = {}): Pose {
  return { hip, torso, armN: reach(rig, hip, torso, n[0], n[1]), armF: reach(rig, hip, torso, f[0], f[1], 'F'), ...more };
}
const FEET: Pose = { legN: [0.35, 0], legF: [-0.35, 0] };
const WIDE: Pose = { legN: [1.25, 0], legF: [-1.15, 0] };
const DANGLE: Pose = { legN: { a: [16, 22] }, legF: { a: [-14, 20] } };
const TUCK: Pose = { legN: { a: [70, 90] }, legF: { a: [55, 90] } };

const H0: P2 = [0, hs];
const st: Pose = { ...P(H0, 2, [-91, 0.99], [-93, 0.99]), head: -8, ...FEET, rot: 0, sx: 1, sy: 1 };
const air: Pose = { ...P(H0, 2, [-28, 0.9], [-150, 0.9]), head: -2, ...DANGLE, rot: 0, sx: 1, sy: 1 };
const LOW: P2 = [0, hs * 0.62];
const cr: Pose = { ...P(LOW, 6, [-62, 0.7], [-118, 0.7]), head: -9, ...FEET, rot: 0, sx: 1, sy: 0.84 };
const HU: P2 = [0, hs * 1.05];

const stock = JSON.stringify(stancePose(rig));
/** Shared moves start and end in the usual boxer's stance. Here that is swapped for OPAL's own. */
function own<K extends string>(rec: Record<K, MoveDef>): Record<K, MoveDef> {
  const out = {} as Record<K, MoveDef>;
  for (const k of Object.keys(rec) as K[]) {
    const mv = rec[k];
    out[k] = { ...mv, anim: { ...mv.anim, keys: mv.anim.keys.map((q) => (JSON.stringify(q.p) === stock ? { ...q, p: st } : q)) } };
  }
  return out;
}

// ---------------------------------------------------------------- neutral special: the pearl

/** The pearl each OPAL has out. The next one waits until it is gone. */
const out = new WeakMap<Fighter, Projectile>();
const pearlOut = (f: Fighter): boolean => {
  const p = out.get(f);
  return !!p && !p.dead && p.owner === f;
};
const pearl: ProjectileDef = {
  id: 'opalPearl',
  r: 1.7,
  life: 110,
  speed: 1.7,
  ang: 0,
  look: 'pearl',
  color: '#fff3e2',
  hit: { dmg: 6, ang: 66, bkb: 44, kbg: 42, hitlag: 0.8, sound: 1 },
  // It slows to a drift and bobs, so it stays in the way.
  tick: (p) => {
    p.vx *= p.age < 40 ? 0.965 : 0.995;
    p.vy = Math.cos(p.age * 0.11) * 0.09;
  },
};
const pearlScript: MoveScript = (f, frame, m) => {
  if (frame !== 13 || pearlOut(f)) return;
  m.spawnProjectile(f, pearl);
  const p = m.projectiles[m.projectiles.length - 1];
  p.y = p.py = f.y + 5.4;
  out.set(f, p);
};

// ---------------------------------------------------------------- up special: out of the box

const POP: [number, number] = [8, 26];
const popScript: MoveScript = (f, frame) => {
  if (frame === 1) f.fastFalling = false;
  if (frame < POP[0]) {
    f.vx *= 0.82;
    f.vy = Math.max(f.vy * 0.5, -0.25);
    return;
  }
  if (frame > POP[1]) return;
  f.grounded = false;
  // All the speed comes at once and runs out toward the top.
  const k = (frame - POP[0]) / (POP[1] - POP[0]);
  f.vy = 3.7 * (1 - k) ** 0.8 + 0.25;
  f.vx = approach(f.vx, clamp(f.input.x, -1, 1) * 1.5, 0.16);
};
const ball: Pose = { ...P([0, 3.4], 8, [-50, 0.45], [-70, 0.45]), head: 10, ...TUCK, face: 'closed' };
function pop(ground: boolean): MoveDef {
  return {
    name: 'Jack-in-the-Box',
    special: true,
    len: 42,
    helpless: true,
    helplessLand: 22,
    ledgeFrom: 14,
    drift: 0.5,
    edgeStop: false,
    script: popScript,
    hit: [
      hb([8, 11], { bone: 'head', y: 0.6, r: 4.0, dmg: 9, ang: 84, bkb: 60, kbg: 66, sweet: true }),
      hb([12, 24], { bone: 'head', y: 0.6, r: 3.5, dmg: 5, ang: 78, bkb: 48, kbg: 56 }),
    ],
    sfx: [[8, 'boost']],
    anim: { keys: [
      { f: 0, p: ground ? st : air },
      { f: 5, p: { ...P([0, hs * 0.45], 0, [-60, 0.5], [-120, 0.5]), head: 0, ...FEET, sy: 0.72, face: 'closed' }, e: 'out' },
      { f: 8, p: { ...P(HU, 0, [-84, 1.04], [-96, 1.04]), head: 0, legN: { a: [4, 4] }, legF: { a: [-4, 4] }, sy: 1.22, face: 'shout' }, e: 'out' },
      { f: 18, p: { sy: 1.12, face: 'shout' }, e: 'inOut' },
      { f: 27, p: { ...air, face: 'focus' }, e: 'inOut' },
      { f: 42, p: air },
    ] },
  };
}

// ---------------------------------------------------------------- the moves

const F1: P2 = [0.9, hs];
const B1: P2 = [-0.9, hs * 0.94];
const spin = (from: number, to: number, rounds: number): { f: number; p: Pose }[] => {
  const keys: { f: number; p: Pose }[] = [];
  const n = rounds * 4;
  for (let i = 0; i <= n; i++) keys.push({ f: Math.round(from + ((to - from) * i) / n), p: { rot: i * 90 } });
  return keys;
};

const moves: Record<string, MoveDef> = {
  jab1: {
    name: 'Pat',
    len: 18,
    chain: [{ into: 'jab2', from: 6, to: 18, on: 'attack' }],
    hit: [
      hb([3, 4], { bone: 'handN', x: 0.7, r: 2.4, dmg: 2.2, ang: 72, bkb: 24, kbg: 10 }),
      hb([3, 4], { bone: 'elbowN', r: 1.9, dmg: 2.2, ang: 76, bkb: 24, kbg: 10 }),
    ],
    anim: { keys: [
      { f: 0, p: st },
      { f: 1, p: { ...P(B1, -4, [150, 0.7], [-100, 0.8]), head: 2, face: 'focus' }, e: 'out' },
      { f: 3, p: { ...P(F1, 8, [2, 1.04], [-130, 0.8]), head: -6, ...WIDE, face: 'focus' }, e: 'out' },
      { f: 9, p: { face: 'focus' } },
      { f: 18, p: st, e: 'inOut' },
    ] },
  },
  jab2: {
    name: 'Pat',
    len: 25,
    hit: [
      hb([4, 6], { bone: 'handF', x: 0.7, r: 2.6, dmg: 4, ang: 44, bkb: 48, kbg: 62, sweet: true }),
      hb([4, 6], { bone: 'elbowF', r: 2.0, dmg: 3.5, ang: 44, bkb: 46, kbg: 60 }),
    ],
    anim: { keys: [
      { f: 0, p: { ...P(F1, 8, [2, 1.04], [-130, 0.8]), head: -6, ...WIDE } },
      { f: 2, p: { ...P(H0, -2, [-60, 0.8], [160, 0.8]), head: 0, face: 'focus' }, e: 'out' },
      { f: 4, p: { ...P([1.3, hs], 13, [-140, 0.85], [6, 1.04]), head: -8, ...WIDE, face: 'shout' }, e: 'out' },
      { f: 11, p: { face: 'shout' } },
      { f: 25, p: st, e: 'inOut' },
    ] },
  },
  ftilt: {
    name: 'Bell Swing',
    len: 27,
    hit: [
      hb([6, 8], { bone: 'handN', x: 1.1, r: 2.9, dmg: 8, ang: 38, bkb: 42, kbg: 80, sweet: true }),
      hb([6, 8], { bone: 'elbowN', r: 2.3, dmg: 6.5, ang: 42, bkb: 40, kbg: 76 }),
    ],
    trail: { bone: 'handN', f: [5, 9], width: 2.4 },
    anim: { keys: [
      { f: 0, p: st },
      { f: 3, p: { ...P([-1.1, hs * 0.9], -12, [190, 0.95], [-60, 0.8]), head: 2, ...WIDE, face: 'focus' }, e: 'out' },
      { f: 6, p: { ...P([1.5, hs * 0.9], 14, [4, 1.05], [-160, 0.95]), head: -10, ...WIDE, face: 'shout' }, e: 'out' },
      { f: 13, p: { face: 'shout' } },
      { f: 27, p: st, e: 'inOut' },
    ] },
  },
  utilt: {
    name: 'Nod Up',
    len: 26,
    hit: [
      hb([5, 9], { bone: 'head', y: 0.8, r: 3.6, dmg: 6, ang: 88, bkb: 34, kbg: 104, sweet: true }),
      // The rising sleeves catch a foe who stands right in front or behind.
      hb([5, 7], { x: 3.6, y: 7, r: 2.8, dmg: 5, ang: 88, bkb: 34, kbg: 100 }),
    ],
    anim: { keys: [
      { f: 0, p: st },
      { f: 3, p: { ...P([0, hs * 0.6], 8, [-70, 0.7], [-110, 0.7]), head: 8, ...FEET, sy: 0.8, face: 'closed' }, e: 'out' },
      { f: 5, p: { ...P(HU, -3, [-30, 1.02], [-150, 1.02]), head: -6, sy: 1.16, face: 'shout' }, e: 'out' },
      { f: 12, p: { sy: 1.06, face: 'shout' }, e: 'inOut' },
      { f: 26, p: st, e: 'inOut' },
    ] },
  },
  dtilt: {
    name: 'Dust Off',
    len: 21,
    hit: [
      hb([5, 7], { bone: 'handN', x: 0.9, r: 2.3, dmg: 5.5, ang: 76, bkb: 38, kbg: 48, sweet: true }),
      hb([5, 7], { x: 3.4, y: 1.7, r: 2.0, dmg: 4.5, ang: 80, bkb: 36, kbg: 46 }),
    ],
    anim: { keys: [
      { f: 0, p: cr },
      { f: 3, p: { ...P([-0.6, hs * 0.6], 2, [205, 0.9], [-120, 0.7]), head: 0, face: 'focus' }, e: 'out' },
      { f: 5, p: { ...P([1.0, hs * 0.55], 20, [-30, 1.05], [-150, 0.8]), head: -14, ...WIDE, face: 'focus' }, e: 'out' },
      { f: 11, p: { face: 'focus' } },
      { f: 21, p: cr, e: 'inOut' },
    ] },
  },
  dashAttack: {
    name: 'Trip',
    len: 37,
    traction: 0.45,
    vel: [{ f: 4, vx: 2.1, set: true }],
    hit: [
      hb([6, 9], { bone: 'head', x: 0.6, r: 3.6, dmg: 9, ang: 52, bkb: 66, kbg: 56, sweet: true }),
      hb([10, 18], { bone: 'head', x: 0.4, r: 3.2, dmg: 6, ang: 66, bkb: 56, kbg: 44 }),
    ],
    anim: { keys: [
      { f: 0, p: { ...st, torso: 14 } },
      { f: 3, p: { ...P([-0.6, hs * 0.8], -10, [170, 0.9], [190, 0.9]), head: -4, ...WIDE, face: 'focus' }, e: 'out' },
      { f: 6, p: { ...P([1.2, hs * 0.72], 58, [178, 1], [188, 1]), head: 14, legN: [0.6, 0], legF: [-1.8, 0.6], face: 'shout' }, e: 'out' },
      { f: 19, p: { face: 'shout' } },
      { f: 37, p: st, e: 'inOut' },
    ] },
  },
  fsmash: {
    name: 'Headlong',
    len: 46,
    charge: { f: 6 },
    hit: [
      hb([14, 16], { bone: 'head', x: 0.9, r: 3.8, dmg: 14.5, ang: 40, bkb: 30, kbg: 104, sweet: true }),
      hb([14, 16], { bone: 'neck', r: 2.6, dmg: 12, ang: 42, bkb: 30, kbg: 98 }),
    ],
    sfx: [[13, 'whirl']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 6, p: { ...P([-1.5, hs * 0.86], -30, [-20, 0.9], [-50, 0.9]), head: -22, ...WIDE, face: 'closed' }, e: 'out' },
      { f: 11, p: { ...P([-1.7, hs * 0.84], -34, [-14, 0.92], [-44, 0.92]), head: -26, face: 'closed' }, e: 'inOut' },
      { f: 14, p: { ...P([1.9, hs * 0.82], 50, [172, 1.02], [186, 1.02]), head: 22, legN: [1.5, 0], legF: [-1.7, 0.2], face: 'shout' }, e: 'out' },
      { f: 26, p: { face: 'shout' } },
      { f: 46, p: st, e: 'inOut' },
    ] },
  },
  usmash: {
    name: 'Curtain Up',
    len: 43,
    charge: { f: 5 },
    hit: [
      hb([11, 14], { bone: 'handN', y: 0.8, r: 3.2, dmg: 13.5, ang: 88, bkb: 34, kbg: 98, sweet: true }),
      hb([11, 14], { bone: 'handF', y: 0.8, r: 3.2, dmg: 13.5, ang: 88, bkb: 34, kbg: 98, sweet: true }),
      hb([11, 14], { bone: 'head', y: 0.6, r: 3.6, dmg: 11, ang: 86, bkb: 34, kbg: 94 }),
      hb([9, 11], { x: 4, y: 5.5, r: 3, dmg: 9, ang: 88, bkb: 40, kbg: 88 }),
    ],
    trail: { bone: 'handN', f: [9, 15], width: 2.6 },
    anim: { keys: [
      { f: 0, p: st },
      { f: 5, p: { ...P([0, hs * 0.5], 4, [-50, 0.9], [-130, 0.9]), head: 6, ...WIDE, sy: 0.76, face: 'closed' }, e: 'out' },
      { f: 8, p: { sy: 0.74, face: 'closed' }, e: 'inOut' },
      { f: 11, p: { ...P(HU, 0, [70, 1.05], [110, 1.05]), head: -2, ...FEET, sy: 1.14, face: 'shout' }, e: 'out' },
      { f: 22, p: { sy: 1.05, face: 'shout' }, e: 'inOut' },
      { f: 43, p: st, e: 'inOut' },
    ] },
  },
  dsmash: {
    name: 'Merry-Go-Round',
    len: 44,
    charge: { f: 4 },
    hit: [
      ...[1, -1].map((s) => hb([10, 12], { x: s * 5.2, y: 3.4, r: 2.9, dmg: 11.5, ang: 30, bkb: 36, kbg: 90, dir: 'rel' as const, sweet: true })),
      hb([10, 12], { y: 3.2, r: 3, dmg: 11.5, ang: 30, bkb: 36, kbg: 90, dir: 'rel' }),
      ...[1, 0, -1].map((s) => hb([13, 22], { x: s * 5, y: 3.4, r: 2.6, dmg: 8, ang: 34, bkb: 34, kbg: 78, dir: 'rel' as const })),
    ],
    sfx: [[9, 'whirl']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 4, p: { ...P([0, hs * 0.72], 0, [-70, 0.8], [-110, 0.8]), head: 4, ...FEET, sy: 0.86, face: 'closed' }, e: 'out' },
      { f: 7, p: { sy: 0.85, face: 'closed' } },
      { f: 10, p: { ...P([0, hs * 0.86], 0, [-24, 1.05], [-156, 1.05]), head: 0, sy: 0.98, face: 'shout' }, e: 'out' },
      { f: 26, p: { face: 'shout' } },
      { f: 44, p: st, e: 'inOut' },
    ] },
  },

  // ---------------------------------------------------------------- air
  nair: {
    name: 'Pinwheel',
    air: true,
    len: 38,
    landLag: 7,
    autoCancel: [2, 31],
    hit: [
      ...[-4.4, 0, 4.4].map((x) => hb([5, 8], { bone: 'chest', x, r: 2.9, dmg: 8, ang: 46, bkb: 34, kbg: 78, dir: 'rel' as const })),
      ...[-4.2, 0, 4.2].map((x) => hb([9, 22], { bone: 'chest', x, r: 2.5, dmg: 4.5, ang: 50, bkb: 26, kbg: 70, dir: 'rel' as const })),
    ],
    sfx: [[4, 'whirl']],
    anim: { keys: [
      { f: 0, p: air },
      { f: 4, p: { ...P(H0, 0, [-6, 1.03], [186, 1.03]), head: 0, ...DANGLE, face: 'focus' }, e: 'out' },
      { f: 24, p: { face: 'shout' } },
      { f: 38, p: air, e: 'inOut' },
    ] },
  },
  fair: {
    name: 'Double Bell',
    air: true,
    len: 39,
    landLag: 11,
    autoCancel: [2, 32],
    hit: [
      hb([9, 12], { bone: 'handN', x: 0.7, r: 2.9, dmg: 11, ang: 42, bkb: 34, kbg: 90, sweet: true }),
      hb([9, 12], { bone: 'elbowN', x: 0.4, r: 2.3, dmg: 8.5, ang: 46, bkb: 32, kbg: 84 }),
    ],
    trail: { bone: 'handN', f: [7, 13], width: 2.4 },
    anim: { keys: [
      { f: 0, p: air },
      { f: 6, p: { ...P(H0, -14, [116, 1.02], [124, 1.02]), head: -4, ...DANGLE, face: 'focus' }, e: 'out' },
      { f: 9, p: { ...P(H0, 14, [16, 1.05], [24, 1.05]), head: -4, face: 'shout' }, e: 'in' },
      { f: 12, p: { ...P(H0, 22, [-34, 1.05], [-28, 1.05]), head: -6, face: 'shout' }, e: 'out' },
      { f: 20, p: { face: 'shout' } },
      { f: 39, p: air, e: 'inOut' },
    ] },
  },
  bair: {
    name: 'Shrug Off',
    air: true,
    len: 33,
    landLag: 9,
    autoCancel: [3, 25],
    hit: [
      hb([7, 9], { bone: 'handF', x: -0.8, r: 2.9, dmg: 12, ang: 40, bkb: 32, kbg: 94, dir: 'back', sweet: true }),
      hb([7, 9], { bone: 'elbowF', x: -0.4, r: 2.2, dmg: 9, ang: 44, bkb: 30, kbg: 86, dir: 'back' }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 4, p: { ...P(H0, 16, [-20, 0.8], [0, 0.8]), head: -4, ...DANGLE, face: 'focus' }, e: 'out' },
      { f: 7, p: { ...P(H0, -14, [-70, 0.8], [176, 1.06]), head: 2, face: 'shout' }, e: 'out' },
      { f: 15, p: { face: 'shout' } },
      { f: 33, p: air, e: 'inOut' },
    ] },
  },
  uair: {
    name: 'Header',
    air: true,
    len: 32,
    landLag: 8,
    autoCancel: [2, 25],
    hit: [
      hb([5, 8], { bone: 'head', y: 1.0, r: 3.7, dmg: 8, ang: 82, bkb: 26, kbg: 104, sweet: true }),
      hb([9, 13], { bone: 'head', y: 0.6, r: 3.3, dmg: 5.5, ang: 80, bkb: 26, kbg: 92 }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 3, p: { ...P([0, hs * 0.8], 10, [-60, 0.7], [-120, 0.7]), head: 14, ...TUCK, sy: 0.86, face: 'closed' }, e: 'out' },
      { f: 5, p: { ...P(HU, -4, [-80, 1.03], [-100, 1.03]), head: -6, ...DANGLE, sy: 1.18, face: 'shout' }, e: 'out' },
      { f: 14, p: { sy: 1.04, face: 'shout' } },
      { f: 32, p: air, e: 'inOut' },
    ] },
  },
  dair: {
    name: 'Tea Cosy',
    air: true,
    len: 45,
    landLag: 15,
    autoCancel: [2, 38],
    vel: [{ f: 4, vy: 0.7, set: true }],
    hit: [
      hb([14, 16], { y: -0.6, r: 3.3, dmg: 11, ang: 275, bkb: 22, kbg: 80, onlyAir: true, sweet: true }),
      hb([14, 16], { y: -0.6, r: 3.3, dmg: 10, ang: 60, bkb: 42, kbg: 70, onlyGround: true }),
      hb([17, 26], { y: 0.2, r: 2.9, dmg: 7, ang: 60, bkb: 36, kbg: 64 }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 10, p: { ...P([0, hs * 1.3], 0, [40, 1], [140, 1]), head: 6, ...TUCK, sy: 0.88, face: 'closed' }, e: 'out' },
      { f: 14, p: { ...P([0, hs * 0.8], 0, [96, 1.04], [84, 1.04]), head: 4, legN: { a: [6, 0] }, legF: { a: [-6, 0] }, sy: 1.12, face: 'shout' }, e: 'in' },
      { f: 26, p: { sy: 1.04, face: 'shout' } },
      { f: 45, p: air, e: 'inOut' },
    ] },
  },

  // ---------------------------------------------------------------- specials
  nspecial: {
    name: 'Pearl',
    special: true,
    len: 36,
    drift: 0.6,
    hit: [],
    script: pearlScript,
    ready: (f) => !pearlOut(f),
    sfx: [[13, 'spin']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 8, p: { ...P([-0.6, hs * 0.84], -8, [-20, 0.62], [-6, 0.62]), head: 12, ...FEET, face: 'closed' }, e: 'out' },
      { f: 13, p: { ...P([0.8, hs * 0.96], 10, [0, 1.03], [6, 1.03]), head: -8, ...WIDE, face: 'shout' }, e: 'out' },
      { f: 21, p: { face: 'focus' } },
      { f: 36, p: st, e: 'inOut' },
    ] },
  },
  sspecial: {
    name: 'Tumbleball',
    special: true,
    len: 48,
    landLag: 12,
    oncePerAir: true,
    edgeStop: false,
    gravity: 0.4,
    drift: 0,
    vel: [{ f: 10, vx: 2.6, set: true }, { f: 31, vx: 1.1, set: true }],
    script: (f, frame) => {
      if (frame === 10 && !f.grounded) f.vy = 0.95;
    },
    hit: [
      hb([11, 16], { x: 0.6, y: 3.4, r: 3.9, dmg: 9, ang: 48, bkb: 56, kbg: 64, sweet: true }),
      hb([17, 30], { x: 0.4, y: 3.3, r: 3.6, dmg: 6.5, ang: 58, bkb: 50, kbg: 56 }),
    ],
    sfx: [[10, 'whirl']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 7, p: { ...P([-0.8, hs * 0.66], 14, [-40, 0.55], [-60, 0.55]), head: 12, ...FEET, sy: 0.82, rot: 0, face: 'closed' }, e: 'out' },
      { f: 10, p: { ...ball, sy: 0.9, rot: 0 }, e: 'out' },
      ...spin(11, 31, 3).slice(1).map((k) => ({ f: k.f, p: { ...k.p, face: 'closed' as const } })),
      { f: 36, p: { ...st, rot: 1080, face: 'focus' }, e: 'out' },
      { f: 48, p: { ...st, rot: 1080 } },
    ] },
  },
  uspecial: pop(true),
  uspecialAir: pop(false),
  dspecial: {
    name: 'Shy',
    special: true,
    len: 52,
    gravity: 0.6,
    drift: 0.4,
    counter: { f: [5, 25], into: 'dspecialHit', mult: 1.3 },
    hit: [],
    sfx: [[4, 'spin']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 4, p: { ...P([0, hs * 0.55], 4, [44, 0.72], [60, 0.72]), head: 10, ...FEET, sy: 0.84, face: 'closed' }, e: 'out' },
      { f: 26, p: { face: 'closed' } },
      { f: 34, p: { ...P([0, hs * 0.8], 2, [-40, 0.8], [-70, 0.8]), head: 0, sy: 0.95, face: 'dizzy' }, e: 'inOut' },
      { f: 52, p: st, e: 'inOut' },
    ] },
  },
  dspecialHit: {
    name: 'Peekaboo',
    special: true,
    len: 36,
    intan: [[1, 8]],
    gravity: 0.5,
    drift: 0.3,
    sfx: [[3, 'whirl']],
    hit: [
      hb([4, 8], { bone: 'chest', r: 6.4, dmg: 8, ang: 42, bkb: 82, kbg: 58, dir: 'rel', sweet: true }),
    ],
    anim: { keys: [
      { f: 0, p: { ...P([0, hs * 0.55], 4, [44, 0.72], [60, 0.72]), head: 10, ...FEET, sy: 0.8, face: 'closed' } },
      { f: 4, p: { ...P(HU, 0, [8, 1.05], [172, 1.05]), head: -4, ...WIDE, sy: 1.12, face: 'shout' }, e: 'out' },
      { f: 18, p: { sy: 1.02, face: 'shout' } },
      { f: 36, p: st, e: 'inOut' },
    ] },
  },

  // ---------------------------------------------------------------- grabs, throws, ledge, getup
  ...own(standardGrabs(rig, { grab: [6, 34], dash: [9, 41], reach: 1, pummelDmg: 1.2 })),
  pummel: {
    name: 'Bonk',
    len: 15,
    pummel: { f: 3, dmg: 1.2 },
    hit: [],
    anim: { keys: [
      { f: 0, p: { ...P(H0, 2, [0, 0.9], [6, 0.86]), head: -10, ...FEET } },
      { f: 3, p: { torso: 18, head: 14, face: 'shout' }, e: 'out' },
      { f: 15, p: { torso: 2, head: -10 }, e: 'inOut' },
    ] },
  },
  ...own(standardThrows(rig, {
    f: { f: 12, faf: 29, dmg: 7, ang: 42, bkb: 62, kbg: 58 },
    b: { f: 16, faf: 34, dmg: 9, ang: 44, bkb: 62, kbg: 64 },
    u: { f: 16, faf: 36, dmg: 7, ang: 90, bkb: 66, kbg: 64 },
    d: { f: 16, faf: 35, dmg: 5, ang: 74, bkb: 54, kbg: 52 },
  })),
  ledgeAttack: {
    name: 'Ledge Attack',
    len: 55,
    hit: [hb([24, 26], { bone: 'head', x: 0.8, r: 3.6, dmg: 9, ang: 45, bkb: 90, kbg: 20 })],
    anim: { keys: [
      { f: 0, p: { hip: [-0.4, 2.4], torso: 12, head: -10, armN: [2.4, 9], armF: [1.8, 9], ...DANGLE } },
      { f: 14, p: { ...P([-1.2, hs * 0.7], 10, [-50, 0.8], [-90, 0.8]), head: -4, ...FEET }, e: 'out' },
      { f: 20, p: { ...P([-1.3, hs * 0.8], -24, [-30, 0.85], [-60, 0.85]), head: -14, face: 'closed' }, e: 'inOut' },
      { f: 24, p: { ...P([1.2, hs * 0.76], 48, [174, 1], [186, 1]), head: 14, ...WIDE, face: 'shout' }, e: 'out' },
      { f: 33, p: { face: 'shout' } },
      { f: 55, p: st, e: 'inOut' },
    ] },
  },
  getupAttack: {
    name: 'Getup Attack',
    len: 45,
    intan: [[1, 23]],
    hit: [1, -1].map((s) => hb([18, 22], { x: s * 4.4, y: 3, r: 3, dmg: 7, ang: 48, dir: 'rel' as const, bkb: 80, kbg: 48 })),
    anim: { keys: [
      { f: 0, p: { hip: [0, 1.4], torso: 0, head: 6, rot: -90, armN: { a: [150, 20] }, armF: { a: [120, 40] }, ...DANGLE } },
      { f: 12, p: { ...P([0, hs * 0.6], 6, [-40, 0.7], [-140, 0.7]), head: 0, rot: 0, ...FEET, sy: 0.86, face: 'focus' }, e: 'out' },
      { f: 18, p: { ...P([0, hs * 0.86], 0, [-20, 1.04], [-160, 1.04]), head: 0, sy: 1, face: 'shout' }, e: 'out' },
      { f: 26, p: { face: 'focus' } },
      { f: 45, p: st, e: 'inOut' },
    ] },
  },
};

// ---------------------------------------------------------------- moving about

const loop = (len: number, ...poses: Pose[]): AnimDef => ({ loop: len, keys: [...poses, poses[0]].map((p, i) => ({ f: (i * len) / poses.length, p, e: 'inOut' as const })) });
/** One step of a walk or a run: this foot forward, that foot lifted behind. */
const stride = (far: number, high: number, up: number, near: boolean): Pose => {
  const a: P2 = [far, up], b: P2 = [-far, high];
  return near ? { legN: a, legF: b } : { legN: b, legF: a };
};
const runLean = P([0.5, hs * 0.96], 26, [-164, 0.98], [-172, 0.98]);
const anims: Partial<Record<AnimId, AnimDef>> = {
  idle: loop(100, st, { ...st, ...P([0, hs + 0.05], 1, [-89, 0.99], [-95, 0.99]), head: -6.5, sy: 1.012 }),
  entrance: { keys: [{ f: 0, p: st }] },
  // A waddle: the head rocks from side to side over short steps.
  walk: loop(26,
    { ...P([0.1, hs], 5, [-70, 0.98], [-112, 0.98]), head: -4, ...stride(0.95, 0, 0, true) },
    { ...P([0.1, hs * 1.08], 3, [-88, 0.98], [-94, 0.98]), head: 0, legN: [-0.1, 0], legF: [0.2, 0.5] },
    { ...P([0.1, hs], 5, [-108, 0.98], [-74, 0.98]), head: -4, ...stride(0.95, 0, 0, false) },
    { ...P([0.1, hs * 1.08], 3, [-88, 0.98], [-94, 0.98]), head: 0, legN: [0.2, 0.5], legF: [-0.1, 0] }),
  dash: { keys: [
    { f: 0, p: { ...P([-0.3, hs * 0.8], 10, [-120, 0.9], [-130, 0.9]), head: -4, ...WIDE, face: 'focus' } },
    { f: 2, p: { ...P([0.9, hs * 0.84], 36, [-168, 1], [-176, 1]), head: -20, ...stride(1.5, 0.5, 0.35, true), face: 'focus' }, e: 'out' },
    { f: 14, p: { ...runLean, head: -14, ...stride(1.5, 0.7, 0.25, true), face: 'focus' }, e: 'inOut' },
  ] },
  run: loop(16,
    { ...runLean, head: -13, ...stride(1.5, 0.8, 0.3, true) },
    { ...P([0.5, hs * 0.86], 27, [-160, 0.98], [-168, 0.98]), head: -15, legN: [0.1, 0], legF: [-0.4, 0.9] },
    { ...runLean, head: -13, ...stride(1.5, 0.8, 0.3, false) },
    { ...P([0.5, hs * 0.86], 27, [-160, 0.98], [-168, 0.98]), head: -15, legN: [-0.4, 0.9], legF: [0.1, 0] }),
  runBrake: { keys: [
    { f: 0, p: { ...P([-0.7, hs * 0.84], -18, [-6, 0.95], [-20, 0.95]), head: 8, ...WIDE, face: 'focus' } },
    { f: 7, p: { face: 'focus' } },
    { f: 13, p: st, e: 'inOut' },
  ] },
  turn: { keys: [{ f: 0, p: st }] },
  teeter: loop(30, { ...st, ...P([0.3, hs], 14, [20, 1], [160, 1]) }, { ...st, ...P([0, hs], -6, [40, 1], [140, 1]) }),
  crouch: loop(80, cr, { ...cr, sy: 0.83 }),
  jumpSquat: { keys: [{ f: 0, p: { ...st, sy: 0.9 } }, { f: 1, p: { ...P([0, hs * 0.55], 4, [-116, 0.9], [-130, 0.9]), head: 2, ...FEET, sy: 0.76, face: 'focus' }, e: 'out' }] },
  jump: { keys: [
    { f: 0, p: { ...P(HU, 2, [-82, 1.02], [-98, 1.02]), head: -2, legN: { a: [4, 4] }, legF: { a: [-6, 6] }, sy: 1.14 } },
    { f: 4, p: { sy: 1.1 } },
    { f: 13, p: { ...air, sy: 1 }, e: 'out' },
  ] },
  doubleJump: { keys: [
    { f: 0, p: { ...P([0, hs * 0.8], 0, [30, 1], [150, 1]), head: 2, ...TUCK, rot: 0, sy: 0.84 } },
    { f: 4, p: { ...P(HU, 0, [-80, 1.02], [-100, 1.02]), head: -2, ...DANGLE, sy: 1.14 }, e: 'out' },
    { f: 24, p: air, e: 'inOut' },
  ] },
  fall: loop(60, { ...P(H0, 2, [26, 0.98], [156, 0.98]), head: 1, ...DANGLE }, { ...P(H0, 0, [36, 0.98], [146, 0.98]), head: -1, ...DANGLE }),
  land: { keys: [
    { f: 0, p: { ...P([0, hs * 0.6], 4, [-8, 0.95], [-172, 0.95]), head: 4, ...WIDE, sy: 0.78 } },
    { f: 3, p: { sy: 0.8 } },
    { f: 9, p: st, e: 'outBack' },
  ] },
  shield: { keys: [
    { f: 0, p: st },
    { f: 2, p: { ...P([0, hs * 0.7], 4, [36, 0.7], [54, 0.7]), head: 8, ...FEET, sy: 0.88, face: 'closed' }, e: 'out' },
    { f: 40, p: st, e: 'inOut' },
  ] },
};

export const OPAL: CharacterDef = {
  id: 'opal',
  name: 'OPAL',
  tagline: 'Small, light and quick. Swings the sleeves.',
  rig,
  attrs: {
    weight: 76,
    walk: 1.12,
    walkAccel: 0.16,
    dashInit: 2.05,
    dashFrames: 11,
    run: 2.0,
    runAccel: 0.16,
    traction: 0.11,
    airSpeed: 1.24,
    airAccel: 0.09,
    airFriction: 0.014,
    gravity: 0.077,
    fall: 1.32,
    fastFall: 2.11,
    fullHop: 35,
    shortHop: 17,
    dJump: 38,
    jumps: 1,
    height: 13.4,
    width: 2.9,
    landLag: 2,
    shieldR: 9.4,
    rollDist: 25,
  },
  look: { head: 'round', chest: 1.9, waist: 2, limb: 1.5, hand: 1.2, foot: 1, parts: [], eyes: 'normal' },
  palettes: [
    { name: 'Cream', main: '#dccfbc', accent: '#e88f74', skin: '#f6d3bb', dark: '#3a2118', light: '#fff6ea', eye: '#140d0a', glow: '#ffe2b8' },
    { name: 'Ink', main: '#3a3f4a', accent: '#d9826c', skin: '#f3ccb2', dark: '#0d0f14', light: '#c9d6ee', eye: '#0c0a0a', glow: '#b8ccff' },
    { name: 'Sage', main: '#9fb596', accent: '#e08f78', skin: '#f6d3bb', dark: '#25301f', light: '#f4ffe9', eye: '#10130c', glow: '#d6ffb8' },
    { name: 'Rose', main: '#dba6a6', accent: '#d9665f', skin: '#f3cbb0', dark: '#451f22', light: '#fff0f0', eye: '#180c0e', glow: '#ffb9c4' },
    { name: 'Sky', main: '#9fbcd8', accent: '#e58c78', skin: '#f6d3bb', dark: '#1c2c40', light: '#f0f8ff', eye: '#0b1018', glow: '#b4dcff' },
    { name: 'Clay', main: '#b8694a', accent: '#e07a5a', skin: '#f0c5a6', dark: '#371509', light: '#ffe9d9', eye: '#160a06', glow: '#ffb27a' },
  ],
  anims,
  moves,
  ai: { aggression: 0.62, range: 9, zoner: false, upBx: 22, upBy: 42, sideBRecovery: true },
};
