// Shared building blocks for character files: body measurements, aiming helpers, stock poses,
// and standard grab / throw / ledge / getup moves that every fighter needs.
import { armLen, legLen } from '../sim/rig.ts';
import type { AnimDef, HitboxDef, MoveDef, Pose, RigDef, ThrowDef } from '../sim/types.ts';

export interface Body {
  L: number;
  A: number;
  T: number;
  /** Standing hip height. */
  hs: number;
  /** Shoulder height for a given hip height (upright torso). */
  sh: (hip: number) => number;
}

export function body(r: RigDef): Body {
  const L = legLen(r);
  const T = r.torso;
  return { L, A: armLen(r), T, hs: L * 0.92, sh: (hip: number) => hip + T * 0.85 };
}

const D = Math.PI / 180;

/** Shoulder position for a pose with this hip and torso lean (matches the rig). */
export function shoulderAt(r: RigDef, hip: readonly [number, number], torso: number, side: 'N' | 'F' = 'N'): [number, number] {
  const ux = Math.sin(torso * D);
  const uy = Math.cos(torso * D);
  const d = r.torso * 0.86;
  const k = side === 'N' ? r.torso * 0.07 : -r.torso * 0.12;
  return [hip[0] + ux * d + uy * k, hip[1] + uy * d - ux * k];
}

/**
 * Hand target: from the shoulder, at angle `ang` (degrees; 0 = straight forward, 90 = up, 180 = back,
 * -90 = down), at `ext` times arm length. ext slightly above 1 gives a locked-straight arm.
 */
export function reach(r: RigDef, hip: readonly [number, number], torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N'): [number, number] {
  const [sx, sy] = shoulderAt(r, hip, torso, side);
  const a = armLen(r) * ext;
  return [sx + Math.cos(ang * D) * a, sy + Math.sin(ang * D) * a];
}

/** Foot target: from the hip, at angle `ang` (0 = forward, -90 = straight down, 180 = back). */
export function kick(r: RigDef, hip: readonly [number, number], ang: number, ext = 1.03, side: 'N' | 'F' = 'N'): [number, number] {
  const hx = hip[0] + (side === 'N' ? r.thigh * 0.07 : -r.thigh * 0.1);
  const l = legLen(r) * ext;
  return [hx + Math.cos(ang * D) * l, hip[1] + Math.sin(ang * D) * l];
}

export function stancePose(r: RigDef): Pose {
  const { L, A, hs, sh } = body(r);
  const hip = hs * 0.93;
  return {
    hip: [0, hip],
    torso: 12,
    head: -10,
    armN: [A * 0.66, sh(hip) - A * 0.12],
    armF: [A * 0.4, sh(hip) + A * 0.02],
    legN: [L * 0.38, 0],
    legF: [-L * 0.34, 0],
    rot: 0,
    sx: 1,
    sy: 1,
  };
}

export function airPose(r: RigDef): Pose {
  const { L, A, hs, sh } = body(r);
  return {
    hip: [0, hs],
    torso: 6,
    head: -6,
    armN: [A * 0.45, sh(hs) + A * 0.1],
    armF: [-A * 0.3, sh(hs) + A * 0.05],
    legN: [L * 0.28, L * 0.25],
    legF: [-L * 0.12, L * 0.12],
    rot: 0,
    sx: 1,
    sy: 1,
  };
}

export function crouchPose(r: RigDef): Pose {
  const { L, A, T } = body(r);
  return {
    hip: [-0.6, L * 0.5],
    torso: 26,
    head: -14,
    legN: [L * 0.38, 0],
    legF: [-L * 0.36, 0],
    armN: [A * 0.62, L * 0.5 + T * 0.55],
    armF: [A * 0.35, L * 0.5 + T * 0.78],
  };
}

/** Hitbox with sensible defaults. */
export function hb(f: readonly [number, number], o: Omit<HitboxDef, 'f'>): HitboxDef {
  return { f, ...o };
}

export interface GrabTiming {
  grab: [number, number];
  dash: [number, number];
  /** Reach multiplier for long-armed fighters. */
  reach?: number;
  pummelDmg?: number;
}

