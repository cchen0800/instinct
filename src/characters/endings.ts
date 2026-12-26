// How a fight ends for each fighter: an own win pose that keeps moving, and one tired pose for whoever lost.
// Both repeat, because the result screen may stay open for a long time.
import type { AnimDef, AnimKey, Pose, RigDef } from '../sim/types.ts';
import { body, reach } from './common.ts';

type P2 = readonly [number, number];
export interface Endings { victory: AnimDef; defeat: AnimDef }
const loop = (n: number, keys: [number, Pose][]): AnimDef => ({ loop: n, keys: keys.map(([f, p]): AnimKey => ({ f, p, e: 'inOut' })) });

/** Hands on the knees, head down, breathing hard. */
export function tired(rig: RigDef, st: Pose): AnimDef {
  const { L, hs } = body(rig);
  const at = (h: number, torso: number): Pose => {
    const hip: P2 = [-0.5, hs * h];
    return { ...st, hip, torso, head: 24, armN: reach(rig, hip, torso, -78, 0.86), armF: reach(rig, hip, torso, -86, 0.86, 'F'), legN: [L * 0.36, 0], legF: [-L * 0.4, 0], face: 'closed' };
  };
  return loop(70, [[0, at(0.9, 38)], [35, at(0.93, 32)], [70, at(0.9, 38)]]);
}

export function endings(id: string, rig: RigDef, st: Pose): Endings {
  const { L, hs } = body(rig);
  const R = (hip: P2, torso: number, ang: number, ext = 1.0, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);
  const p = (hip: P2, torso: number, near: readonly [number, number], far: readonly [number, number], more: Pose = {}): Pose =>
    ({ ...st, hip, torso, armN: R(hip, torso, near[0], near[1]), armF: R(hip, torso, far[0], far[1], 'F'), legN: [L * 0.3, 0], legF: [-L * 0.3, 0], face: 'normal', ...more });
  const H: P2 = [0, hs];
  const wins: Record<string, () => AnimDef> = {
    // One fist to the sky, pulled down hard, and up again.
    blaze: () => loop(130, [[0, p(H, -7, [96, 1.02], [-70, 0.7], { head: -14, face: 'shout' })], [22, p([0.2, hs * 0.95], 10, [38, 0.62], [-60, 0.6], { head: 0, face: 'focus' })], [36, p(H, -8, [98, 1.04], [-70, 0.7], { head: -16, face: 'shout' })], [130, p(H, -7, [96, 1.02], [-70, 0.7], { head: -14, face: 'shout' })]]),
    // Hangs a little higher and swings its lamp arms like a bell.
    vesper: () => loop(96, [[0, p([0, hs * 1.1], -6, [70, 0.95], [100, 0.95], { ...LEGS(st) })], [24, p([0.4, hs * 1.16], 8, [30, 0.95], [140, 0.95], { ...LEGS(st) })], [48, p([0, hs * 1.1], -6, [70, 0.95], [100, 0.95], { ...LEGS(st) })], [72, p([-0.4, hs * 1.16], -14, [105, 0.95], [60, 0.95], { ...LEGS(st) })], [96, p([0, hs * 1.1], -6, [70, 0.95], [100, 0.95], { ...LEGS(st) })]]),
    // Opens both arms slowly, head back, as if the fire filled him.
    wraith: () => loop(170, [[0, p([0, hs * 0.98], 6, [-52, 0.8], [232, 0.8], { head: 10, face: 'closed' })], [60, p([0, hs * 1.0], -12, [18, 1.0], [162, 1.0], { head: -20 })], [115, p([0, hs * 1.0], -14, [24, 1.0], [156, 1.0], { head: -24 })], [170, p([0, hs * 0.98], 6, [-52, 0.8], [232, 0.8], { head: 10, face: 'closed' })]]),
    // Arms up and down in turn, body turning with them: the only dance ROB has.
    talos: () => loop(56, [[0, p(H, -4, [70, 1.0], [-30, 0.9], { ...LEGS(st), head: -8 })], [22, p([0, hs * 0.96], 4, [-30, 0.9], [70, 1.0], { ...LEGS(st), head: 6 })], [28, p([0, hs * 0.96], 4, [-30, 0.9], [70, 1.0], { ...LEGS(st), head: 6 })], [50, p(H, -4, [70, 1.0], [-30, 0.9], { ...LEGS(st), head: -8 })], [56, p(H, -4, [70, 1.0], [-30, 0.9], { ...LEGS(st), head: -8 })]]),
    // Feet wide, both fists up, a slow roar.
    granite: () => loop(150, [[0, p([0, hs * 0.86], 12, [-40, 0.8], [-140, 0.8], { head: 8, ...WIDE(L), face: 'focus' })], [40, p([0, hs * 0.94], -12, [64, 0.95], [116, 0.95], { head: -20, ...WIDE(L), face: 'shout' })], [105, p([0, hs * 0.95], -14, [68, 0.95], [112, 0.95], { head: -24, ...WIDE(L), face: 'shout' })], [150, p([0, hs * 0.86], 12, [-40, 0.8], [-140, 0.8], { head: 8, ...WIDE(L), face: 'focus' })]]),
    // Hops on the spot with both hands in the air.
    pocket: () => loop(44, [[0, p([0, hs * 0.74], 0, [10, 0.8], [170, 0.8], { ...LEGS(st), sy: 0.84, face: 'normal' })], [10, p([0, hs * 1.7], 0, [66, 1.0], [114, 1.0], { legN: [-0.3, 1.5], legF: [0.3, 1.5], sy: 1.1, face: 'shout' })], [16, p([0, hs * 2.0], 0, [74, 1.0], [106, 1.0], { legN: [-0.3, 2.1], legF: [0.3, 2.1], sy: 1.04, face: 'shout' })], [26, p([0, hs * 0.9], 0, [40, 1.0], [140, 1.0], { ...LEGS(st), sy: 1, face: 'shout' })], [30, p([0, hs * 0.7], 0, [10, 0.8], [170, 0.8], { ...LEGS(st), sy: 0.8, face: 'normal' })], [44, p([0, hs * 0.74], 0, [10, 0.8], [170, 0.8], { ...LEGS(st), sy: 0.84, face: 'normal' })]]),
    // Sits down on the air and rests.
    cirrus: () => {
      const sit = (y: number, torso: number): Pose => { const h: P2 = [0, hs * y]; return { ...st, hip: h, torso, head: 5, armN: [L * 0.34, h[1] + 0.9], armF: [-L * 0.2, h[1] + 0.9], bendF: 1, legN: [L * 0.3, h[1] - 1.6], legF: [-L * 0.02, h[1] - 1.9], face: 'closed' }; };
      return loop(140, [[0, sit(0.96, -3)], [70, sit(1.08, 1)], [140, sit(0.96, -3)]]);
    },
  };
  return { victory: (wins[id] ?? wins.blaze)(), defeat: tired(rig, st) };
}
const LEGS = (st: Pose): Pose => ({ legN: st.legN, legF: st.legF });
const WIDE = (L: number): Pose => ({ legN: [L * 0.5, 0], legF: [-L * 0.5, 0] });
