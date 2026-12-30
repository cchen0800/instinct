// The bold poses of moving about: the dash, the turn, the skid, the crouch before a jump, the stretch
// after it, the landing. Timed picture by picture in tournament footage of Smash Ultimate
// (docs/smash-motion.md). There a new pose arrives within one to three pictures and is then held, almost
// still, while the body travels. These tables say where the body goes; motion.ts carries it there.
import type { Fighter } from '../sim/fighter.ts';
import type { Style } from './motion.ts';

/** Forward, up, and how the sole tips (+ = toes up). Lengths are shares of the leg. */
type FootAt = [number, number, number];
/** Forward and up from the shoulder, in shares of the arm. */
type HandAt = [number, number];
export interface KeyPose {
  /** Hips: forward of the fighter's spot, and height. 1 = standing with straight legs. */
  px: number;
  py: number;
  /** Trunk lean in degrees (+ = forward), and which way hips and chest turn (- = toward the camera). */
  lean: number;
  hip: number;
  chest: number;
  footR: FootAt;
  footL: FootAt;
  handR: HandAt;
  handL: HandAt;
  /** How far apart the feet and hands are, toward and away from the camera. 1 = as usual. */
  wide: number;
}
/** A pose and how much of the body follows it, 0 to 1. */
export interface Held { pose: KeyPose; k: number }

// R is the near leg. It leads.
const PUSH: KeyPose = { px: 0.06, py: 0.76, lean: 50, hip: -20, chest: -34, footR: [0.2, 0.14, -18], footL: [-0.56, 0, -42], handR: [-0.55, -0.42], handL: [0.55, -0.3], wide: 0.8 };
const DRIVE: KeyPose = { px: 0.08, py: 0.8, lean: 46, hip: -28, chest: -20, footR: [0.5, 0.22, 2], footL: [-0.72, 0.1, -76], handR: [-0.74, -0.28], handL: [0.66, -0.08], wide: 0.75 };
const STRIDE: KeyPose = { px: 0.08, py: 0.88, lean: 35, hip: -24, chest: -16, footR: [0.6, 0.08, 12], footL: [-0.74, 0.32, -94], handR: [-0.66, -0.36], handL: [0.58, -0.12], wide: 0.7 };
const PLANT: KeyPose = { px: 0, py: 0.7, lean: 16, hip: 0, chest: 0, footR: [0, 0, 0], footL: [0, 0, 0], handR: [0.18, -0.55], handL: [0.18, -0.55], wide: 2.7 };
const SKID: KeyPose = { px: -0.14, py: 0.74, lean: -15, hip: -34, chest: -46, footR: [0.62, 0, 16], footL: [-0.22, 0, -30], handR: [0.5, 0.06], handL: [-0.55, 0.1], wide: 1.2 };
const SQUAT: KeyPose = { px: -0.03, py: 0.6, lean: 36, hip: -18, chest: -26, footR: [0.26, 0, -6], footL: [-0.3, 0, -16], handR: [-0.52, -0.5], handL: [-0.38, -0.6], wide: 1.2 };
const LEAP: KeyPose = { px: 0, py: 1, lean: 3, hip: -12, chest: 6, footR: [0.02, -0.05, -66], footL: [-0.2, 0, -72], handR: [0.3, 0.78], handL: [-0.36, 0.36], wide: 0.9 };
const RISE: KeyPose = { px: 0, py: 0.98, lean: 11, hip: -20, chest: -24, footR: [0.36, 0.44, -30], footL: [-0.26, 0.16, -62], handR: [0.56, -0.02], handL: [-0.52, -0.22], wide: 1 };
const FLOAT: KeyPose = { px: 0, py: 0.97, lean: 7, hip: -18, chest: -26, footR: [0.3, 0.34, -26], footL: [-0.22, 0.26, -54], handR: [0.62, 0.12], handL: [-0.6, 0.1], wide: 1.25 };
const DROP: KeyPose = { px: 0, py: 0.98, lean: 9, hip: -18, chest: -24, footR: [0.24, 0.1, -14], footL: [-0.3, 0.2, -44], handR: [0.6, 0.34], handL: [-0.64, 0.38], wide: 1.4 };
const LAND: KeyPose = { px: -0.03, py: 0.62, lean: 36, hip: -16, chest: -26, footR: [0.42, 0, 2], footL: [-0.4, 0, -12], handR: [0.42, -0.42], handL: [-0.5, -0.12], wide: 1.35 };

// Struck: the body folds around the blow, hips driven back and the limbs left behind. From the back it arches instead.
const FOLD: KeyPose = { px: -0.24, py: 0.8, lean: 46, hip: -26, chest: -14, footR: [0.3, 0, 12], footL: [-0.16, 0, -26], handR: [0.74, -0.08], handL: [0.66, 0.2], wide: 1.3 };
const ARCH: KeyPose = { px: 0.2, py: 0.84, lean: -30, hip: -20, chest: -36, footR: [0.16, 0, -20], footL: [-0.32, 0, -44], handR: [-0.5, 0.2], handL: [-0.62, -0.05], wide: 1.3 };
// Launched: flat out, arms and legs trailing behind. The whole body is tipped as well (thrown, below).
const FLUNG: KeyPose = { px: 0, py: 0.98, lean: 16, hip: -22, chest: -20, footR: [0.5, 0.2, 6], footL: [0.24, 0.02, -34], handR: [0.6, 0.42], handL: [0.44, 0.66], wide: 1.5 };

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ease = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
function blend(a: KeyPose, b: KeyPose, k: number): KeyPose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const m = (x: number, y: number) => x + (y - x) * k;
  const l = <T extends number[]>(x: T, y: T) => x.map((v, i) => m(v, y[i])) as T;
  return {
    px: m(a.px, b.px), py: m(a.py, b.py), lean: m(a.lean, b.lean), hip: m(a.hip, b.hip), chest: m(a.chest, b.chest), wide: m(a.wide, b.wide),
    footR: l(a.footR, b.footR), footL: l(a.footL, b.footL), handR: l(a.handR, b.handR), handL: l(a.handL, b.handL),
  };
}
/** The dash on its step n: one push, then a single long stride held to the end. */
const dash = (n: number): KeyPose => (n <= 1 ? PUSH : n < 4 ? blend(PUSH, DRIVE, (n - 1) / 2) : blend(DRIVE, STRIDE, ease((n - 3) / 7)));

