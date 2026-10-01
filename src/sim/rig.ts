// Skeleton math: turn keyframe poses into joint positions.
// Body frame: x forward (the way the fighter faces), y up, origin at the feet.
// Limb angles are measured from straight down, rotating toward forward.
import { DEG, type EaseName, angleDiff, angleFromDown, clamp, dirFromDown, ease, lerp } from './math.ts';
import type { AnimDef, Expression, LimbSpec, Pose, RigDef } from './types.ts';

/** A fully resolved pose: plain numbers that can be blended. */
export interface PoseN {
  hx: number;
  hy: number;
  /** torso lean */
  t: number;
  /** head tilt */
  h: number;
  aN: number; eN: number; aF: number; eF: number;
  lN: number; kN: number; lF: number; kF: number;
  rot: number;
  sx: number;
  sy: number;
  w: number;
  face: Expression;
}

export interface Pt { x: number; y: number }

/** Joint positions in the body frame (after whole-body rotation and squash). */
export interface Joints {
  hip: Pt; chest: Pt; neck: Pt; head: Pt; shoulder: Pt;
  /** Near and far shoulder / hip, offset a little for a three-quarter look. */
  shoulderN: Pt; shoulderF: Pt; hipN: Pt; hipF: Pt;
  elbowN: Pt; handN: Pt; elbowF: Pt; handF: Pt;
  kneeN: Pt; footN: Pt; kneeF: Pt; footF: Pt;
  toeN: Pt; toeF: Pt;
  wpn: Pt; wpnTip: Pt;
  /** Absolute angle of the head axis from vertical (degrees, forward positive). */
  headAng: number;
  /** Absolute torso lean including body rotation. */
  torsoAng: number;
  rot: number;
}

export const legLen = (r: RigDef): number => r.thigh + r.shin;
export const armLen = (r: RigDef): number => r.upperArm + r.forearm;

export function basePose(r: RigDef): PoseN {
  const p: PoseN = {
    hx: 0, hy: legLen(r) * 0.96, t: 4, h: -4,
    aN: 18, eN: 28, aF: -12, eF: 30,
    lN: 0, kN: 0, lF: 0, kF: 0,
    rot: 0, sx: 1, sy: 1, w: 80, face: 'normal',
  };
  // Stand with the feet slightly apart.
  setLeg(r, p, 'N', [1.6, 0], 1);
  setLeg(r, p, 'F', [-1.4, 0], 1);
  return p;
}

/** Two-bone IK. Returns absolute angles (from down) of the upper and lower bone. */
function solveIK(sx: number, sy: number, tx: number, ty: number, l1: number, l2: number, bend: number): [number, number] {
  const dx = tx - sx;
  const dy = ty - sy;
  let d = Math.hypot(dx, dy);
  const minD = Math.abs(l1 - l2) + 1e-3;
  const maxD = l1 + l2 - 1e-4;
  d = clamp(d, minD, maxD);
  const phi = angleFromDown(dx, dy);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const alpha = Math.acos(cosA) / DEG;
  const th1 = phi + bend * alpha;
  const [jx, jy] = dirFromDown(th1);
  const ex = sx + jx * l1;
  const ey = sy + jy * l1;
  const th2 = angleFromDown(tx - ex, ty - ey);
  return [th1, th2];
}

function shoulderOf(r: RigDef, p: PoseN, side: 'N' | 'F' | 'C' = 'C'): Pt {
  const ux = Math.sin(p.t * DEG);
  const uy = Math.cos(p.t * DEG);
  const d = r.torso * 0.86;
  // Forward direction across the chest.
  const k = side === 'N' ? r.torso * 0.07 : side === 'F' ? -r.torso * 0.12 : 0;
  return { x: p.hx + ux * d + uy * k, y: p.hy + uy * d - ux * k };
}

