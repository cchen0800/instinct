// Poses a rigged 3D humanoid from the game's 2D skeleton.
//
// Every frame the bones go back to their rest pose, then each bone turns (parents first) so that it
// points where the matching 2D bone points. The 2D skeleton is in the body frame: x forward, y up,
// with the near limbs toward the camera (+z) and the far limbs away from it (-z).
// The model is turned to face +x, so its right side is the near side.
import * as THREE from 'three';
import type { Joints, Pt } from '../sim/rig.ts';

export type BoneKey =
  | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'upperArmN' | 'foreArmN' | 'handN' | 'upperArmF' | 'foreArmF' | 'handF'
  | 'thighN' | 'shinN' | 'footN' | 'thighF' | 'shinF' | 'footF';

/** Name patterns for common rigs (Mixamo, Quaternius, Blender Rigify-like, VRM). Near = right side. */
const PATTERNS: Record<BoneKey, RegExp[]> = {
  hips: [/hips$/i, /pelvis$/i, /^hip$/i],
  spine: [/spine$/i, /spine0?1$/i, /spine\.001$/i],
  chest: [/spine0?2$/i, /chest$/i, /upperchest$/i, /spine\.00[23]$/i],
  neck: [/neck$/i, /neck0?1$/i],
  head: [/head$/i],
  upperArmN: [/right.?arm$/i, /upper_?arm\.?_?r$/i, /arm\.?_?r$/i, /r.?upperarm$/i, /rightupperarm$/i, /shoulder_?r$/i],
  foreArmN: [/right.?fore.?arm$/i, /lower_?arm\.?_?r$/i, /forearm\.?_?r$/i, /r.?forearm$/i, /rightlowerarm$/i, /elbow_?r$/i],
  handN: [/right.?hand$/i, /hand\.?_?r$/i, /r.?hand$/i, /wrist_?r$/i],
  upperArmF: [/left.?arm$/i, /upper_?arm\.?_?l$/i, /arm\.?_?l$/i, /l.?upperarm$/i, /leftupperarm$/i, /shoulder_?l$/i],
  foreArmF: [/left.?fore.?arm$/i, /lower_?arm\.?_?l$/i, /forearm\.?_?l$/i, /l.?forearm$/i, /leftlowerarm$/i, /elbow_?l$/i],
  handF: [/left.?hand$/i, /hand\.?_?l$/i, /l.?hand$/i, /wrist_?l$/i],
  thighN: [/right.?up.?leg$/i, /thigh\.?_?r$/i, /upper_?leg\.?_?r$/i, /r.?thigh$/i, /rightupperleg$/i, /upleg_?r$/i],
  shinN: [/right.?leg$/i, /shin\.?_?r$/i, /lower_?leg\.?_?r$/i, /r.?calf$/i, /rightlowerleg$/i, /^leg_?r$/i, /knee_?r$/i],
  footN: [/right.?foot$/i, /foot\.?_?r$/i, /r.?foot$/i, /ankle_?r$/i],
  thighF: [/left.?up.?leg$/i, /thigh\.?_?l$/i, /upper_?leg\.?_?l$/i, /l.?thigh$/i, /leftupperleg$/i, /upleg_?l$/i],
  shinF: [/left.?leg$/i, /shin\.?_?l$/i, /lower_?leg\.?_?l$/i, /l.?calf$/i, /leftlowerleg$/i, /^leg_?l$/i, /knee_?l$/i],
  footF: [/left.?foot$/i, /foot\.?_?l$/i, /l.?foot$/i, /ankle_?l$/i],
};

/** Strip rig prefixes like "mixamorig:" or "Armature_" before matching. */
function clean(name: string): string {
  return name.replace(/^.*mixamorig[:_]?/i, '').replace(/^(armature|rig|def|org)[_.:-]?/i, '');
}

export function findBones(model: THREE.Object3D, override: Partial<Record<BoneKey, string>> = {}): Partial<Record<BoneKey, THREE.Bone>> {
  const bones: THREE.Bone[] = [];
  model.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone);
  });
  const out: Partial<Record<BoneKey, THREE.Bone>> = {};
  for (const key of Object.keys(PATTERNS) as BoneKey[]) {
    const want = override[key];
    if (want) {
      const b = bones.find((x) => x.name === want);
      if (b) out[key] = b;
      continue;
    }
    for (const re of PATTERNS[key]) {
      const b = bones.find((x) => re.test(clean(x.name)) && !Object.values(out).includes(x));
      if (b) {
        out[key] = b;
        break;
      }
    }
  }
  return out;
}

