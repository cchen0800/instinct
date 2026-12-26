// VESPER: an evening lamp that floats. A wide lantern head on a bell-shaped body, two big loose hands and
// a ring it rides on. It has no legs. It is heavy and slow, holds the middle distance with its ring and
// its lamp, and hits hardest when it has time to swing.
// An original fighter: the moves, timings and numbers were made for this game and follow no other game's
// character. They are tuned by playing CPU games (tools/cpu-test.ts).
import { endings } from './endings.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Projectile } from '../sim/match.ts';
import { approach, clamp } from '../sim/math.ts';
import type { AnimDef, AnimId, CharacterDef, HitboxDef, MoveDef, MoveScript, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { body, hb, reach, stancePose, standardGrabs, standardThrows } from './common.ts';

// The two "legs" are short and always hang together: they only mark where the ring floats.
const rig: RigDef = { thigh: 2.3, shin: 2.2, torso: 7.2, neck: 0.5, headR: 2.7, upperArm: 3.9, forearm: 3.7, weapon: 0 };
const { hs } = body(rig);

type P2 = readonly [number, number];
type Arm = readonly [number, number];
/** A pose from the hip, the lean, and where each hand points: [angle, reach]. 0 is forward, 90 up, 180 back. */
function P(hip: P2, torso: number, n: Arm, f: Arm, more: Pose = {}): Pose {
  return { hip, torso, armN: reach(rig, hip, torso, n[0], n[1]), armF: reach(rig, hip, torso, f[0], f[1], 'F'), ...more };
}
const HANG: Pose = { legN: [0.5, 0], legF: [-0.5, 0] };
const LIFT: Pose = { legN: { a: [4, 6] }, legF: { a: [-4, 6] } };

const H0: P2 = [0, hs];
const st: Pose = { ...P(H0, 4, [-42, 0.72], [-58, 0.66]), head: -3, ...HANG, rot: 0, sx: 1, sy: 1 };
const air: Pose = { ...P(H0, 2, [-24, 0.78], [-140, 0.72]), head: -2, ...LIFT, rot: 0, sx: 1, sy: 1 };
const LOW: P2 = [0, hs * 0.62];
const cr: Pose = { ...P(LOW, 10, [-30, 0.62], [-46, 0.6]), head: -8, ...HANG, rot: 0, sx: 1, sy: 0.94 };

const stock = JSON.stringify(stancePose(rig));
/** Shared moves are drawn for fighters with legs. Here the stance is swapped and the ring stays under the body. */
function own<K extends string>(rec: Record<K, MoveDef>): Record<K, MoveDef> {
  const out = {} as Record<K, MoveDef>;
  for (const k of Object.keys(rec) as K[]) {
    const mv = rec[k];
    out[k] = { ...mv, anim: { ...mv.anim, keys: mv.anim.keys.map((q) => (JSON.stringify(q.p) === stock ? { ...q, p: st } : { ...q, p: { ...q.p, ...HANG } })) } };
  }
  return out;
}

// ---------------------------------------------------------------- side special: the ring

/** The ring each VESPER has thrown. While it is out, the body floats without it. */
const thrown = new WeakMap<Fighter, Projectile>();
export function ringOut(f: Fighter): boolean {
  const p = thrown.get(f);
  return !!p && !p.dead && p.owner === f;
}
const RING_TURN = 26;
const ring: ProjectileDef = {
  id: 'vesperRing',
  r: 2.3,
  life: 96,
  speed: 3.0,
  ang: 0,
  pierce: 2,
  look: 'hoop',
  color: '#39d6c8',
  hit: { dmg: 8, ang: 56, bkb: 48, kbg: 56, hitlag: 0.8, sound: 1 },
  // Out, a slow turn, and home again. It can hit once each way.
  tick: (p) => {
    const f = p.owner;
    if (p.age < RING_TURN) {
      p.vx *= 0.93;
      return;
    }
    if (p.age === RING_TURN) p.hitIds.clear();
    const dx = f.x - p.x;
    const dy = f.y + 7 - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const v = Math.min(3, 0.4 + (p.age - RING_TURN) * 0.11);
    p.vx = approach(p.vx, (dx / d) * v, 0.3);
    p.vy = approach(p.vy, (dy / d) * v, 0.3);
    if (d < 4.5 || f.state === 'dead' || f.state === 'respawn') p.dead = true;
  },
};
const ringScript: MoveScript = (f, frame, m) => {
  if (frame !== 15 || ringOut(f)) return;
  m.spawnProjectile(f, ring);
  const p = m.projectiles[m.projectiles.length - 1];
  p.y = p.py = f.y + 7;
  thrown.set(f, p);
};

// ---------------------------------------------------------------- neutral special: the lamp

/** The beam starts at the floor in front and swings up past the head. */
export const LAMP: P2 = [2.2, 14.2];
export const BEAM = { from: 17, to: 37, low: -42, high: 34, len: 24 };
/** Where the beam points on a frame of the move, in degrees above level. */
export function beamAngle(frame: number): number {
  const k = clamp((frame - BEAM.from) / (BEAM.to - BEAM.from), 0, 1);
  return BEAM.low + (BEAM.high - BEAM.low) * k * k * (3 - 2 * k);
}
function beamHits(): HitboxDef[] {
  const out: HitboxDef[] = [];
  for (let f = BEAM.from; f <= BEAM.to; f += 2) {
    const a = (beamAngle(f) * Math.PI) / 180;
    const last = f >= BEAM.to - 2;
    for (const [d, r] of [[6, 1.7], [11, 2.0], [16, 2.3], [21, 2.5]] as const) {
      out.push(hb([f, Math.min(f + 1, BEAM.to)], {
        x: LAMP[0] + Math.cos(a) * d, y: LAMP[1] + Math.sin(a) * d, r, group: Math.floor((f - BEAM.from) / 6),
        ...(last ? { dmg: 3, ang: 62, bkb: 55, kbg: 70 } : { dmg: 2.4, ang: 72, bkb: 34, kbg: 24 }), hitlag: 0.5, sound: 0 as const,
      }));
    }
  }
  return out;
}

// ---------------------------------------------------------------- up special: the updraft

/** Longest climb, in frames. It ends early when special and up are let go. */
const CLIMB = 58;
const climbScript: MoveScript = (f, frame, m) => {
  if (frame === 1) f.fastFalling = false;
  if (frame < 8) {
    f.vx *= 0.86;
    f.vy = Math.max(f.vy * 0.6, -0.3);
    return;
  }
  const held = f.input.special || f.input.y > 0.3;
  if (frame >= CLIMB || (frame > 24 && !held)) {
    f.vy *= 0.6;
    f.endMove();
    f.go('helpless');
    return;
  }
  f.grounded = false;
  // Quick off the floor, then a slower drift upward: the bell fills and empties.
  f.vy = approach(f.vy, frame < 20 ? 2.15 : 1.45, 0.4);
  f.vx = approach(f.vx, clamp(f.input.x, -1, 1) * 1.25, 0.1);
  if (frame % 10 === 8) m.emit({ t: 'sfx', v: f.id, x: f.x, y: f.y, name: 'boost' });
};
function climb(ground: boolean): MoveDef {
  const up: Pose = { ...P([0, hs * 1.06], 0, [-62, 0.98], [-118, 0.98]), head: 6, ...LIFT, sy: 1.06, face: 'focus' };
  const puff: Pose = { ...P([0, hs], 0, [-34, 1.02], [-146, 1.02]), head: 2, ...LIFT, sy: 0.97, face: 'focus' };
  return {
    name: 'Updraft',
    special: true,
    len: CLIMB + 2,
    heldFlight: true,
    ledgeFrom: 10,
    gravity: 0,
    drift: 0,
    edgeStop: false,
    script: climbScript,
    hit: [
      hb([8, 11], { bone: 'chest', r: 4.6, dmg: 6, ang: 82, bkb: 62, kbg: 58, sweet: true }),
      hb([12, 20], { bone: 'head', y: 1, r: 3.4, dmg: 4, ang: 76, bkb: 50, kbg: 50 }),
    ],
    sfx: [[8, 'whirl']],
    anim: {
      keys: [
        { f: 0, p: ground ? st : air },
        { f: 6, p: { ...P([0, hs * 0.6], 0, [40, 0.9], [140, 0.9]), head: -8, ...HANG, sy: 0.84, face: 'focus' }, e: 'out' },
        { f: 10, p: up, e: 'out' },
        ...[20, 30, 40, 50, 60].map((f, i) => ({ f, p: i % 2 ? up : puff, e: 'inOut' as const })),
      ],
    },
  };
}

// ---------------------------------------------------------------- the moves

const grabs = own(standardGrabs(rig, { grab: [8, 39], dash: [11, 47], pummelDmg: 1.4 }));
const throws = own(standardThrows(rig, {
  f: { f: 15, faf: 33, dmg: 7.5, ang: 40, bkb: 62, kbg: 58 },
  b: { f: 18, faf: 36, dmg: 9.5, ang: 42, bkb: 58, kbg: 70 },
  u: { f: 20, faf: 40, dmg: 8, ang: 88, bkb: 66, kbg: 62 },
  d: { f: 22, faf: 41, dmg: 6, ang: 74, bkb: 64, kbg: 44 },
}));
const F1: P2 = [1.2, hs];
const F2: P2 = [-0.9, hs];
const UP: P2 = [0, hs * 1.08];

const moves: Record<string, MoveDef> = {
  jab1: {
    name: 'Shoo',
    len: 22,
    chain: [{ into: 'jab2', from: 10, to: 22, on: 'attack' }],
    hit: [
      hb([4, 6], { bone: 'handN', r: 2.9, dmg: 3, ang: 70, bkb: 26, kbg: 12 }),
      hb([4, 6], { bone: 'elbowN', r: 2.3, dmg: 3, ang: 80, bkb: 24, kbg: 12 }),
    ],
    anim: { keys: [
      { f: 0, p: st },
      { f: 2, p: { ...P(F2, -2, [60, 0.6], [-58, 0.66]), head: 2, face: 'focus' }, e: 'out' },
      { f: 4, p: { ...P(F1, 8, [-2, 1.04], [-70, 0.66]), head: -6, face: 'focus' }, e: 'out' },
      { f: 10, p: { face: 'focus' } },
      { f: 22, p: st, e: 'inOut' },
    ] },
  },
  jab2: {
    name: 'Shoo',
    len: 27,
    hit: [
      hb([6, 8], { bone: 'handF', r: 2.9, dmg: 5, ang: 42, bkb: 50, kbg: 68 }),
      hb([6, 8], { bone: 'elbowF', r: 2.3, dmg: 5, ang: 42, bkb: 50, kbg: 68 }),
    ],
    anim: { keys: [
      { f: 0, p: { ...P(F1, 8, [-2, 1], [-70, 0.66]), head: -6 } },
      { f: 3, p: { ...P(F2, -4, [-40, 0.7], [160, 0.8]), head: 2, face: 'focus' }, e: 'out' },
      { f: 6, p: { ...P(F1, 14, [-70, 0.7], [4, 1.05]), head: -8, face: 'shout' }, e: 'out' },
      { f: 12, p: { face: 'focus' } },
      { f: 27, p: st, e: 'inOut' },
    ] },
  },
  ftilt: {
    name: 'Ram',
    len: 30,
    hit: [
      hb([9, 11], { bone: 'head', x: 1.2, r: 3.4, dmg: 11, ang: 40, bkb: 44, kbg: 84, sweet: true }),
      hb([9, 11], { bone: 'neck', r: 2.8, dmg: 7.5, ang: 44, bkb: 42, kbg: 78 }),
    ],
    anim: { keys: [
      { f: 0, p: st },
      { f: 6, p: { ...P([-1.4, hs], -20, [-60, 0.7], [-110, 0.8]), head: -16, face: 'closed' }, e: 'out' },
      { f: 9, p: { ...P([2.2, hs * 0.92], 48, [-120, 0.9], [-150, 0.9]), head: 14, face: 'shout' }, e: 'out' },
      { f: 14, p: { face: 'shout' } },
      { f: 30, p: st, e: 'inOut' },
    ] },
  },
  utilt: {
    name: 'Applause',
    len: 32,
    hit: [
      hb([8, 11], { bone: 'handN', r: 3.1, dmg: 7.5, ang: 86, bkb: 48, kbg: 84, sweet: true }),
      hb([8, 11], { bone: 'handF', r: 3.1, dmg: 7.5, ang: 86, bkb: 48, kbg: 84 }),
      // The rising arms also catch a foe who stands right in front.
      hb([8, 9], { x: 4.5, y: 9.5, r: 3.4, dmg: 6, ang: 86, bkb: 48, kbg: 84 }),
    ],
    anim: { keys: [
      { f: 0, p: st },
      { f: 5, p: { ...P([0, hs * 0.8], 0, [6, 1], [174, 1]), head: -4, face: 'focus' }, e: 'out' },
      { f: 8, p: { ...P(UP, 0, [76, 1.04], [104, 1.04]), head: -4, face: 'shout' }, e: 'out' },
      { f: 9, p: { ...P(UP, 0, [87, 1.04], [93, 1.04]), head: -4, face: 'shout' }, e: 'out' },
      { f: 15, p: { face: 'focus' } },
      { f: 32, p: st, e: 'inOut' },
    ] },
  },
  dtilt: {
    name: 'Tide',
    len: 24,
    hit: [
      hb([6, 8], { x: 4.5, y: 1.7, r: 2.4, dmg: 5.5, ang: 78, bkb: 40, kbg: 50 }),
      hb([6, 8], { x: 8.5, y: 1.6, r: 2.1, dmg: 6.5, ang: 70, bkb: 44, kbg: 54, sweet: true }),
    ],
    anim: { keys: [
      { f: 0, p: cr },
      { f: 4, p: { ...P([-0.8, hs * 0.6], 2, [120, 0.7], [150, 0.7]), head: -4, face: 'focus' }, e: 'out' },
      { f: 6, p: { ...P([2.0, hs * 0.46], 34, [-34, 1.06], [-44, 1.02]), head: -22, face: 'focus' }, e: 'out' },
      { f: 11, p: { face: 'focus' } },
      { f: 24, p: cr, e: 'inOut' },
    ] },
  },
  dashAttack: {
    name: 'Glide',
    len: 41,
    traction: 0.5,
    vel: [{ f: 6, vx: 1.75, set: true }],
    hit: [
      hb([8, 11], { bone: 'chest', x: 3, r: 4.0, dmg: 10, ang: 54, bkb: 62, kbg: 62, sweet: true }),
      hb([12, 21], { bone: 'chest', x: 3, r: 3.5, dmg: 6.5, ang: 68, bkb: 56, kbg: 48 }),
    ],
    anim: { keys: [
      { f: 0, p: { ...st, torso: 12 } },
      { f: 6, p: { ...P([-1, hs * 0.8], -16, [130, 0.8], [150, 0.8]), head: 8, face: 'focus' }, e: 'out' },
      { f: 9, p: { ...P([1.6, hs * 0.86], 40, [-160, 1], [170, 1]), head: -26, face: 'shout' }, e: 'out' },
      { f: 21, p: { face: 'shout' } },
      { f: 41, p: st, e: 'inOut' },
    ] },
  },
  fsmash: {
    name: 'Curtain Call',
    len: 51,
    charge: { f: 9 },
    hit: [
      hb([19, 21], { bone: 'handN', x: 0.6, r: 3.7, dmg: 17, ang: 40, bkb: 34, kbg: 98, sweet: true }),
      hb([19, 21], { bone: 'elbowN', r: 2.9, dmg: 13, ang: 44, bkb: 34, kbg: 92 }),
    ],
    sfx: [[18, 'whirl']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 9, p: { ...P([-1.4, hs * 0.94], -14, [112, 1], [168, 1]), head: 4, face: 'focus' }, e: 'out' },
      { f: 16, p: { ...P([-1.6, hs * 0.94], -18, [122, 1.02], [176, 1.02]), head: 6, face: 'focus' }, e: 'inOut' },
      { f: 19, p: { ...P([2.4, hs * 0.94], 22, [-4, 1.06], [2, 1.06]), head: -16, face: 'shout' }, e: 'out' },
      { f: 29, p: { face: 'shout' } },
      { f: 51, p: st, e: 'inOut' },
    ] },
  },
  usmash: {
    name: 'Flare',
    len: 52,
    charge: { f: 6 },
    hit: [
      hb([15, 17], { bone: 'head', y: 5, r: 5.0, dmg: 15, ang: 88, bkb: 38, kbg: 92, sweet: true }),
      hb([15, 17], { bone: 'head', r: 4.0, dmg: 12, ang: 84, bkb: 38, kbg: 88 }),
      hb([18, 21], { bone: 'head', y: 6, r: 4.2, dmg: 8, ang: 88, bkb: 36, kbg: 80 }),
    ],
    sfx: [[15, 'zap']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 6, p: { ...P([0, hs * 0.55], 6, [30, 0.55], [60, 0.5]), head: 10, ...HANG, sy: 0.9, face: 'closed' }, e: 'out' },
      { f: 13, p: { sy: 0.88, face: 'closed' }, e: 'inOut' },
      { f: 15, p: { ...P(UP, 0, [-30, 1.04], [-150, 1.04]), head: 0, sy: 1.08, face: 'shout' }, e: 'out' },
      { f: 22, p: { sy: 1.03, face: 'shout' } },
      { f: 52, p: st, e: 'inOut' },
    ] },
  },
  dsmash: {
    name: 'Bell',
    len: 50,
    charge: { f: 6 },
    hit: [
      hb([14, 16], { x: 6.2, y: 2.4, r: 3.5, dmg: 13, ang: 32, bkb: 38, kbg: 88, dir: 'rel', sweet: true }),
      hb([14, 16], { x: -6.2, y: 2.4, r: 3.5, dmg: 13, ang: 32, bkb: 38, kbg: 88, dir: 'rel', sweet: true }),
      hb([14, 16], { y: 2.6, r: 3.6, dmg: 13, ang: 32, bkb: 38, kbg: 88, dir: 'rel' }),
    ],
    sfx: [[14, 'stomp']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 6, p: { ...P([0, hs * 1.5], 0, [70, 1], [110, 1]), head: -4, legN: [0.5, 2], legF: [-0.5, 2], sy: 1.05, face: 'focus' }, e: 'out' },
      { f: 11, p: { sy: 1.07, face: 'focus' }, e: 'inOut' },
      { f: 14, p: { ...P([0, hs * 0.55], 0, [-20, 1.04], [-160, 1.04]), head: 6, ...HANG, sy: 0.84, face: 'shout' }, e: 'in' },
      { f: 20, p: { sy: 0.9, face: 'shout' }, e: 'out' },
      { f: 50, p: st, e: 'inOut' },
    ] },
  },

  // ---------------------------------------------------------------- air
  nair: {
    name: 'Carousel',
    air: true,
    len: 42,
    landLag: 9,
    autoCancel: [3, 34],
    hit: [
      ...[-6.4, 0, 6.4].map((x) => hb([8, 12], { bone: 'chest', x, y: 0.6, r: 3.3, dmg: 9, ang: 45, bkb: 40, kbg: 80, dir: 'rel' })),
      ...[-6.2, 0, 6.2].map((x) => hb([13, 24], { bone: 'chest', x, y: 0.6, r: 2.9, dmg: 5.5, ang: 50, bkb: 32, kbg: 72, dir: 'rel' })),
    ],
    sfx: [[7, 'whirl']],
    anim: { keys: [
      { f: 0, p: air },
      { f: 7, p: { ...P(H0, 0, [0, 1.02], [180, 1.02]), head: 0, face: 'focus' }, e: 'out' },
      { f: 26, p: { face: 'shout' } },
      { f: 42, p: air, e: 'inOut' },
    ] },
  },
  fair: {
    name: 'Drumbeat',
    air: true,
    len: 44,
    landLag: 13,
    autoCancel: [2, 36],
    hit: [
      hb([12, 14], { bone: 'handN', r: 3.3, dmg: 13, ang: 42, bkb: 38, kbg: 92, sweet: true }),
      hb([12, 14], { bone: 'elbowN', r: 2.6, dmg: 9.5, ang: 46, bkb: 36, kbg: 84 }),
      hb([15, 16], { bone: 'handN', r: 3.0, dmg: 10, ang: 285, bkb: 24, kbg: 70, onlyAir: true }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 9, p: { ...P(H0, -14, [118, 1.02], [-120, 0.8]), head: 4, face: 'focus' }, e: 'out' },
      { f: 12, p: { ...P(H0, 14, [24, 1.05], [-150, 0.9]), head: -8, face: 'shout' }, e: 'in' },
      { f: 16, p: { ...P(H0, 24, [-48, 1.05], [-170, 0.9]), head: -12, face: 'shout' }, e: 'out' },
      { f: 24, p: { face: 'focus' } },
      { f: 44, p: air, e: 'inOut' },
    ] },
  },
  bair: {
    name: 'Afterthought',
    air: true,
    len: 38,
    landLag: 11,
    autoCancel: [3, 29],
    hit: [
      hb([10, 12], { bone: 'handF', x: -0.6, r: 3.3, dmg: 14, ang: 40, bkb: 36, kbg: 94, dir: 'back', sweet: true }),
      hb([10, 12], { bone: 'elbowF', r: 2.6, dmg: 10, ang: 44, bkb: 34, kbg: 86, dir: 'back' }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 7, p: { ...P(H0, 16, [-30, 0.7], [10, 0.7]), head: 0, face: 'focus' }, e: 'out' },
      { f: 10, p: { ...P(H0, -10, [-50, 0.8], [178, 1.06]), head: -8, face: 'shout' }, e: 'out' },
      { f: 17, p: { face: 'focus' } },
      { f: 38, p: air, e: 'inOut' },
    ] },
  },
  uair: {
    name: 'Lamplight',
    air: true,
    len: 39,
    landLag: 11,
    autoCancel: [2, 31],
    hit: [
      hb([9, 11], { bone: 'head', y: 1.8, r: 3.9, dmg: 11, ang: 84, bkb: 38, kbg: 82, sweet: true }),
      hb([12, 17], { bone: 'head', y: 1.4, r: 3.4, dmg: 7, ang: 84, bkb: 36, kbg: 74 }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 6, p: { ...P([0, hs * 0.8], 10, [-50, 0.7], [-120, 0.7]), head: 16, sy: 0.92, face: 'closed' }, e: 'out' },
      { f: 9, p: { ...P(UP, -4, [-84, 1.02], [-96, 1.02]), head: -4, sy: 1.08, face: 'shout' }, e: 'out' },
      { f: 18, p: { sy: 1, face: 'shout' } },
      { f: 39, p: air, e: 'inOut' },
    ] },
  },
  dair: {
    name: 'Anchor',
    air: true,
    len: 52,
    landLag: 19,
    autoCancel: [2, 43],
    vel: [{ f: 5, vy: 0.5, set: true }],
    hit: [
      hb([16, 18], { y: -1, r: 3.7, dmg: 13, ang: 275, bkb: 26, kbg: 82, onlyAir: true, sweet: true }),
      hb([16, 18], { y: -1, r: 3.7, dmg: 12, ang: 60, bkb: 44, kbg: 74, onlyGround: true }),
      hb([19, 26], { y: 0, r: 3.2, dmg: 8, ang: 60, bkb: 38, kbg: 70 }),
    ],
    anim: { keys: [
      { f: 0, p: air },
      { f: 11, p: { ...P([0, hs * 1.3], 0, [50, 0.9], [130, 0.9]), head: 0, legN: [0.5, 2.4], legF: [-0.5, 2.4], sy: 0.9, face: 'focus' }, e: 'out' },
      { f: 16, p: { ...P([0, hs * 0.92], 0, [100, 1.02], [80, 1.02]), head: 6, legN: [0.5, -0.6], legF: [-0.5, -0.6], sy: 1.08, face: 'shout' }, e: 'in' },
      { f: 26, p: { sy: 1.02, face: 'shout' } },
      { f: 52, p: air, e: 'inOut' },
    ] },
  },

  // ---------------------------------------------------------------- specials
  nspecial: {
    name: 'Lamp Sweep',
    special: true,
    len: 58,
    drift: 0.5,
    hit: beamHits(),
    sfx: [[BEAM.from, 'zap']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 12, p: { ...P([-0.8, hs * 0.9], 0, [-70, 0.8], [-110, 0.8]), head: 26, face: 'closed' }, e: 'out' },
      { f: BEAM.from, p: { ...P([-0.6, hs * 0.92], 2, [-40, 0.9], [-140, 0.9]), head: 34, face: 'shout' }, e: 'out' },
      { f: BEAM.to, p: { ...P([-0.6, hs], -8, [-10, 0.9], [-170, 0.9]), head: -22, face: 'shout' }, e: 'inOut' },
      { f: 43, p: { face: 'closed' } },
      { f: 58, p: st, e: 'inOut' },
    ] },
  },
  sspecial: {
    name: 'Round Trip',
    special: true,
    len: 40,
    drift: 0.6,
    hit: [hb([13, 15], { bone: 'handN', r: 2.6, dmg: 3, ang: 60, bkb: 40, kbg: 40 })],
    script: ringScript,
    // One ring: the CPU waits for it to come home.
    ready: (f) => !ringOut(f),
    sfx: [[15, 'spin']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 10, p: { ...P([-1.2, hs * 0.86], -12, [196, 0.95], [-30, 0.8]), head: 6, face: 'focus' }, e: 'out' },
      { f: 15, p: { ...P([1.4, hs * 0.96], 18, [-6, 1.05], [-150, 0.9]), head: -12, face: 'shout' }, e: 'out' },
      { f: 22, p: { face: 'focus' } },
      { f: 40, p: st, e: 'inOut' },
    ] },
  },
  uspecial: climb(true),
  uspecialAir: climb(false),
  dspecial: {
    name: 'Hush',
    special: true,
    len: 40,
    drift: 0.4,
    gravity: 0.4,
    hit: [
      hb([7, 20], { bone: 'chest', r: 8.4, dmg: 0, ang: 0, bkb: 0, kbg: 0, reflect: true }),
      hb([9, 13], { bone: 'chest', r: 7.6, dmg: 6, ang: 38, bkb: 74, kbg: 34, dir: 'rel' }),
    ],
    sfx: [[8, 'spin']],
    anim: { keys: [
      { f: 0, p: st },
      { f: 5, p: { ...P([0, hs * 0.8], 6, [20, 0.45], [60, 0.45]), head: 10, sy: 0.93, face: 'closed' }, e: 'out' },
      { f: 9, p: { ...P([0, hs * 1.05], 0, [20, 1.03], [160, 1.03]), head: -4, sy: 1.04, face: 'closed' }, e: 'out' },
      { f: 21, p: { sy: 1, face: 'closed' } },
      { f: 40, p: st, e: 'inOut' },
    ] },
  },

  // ---------------------------------------------------------------- grabs, throws, ledge, getup
  ...grabs,
  pummel: {
    name: 'Tap',
    len: 18,
    pummel: { f: 4, dmg: 1.4 },
    hit: [],
    anim: { keys: [
      { f: 0, p: { ...P(H0, 2, [-8, 0.86], [0, 0.8]), head: -8, ...HANG } },
      { f: 4, p: { torso: 16, head: 24, face: 'shout' }, e: 'out' },
      { f: 18, p: { torso: 2, head: -8 }, e: 'inOut' },
    ] },
  },
  ...throws,
  ledgeAttack: {
    name: 'Ledge Attack',
    len: 55,
    hit: [
      hb([24, 26], { bone: 'handN', r: 3.1, dmg: 9, ang: 45, bkb: 90, kbg: 20 }),
      hb([24, 26], { bone: 'elbowN', r: 2.5, dmg: 9, ang: 45, bkb: 90, kbg: 20 }),
    ],
    anim: { keys: [
      { f: 0, p: { hip: [-0.4, 4.2], torso: 12, head: -16, armN: [3.4, 14], armF: [2.6, 14], ...LIFT } },
      { f: 14, p: { ...P([-1.2, hs * 0.7], 20, [-20, 0.8], [-40, 0.8]), head: -10, ...HANG }, e: 'out' },
      { f: 20, p: { ...P([-1, hs * 0.7], -8, [170, 0.95], [-50, 0.8]), face: 'focus' }, e: 'inOut' },
      { f: 24, p: { ...P([1, hs * 0.6], 26, [-14, 1.05], [-80, 0.8]), head: -14, face: 'shout' }, e: 'out' },
      { f: 33, p: { face: 'shout' } },
      { f: 55, p: st, e: 'inOut' },
    ] },
  },
  getupAttack: {
    name: 'Getup Attack',
    len: 45,
    intan: [[1, 23]],
    hit: [
      hb([18, 22], { bone: 'handN', r: 3, dmg: 7, ang: 48, dir: 'rel', bkb: 80, kbg: 48 }),
      hb([18, 22], { bone: 'handF', r: 3, dmg: 7, ang: 48, dir: 'rel', bkb: 80, kbg: 48 }),
    ],
    anim: { keys: [
      { f: 0, p: { hip: [0, 1.6], torso: 0, head: 10, rot: -90, armN: { a: [150, 20] }, armF: { a: [120, 40] }, ...LIFT } },
      { f: 12, p: { ...P([0, hs * 0.55], 10, [30, 0.6], [150, 0.6]), head: -6, rot: 0, ...HANG, face: 'focus' }, e: 'out' },
      { f: 18, p: { ...P([0, hs * 0.6], 0, [-24, 1.04], [-156, 1.04]), head: 0, face: 'shout' }, e: 'out' },
      { f: 26, p: { face: 'focus' } },
      { f: 45, p: st, e: 'inOut' },
    ] },
  },
};

