// How each fighter comes in before the bell. They come one after the other, and each one acts out a few
// short parts: a fall, a landing, a gesture. Every entrance ends at the fighter's own starting place in the
// first pose of standing still, so the fight takes over without a jump.
import type { EaseName } from './math.ts';
import { armLen, legLen } from './rig.ts';
import type { AnimDef, AnimId, AnimKey, CharacterDef, EnterFx, Pose } from './types.ts';

export interface Part {
  /** Length in steps. */
  n: number;
  /** One of the fighter's own motions, or a new one. */
  a: AnimId | AnimDef;
  /** Where the body is at the end of this part, from the starting place: ahead and up. Default: at the starting place. */
  to?: readonly [number, number];
  e?: EaseName;
  /** First frame of the motion, and how many of its frames play on each step. */
  from?: number;
  rate?: number;
  /** Steps to blend from the pose before. */
  blend?: number;
  /** Sounds and lights: [step of this part, what]. */
  say?: readonly (readonly [number, string])[];
  fx?: readonly (readonly [number, EnterFx])[];
}

export interface Entrance {
  /** Where the body is when it first appears. */
  start: readonly [number, number];
  /** The body comes together between these two steps. For drawing only. */
  gone?: readonly [number, number];
  parts: readonly Part[];
}

const cache = new WeakMap<CharacterDef, Entrance>();

export function entranceOf(c: CharacterDef): Entrance {
  let e = cache.get(c);
  if (!e) cache.set(c, (e = (c.enter ?? BY_ID[c.id] ?? drop)(c)));
  return e;
}

export const entranceLength = (c: CharacterDef): number => entranceOf(c).parts.reduce((n, p) => n + p.n, 0);

/** Steps before fighter i of n sets off, so that the last one is standing when the bell goes. */
export function entranceWait(chars: readonly CharacterDef[], i: number, bell: number): number {
  const last = bell - 8 - entranceLength(chars[i]);
  return Math.max(1, Math.min(last, 2 + (chars.length > 1 ? Math.round((i * 48) / (chars.length - 1)) : 0)));
}

const act = (...keys: AnimKey[]): AnimDef => ({ keys });

/** Poses measured in the fighter's own limbs, so they suit a small body and a big one. */
function body(c: CharacterDef) {
  const L = legLen(c.rig), A = armLen(c.rig), T = c.rig.torso;
  const hs = L * 0.92;
  const sh = (hip: number) => hip + T * 0.85;
  const kneel: Pose = { hip: [0.2, L * 0.44], torso: 34, head: -6, armN: [L * 0.5, 0.6], armF: [-A * 0.75, sh(L * 0.44) - A * 0.05], legN: [L * 0.45, 0], legF: [-L * 0.55, 0], rot: 0, sx: 1, sy: 1, face: 'focus' };
  const tall: Pose = { hip: [0, hs * 1.02], torso: 0, head: -4, armN: [A * 0.2, sh(hs) - A * 0.88], armF: [-A * 0.2, sh(hs) - A * 0.88], legN: [L * 0.16, 0], legF: [-L * 0.16, 0], rot: 0, sx: 1, sy: 1 };
  const ball: Pose = { hip: [0, hs], torso: 26, head: 20, armN: [A * 0.4, sh(hs) - A * 0.45], armF: [A * 0.35, sh(hs) - A * 0.5], legN: [L * 0.35, L * 0.5], legF: [L * 0.2, L * 0.4], sx: 1, sy: 1, face: 'focus' };
  return { L, A, T, hs, sh, kneel, tall, ball };
}

/** Anyone without an entrance of their own drops in from above. */
const drop = (c: CharacterDef): Entrance => {
  const { kneel } = body(c);
  return {
    start: [-6, 60],
    parts: [
      { n: 22, a: 'fall', e: 'in' },
      { n: 24, a: act({ f: 0, p: kneel }, { f: 9, p: kneel }, { f: 24, p: { ...kneel, torso: 20 }, e: 'inOut' }), blend: 2, say: [[1, 'stomp']], fx: [[1, 'slam']] },
      { n: 14, a: 'idle', blend: 12 },
    ],
  };
};