function hipOf(r: RigDef, p: PoseN, side: 'N' | 'F'): Pt {
  return { x: p.hx + (side === 'N' ? r.thigh * 0.07 : -r.thigh * 0.1), y: p.hy };
}

function setArm(r: RigDef, p: PoseN, side: 'N' | 'F', target: readonly [number, number], bend: number): void {
  const s = shoulderOf(r, p, side);
  const [th1, th2] = solveIK(s.x, s.y, target[0], target[1], r.upperArm, r.forearm, bend);
  const a = th1 + p.t;
  const e = th2 - th1;
  if (side === 'N') { p.aN = a; p.eN = e; } else { p.aF = a; p.eF = e; }
}

function setLeg(r: RigDef, p: PoseN, side: 'N' | 'F', target: readonly [number, number], bend: number): void {
  const h = hipOf(r, p, side);
  const [th1, th2] = solveIK(h.x, h.y, target[0], target[1], r.thigh, r.shin, bend);
  const k = th1 - th2;
  if (side === 'N') { p.lN = th1; p.kN = k; } else { p.lF = th1; p.kF = k; }
}

function isAngles(s: LimbSpec): s is { readonly a: readonly [number, number] } {
  return !Array.isArray(s);
}

/** Apply a partial keyframe pose on top of the previous resolved pose. */
export function resolvePose(r: RigDef, k: Pose, prev: PoseN): PoseN {
  const p: PoseN = { ...prev };
  if (k.hip) { p.hx = k.hip[0]; p.hy = k.hip[1]; }
  if (k.torso !== undefined) p.t = k.torso;
  if (k.head !== undefined) p.h = k.head;
  if (k.rot !== undefined) p.rot = k.rot;
  if (k.sx !== undefined) p.sx = k.sx;
  if (k.sy !== undefined) p.sy = k.sy;
  if (k.wpn !== undefined) p.w = k.wpn;
  p.face = k.face ?? 'normal';
  if (k.armN) {
    if (isAngles(k.armN)) { p.aN = k.armN.a[0]; p.eN = k.armN.a[1]; } else setArm(r, p, 'N', k.armN, k.bendN ?? -1);
  }
  if (k.armF) {
    if (isAngles(k.armF)) { p.aF = k.armF.a[0]; p.eF = k.armF.a[1]; } else setArm(r, p, 'F', k.armF, k.bendF ?? -1);
  }
  if (k.legN) {
    if (isAngles(k.legN)) { p.lN = k.legN.a[0]; p.kN = k.legN.a[1]; } else setLeg(r, p, 'N', k.legN, 1);
  }
  if (k.legF) {
    if (isAngles(k.legF)) { p.lF = k.legF.a[0]; p.kF = k.legF.a[1]; } else setLeg(r, p, 'F', k.legF, 1);
  }
  return p;
}

const lerpAng = (a: number, b: number, t: number): number => a + angleDiff(a, b) * t;

/** Blend two poses. rawRot spins through the full angle (keyframes); otherwise rotation takes the short way (transitions). */
export function blendPose(a: PoseN, b: PoseN, t: number, rawRot = true): PoseN {
  if (t <= 0) return a;
  if (t >= 1) return b;
  // Arm angles are stored relative to the torso. Blend the world angle the short way,
  // so a punch thrown while the torso swings forward travels under, not over the head.
  const tt = lerp(a.t, b.t, t);
  const armAng = (x: number, y: number): number => lerpAng(x - a.t, y - b.t, t) + tt;
  return {
    hx: lerp(a.hx, b.hx, t),
    hy: lerp(a.hy, b.hy, t),
    t: tt,
    h: lerp(a.h, b.h, t),
    aN: armAng(a.aN, b.aN), eN: lerpAng(a.eN, b.eN, t),
    aF: armAng(a.aF, b.aF), eF: lerpAng(a.eF, b.eF, t),
    lN: lerpAng(a.lN, b.lN, t), kN: lerpAng(a.kN, b.kN, t),
    lF: lerpAng(a.lF, b.lF, t), kF: lerpAng(a.kF, b.kF, t),
    rot: rawRot ? lerp(a.rot, b.rot, t) : lerpAng(a.rot, b.rot, t),
    sx: lerp(a.sx, b.sx, t),
    sy: lerp(a.sy, b.sy, t),
    w: lerpAng(a.w, b.w, t),
    face: t < 0.5 ? a.face : b.face,
  };
}