/** Take n frames out of a move's wind-up. Everything from the first hit on comes that much sooner. */
function sooner(id: string, n: number, land = 0): void {
  const mv = moves[id];
  const start = Math.min(...mv.hit.map((h) => h.f[0]));
  const at = (f: number) => (f < start ? Math.round((f * (start - n)) / start) : f - n);
  moves[id] = {
    ...mv,
    len: mv.len - n,
    hit: mv.hit.map((h) => ({ ...h, f: [at(h.f[0]), at(h.f[1])] as const })),
    anim: { ...mv.anim, keys: mv.anim.keys.map((k) => ({ ...k, f: at(k.f) })) },
    ...(mv.charge ? { charge: { ...mv.charge, f: Math.max(2, at(mv.charge.f)) } } : {}),
    ...(mv.sfx ? { sfx: mv.sfx.map(([f, name]) => [at(f), name] as const) } : {}),
    ...(mv.vel ? { vel: mv.vel.map((v) => ({ ...v, f: Math.max(1, at(v.f)) })) } : {}),
    ...(mv.autoCancel ? { autoCancel: [mv.autoCancel[0], mv.autoCancel[1] - n] as const } : {}),
    ...(mv.landLag ? { landLag: mv.landLag - land } : {}),
  };
}
// The CPU games showed him swinging too late to beat anyone, so the wind-ups were cut.
for (const [id, n, land] of [['ftilt', 2, 0], ['utilt', 2, 0], ['dtilt', 1, 0], ['dashAttack', 1, 0], ['fsmash', 3, 0], ['usmash', 4, 0], ['dsmash', 4, 0], ['nair', 2, 3], ['fair', 3, 4], ['bair', 3, 3], ['uair', 3, 3], ['dair', 2, 5]] as const) sooner(id, n, land);