/** Which 2D points each bone should run between, as [from, to]. */
const AIMS: [BoneKey, BoneKey | null, (j: Joints) => [Pt, Pt]][] = [
  ['hips', 'spine', (j) => [j.hip, j.chest]],
  ['spine', 'chest', (j) => [j.hip, j.chest]],
  ['chest', 'neck', (j) => [j.chest, j.neck]],
  ['neck', 'head', (j) => [j.neck, j.head]],
  ['thighN', 'shinN', (j) => [j.hipN, j.kneeN]],
  ['shinN', 'footN', (j) => [j.kneeN, j.footN]],
  ['thighF', 'shinF', (j) => [j.hipF, j.kneeF]],
  ['shinF', 'footF', (j) => [j.kneeF, j.footF]],
  ['upperArmN', 'foreArmN', (j) => [j.shoulderN, j.elbowN]],
  ['foreArmN', 'handN', (j) => [j.elbowN, j.handN]],
  ['upperArmF', 'foreArmF', (j) => [j.shoulderF, j.elbowF]],
  ['foreArmF', 'handF', (j) => [j.elbowF, j.handF]],
];

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const cur = new THREE.Vector3();
const want = new THREE.Vector3();
const dq = new THREE.Quaternion();
const wq = new THREE.Quaternion();
const pq = new THREE.Quaternion();

export class Retarget {
  readonly bones: Partial<Record<BoneKey, THREE.Bone>>;
  private rest = new Map<THREE.Bone, THREE.Quaternion>();
  private restHips: THREE.Vector3 | null = null;
  private axes = new Map<BoneKey, THREE.Vector3>();
  /** The model's leg length in its own units, for scaling it to the game skeleton. */
  readonly legLen: number;
  readonly model: THREE.Object3D;

  constructor(model: THREE.Object3D, override: Partial<Record<BoneKey, string>> = {}) {
    this.model = model;
    this.bones = findBones(model, override);
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.rest.set(o as THREE.Bone, (o as THREE.Bone).quaternion.clone());
    });
    const h = this.bones.hips;
    if (h) this.restHips = h.position.clone();
    model.updateMatrixWorld(true);
    // Each bone's own axis, in its local frame: toward the child it aims at. The head has no
    // child to aim at, so its axis is the model's up direction in the rest pose.
    for (const [key, childKey] of AIMS) {
      const b = this.bones[key];
      const c = childKey ? this.bones[childKey] : null;
      if (!b || !c) continue;
      b.getWorldPosition(va);
      c.getWorldPosition(vb);
      b.getWorldQuaternion(wq);
      this.axes.set(key, vb.sub(va).applyQuaternion(wq.invert()).normalize().clone());
    }
    const hd = this.bones.head;
    if (hd) {
      hd.getWorldQuaternion(wq);
      this.axes.set('head', new THREE.Vector3(0, 1, 0).applyQuaternion(wq.invert()).normalize());
    }
    const t = this.bones.thighN;
    const f = this.bones.footN;
    this.legLen = t && f ? t.getWorldPosition(va).distanceTo(f.getWorldPosition(vb)) : 1;
  }

  missing(): BoneKey[] {
    return (Object.keys(PATTERNS) as BoneKey[]).filter((k) => !this.bones[k]);
  }

  /**
   * Pose the model. `root` holds the model and must sit with no mirror and no offset while this runs,
   * so world space equals the body frame. `depth` pushes near limbs toward the camera.
   */
  pose(root: THREE.Object3D, j: Joints, headAng: number): void {
    for (const [b, q] of this.rest) b.quaternion.copy(q);
    if (this.bones.hips && this.restHips) this.bones.hips.position.copy(this.restHips);
    root.updateMatrixWorld(true);
    for (const [key, , pts] of AIMS) {
      const [p, q] = pts(j);
      want.set(q.x - p.x, q.y - p.y, 0);
      this.aim(key, want);
    }
    const a = (headAng * Math.PI) / 180;
    want.set(Math.sin(a), Math.cos(a), 0);
    this.aim('head', want);
  }

  /** Turn one bone so its own axis (toward its child, or up for the head) points along `dir`. */
  private aim(key: BoneKey, dir: THREE.Vector3): void {
    const b = this.bones[key];
    const axis = this.axes.get(key);
    if (!b || !axis || dir.lengthSq() < 1e-8) return;
    b.getWorldQuaternion(wq);
    cur.copy(axis).applyQuaternion(wq).normalize();
    dq.setFromUnitVectors(cur, want.copy(dir).normalize());
    wq.premultiply(dq);
    if (b.parent) {
      b.parent.getWorldQuaternion(pq);
      wq.premultiply(pq.invert());
    }
    b.quaternion.copy(wq);
    b.updateMatrixWorld(true);
  }
}