const BY_ID: Record<string, (c: CharacterDef) => Entrance> = {
  /** A flip out of the sky, one fist to the floor, then both fists catch fire. */
  blaze: (c) => {
    const { A, L, hs, sh, kneel, ball } = body(c);
    const lit: Pose = { hip: [0, hs * 0.96], torso: 4, head: -6, armN: [A * 0.72, sh(hs) + A * 0.1], armF: [A * 0.5, sh(hs) + A * 0.2], legN: [L * 0.32, 0], legF: [-L * 0.34, 0], rot: 0, face: 'shout' };
    return {
      start: [-30, 56],
      parts: [
        { n: 22, a: act({ f: 0, p: { ...ball, rot: 40 } }, { f: 17, p: { ...ball, rot: -360 } }, { f: 22, p: { ...kneel, hip: [0, L * 0.6], rot: -360, armN: [A * 0.6, L * 0.5] }, e: 'out' }), e: 'in', say: [[2, 'whirl']] },
        { n: 17, a: act({ f: 0, p: { ...kneel, hip: [0.2, L * 0.36], rot: 0 } }, { f: 6, p: kneel, e: 'out' }, { f: 17, p: { ...kneel, head: -26 }, e: 'inOut' }), blend: 1, say: [[1, 'stomp']], fx: [[1, 'slam'], [1, 'fire']] },
        { n: 24, a: act({ f: 0, p: { ...kneel, head: -26 } }, { f: 10, p: { ...lit, armN: [A * 0.1, sh(hs) - A * 0.4], armF: [0, sh(hs) - A * 0.4], face: 'focus' }, e: 'inOut' }, { f: 14, p: lit, e: 'outBack' }, { f: 24, p: lit }), blend: 2, say: [[13, 'fire']], fx: [[13, 'hands']] },
        { n: 13, a: 'idle', blend: 12 },
      ],
    };
  },
  /** Rises out of a pool of blue fire, head down, then throws the arms wide as the flame catches. */
  wraith: (c) => {
    const { A, L, hs, sh, tall } = body(c);
    const bowed: Pose = { ...tall, torso: 10, head: 26, armN: [A * 0.3, sh(hs) - A * 0.8], armF: [A * 0.15, sh(hs) - A * 0.86], face: 'closed' };
    const wide: Pose = { ...tall, torso: -8, head: -18, armN: [A * 0.78, sh(hs) - A * 0.25], armF: [-A * 0.78, sh(hs) - A * 0.25], legN: [L * 0.26, 0], legF: [-L * 0.26, 0], face: 'shout' };
    return {
      start: [0, -c.attrs.height * 1.05],
      parts: [
        { n: 34, a: act({ f: 0, p: bowed }, { f: 34, p: { ...bowed, torso: 7 }, e: 'inOut' }), e: 'out', say: [[1, 'fire'], [14, 'whirl']], fx: [[1, 'blue'], [6, 'pool'], [12, 'pool'], [18, 'pool'], [24, 'pool']] },
        { n: 22, a: act({ f: 0, p: { ...bowed, torso: 7 } }, { f: 5, p: { ...bowed, torso: 14, head: 30 }, e: 'inOut' }, { f: 11, p: wide, e: 'outBack' }, { f: 22, p: { ...wide, torso: -5, head: -12 }, e: 'inOut' }), blend: 1, say: [[8, 'zap']], fx: [[9, 'blue']] },
        { n: 16, a: 'idle', blend: 14 },
      ],
    };
  },
  /** Sinks down with the lamp dark, then the light comes on. */
  vesper: (c) => {
    const { A, hs, sh } = body(c);
    const off: Pose = { hip: [0, hs * 0.9], torso: 16, head: 24, armN: [A * 0.3, sh(hs) - A * 0.8], armF: [A * 0.1, sh(hs) - A * 0.85], rot: 0, face: 'closed' };
    const on: Pose = { hip: [0, hs * 1.1], torso: -8, head: -14, armN: [A * 0.7, sh(hs) + A * 0.15], armF: [-A * 0.7, sh(hs) + A * 0.15], rot: 0, face: 'focus' };
    return {
      start: [0, 54],
      parts: [
        { n: 44, a: act({ f: 0, p: { ...off, rot: 10 } }, { f: 16, p: { ...off, rot: -8 }, e: 'inOut' }, { f: 32, p: { ...off, rot: 5 }, e: 'inOut' }, { f: 44, p: off, e: 'inOut' }), e: 'out', say: [[2, 'charge'], [22, 'charge']], fx: [[8, 'glint'], [26, 'glint']] },
        { n: 24, a: act({ f: 0, p: off }, { f: 5, p: { ...off, hip: [0, hs * 0.78], torso: 24 }, e: 'inOut' }, { f: 11, p: on, e: 'outBack' }, { f: 24, p: { ...on, torso: -4 }, e: 'inOut' }), blend: 2, say: [[7, 'ready']], fx: [[8, 'lamp']] },
        { n: 14, a: 'idle', blend: 12 },
      ],
    };
  },
  /** Three slow, heavy steps out of the dark, then the floor shakes. */
  granite: (c) => {
    const { A, L, hs, sh, tall } = body(c);
    const lift: Pose = { ...tall, torso: -10, head: 4, armN: [A * 0.55, sh(hs) + A * 0.45], armF: [-A * 0.55, sh(hs) + A * 0.45], legN: [L * 0.36, L * 0.42], legF: [-L * 0.1, 0] };
    const plant: Pose = { hip: [0.3, L * 0.62], torso: 22, head: -14, armN: [A * 0.62, sh(L * 0.62) - A * 0.55], armF: [-A * 0.62, sh(L * 0.62) - A * 0.5], legN: [L * 0.5, 0], legF: [-L * 0.45, 0], rot: 0, face: 'shout' };
    return {
      start: [-25, 0],
      parts: [
        { n: 48, a: 'walk', rate: 0.84, say: [[1, 'land'], [16, 'stomp'], [32, 'stomp'], [47, 'stomp']], fx: [[1, 'dark'], [16, 'step'], [32, 'step'], [47, 'step']] },
        { n: 28, a: act({ f: 0, p: tall }, { f: 9, p: lift, e: 'inOut' }, { f: 13, p: plant, e: 'in' }, { f: 28, p: { ...plant, torso: 18 }, e: 'inOut' }), blend: 4, say: [[13, 'quake']], fx: [[13, 'slam'], [13, 'dark']] },
        { n: 14, a: 'idle', blend: 13 },
      ],
    };
  },
  /** Comes in at a run, skids to a stop and shakes the dust off. */
  harrier: (c) => {
    const { hs } = body(c);
    return {
      start: [-52, 0],
      parts: [
        { n: 26, a: 'run', to: [-9, 0], rate: 1.1, say: [[1, 'dash'], [13, 'dash']], fx: [[1, 'step'], [9, 'step'], [18, 'step']] },
        { n: 14, a: 'runBrake', e: 'out', blend: 3, say: [[1, 'dash']], fx: [[1, 'step'], [4, 'step'], [8, 'step']] },
        { n: 22, a: act({ f: 0, p: { hip: [0, hs * 0.9], torso: 4, head: 6 } }, { f: 5, p: { torso: 9, head: 14, rot: 4 }, e: 'inOut' }, { f: 9, p: { torso: 0, head: -8, rot: -4 }, e: 'inOut' }, { f: 13, p: { torso: 8, head: 10, rot: 3 }, e: 'inOut' }, { f: 22, p: { torso: 0, head: -16, rot: 0, face: 'shout' }, e: 'inOut' }), blend: 5, say: [[14, 'ready']] },
        { n: 14, a: 'idle', blend: 12 },
      ],
    };
  },
  /** A long leap from the side, a light landing, then the blade goes up and comes to guard. */
  kestrel: () => ({
    start: [-34, 40],
    parts: [
      { n: 22, a: 'doubleJump', rate: 1.05, e: 'in', say: [[2, 'jump2']] },
      { n: 10, a: 'land', rate: 0.8, blend: 2, say: [[1, 'land']], fx: [[1, 'step']] },
      { n: 20, a: 'taunt', from: 0, blend: 4, say: [[5, 'swordSwing']], fx: [[7, 'glint']] },
      // The taunt holds its last pose for a while. Here she goes on from the end of that rest.
      { n: 18, a: 'taunt', from: 52, blend: 1 },
      { n: 14, a: 'idle', blend: 13 },
    ],
  }),
  /** His parts come down out of the sky one by one and lock together (RobBody draws the parts apart). */
  talos: (c) => {
    const { A, L, hs, sh, tall } = body(c);
    const shut: Pose = { ...tall, head: 14, armN: [A * 0.3, sh(hs) - A * 0.72], armF: [A * 0.2, sh(hs) - A * 0.74], face: 'closed' };
    const open: Pose = { ...tall, torso: -3, head: -8, armN: [A * 0.86, sh(hs) + A * 0.1], armF: [-A * 0.86, sh(hs) + A * 0.1], legN: [L * 0.2, 0], legF: [-L * 0.2, 0] };
    return {
      start: [0, 60],
      parts: [
        { n: 16, a: act({ f: 0, p: shut }, { f: 16, p: shut }), e: 'in', say: [[1, 'whirl']] },
        { n: 34, a: act({ f: 0, p: { ...shut, hip: [0, hs * 0.96] } }, { f: 6, p: shut, e: 'out' }, { f: 12, p: { ...shut, torso: 3 } }, { f: 18, p: shut }, { f: 24, p: { ...shut, torso: -2 } }, { f: 30, p: { ...shut, head: 20 } }, { f: 34, p: shut }), blend: 1, say: [[1, 'stomp'], [7, 'clang'], [14, 'clang'], [21, 'clang'], [29, 'clang']], fx: [[1, 'slam'], [21, 'glint']] },
        { n: 22, a: act({ f: 0, p: shut }, { f: 5, p: { ...shut, head: -6 }, e: 'inOut' }, { f: 11, p: open, e: 'outBack' }, { f: 22, p: { ...open, torso: 0 }, e: 'inOut' }), blend: 2, say: [[4, 'ready']], fx: [[6, 'glint']] },
        { n: 14, a: 'idle', blend: 13 },
      ],
    };
  },
};