// ---------------------------------------------------------------- moving without legs

const loop = (len: number, a: Pose, b: Pose): AnimDef => ({ loop: len, keys: [{ f: 0, p: a, e: 'inOut' }, { f: len / 2, p: b, e: 'inOut' }, { f: len, p: a, e: 'inOut' }] });
const anims: Partial<Record<AnimId, AnimDef>> = {
  ...endings('vesper', rig, st),
  idle: loop(110, st, { ...st, ...P([0, hs + 0.45], 2, [-50, 0.74], [-66, 0.68]), head: -1 }),
  entrance: { keys: [{ f: 0, p: st }] },
  walk: loop(48, { ...P([0.2, hs], 9, [-58, 0.76], [-96, 0.74]), head: -7, ...HANG }, { ...P([0.2, hs + 0.35], 11, [-72, 0.76], [-82, 0.74]), head: -8, ...HANG }),
  dash: { keys: [
    { f: 0, p: { ...P([-0.4, hs * 0.86], -8, [-90, 0.8], [-110, 0.8]), head: 4, ...HANG, face: 'focus' } },
    { f: 6, p: { ...P([0.8, hs * 0.92], 30, [-150, 0.95], [-165, 0.95]), head: -24, face: 'focus' }, e: 'out' },
    { f: 16, p: { ...P([0.6, hs * 0.96], 24, [-140, 0.92], [-155, 0.92]), head: -19 }, e: 'inOut' },
  ] },
  run: loop(36, { ...P([0.6, hs * 0.96], 24, [-140, 0.92], [-155, 0.92]), head: -19, ...HANG }, { ...P([0.6, hs * 1.04], 22, [-150, 0.94], [-146, 0.92]), head: -17, ...HANG }),
  runBrake: { keys: [
    { f: 0, p: { ...P([-0.6, hs * 0.9], -18, [-10, 0.9], [-30, 0.9]), head: 10, ...HANG } },
    { f: 12, p: st, e: 'inOut' },
  ] },
  turn: { keys: [{ f: 0, p: st }] },
  teeter: loop(40, { ...st, torso: 14 }, { ...st, torso: -4 }),
  crouch: loop(80, cr, { ...cr, ...P([0, hs * 0.58], 11, [-32, 0.62], [-48, 0.6]) }),
  jumpSquat: { keys: [{ f: 0, p: { ...st, hip: [0, hs * 0.85] } }, { f: 3, p: { ...P([0, hs * 0.55], 6, [-100, 0.8], [-120, 0.8]), head: -4, ...HANG, sy: 0.86 }, e: 'out' }] },
  jump: { keys: [
    { f: 0, p: { ...P(H0, 2, [-80, 1], [-100, 1]), head: -2, ...LIFT, sy: 1.08 } },
    { f: 14, p: { ...air, sy: 1 }, e: 'out' },
  ] },
  doubleJump: { keys: [
    { f: 0, p: { ...P([0, hs * 0.8], 0, [30, 0.9], [150, 0.9]), head: -4, ...LIFT, rot: 0, sy: 0.88 } },
    { f: 7, p: { ...P(H0, 0, [-80, 1], [-100, 1]), head: 0, sy: 1.1 }, e: 'out' },
    { f: 24, p: air, e: 'inOut' },
  ] },
  fall: loop(70, { ...P(H0, 2, [22, 0.85], [160, 0.8]), head: 3, ...LIFT }, { ...P(H0, -1, [34, 0.85], [148, 0.8]), head: 1, ...LIFT }),
  land: { keys: [{ f: 0, p: { ...P([0, hs * 0.6], 4, [-10, 0.8], [-170, 0.8]), head: -4, ...HANG, sy: 0.86 } }, { f: 9, p: st, e: 'outBack' }] },
  shield: { keys: [
    { f: 0, p: st },
    { f: 3, p: { ...P([-0.3, hs * 0.8], 4, [20, 0.5], [40, 0.5]), head: 6, ...HANG, face: 'focus' }, e: 'out' },
    { f: 41, p: st, e: 'inOut' },
  ] },
};