/** How far the body has turned to face the camera while it changes direction, in degrees, and to which side it belongs. */
export function turned(f: Fighter): { angle: number; before: boolean } | null {
  if (f.state === 'dash' && f.pivot) {
    const at = [118, 90, 90, 48, 14][f.sf - 1] ?? 0;
    return { angle: at > 90 ? 180 - at : at, before: at > 90 };
  }
  if (f.state === 'runTurn') {
    if (f.sf < 7) return { angle: [0, 0, 0, 26, 62, 84][f.sf - 1] ?? 0, before: false };
    return { angle: [90, 78, 44, 14][f.sf - 7] ?? 0, before: false };
  }
  return null;
}

/** Is the fighter being knocked toward its own back? */
const backward = (f: Fighter): boolean => (f.pending ? Math.cos((f.pending.ang * Math.PI) / 180) * f.facing <= 0.01 : f.kbx * f.facing <= 0);
/** Struck: the body shakes from side to side while both fighters are frozen, less and less. In game units. */
export const rattle = (f: Fighter): number =>
  f.hitlag > 0 && f.pending ? clamp(0.2 + f.pending.kb / 220, 0.25, 0.8) * Math.min(1, f.hitlag / 7) * (f.hitlag % 2 ? 1 : -1) : 0;
/** How the whole body is tipped just after a hard launch, in degrees (- = onto the back). The tumble follows. */
export function thrown(f: Fighter): number | null {
  if (f.state !== 'hitstun' || !f.tumbling || f.grounded || f.hitlag > 0) return null;
  if (f.sf > 10) return null;
  const steep = clamp(Math.atan2(f.kby, Math.abs(f.kbx) + 0.001) / (Math.PI / 2), -0.3, 1);
  return (backward(f) ? -1 : 1) * (78 - 50 * steep);
}

/**
 * The pose the fighter should be in now, or null when none of these apply.
 * landed: steps since the feet touched down. hard: 0 to 1, how fast the fall was. running: 0 to 1, how far the
 * run has taken over from the dash.
 */
export function keyPose(f: Fighter, style: Style, landed: number, hard: number, running: number): Held | null {
  // The cloud and the shadow move with less effort than the two brawlers.
  const ease1 = style === 'cirrus' ? 0.7 : style === 'veil' ? 0.82 : 1;
  switch (f.state) {
    case 'dash':
      if (f.pivot) return { pose: f.sf <= 3 ? PLANT : blend(PLANT, dash(f.sf - 3), (f.sf - 3) / 2), k: Math.max(ease1, f.sf <= 4 ? 0.9 : 0) };
      return { pose: dash(f.sf), k: ease1 };
    case 'run': return running < 1 ? { pose: STRIDE, k: (1 - running) * ease1 } : null;
    case 'runTurn':
      if (f.sf < 5) return { pose: SKID, k: 1 };
      if (f.sf < 9) return { pose: blend(SKID, PLANT, (f.sf - 4) / 2), k: 1 };
      return { pose: blend(PLANT, dash(f.sf - 8), (f.sf - 8) / 2), k: 1 };
    case 'runBrake': return { pose: SKID, k: 1 - ease((f.sf - 6) / 6) };
    case 'jumpSquat': return { pose: SQUAT, k: 1 };
    case 'air': {
      if (f.djFrame < 24) return null; // the flip of a second jump
      const v = f.vy + f.kby;
      const up = f.jumpFrame < 14 ? blend(LEAP, RISE, ease((f.jumpFrame - 3) / 5)) : RISE;
      return { pose: v > 0.1 ? blend(FLOAT, up, f.jumpFrame < 14 ? 1 : ease(v / 0.9)) : blend(FLOAT, DROP, ease(-v / 0.9)), k: style === 'cirrus' ? 0.6 : 1 };
    }
    case 'land': case 'landLag': case 'idle': case 'crouch': case 'walk': {
      // Down at once and held, then up again in a few steps. A long landing stays down until it ends.
      const stay = f.state === 'landLag' ? Math.max(4, f.landLen - 5) : 4;
      const k = f.state === 'landLag' || landed <= 30 ? 1 - ease((landed - stay) / 7) : 0;
      return k > 0 ? { pose: LAND, k: k * (0.62 + 0.38 * hard) } : null;
    }
    case 'hitstun': {
      if (f.hitlag > 0) return { pose: backward(f) ? FOLD : ARCH, k: 1 };
      if (f.tumbling && !f.grounded) return { pose: FLUNG, k: 1 - ease((f.sf - 12) / 12) };
      // A light hit: the fold opens again as the fighter gets hold of himself.
      return { pose: backward(f) ? FOLD : ARCH, k: 1 - ease((f.sf - 2) / 8) };
    }
    default: return null;
  }
}
