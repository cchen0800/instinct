// BLAZE: the all-rounder. Middle weight, fire on his strong hits, a bouncing fireball,
// a meteor punch in the air, and a multi-hit rising uppercut to recover.
// Speeds, jumps and the timing of every normal move copy Mario in Ultimate (docs/smash-reference.md, section 3.1).
import { endings } from './endings.ts';
import type { CharacterDef, MoveDef, Pose, RigDef } from '../sim/types.ts';
import { airPose, body, crouchPose, hb, kick, reach, stancePose, standardGetupAttack, standardGrabs, standardLedgeAttack, standardThrows } from './common.ts';

const rig: RigDef = { thigh: 3.0, shin: 2.9, torso: 4.3, neck: 0.4, headR: 2.75, upperArm: 2.75, forearm: 2.6, weapon: 0 };
const { L, A, hs, sh } = body(rig);
const st = stancePose(rig);
const air = airPose(rig);
const cr = crouchPose(rig);
const S = sh(hs);

type P2 = readonly [number, number];
/** Hand target at full reach from the shoulder (0 = forward, 90 = up). */
const R = (hip: P2, torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);
/** Foot target at full reach from the hip (0 = forward, -90 = down, 180 = back). */
const K = (hip: P2, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => kick(rig, hip, ang, ext, side);

const AIR_HIP: P2 = [0, hs];
/** The up air lifts the hips and tips the body back, so the kick passes over his head. */
const UAIR_HIP: [number, number] = [0, hs + 3.4];

const fireball = {
  id: 'ember',
  r: 2.0,
  life: 71,
  speed: 1.6,
  ang: -18,
  gravity: 0.11,
  maxFall: 2.2,
  bounce: 1.35,
  look: 'fireball' as const,
  color: '#ff7a1a',
  hit: { dmg: 5, ang: 361, bkb: 35, kbg: 20, fx: 'fire' as const, hitlag: 0.6 },
};

// Hip positions reused by a move's keys.
const J1: P2 = [0.7, hs * 0.9];
const J2: P2 = [1.0, hs * 0.88];
const J3: P2 = [-0.3, hs * 0.97];
const FT: P2 = [-0.7, hs * 0.96];
const UT: P2 = [0, hs * 0.97];
const DT: P2 = [-0.8, L * 0.42];
const DA: P2 = [0.4, L * 0.46];
const FS0: P2 = [-1.3, hs * 0.85];
const FS1: P2 = [1.7, hs * 0.84];
const US0: P2 = [0, L * 0.6];
const US1: P2 = [0, hs * 1.03];
const DS: P2 = [0, L * 0.42];
const NB: P2 = [0.9, hs * 0.9];

const moves: Record<string, MoveDef> = {
  // ---------------------------------------------------------------- ground
  jab1: {
    name: 'Jab',
    len: 19,
    chain: [{ into: 'jab2', from: 5, to: 19, on: 'attack' }],
    hit: [
      hb([2, 3], { bone: 'handN', r: 2.3, dmg: 2.2, ang: 361, bkb: 20, kbg: 30, hitlag: 1.8 }),
      hb([2, 3], { bone: 'elbowN', r: 1.9, dmg: 2.2, ang: 180, bkb: 15, kbg: 20, hitlag: 1.8 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 2, p: { hip: J1, torso: 18, head: -14, armN: R(J1, 18, -6), armF: [A * 0.15, S - 0.6], legN: [L * 0.46, 0], legF: [-L * 0.36, 0], face: 'focus' }, e: 'out' },
        { f: 6, p: { face: 'focus' } },
        { f: 19, p: st, e: 'inOut' },
      ],
    },
  },
  jab2: {
    name: 'Jab',
    len: 21,
    chain: [{ into: 'jab3', from: 6, to: 21, on: 'attack' }],
    hit: [
      hb([2, 3], { bone: 'handF', r: 2.3, dmg: 1.7, ang: 361, bkb: 20, kbg: 30, hitlag: 1.2 }),
      hb([2, 3], { bone: 'elbowF', r: 1.9, dmg: 1.7, ang: 180, bkb: 15, kbg: 15, hitlag: 1.2 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: J1, torso: 18, armN: [A * 0.55, S - 1.2], armF: [A * 0.15, S - 0.6] } },
        { f: 2, p: { hip: J2, torso: 24, head: -16, armN: [A * 0.2, S - 1.0], armF: R(J2, 24, -6, 1.04, 'F'), legN: [L * 0.5, 0], face: 'focus' }, e: 'out' },
        { f: 7, p: { face: 'focus' } },
        { f: 21, p: st, e: 'inOut' },
      ],
    },
  },
  jab3: {
    name: 'Jab Finisher',
    len: 33,
    hit: [
      hb([3, 4], { bone: 'footN', r: 2.6, dmg: 4, ang: 361, bkb: 60, kbg: 80, hitlag: 2 }),
      hb([3, 4], { bone: 'kneeN', r: 2.0, dmg: 4, ang: 361, bkb: 60, kbg: 80, hitlag: 2 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: J2, torso: 22, armN: [A * 0.2, S - 1.0], armF: [A * 0.7, S - 0.9] } },
        { f: 2, p: { hip: [0.2, hs * 0.96], torso: 2, head: 4, legN: [L * 0.38, L * 0.6], legF: [-L * 0.25, 0], armN: [-A * 0.25, S - 1.2], armF: [A * 0.4, S - 0.5] }, e: 'out' },
        { f: 3, p: { hip: J3, torso: -18, head: 14, legN: K(J3, 8), legF: [-L * 0.25, 0], armN: [-A * 0.6, S - 1.6], armF: [A * 0.3, S - 0.4], face: 'shout' }, e: 'out' },
        { f: 9, p: { face: 'shout' } },
        { f: 19, p: { hip: [0, hs * 0.95], torso: 4, head: -4, legN: [L * 0.35, 0.1], legF: [-L * 0.3, 0] }, e: 'inOut' },
        { f: 33, p: st, e: 'inOut' },
      ],
    },
  },
  ftilt: {
    name: 'Side Kick',
    len: 25,
    hit: [
      hb([5, 7], { bone: 'footN', r: 2.8, dmg: 7, ang: 361, bkb: 55, kbg: 70 }),
      hb([5, 7], { bone: 'kneeN', r: 2.2, dmg: 7, ang: 361, bkb: 55, kbg: 70 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 3, p: { hip: [-0.2, hs * 0.96], torso: -4, head: 4, legN: [L * 0.42, L * 0.62], legF: [-L * 0.25, 0], armN: [-A * 0.15, S - 1.0], armF: [A * 0.45, S - 0.3] }, e: 'out' },
        { f: 5, p: { hip: FT, torso: -24, head: 18, legN: K(FT, 4, 1.05), legF: [-L * 0.3, 0], armN: [-A * 0.6, S - 1.7], armF: [A * 0.35, S - 0.4], face: 'shout' }, e: 'out' },
        { f: 10, p: { face: 'shout' } },
        { f: 17, p: { hip: [0, hs * 0.96], torso: 0, head: 0, legN: [L * 0.4, L * 0.35] }, e: 'inOut' },
        { f: 25, p: st, e: 'inOut' },
      ],
    },
  },
  utilt: {
    name: 'Flame Swipe',
    len: 29,
    hit: [
      hb([5, 11], { bone: 'handN', r: 2.8, dmg: 5.5, ang: 96, bkb: 28, kbg: 130 }),
      hb([5, 11], { bone: 'elbowN', r: 2.2, dmg: 5.5, ang: 96, bkb: 28, kbg: 130 }),
    ],
    trail: { bone: 'handN', f: [4, 12], color: '#ffb347' },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 3, p: { hip: [0, hs * 0.82], torso: 24, head: -10, armN: R([0, hs * 0.82], 24, -50, 0.9), armF: [-A * 0.2, S - 1.0], face: 'focus' }, e: 'out' },
        { f: 5, p: { hip: UT, torso: 4, head: -14, armN: R(UT, 4, 55), armF: [-A * 0.4, S - 1.2], face: 'shout' }, e: 'out' },
        { f: 8, p: { torso: -8, head: -20, armN: R(UT, -8, 95), face: 'shout' } },
        { f: 11, p: { torso: -14, armN: R(UT, -14, 140, 1.02), face: 'shout' } },
        { f: 29, p: st, e: 'inOut' },
      ],
    },
  },
  dtilt: {
    name: 'Low Sweep',
    len: 27,
    hit: [
      hb([5, 7], { bone: 'footN', r: 2.6, dmg: 7, ang: 80, bkb: 35, kbg: 80, sweet: true }),
      hb([5, 7], { bone: 'kneeN', r: 2.0, dmg: 5, ang: 80, bkb: 35, kbg: 80 }),
    ],
    anim: {
      keys: [
        { f: 0, p: cr },
        { f: 3, p: { hip: [-0.8, L * 0.45], torso: 36, legN: [L * 0.25, L * 0.3], armN: [A * 0.55, 0.6], armF: [A * 0.3, 0.6] }, e: 'out' },
        { f: 5, p: { hip: DT, torso: 40, legN: K(DT, -8, 1.05), legF: [-L * 0.35, 0], armN: [A * 0.6, 0.5], armF: [A * 0.35, 0.5], face: 'focus' }, e: 'out' },
        { f: 10, p: { face: 'focus' } },
        { f: 27, p: cr, e: 'inOut' },
      ],
    },
  },
  dashAttack: {
    name: 'Slide Kick',
    len: 37,
    edgeStop: true,
    traction: 0.8,
    vel: [{ f: 2, vx: 2.0, set: true }],
    hit: [
      hb([6, 9], { bone: 'footN', r: 3.0, dmg: 8, ang: 50, bkb: 100, kbg: 43, sweet: true, hitlag: 1.25 }),
      hb([6, 9], { bone: 'kneeN', r: 2.3, dmg: 8, ang: 50, bkb: 100, kbg: 43, hitlag: 1.25 }),
      hb([10, 25], { bone: 'footN', r: 2.5, dmg: 6, ang: 48, bkb: 100, kbg: 30 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: [0.6, hs * 0.86], torso: 22, head: -18, legN: [L * 0.5, 0], legF: [-L * 0.5, L * 0.3], armN: [-A * 0.5, S - 2], armF: [A * 0.6, S - 1] } },
        { f: 5, p: { hip: DA, torso: -32, head: 26, legN: K(DA, -10, 1.05), legF: [-L * 0.1, L * 0.35], armN: [-A * 0.8, L * 0.5 + 1], armF: [-A * 0.5, L * 0.5 + 2.5], face: 'shout' }, e: 'out' },
        { f: 25, p: { face: 'shout' } },
        { f: 30, p: { hip: [0, L * 0.6], torso: 10, head: 0, legN: [L * 0.4, 0], legF: [-L * 0.3, 0], armN: [A * 0.4, L * 0.6 + 3], armF: [-A * 0.2, L * 0.6 + 3.5] }, e: 'inOut' },
        { f: 37, p: st, e: 'inOut' },
      ],
    },
  },
  fsmash: {
    name: 'Flame Palm',
    len: 47,
    charge: { f: 5 },
    hit: [
      hb([15, 17], { bone: 'handN', x: 0.6, r: 3.4, dmg: 17.8, ang: 361, bkb: 25, kbg: 100, fx: 'fire', sweet: true }),
      hb([15, 17], { bone: 'elbowN', r: 2.4, dmg: 14.7, ang: 361, bkb: 25, kbg: 105 }),
    ],
    sfx: [[15, 'fire']],
    trail: { bone: 'handN', f: [13, 17], color: '#ff9a2a', width: 3 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 5, p: { hip: FS0, torso: -22, head: 14, armN: R(FS0, -22, -112, 0.7), armF: R(FS0, -22, 5, 0.85, 'F'), legN: [L * 0.48, 0], legF: [-L * 0.5, 0], face: 'focus' }, e: 'out' },
        { f: 12, p: { hip: [-1.5, hs * 0.84], torso: -26, face: 'focus' }, e: 'inOut' },
        { f: 15, p: { hip: FS1, torso: 30, head: -26, armN: R(FS1, 30, -6, 1.06), armF: [-A * 0.55, S - 1.6], legN: [L * 0.72, 0], legF: [-L * 0.5, 0], face: 'shout' }, e: 'out' },
        { f: 23, p: { face: 'shout' } },
        { f: 35, p: { hip: [0.6, hs * 0.9], torso: 14, armN: [A * 0.7, S - 1.2] }, e: 'inOut' },
        { f: 47, p: st, e: 'inOut' },
      ],
    },
  },
  usmash: {
    name: 'Rising Flame',
    len: 39,
    charge: { f: 6 },
    hit: [
      hb([9, 12], { bone: 'handN', r: 3.4, dmg: 14, ang: 83, bkb: 32, kbg: 94, fx: 'fire', sweet: true }),
      hb([9, 12], { bone: 'head', r: 2.9, dmg: 14, ang: 83, bkb: 32, kbg: 94, fx: 'fire' }),
      hb([9, 12], { bone: 'elbowN', r: 2.3, dmg: 13, ang: 83, bkb: 32, kbg: 94 }),
    ],
    sfx: [[9, 'fire']],
    trail: { bone: 'handN', f: [8, 13], color: '#ffb347', width: 3 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 6, p: { hip: US0, torso: 26, head: -8, armN: [A * 0.45, L * 0.6 + 1.6], armF: [A * 0.25, L * 0.6 + 1.3], legN: [L * 0.38, 0], legF: [-L * 0.38, 0], face: 'focus' }, e: 'out' },
        { f: 9, p: { hip: US1, torso: -4, head: -16, armN: R(US1, -4, 86, 1.05), armF: R(US1, -4, 100, 1.0, 'F'), legN: [L * 0.2, 0], legF: [-L * 0.22, 0], sy: 1.05, face: 'shout' }, e: 'out' },
        { f: 14, p: { sy: 1, face: 'shout' } },
        { f: 26, p: { hip: [0, hs * 0.9], torso: 6, armN: [A * 0.5, S], armF: [A * 0.2, S] }, e: 'inOut' },
        { f: 39, p: st, e: 'inOut' },
      ],
    },
  },
  dsmash: {
    name: 'Breaker Sweep',
    len: 43,
    charge: { f: 2 },
    hit: [
      hb([5, 6], { bone: 'footN', r: 3.0, dmg: 10, ang: 32, bkb: 30, kbg: 100 }),
      hb([5, 6], { bone: 'kneeN', r: 2.3, dmg: 10, ang: 32, bkb: 30, kbg: 100 }),
      hb([14, 15], { bone: 'footF', r: 3.0, dmg: 12, ang: 30, bkb: 30, kbg: 100, dir: 'back', group: 1 }),
      hb([14, 15], { bone: 'kneeF', r: 2.3, dmg: 12, ang: 30, bkb: 30, kbg: 100, dir: 'back', group: 1 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 2, p: { hip: DS, torso: 58, head: -30, armN: [A * 0.55, 0.2], armF: [A * 0.3, 0.2], legN: [L * 0.3, L * 0.2], legF: [-L * 0.3, 0.2], face: 'focus' }, e: 'out' },
        { f: 5, p: { legN: K(DS, -4, 1.05), legF: [-L * 0.2, 0.3], face: 'shout' }, e: 'out' },
        { f: 9, p: { legN: [L * 0.4, 0.6], legF: [-L * 0.3, 0.8] }, e: 'inOut' },
        { f: 14, p: { legN: [L * 0.2, 0.4], legF: K(DS, 184, 1.05, 'F'), face: 'shout' }, e: 'out' },
        { f: 19, p: { face: 'shout' } },
        { f: 30, p: { hip: [0, L * 0.6], torso: 25, legN: [L * 0.35, 0], legF: [-L * 0.35, 0], armN: [A * 0.5, L * 0.6 + 2.5], armF: [A * 0.3, L * 0.6 + 3] }, e: 'inOut' },
        { f: 43, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- air
  nair: {
    name: 'Flying Kick',
    air: true,
    len: 45,
    landLag: 6,
    autoCancel: [3, 38],
    hit: [
      hb([3, 5], { bone: 'footN', r: 2.9, dmg: 8, ang: 361, bkb: 20, kbg: 100, sweet: true }),
      hb([3, 5], { bone: 'kneeN', r: 2.4, dmg: 8, ang: 361, bkb: 20, kbg: 100 }),
      hb([6, 27], { bone: 'footN', r: 2.5, dmg: 5, ang: 361, bkb: 13, kbg: 90 }),
      hb([6, 27], { bone: 'kneeN', r: 2.1, dmg: 5, ang: 361, bkb: 13, kbg: 90 }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 3, p: { hip: AIR_HIP, torso: -16, head: 10, legN: K(AIR_HIP, -12, 1.05), legF: [-L * 0.05, L * 0.6], armN: [-A * 0.6, S + 0.5], armF: [-A * 0.4, S + 1.5], face: 'shout' }, e: 'out' },
        { f: 27, p: { torso: -10, head: 8, legN: K(AIR_HIP, -18, 1.02) } },
        { f: 45, p: air, e: 'inOut' },
      ],
    },
  },
  fair: {
    name: 'Meteor Fist',
    air: true,
    len: 59,
    landLag: 17,
    autoCancel: [3, 42],
    hit: [
      hb([16, 16], { bone: 'handN', r: 3.0, dmg: 12, ang: 361, bkb: 30, kbg: 80 }),
      hb([17, 20], { bone: 'handN', r: 3.2, dmg: 14, ang: 280, bkb: 32, kbg: 78, fx: 'fire', sweet: true }),
      hb([21, 21], { bone: 'handN', r: 2.8, dmg: 10, ang: 361, bkb: 20, kbg: 80 }),
      hb([16, 21], { bone: 'elbowN', r: 2.2, dmg: 10, ang: 361, bkb: 20, kbg: 80 }),
    ],
    trail: { bone: 'handN', f: [15, 22], color: '#ff8a2a', width: 3 },
    sfx: [[17, 'fire']],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 8, p: { hip: AIR_HIP, torso: -20, head: 14, armN: R(AIR_HIP, -20, 125, 1.0), armF: [-A * 0.5, S], legN: [L * 0.3, L * 0.25], legF: [-L * 0.2, L * 0.15], face: 'focus' }, e: 'out' },
        { f: 14, p: { torso: -24, armN: R(AIR_HIP, -24, 140, 1.02), face: 'focus' }, e: 'inOut' },
        { f: 16, p: { torso: 6, armN: R(AIR_HIP, 6, 60, 1.05), face: 'shout' }, e: 'in' },
        { f: 18, p: { torso: 24, head: -10, armN: R(AIR_HIP, 24, -5, 1.06), legN: [L * 0.5, L * 0.3], face: 'shout' } },
        { f: 21, p: { torso: 32, armN: R(AIR_HIP, 32, -55, 1.04), face: 'shout' } },
        { f: 34, p: { torso: 10, armN: [A * 0.4, S] }, e: 'inOut' },
        { f: 59, p: air, e: 'inOut' },
      ],
    },
  },
  bair: {
    name: 'Back Dropkick',
    air: true,
    len: 33,
    landLag: 6,
    autoCancel: [6, 18],
    hit: [
      hb([6, 7], { bone: 'footN', r: 3.0, dmg: 10.5, ang: 361, dir: 'back', bkb: 12, kbg: 106, sweet: true }),
      hb([6, 7], { bone: 'footF', r: 2.8, dmg: 10.5, ang: 361, dir: 'back', bkb: 12, kbg: 106 }),
      hb([8, 10], { bone: 'footN', r: 2.5, dmg: 7, ang: 361, dir: 'back', bkb: 7, kbg: 90 }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 4, p: { hip: AIR_HIP, torso: 18, head: -10, legN: [-L * 0.15, L * 0.6], legF: [-L * 0.05, L * 0.5], armN: [A * 0.6, S], armF: [A * 0.4, S + 0.6] }, e: 'out' },
        { f: 6, p: { torso: 36, head: -26, legN: K(AIR_HIP, 190, 1.05), legF: K(AIR_HIP, 202, 1.0, 'F'), armN: [A * 0.75, S - 1.0], armF: [A * 0.6, S - 0.4], face: 'shout' }, e: 'out' },
        { f: 11, p: { face: 'shout' } },
        { f: 20, p: { torso: 12, legN: [-L * 0.3, L * 0.45], legF: [-L * 0.2, L * 0.3] }, e: 'inOut' },
        { f: 33, p: air, e: 'inOut' },
      ],
    },
  },
  uair: {
    name: 'Scissor Kick',
    air: true,
    len: 30,
    landLag: 6,
    autoCancel: [1, 16],
    hit: [
      hb([4, 7], { bone: 'footN', r: 2.9, dmg: 7, ang: 75, bkb: 10, kbg: 135, sweet: true }),
      hb([4, 7], { bone: 'kneeN', r: 2.3, dmg: 7, ang: 75, bkb: 10, kbg: 135 }),
    ],
    trail: { bone: 'footN', f: [3, 9], color: '#ffd27a' },
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 3, p: { hip: [0, hs + 1.8], rot: -14, torso: -4, head: 6, legN: [L * 0.45, hs + 1.6], legF: [-L * 0.1, L * 0.5], armN: [-A * 0.3, S + 0.8], armF: [A * 0.4, S + 0.6] }, e: 'out' },
        { f: 4, p: { hip: UAIR_HIP, rot: -34, torso: -8, head: 14, legN: K(UAIR_HIP, 38, 1.05), legF: [L * 0.1, L * 0.7], face: 'shout' }, e: 'out' },
        { f: 6, p: { rot: -46, legN: K(UAIR_HIP, 56, 1.05), face: 'shout' } },
        { f: 8, p: { rot: -40, legN: K(UAIR_HIP, 92, 1.03), legF: [L * 0.35, L * 0.75], face: 'shout' } },
        { f: 16, p: { hip: AIR_HIP, rot: 0, torso: 0, head: 0, legN: [-L * 0.1, L * 0.3], legF: [L * 0.1, L * 0.2] }, e: 'inOut' },
        { f: 30, p: air, e: 'inOut' },
      ],
    },
  },
  dair: {
    name: 'Ember Drill',
    air: true,
    len: 37,
    landLag: 15,
    autoCancel: [5, 32],
    hit: [
      hb([5, 6], { bone: 'footN', r: 3.0, dmg: 1.4, ang: 270, bkb: 0, kbg: 0, link: true, group: 0 }),
      hb([7, 8], { bone: 'footN', r: 3.0, dmg: 1.4, ang: 270, bkb: 0, kbg: 0, link: true, group: 1 }),
      hb([9, 10], { bone: 'footN', r: 3.0, dmg: 1.4, ang: 270, bkb: 0, kbg: 0, link: true, group: 2 }),
      hb([11, 12], { bone: 'footN', r: 3.0, dmg: 1.4, ang: 270, bkb: 0, kbg: 0, link: true, group: 3 }),
      hb([13, 14], { bone: 'footN', r: 3.0, dmg: 1.4, ang: 270, bkb: 0, kbg: 0, link: true, group: 4 }),
      hb([23, 24], { bone: 'footN', r: 3.4, dmg: 5.5, ang: 75, bkb: 80, kbg: 100, fx: 'fire', group: 5 }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 4, p: { hip: AIR_HIP, torso: 0, head: 0, legN: [0.4, -0.4], legF: [-0.2, -0.2], armN: [A * 0.2, S + A * 0.9], armF: [-A * 0.2, S + A * 0.85], sx: 1, face: 'focus' }, e: 'out' },
        ...[6, 8, 10, 12, 14, 16, 18, 20].map((f, i) => ({ f, p: { sx: [0.2, -1, 0.2, 1][i % 4], face: 'focus' as const } as Pose })),
        { f: 22, p: { sx: 1, legN: [0.4, -0.4], face: 'focus' } },
        { f: 23, p: { sx: 1, torso: 10, legN: K(AIR_HIP, -60, 1.05), legF: [-L * 0.2, L * 0.3], armN: [-A * 0.3, S + 1], face: 'shout' }, e: 'out' },
        { f: 28, p: { face: 'shout' } },
        { f: 37, p: air, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- specials
  nspecial: {
    name: 'Ember',
    special: true,
    len: 49,
    landLag: 10,
    hit: [],
    shoot: [[17, fireball]],
    sfx: [[16, 'fire']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 9, p: { hip: [-0.5, hs * 0.92], torso: -12, head: 8, armN: R([-0.5, hs * 0.92], -12, -118, 0.72), armF: [A * 0.55, S - 0.6], face: 'focus' }, e: 'out' },
        { f: 16, p: { hip: NB, torso: 22, head: -16, armN: R(NB, 22, -10, 1.05), armF: [-A * 0.3, S - 1.2], face: 'shout' }, e: 'out' },
        { f: 27, p: { face: 'shout' } },
        { f: 49, p: st, e: 'inOut' },
      ],
    },
  },
  sspecial: {
    name: 'Comet Kick',
    special: true,
    len: 47,
    landLag: 14,
    oncePerAir: true,
    edgeStop: false,
    gravity: 0.35,
    drift: 0,
    vel: [{ f: 10, vx: 2.5, set: true }, { f: 24, vx: 1.2, set: true }],
    script: (f, frame) => {
      if (frame === 10 && !f.grounded) f.vy = 0.9;
    },
    hit: [
      hb([12, 22], { bone: 'footN', r: 3.0, dmg: 9, ang: 40, bkb: 55, kbg: 70, fx: 'fire', sweet: true }),
      hb([12, 22], { bone: 'kneeN', r: 2.4, dmg: 8, ang: 40, bkb: 55, kbg: 65, fx: 'fire' }),
    ],
    trail: { bone: 'footN', f: [10, 24], color: '#ff6a1a', width: 3 },
    sfx: [[10, 'fire']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 8, p: { hip: [-0.6, L * 0.55], torso: 18, head: -10, legN: [L * 0.3, 0], legF: [-L * 0.4, 0], armN: [-A * 0.5, L * 0.55 + 3], armF: [-A * 0.6, L * 0.55 + 4], face: 'focus' }, e: 'out' },
        { f: 12, p: { hip: AIR_HIP, torso: -28, head: 20, legN: K(AIR_HIP, 6, 1.05), legF: [-L * 0.1, L * 0.45], armN: [-A * 0.8, S + 0.2], armF: [-A * 0.6, S + 1.2], face: 'shout' }, e: 'out' },
        { f: 24, p: { face: 'shout' } },
        { f: 34, p: { ...air, torso: 0 }, e: 'inOut' },
        { f: 47, p: air, e: 'inOut' },
      ],
    },
  },
  uspecial: {
    name: 'Rising Blaze',
    special: true,
    len: 36,
    helpless: true,
    helplessLand: 30,
    ledgeFrom: 16,
    drift: 0.55,
    intan: [[3, 6]],
    edgeStop: false,
    vel: [{ f: 3, vy: 2.75, set: true }, { f: 3, vx: 0.55, set: true }],
    hit: [
      hb([3, 6], { bone: 'handN', r: 3.0, dmg: 5, ang: 90, bkb: 0, kbg: 0, link: true, group: 0, fx: 'fire' }),
      // The body, for a foe who stands right in front as he takes off.
      hb([3, 5], { x: 3.5, y: 7, r: 3.2, dmg: 5, ang: 90, bkb: 0, kbg: 0, link: true, group: 0 }),
      hb([7, 8], { bone: 'handN', r: 2.8, dmg: 0.6, ang: 90, bkb: 0, kbg: 0, link: true, group: 1 }),
      hb([9, 10], { bone: 'handN', r: 2.8, dmg: 0.6, ang: 90, bkb: 0, kbg: 0, link: true, group: 2 }),
      hb([11, 12], { bone: 'handN', r: 2.8, dmg: 0.6, ang: 90, bkb: 0, kbg: 0, link: true, group: 3 }),
      hb([13, 14], { bone: 'handN', r: 2.8, dmg: 0.6, ang: 90, bkb: 0, kbg: 0, link: true, group: 4 }),
      hb([15, 16], { bone: 'handN', r: 2.8, dmg: 0.6, ang: 90, bkb: 0, kbg: 0, link: true, group: 5 }),
      hb([17, 18], { bone: 'handN', r: 3.4, dmg: 3, ang: 60, bkb: 50, kbg: 145, fx: 'fire', group: 6 }),
    ],
    trail: { bone: 'handN', f: [3, 19], color: '#ffa733', width: 3 },
    sfx: [[3, 'fire']],
    anim: {
      keys: [
        { f: 0, p: { ...cr, armN: [A * 0.5, L * 0.5 + 1], armF: [A * 0.2, L * 0.5 + 2] } },
        { f: 3, p: { hip: AIR_HIP, torso: -2, head: -18, armN: R(AIR_HIP, -2, 84, 1.05), armF: [-A * 0.4, S - 0.8], legN: [L * 0.1, -0.2], legF: [-L * 0.25, L * 0.35], face: 'shout' }, e: 'out' },
        { f: 18, p: { armN: R(AIR_HIP, -2, 88, 1.05), face: 'shout' } },
        { f: 36, p: { ...air, torso: -6 }, e: 'inOut' },
      ],
    },
  },
  dspecial: {
    name: 'Cyclone',
    special: true,
    len: 62,
    landLag: 12,
    drift: 1.1,
    gravity: 0.45,
    script: (f, frame) => {
      if (!f.grounded && frame >= 8 && frame <= 36 && f.pressed('special', 2)) {
        f.consume('special');
        f.vy = Math.min(f.vy + 0.55, 1.1);
      }
    },
    hit: [
      hb([8, 9], { bone: 'handN', r: 3.3, dmg: 1, ang: 90, bkb: 0, kbg: 0, link: true, group: 0 }),
      hb([13, 14], { bone: 'handN', r: 3.3, dmg: 1, ang: 90, bkb: 0, kbg: 0, link: true, group: 1 }),
      hb([18, 19], { bone: 'handN', r: 3.3, dmg: 1, ang: 90, bkb: 0, kbg: 0, link: true, group: 2 }),
      hb([23, 24], { bone: 'handN', r: 3.3, dmg: 1, ang: 90, bkb: 0, kbg: 0, link: true, group: 3 }),
      hb([28, 29], { bone: 'handN', r: 3.3, dmg: 1, ang: 90, bkb: 0, kbg: 0, link: true, group: 4 }),
      hb([33, 34], { bone: 'handN', r: 3.3, dmg: 1, ang: 90, bkb: 0, kbg: 0, link: true, group: 5 }),
      hb([38, 39], { bone: 'handN', r: 3.8, dmg: 4.5, ang: 361, dir: 'rel', bkb: 55, kbg: 120, fx: 'fire', group: 6 }),
    ],
    sfx: [[8, 'whirl'], [38, 'fire']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 6, p: { hip: [0, hs * 0.95], torso: 0, head: -4, armN: R([0, hs * 0.95], 0, -4, 1.04), armF: R([0, hs * 0.95], 0, 184, 1.04, 'F'), legN: [L * 0.2, 0], legF: [-L * 0.2, 0], sx: 1, face: 'focus' }, e: 'out' },
        ...[8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38].map((f, i) => ({ f, p: { sx: i % 2 === 0 ? -1 : 1, face: 'focus' as const } as Pose })),
        { f: 40, p: { sx: 1, face: 'shout' } },
        { f: 62, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- grabs, throws, ledge, getup
  ...standardGrabs(rig, { grab: [6, 35], dash: [9, 43] }),
  ...standardThrows(rig, {
    f: { f: 13, faf: 28, dmg: 8, ang: 45, bkb: 60, kbg: 65 },
    b: { f: 44, faf: 60, dmg: 11, ang: 45, bkb: 70, kbg: 66 },
    u: { f: 18, faf: 40, dmg: 7, ang: 90, bkb: 70, kbg: 72 },
    d: { f: 18, faf: 40, dmg: 5, ang: 68, bkb: 40, kbg: 90 },
  }),
  ledgeAttack: standardLedgeAttack(rig),
  getupAttack: standardGetupAttack(rig),
};

export const BLAZE: CharacterDef = {
  id: 'blaze',
  name: 'BLAZE',
  tagline: 'Balanced brawler with a fiery finish.',
  rig,
  attrs: {
    weight: 98,
    walk: 1.155,
    walkAccel: 0.16,
    dashInit: 1.936,
    dashFrames: 10,
    run: 1.76,
    runAccel: 0.154,
    traction: 0.102,
    airSpeed: 1.208,
    airAccel: 0.08,
    airFriction: 0.015,
    gravity: 0.087,
    fall: 1.5,
    fastFall: 2.4,
    fullHop: 36.33,
    shortHop: 17.54,
    dJump: 36.33,
    jumps: 1,
    height: 15.4,
    width: 3.4,
    landLag: 2,
    shieldR: 9.7,
    rollDist: 24,
  },
  look: {
    head: 'round',
    chest: 2.35,
    waist: 1.8,
    limb: 1.4,
    hand: 1.1,
    foot: 1.45,
    parts: [{ kind: 'spikes', n: 5, len: 2.4, color: 'accent' }, { kind: 'band' }, { kind: 'gloves' }, { kind: 'boots' }, { kind: 'belt' }],
    eyes: 'fierce',
  },
  palettes: [
    { name: 'Ember', main: '#e2412f', accent: '#ffb32a', skin: '#f1c39b', dark: '#2a1b22', light: '#fff0d4', eye: '#2a1406', glow: '#ff7b1c' },
    { name: 'Tide', main: '#2b6be0', accent: '#7fe7ff', skin: '#e8b48b', dark: '#132038', light: '#e6f7ff', eye: '#0b1830', glow: '#3cc4ff' },
    { name: 'Moss', main: '#2c9e57', accent: '#d9ff5e', skin: '#d79f78', dark: '#13291c', light: '#effff0', eye: '#0f2214', glow: '#8dff4a' },
    { name: 'Onyx', main: '#2c2c37', accent: '#ffd447', skin: '#c98d68', dark: '#0e0e14', light: '#fff6d8', eye: '#100c03', glow: '#ffcf33' },
    { name: 'Blossom', main: '#f2f0ea', accent: '#ff6fae', skin: '#f6cfb0', dark: '#3a2a35', light: '#ffffff', eye: '#3a1028', glow: '#ff7ac0' },
    { name: 'Dusk', main: '#7a3bd6', accent: '#ff9b3d', skin: '#a8724f', dark: '#1d1030', light: '#f5e9ff', eye: '#160a24', glow: '#c26bff' },
  ],
  anims: endings('blaze', rig, st),
  moves,
  ai: { aggression: 0.6, range: 11, zoner: false, upBx: 14, upBy: 40, sideBRecovery: true },
};