export const VESPER: CharacterDef = {
  id: 'vesper',
  name: 'VESPER',
  tagline: 'Evening lamp. Slow hands, long light.',
  rig,
  attrs: {
    weight: 116,
    walk: 0.94,
    walkAccel: 0.09,
    dashInit: 1.9,
    dashFrames: 13,
    run: 1.78,
    runAccel: 0.13,
    traction: 0.1,
    airSpeed: 1.16,
    airAccel: 0.07,
    airFriction: 0.012,
    gravity: 0.086,
    fall: 1.52,
    fastFall: 2.43,
    fullHop: 33,
    shortHop: 16,
    dJump: 30,
    jumps: 1,
    height: 17.4,
    width: 3.9,
    landLag: 3,
    shieldR: 12.4,
    rollDist: 27,
  },
  look: { head: 'wide', chest: 3.3, waist: 2.6, limb: 1.5, hand: 2, foot: 1.6, parts: [], eyes: 'visor' },
  palettes: [
    { name: 'Dusk', main: '#1f5f86', accent: '#3fa79a', skin: '#c08a45', dark: '#152a4a', light: '#fff0cc', eye: '#081018', glow: '#ffb347' },
    { name: 'Ember', main: '#a8622a', accent: '#d3a452', skin: '#8d9299', dark: '#4a2320', light: '#fff0dc', eye: '#180c06', glow: '#ff8a3c' },
    { name: 'Moss', main: '#50702f', accent: '#a3b15a', skin: '#b98a4a', dark: '#1d3326', light: '#fbffe0', eye: '#0c1408', glow: '#e4f07a' },
    { name: 'Frost', main: '#7f9ab8', accent: '#c9d8e2', skin: '#8f959c', dark: '#34465f', light: '#ffffff', eye: '#0c141e', glow: '#a8dcff' },
    { name: 'Basalt', main: '#3d4148', accent: '#6c727a', skin: '#c08a45', dark: '#1b1d21', light: '#ffeede', eye: '#0a0a0c', glow: '#ff6f4a' },
    { name: 'Plum', main: '#65416f', accent: '#a8788f', skin: '#c9a05a', dark: '#2a1c3a', light: '#fff0f6', eye: '#120a16', glow: '#ffc27a' },
  ],
  anims,
  moves,
  ai: { aggression: 0.5, range: 17, zoner: true, upBx: 45, upBy: 85, sideBRecovery: false },
};