/** Grab, dash grab, and pummel. Timing pairs are [first active frame, first actionable frame]. */
export function standardGrabs(r: RigDef, t: GrabTiming = { grab: [6, 35], dash: [9, 43] }): Record<'grab' | 'dashGrab' | 'pummel', MoveDef> {
  const b = body(r);
  const reachK = t.reach ?? 1;
  const st = stancePose(r);
  // One arm swings back, both snap out on the frame that grabs, then the hands close on the chest and stay there,
  // feet wide, for most of the miss. Timed against Smash Ultimate (docs/smash-motion.md).
  const grabAnim = (lean: number, hipX: number, len: number, start: number): AnimDef => {
    const hip: [number, number] = [hipX, b.hs * 0.84];
    const sh = b.sh(b.hs * 0.88);
    return {
      keys: [
        { f: 0, p: st },
        { f: Math.max(2, start - 4), p: { hip: [-0.3, b.hs * 0.86], torso: lean * 0.2, armN: [-b.A * 0.5, sh + b.A * 0.2], armF: [b.A * 0.3, sh - b.A * 0.45], legN: [b.L * 0.4, 0], legF: [-b.L * 0.34, 0], face: 'focus' }, e: 'out' },
        { f: start, p: { hip, torso: lean, armN: reach(r, hip, lean, -lean * 0.6, 1.06 * reachK), armF: reach(r, hip, lean, -lean * 0.6 + 6, 1.04 * reachK, 'F'), legN: [b.L * 0.58, 0], legF: [-b.L * 0.36, 0], face: 'focus' }, e: 'out' },
        { f: start + 2, p: { face: 'focus' } },
        { f: start + 4, p: { torso: lean * 0.75, armN: [b.A * 0.5, sh - b.A * 0.42], armF: [b.A * 0.42, sh - b.A * 0.3] }, e: 'out' },
        { f: Math.round(len * 0.78), p: { torso: lean * 0.7, face: 'focus' } },
        { f: len, p: st, e: 'inOut' },
      ],
    };
  };
  const gx = 2.4 + b.A * 1.0 * reachK;
  const gy = b.sh(b.hs) - b.A * 0.35;
  return {
    grab: {
      name: 'Grab',
      len: t.grab[1] - 1,
      hit: [hb([t.grab[0], t.grab[0] + 1], { x: gx, y: gy, r: 2.8 * reachK, dmg: 0, ang: 0, bkb: 0, kbg: 0, grab: true })],
      anim: grabAnim(22, 0.6, t.grab[1] - 1, t.grab[0]),
    },
    dashGrab: {
      name: 'Dash Grab',
      len: t.dash[1] - 1,
      traction: 0.6,
      hit: [hb([t.dash[0], t.dash[0] + 1], { x: gx + 1.5, y: gy - 0.4, r: 3.0 * reachK, dmg: 0, ang: 0, bkb: 0, kbg: 0, grab: true })],
      anim: grabAnim(34, 1.6, t.dash[1] - 1, t.dash[0]),
    },
    pummel: {
      name: 'Pummel',
      len: 16,
      pummel: { f: 3, dmg: t.pummelDmg ?? 1.3 },
      hit: [],
      anim: {
        keys: [
          { f: 0, p: { hip: [-0.3, b.hs * 0.9], torso: 2, armN: [b.A * 0.8, b.sh(b.hs) - b.A * 0.3], armF: [b.A * 0.7, b.sh(b.hs) - b.A * 0.15], legN: [b.L * 0.35, 0], legF: [-b.L * 0.35, 0] } },
          { f: 3, p: { legN: [b.L * 0.5, b.L * 0.55], torso: 10, face: 'shout' }, e: 'out' },
          { f: 5, p: { legN: [b.L * 0.6, b.L * 0.65], face: 'shout' } },
          { f: 16, p: { legN: [b.L * 0.35, 0], torso: 2 }, e: 'inOut' },
        ],
      },
    },
  };
}

export type ThrowData = Omit<ThrowDef, 'dir' | 'hold'> & { faf: number };