/** Rotation pivot for flips: the middle of the body. */
function pivotOf(r: RigDef, p: PoseN): Pt {
  return { x: p.hx, y: p.hy + r.torso * 0.35 };
}

export function computeJoints(r: RigDef, p: PoseN, out?: Joints): Joints {
  const ux = Math.sin(p.t * DEG);
  const uy = Math.cos(p.t * DEG);
  const hip = { x: p.hx, y: p.hy };
  const neck = { x: hip.x + ux * r.torso, y: hip.y + uy * r.torso };
  const chest = { x: hip.x + ux * r.torso * 0.62, y: hip.y + uy * r.torso * 0.62 };
  const ha = (p.t + p.h) * DEG;
  const hd = r.neck + r.headR;
  const head = { x: neck.x + Math.sin(ha) * hd, y: neck.y + Math.cos(ha) * hd };
  const shoulder = shoulderOf(r, p);
  const shoulderN = shoulderOf(r, p, 'N');
  const shoulderF = shoulderOf(r, p, 'F');
  const hipN = hipOf(r, p, 'N');
  const hipF = hipOf(r, p, 'F');

  const uaN = -p.t + p.aN;
  const faN = uaN + p.eN;
  const [e1x, e1y] = dirFromDown(uaN);
  const elbowN = { x: shoulderN.x + e1x * r.upperArm, y: shoulderN.y + e1y * r.upperArm };
  const [h1x, h1y] = dirFromDown(faN);
  const handN = { x: elbowN.x + h1x * r.forearm, y: elbowN.y + h1y * r.forearm };

  const uaF = -p.t + p.aF;
  const faF = uaF + p.eF;
  const [e2x, e2y] = dirFromDown(uaF);
  const elbowF = { x: shoulderF.x + e2x * r.upperArm, y: shoulderF.y + e2y * r.upperArm };
  const [h2x, h2y] = dirFromDown(faF);
  const handF = { x: elbowF.x + h2x * r.forearm, y: elbowF.y + h2y * r.forearm };

  const shN = p.lN - p.kN;
  const [k1x, k1y] = dirFromDown(p.lN);
  const kneeN = { x: hipN.x + k1x * r.thigh, y: hipN.y + k1y * r.thigh };
  const [f1x, f1y] = dirFromDown(shN);
  const footN = { x: kneeN.x + f1x * r.shin, y: kneeN.y + f1y * r.shin };
  const [t1x, t1y] = dirFromDown(shN + 90);
  const toeN = { x: footN.x + t1x * 2, y: footN.y + t1y * 2 };

  const shF = p.lF - p.kF;
  const [k2x, k2y] = dirFromDown(p.lF);
  const kneeF = { x: hipF.x + k2x * r.thigh, y: hipF.y + k2y * r.thigh };
  const [f2x, f2y] = dirFromDown(shF);
  const footF = { x: kneeF.x + f2x * r.shin, y: kneeF.y + f2y * r.shin };
  const [t2x, t2y] = dirFromDown(shF + 90);
  const toeF = { x: footF.x + t2x * 2, y: footF.y + t2y * 2 };

  const wa = faN + p.w;
  const [wx, wy] = dirFromDown(wa);
  const wpn = { x: handN.x, y: handN.y };
  const wpnTip = { x: handN.x + wx * r.weapon, y: handN.y + wy * r.weapon };

  const j: Joints = out ?? ({} as Joints);
  j.hip = hip; j.chest = chest; j.neck = neck; j.head = head; j.shoulder = shoulder;
  j.shoulderN = shoulderN; j.shoulderF = shoulderF; j.hipN = hipN; j.hipF = hipF;
  j.elbowN = elbowN; j.handN = handN; j.elbowF = elbowF; j.handF = handF;
  j.kneeN = kneeN; j.footN = footN; j.kneeF = kneeF; j.footF = footF;
  j.toeN = toeN; j.toeF = toeF;
  j.wpn = wpn; j.wpnTip = wpnTip;
  j.headAng = p.t + p.h + p.rot;
  j.torsoAng = p.t + p.rot;
  j.rot = p.rot;

  // Whole-body rotation around the body center, then squash and stretch from the feet.
  if (p.rot !== 0 || p.sx !== 1 || p.sy !== 1) {
    const pv = pivotOf(r, p);
    const c = Math.cos(p.rot * DEG);
    const s = Math.sin(p.rot * DEG);
    const pts: Pt[] = [hip, chest, neck, head, shoulder, shoulderN, shoulderF, hipN, hipF, elbowN, handN, elbowF, handF, kneeN, footN, kneeF, footF, toeN, toeF, wpn, wpnTip];
    for (const q of pts) {
      const dx = q.x - pv.x;
      const dy = q.y - pv.y;
      q.x = (pv.x + dx * c + dy * s) * p.sx;
      q.y = (pv.y - dx * s + dy * c) * p.sy;
    }
  }
  return j;
}