/** Four throws with stock animations. `f` in each is the release frame. The victim follows the near hand. */
export function standardThrows(r: RigDef, t: { f: ThrowData; b: ThrowData; u: ThrowData; d: ThrowData }): Record<'fthrow' | 'bthrow' | 'uthrow' | 'dthrow', MoveDef> {
  const b = body(r);
  const hold: Pose = { hip: [-0.3, b.hs * 0.9], torso: 2, head: -6, armN: [b.A * 0.8, b.sh(b.hs) - b.A * 0.3], armF: [b.A * 0.7, b.sh(b.hs) - b.A * 0.15], legN: [b.L * 0.35, 0], legF: [-b.L * 0.35, 0], rot: 0, sx: 1 };
  const st = stancePose(r);
  const tf = t.f;
  const tb = t.b;
  const tu = t.u;
  const td = t.d;
  // Back throw: spin in place, more spins if the release is late.
  const spins: { f: number; p: Pose }[] = [];
  const spinEnd = Math.max(8, tb.f - 4);
  for (let f = 6, k = 0; f < spinEnd; f += 6, k++) spins.push({ f, p: { sx: k % 2 === 0 ? -1 : 1, face: 'focus' } });
  return {
    fthrow: {
      name: 'Forward Throw',
      len: tf.faf - 1,
      throw: { ...tf, dir: 'fwd', hold: 'handN' },
      hit: [],
      anim: {
        keys: [
          { f: 0, p: hold },
          { f: Math.max(2, tf.f - 5), p: { torso: -18, hip: [-1, b.hs * 0.85], armN: [-b.A * 0.3, b.sh(b.hs) + b.A * 0.3], armF: [-b.A * 0.2, b.sh(b.hs) + b.A * 0.2], face: 'focus' }, e: 'out' },
          { f: tf.f, p: { torso: 28, hip: [0.8, b.hs * 0.85], armN: [b.A * 1.0, b.sh(b.hs) - b.A * 0.1], armF: [b.A * 0.9, b.sh(b.hs)], legN: [b.L * 0.55, 0], face: 'shout' }, e: 'out' },
          { f: tf.faf - 1, p: st, e: 'inOut' },
        ],
      },
    },
    bthrow: {
      name: 'Back Throw',
      len: tb.faf - 1,
      throw: { ...tb, dir: 'back', hold: 'handN' },
      hit: [],
      anim: {
        keys: [
          { f: 0, p: hold },
          { f: 4, p: { torso: -10, armN: [b.A * 0.9, b.sh(b.hs) + b.A * 0.1], face: 'focus' } },
          ...spins,
          { f: tb.f - 1, p: { sx: -1, torso: 10, armN: [b.A * 0.8, b.sh(b.hs)], face: 'focus' } },
          { f: tb.f, p: { sx: -1, torso: 25, armN: [b.A * 1.0, b.sh(b.hs) + b.A * 0.2], face: 'shout' }, e: 'out' },
          { f: tb.f + 6, p: { sx: -1 } },
          { f: tb.f + 7, p: { ...st, sx: 1 }, e: 'step' },
          { f: tb.faf - 1, p: st },
        ],
      },
    },
    uthrow: {
      name: 'Up Throw',
      len: tu.faf - 1,
      throw: { ...tu, dir: 'fwd', hold: 'handN' },
      hit: [],
      anim: {
        keys: [
          { f: 0, p: hold },
          { f: Math.max(2, tu.f - 8), p: { hip: [0, b.hs * 0.7], torso: 15, armN: [b.A * 0.5, b.sh(b.hs * 0.7) - b.A * 0.2], armF: [b.A * 0.4, b.sh(b.hs * 0.7) - b.A * 0.1], face: 'focus' }, e: 'out' },
          { f: tu.f, p: { hip: [0, b.hs * 1.0], torso: -8, armN: [b.A * 0.25, b.sh(b.hs) + b.A * 0.95], armF: [b.A * 0.1, b.sh(b.hs) + b.A * 0.9], face: 'shout' }, e: 'out' },
          { f: tu.faf - 1, p: st, e: 'inOut' },
        ],
      },
    },
    dthrow: {
      name: 'Down Throw',
      len: td.faf - 1,
      throw: { ...td, dir: 'fwd', hold: 'handN' },
      hit: [],
      anim: {
        keys: [
          { f: 0, p: hold },
          { f: Math.max(2, td.f - 8), p: { hip: [0, b.hs * 1.0], torso: -8, armN: [b.A * 0.5, b.sh(b.hs) + b.A * 0.7], armF: [b.A * 0.3, b.sh(b.hs) + b.A * 0.7], face: 'focus' }, e: 'out' },
          { f: td.f, p: { hip: [0.6, b.L * 0.55], torso: 40, armN: [b.A * 0.7, 0.8], armF: [b.A * 0.5, 0.8], legN: [b.L * 0.5, 0], legF: [-b.L * 0.4, 0], face: 'shout' }, e: 'in' },
          { f: td.faf - 1, p: st, e: 'inOut' },
        ],
      },
    },
  };
}

/** Climb up and sweep: used when attacking from the ledge (Ultimate: active 24-26, FAF 56). */
export function standardLedgeAttack(r: RigDef, dmg = 9): MoveDef {
  const b = body(r);
  const st = stancePose(r);
  const lowHip: [number, number] = [-0.5, b.L * 0.55];
  return {
    name: 'Ledge Attack',
    len: 55,
    hit: [
      hb([24, 26], { bone: 'footN', r: 3, dmg, ang: 45, bkb: 90, kbg: 20 }),
      hb([24, 26], { bone: 'kneeN', r: 2.2, dmg, ang: 45, bkb: 90, kbg: 20 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: [-0.4, b.L * 0.98], torso: 12, head: -16, armN: [3.4, b.L * 0.98 + b.T + 1], armF: [2.6, b.L * 0.98 + b.T + 1], legN: { a: [12, 18] }, legF: { a: [-4, 30] } } },
        { f: 12, p: { hip: [-1.2, b.L * 0.55], torso: 35, head: -15, armN: [b.A * 0.5, b.L * 0.3], armF: [b.A * 0.3, b.L * 0.3], legN: [b.L * 0.4, b.L * 0.5], legF: [-b.L * 0.3, 0] }, e: 'out' },
        { f: 20, p: { hip: [-0.8, b.L * 0.5], torso: 45, armN: [b.A * 0.3, 0.4], armF: [b.A * 0.1, 0.4], legN: [b.L * 0.2, b.L * 0.3], legF: [-b.L * 0.4, 0.2] }, e: 'inOut' },
        { f: 24, p: { hip: lowHip, torso: 50, armN: [b.A * 0.2, 0.3], armF: [-b.A * 0.1, 0.3], legN: kick(r, lowHip, 5, 1.05), legF: [-b.L * 0.5, 0.4], face: 'shout' }, e: 'out' },
        { f: 32, p: { face: 'shout' } },
        { f: 55, p: st, e: 'inOut' },
      ],
    },
  };
}

/** Attack while getting up from the floor: kicks both sides (Ultimate: FAF 46). */
export function standardGetupAttack(r: RigDef, dmg = 7): MoveDef {
  const b = body(r);
  const st = stancePose(r);
  const lying: Pose = { hip: [0, 0.4], torso: 0, head: 10, rot: -90, armN: { a: [150, 20] }, armF: { a: [120, 40] }, legN: { a: [8, 15] }, legF: { a: [-6, 30] } };
  const hip: [number, number] = [0, b.L * 0.35];
  return {
    name: 'Getup Attack',
    len: 45,
    intan: [[1, 23]],
    hit: [
      hb([17, 18], { bone: 'footN', r: 3, dmg, ang: 48, dir: 'rel', bkb: 80, kbg: 48 }),
      hb([22, 23], { bone: 'footF', r: 3, dmg, ang: 48, dir: 'rel', bkb: 80, kbg: 48 }),
    ],
    anim: {
      keys: [
        { f: 0, p: lying },
        { f: 10, p: { hip, torso: 70, head: -10, rot: 0, armN: [b.A * 0.3, 0.3], armF: [-b.A * 0.2, 0.3], legN: [b.L * 0.4, b.L * 0.4], legF: [-b.L * 0.3, b.L * 0.3] }, e: 'out' },
        { f: 17, p: { legN: kick(r, hip, 8, 1.05), legF: [-b.L * 0.3, 0.2], face: 'shout' }, e: 'out' },
        { f: 22, p: { legN: [b.L * 0.3, 0.2], legF: kick(r, hip, 172, 1.05, 'F'), face: 'shout' }, e: 'out' },
        { f: 30, p: { hip: [0, b.L * 0.5], torso: 40, legN: [b.L * 0.4, 0], legF: [-b.L * 0.35, 0] }, e: 'inOut' },
        { f: 45, p: st, e: 'inOut' },
      ],
    },
  };
}