/** Absolute angle (from down) of the near forearm, used by weapon drawing. */
export function forearmAngle(p: PoseN): number {
  return -p.t + p.aN + p.eN + p.rot;
}

// ---------------------------------------------------------------- animation

export interface CompiledAnim {
  frames: number[];
  poses: PoseN[];
  eases: (EaseName | undefined)[];
  loop: number;
  len: number;
}

export function compileAnim(r: RigDef, anim: AnimDef, base: PoseN): CompiledAnim {
  const keys = [...anim.keys].sort((a, b) => a.f - b.f);
  const frames: number[] = [];
  const poses: PoseN[] = [];
  const eases: CompiledAnim['eases'] = [];
  let prev = base;
  for (const k of keys) {
    const p = resolvePose(r, k.p, prev);
    frames.push(k.f);
    poses.push(p);
    eases.push(k.e);
    prev = p;
  }
  const len = keys.length ? keys[keys.length - 1].f : 0;
  return { frames, poses, eases, loop: anim.loop ?? 0, len };
}

export function sampleAnim(c: CompiledAnim, frame: number): PoseN {
  const n = c.frames.length;
  if (n === 0) throw new Error('empty animation');
  if (n === 1) return c.poses[0];
  let f = frame;
  if (c.loop > 0) {
    f = ((frame % c.loop) + c.loop) % c.loop;
    // Between the last key and the loop end, blend back to the first key.
    const lastF = c.frames[n - 1];
    if (f >= lastF) {
      const span = c.loop - lastF + c.frames[0];
      const t = span > 0 ? (f - lastF) / span : 1;
      return blendPose(c.poses[n - 1], c.poses[0], ease(c.eases[0], t));
    }
    if (f < c.frames[0]) {
      const span = c.loop - c.frames[n - 1] + c.frames[0];
      const t = span > 0 ? (f + c.loop - c.frames[n - 1]) / span : 1;
      return blendPose(c.poses[n - 1], c.poses[0], ease(c.eases[0], t));
    }
  }
  if (f <= c.frames[0]) return c.poses[0];
  if (f >= c.frames[n - 1]) return c.poses[n - 1];
  let i = 0;
  while (i < n - 1 && c.frames[i + 1] < f) i++;
  const f0 = c.frames[i];
  const f1 = c.frames[i + 1];
  const t = f1 > f0 ? (f - f0) / (f1 - f0) : 1;
  return blendPose(c.poses[i], c.poses[i + 1], ease(c.eases[i + 1], t));
}
