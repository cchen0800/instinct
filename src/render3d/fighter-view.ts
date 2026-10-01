// One fighter in 3D. Each frame it reads the fighter's 2D skeleton (the same joints that place the
// hitboxes) and poses a 3D body to match, so every existing animation carries over.
// The real body is a rigged model in costume (ModelBody). Until the models load, or for a fighter
// with no 3D look, a stand-in built from rounded parts (Mannequin) takes its place.
// The near side of the body sits in front of the play plane and the far side behind it.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Fighter } from '../sim/fighter.ts';
import { type Joints, type Pt, computeJoints, legLen } from '../sim/rig.ts';
import type { Palette } from '../sim/types.ts';
import { LOOKS_3D, type Look3D, type Paint, type PropCtx, type Region, regionOf } from './looks.ts';
import { model } from './models.ts';
import { type BoneKey, Retarget } from './retarget.ts';
import { RobotBody } from './robot-body.ts';

/** Fighters drawn as rigid robots instead of a skinned model. */
const ROBOTS = new Set(['talos']);

const UP = new THREE.Vector3(0, 1, 0);
const tmpJ = {} as Joints;

/** A rounded rod between two points: a cylinder with a ball at each end. */
class Rod {
  readonly group = new THREE.Group();
  private body: THREE.Mesh;
  private a: THREE.Mesh;
  private b: THREE.Mesh;
  constructor(r: number, mat: THREE.Material, r2 = r) {
    this.body = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, 1, 16, 1, true), mat);
    this.a = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
    this.b = new THREE.Mesh(new THREE.SphereGeometry(r2, 16, 12), mat);
    for (const m of [this.body, this.a, this.b]) {
      m.castShadow = true;
      this.group.add(m);
    }
  }
  set(p: Pt, q: Pt, z: number): void {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy) || 0.001;
    this.body.position.set((p.x + q.x) / 2, (p.y + q.y) / 2, z);
    this.body.scale.set(1, len, 1);
    this.body.quaternion.setFromUnitVectors(UP, new THREE.Vector3(dx / len, dy / len, 0));
    this.a.position.set(p.x, p.y, z);
    this.b.position.set(q.x, q.y, z);
  }
}

class Mannequin {
  readonly root = new THREE.Group();
  f: Fighter;
  private mats: { main: THREE.MeshStandardMaterial; dark: THREE.MeshStandardMaterial; skin: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial; glow: THREE.MeshStandardMaterial };
  private parts: Record<string, Rod> = {};
  private head: THREE.Mesh;
  private torso: Rod;
  private blade: THREE.Mesh | null = null;

  constructor(f: Fighter) {
    this.f = f;
    const p = f.palette;
    const std = (c: string, rough = 0.55, metal = 0.1) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: rough, metalness: metal });
    this.mats = {
      main: std(p.main, 0.45, 0.15),
      dark: std(p.dark, 0.6, 0.2),
      skin: std(p.skin, 0.65, 0),
      accent: std(p.accent, 0.4, 0.3),
      glow: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.glow), emissive: new THREE.Color(p.glow), emissiveIntensity: 2 }),
    };
    const L = f.char.look;
    const limb = L.limb * 0.95;
    const add = (k: string, r: number, mat: THREE.Material, r2 = r) => {
      const rod = new Rod(r, mat, r2);
      this.parts[k] = rod;
      this.root.add(rod.group);
    };
    add('thighF', limb * 1.05, this.mats.dark, limb * 0.85);
    add('shinF', limb * 0.85, this.mats.dark, limb * 0.7);
    add('thighN', limb * 1.05, this.mats.dark, limb * 0.85);
    add('shinN', limb * 0.85, this.mats.dark, limb * 0.7);
    add('upperF', limb * 0.85, this.mats.main, limb * 0.7);
    add('foreF', limb * 0.7, this.mats.skin, limb * 0.6);
    add('upperN', limb * 0.85, this.mats.main, limb * 0.7);
    add('foreN', limb * 0.7, this.mats.skin, limb * 0.6);
    add('footF', limb * 0.75, this.mats.accent);
    add('footN', limb * 0.75, this.mats.accent);
    this.torso = new Rod(L.waist, this.mats.main, L.chest);
    this.root.add(this.torso.group);
    this.head = new THREE.Mesh(new THREE.SphereGeometry(f.char.rig.headR, 24, 18), this.mats.skin);
    this.head.castShadow = true;
    this.root.add(this.head);
    if (f.char.rig.weapon > 0) {
      this.blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.12), this.mats.glow);
      this.root.add(this.blade);
    }
  }

  update(t: number): void {
    const f = this.f;
    const hidden = f.state === 'dead';
    this.root.visible = !hidden;
    if (hidden) return;
    const j = computeJoints(f.char.rig, f.display, tmpJ);
    this.root.position.set(f.x, f.y, 0);
    this.root.scale.set(f.facing, 1, 1);
    // Blink while intangible, as the 2D view did.
    const blink = f.isIntangible() && (f.invincible > 0 || f.state === 'respawn') && t % 8 < 4;
    this.root.visible = !blink;
    const w = f.attrs.width * 0.45;
    const P = this.parts;
    P.thighN.set(j.hipN, j.kneeN, w);
    P.shinN.set(j.kneeN, j.footN, w);
    P.thighF.set(j.hipF, j.kneeF, -w);
    P.shinF.set(j.kneeF, j.footF, -w);
    P.footN.set(j.footN, j.toeN, w);
    P.footF.set(j.footF, j.toeF, -w);
    P.upperN.set(j.shoulderN, j.elbowN, w * 1.3);
    P.foreN.set(j.elbowN, j.handN, w * 1.3);
    P.upperF.set(j.shoulderF, j.elbowF, -w * 1.3);
    P.foreF.set(j.elbowF, j.handF, -w * 1.3);
    this.torso.set(j.hip, j.neck, 0);
    this.head.position.set(j.head.x, j.head.y, 0);
    if (this.blade) {
      const dx = j.wpnTip.x - j.wpn.x;
      const dy = j.wpnTip.y - j.wpn.y;
      const len = Math.hypot(dx, dy) || 0.001;
      this.blade.position.set((j.wpn.x + j.wpnTip.x) / 2, (j.wpn.y + j.wpnTip.y) / 2, w * 1.3);
      this.blade.scale.set(1, len, 1);
      this.blade.quaternion.setFromUnitVectors(UP, new THREE.Vector3(dx / len, dy / len, 0));
    }
  }
}

/** Bone names in the base rig (Unreal style). The right side is the near side. */
const BASE_BONES: Partial<Record<BoneKey, string>> = {
  hips: 'pelvis', spine: 'spine_01', chest: 'spine_03', neck: 'neck_01', head: 'Head',
  upperArmN: 'upperarm_r', foreArmN: 'lowerarm_r', handN: 'hand_r',
  upperArmF: 'upperarm_l', foreArmF: 'lowerarm_l', handF: 'hand_l',
  thighN: 'thigh_r', shinN: 'calf_r', footN: 'foot_r',
  thighF: 'thigh_l', shinF: 'calf_l', footF: 'foot_l',
};

function paintColor(pal: Palette, p: Paint): THREE.Color | null {
  if (p === 'skin') return null;
  if (typeof p === 'string' && p.startsWith('#')) return new THREE.Color(p);
  if (Array.isArray(p)) return new THREE.Color(pal[p[0]] as string).lerp(new THREE.Color(pal[p[1]] as string), p[2]);
  return new THREE.Color(pal[p as keyof Palette] as string);
}

/**
 * Color a skinned body as a costume. Each vertex takes the color of the region its strongest bone
 * belongs to. Skin regions keep the texture; costume regions show their color, with the model's
 * muscle shading (normal map) still on top.
 */
function dress(mesh: THREE.SkinnedMesh, look: Look3D, pal: Palette): void {
  const geo = mesh.geometry.clone();
  const idx = geo.getAttribute('skinIndex');
  const wt = geo.getAttribute('skinWeight');
  const n = idx.count;
  const col = new Float32Array(n * 3);
  const skin = new Float32Array(n);
  const cache = new Map<Region, THREE.Color | null>();
  const bones = mesh.skeleton.bones;
  for (let i = 0; i < n; i++) {
    let best = 0;
    let bw = -1;
    for (let k = 0; k < 4; k++) {
      const w = wt.getComponent(i, k);
      if (w > bw) {
        bw = w;
        best = idx.getComponent(i, k);
      }
    }
    const reg = regionOf(bones[best]?.name ?? '');
    if (!cache.has(reg)) cache.set(reg, paintColor(pal, look.costume[reg]));
    const c = cache.get(reg);
    if (c) {
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    } else {
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 1;
      skin[i] = 1;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSkin', new THREE.BufferAttribute(skin, 1));
  mesh.geometry = geo;
  const src = mesh.material as THREE.MeshStandardMaterial;
  const mat = src.clone();
  mat.vertexColors = true;
  mat.roughness = look.rough;
  mat.metalness = look.metal;
  // The texture tints only the skin.
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSkin;\nvarying float vSkin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = aSkin;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSkin;')
      .replace(
        '#include <map_fragment>',
        '#ifdef USE_MAP\n  vec4 sampledDiffuseColor = texture2D( map, vMapUv );\n  diffuseColor *= mix( vec4( 1.0 ), sampledDiffuseColor, vSkin );\n#endif',
      );
  };
  mat.customProgramCacheKey = () => 'costume';
  mesh.material = mat;
}


/**
 * Close the hands into loose fists. The base model rests with flat open hands. Each finger joint
 * turns toward the palm (palms face down in the rest pose); this becomes the new rest pose.
 */
function curlFingers(model: THREE.Object3D): void {
  model.updateMatrixWorld(true);
  const palm = new THREE.Vector3(0, -1, 0);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const wq2 = new THREE.Quaternion();
  const pq2 = new THREE.Quaternion();
  const bones: THREE.Bone[] = [];
  model.traverse((o) => {
    if ((o as THREE.Bone).isBone && /^(index|middle|ring|pinky|thumb)_0[123]_[lr]$/.test(o.name)) bones.push(o as THREE.Bone);
  });
  // Knuckles first, so each joint curls from its parent's new place.
  bones.sort((x, y) => x.name.slice(-4).localeCompare(y.name.slice(-4)));
  for (const bone of bones) {
    const child = bone.children.find((c) => (c as THREE.Bone).isBone);
    if (!child) continue;
    bone.getWorldPosition(a);
    child.getWorldPosition(b);
    const dir = b.sub(a).normalize();
    const thumb = bone.name.startsWith('thumb');
    axis.crossVectors(dir, thumb ? new THREE.Vector3(0, -0.3, 1).normalize() : palm).normalize();
    if (axis.lengthSq() < 1e-6) continue;
    q.setFromAxisAngle(axis, thumb ? 0.5 : 1.25);
    bone.getWorldQuaternion(wq2).premultiply(q);
    if (bone.parent) wq2.premultiply(bone.parent.getWorldQuaternion(pq2).invert());
    bone.quaternion.copy(wq2);
    bone.updateMatrixWorld(true);
  }
}

class ModelBody {
  readonly root = new THREE.Group();
  private inner = new THREE.Group();
  private model: THREE.Object3D;
  private rt: Retarget;
  private scale: number;
  private look: Look3D;
  private sword: THREE.Object3D | null = null;
  private swordLen = 1;
  private flashMats: THREE.MeshStandardMaterial[] = [];
  private v = new THREE.Vector3();
  f: Fighter;

  constructor(f: Fighter, look: Look3D, base: THREE.Object3D) {
    this.f = f;
    this.look = look;
    this.model = cloneSkinned(base);
    const pal = f.palette;
    this.model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh && !(o as THREE.Mesh).isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false;
      if (m.isSkinnedMesh && /superhero/i.test((m.material as THREE.Material).name)) dress(m, look, pal);
      if ((o as THREE.Mesh).isMesh) this.flashMats.push((o as THREE.Mesh).material as THREE.MeshStandardMaterial);
    });
    curlFingers(this.model);
    this.rt = new Retarget(this.model, BASE_BONES);
    this.model.updateMatrixWorld(true);
    // Props, placed in the rest pose and tied to bones.
    const B = this.rt.bones;
    const wp = (b: THREE.Bone | undefined) => (b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3());
    const head = wp(B.head);
    const neck = wp(B.neck);
    // The skull: measured from the top of the body mesh, since the head bone sits at its base.
    let top = 0;
    this.model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      m.geometry.computeBoundingBox();
      top = Math.max(top, m.geometry.boundingBox?.max.y ?? 0);
    });
    const headR = 0.118 * (top / 1.8);
    head.set(0, top - headR * 1.02, head.z + headR * 0.05);
    void neck;
    const ctx: PropCtx = {
      pal,
      head,
      headR,
      pos: (key) => wp(B[key]),
      add: (key, obj) => {
        const b = B[key];
        this.model.add(obj);
        obj.updateMatrixWorld(true);
        if (b) b.attach(obj);
        obj.traverse((q) => {
          if ((q as THREE.Mesh).isMesh) this.flashMats.push((q as THREE.Mesh).material as THREE.MeshStandardMaterial);
        });
      },
      mat: (color, o = {}) =>
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(color),
          roughness: o.rough ?? 0.5,
          metalness: o.metal ?? 0.1,
          emissive: o.glow ? new THREE.Color(color) : new THREE.Color(0),
          emissiveIntensity: o.glow ?? 0,
        }),
    };
    look.props(ctx);
    this.scale = legLen(f.char.rig) / this.rt.legLen;
    this.inner.rotation.y = Math.PI / 2;
    this.inner.add(this.model);
    this.root.add(this.inner);
    // The sword is placed each frame along the game's blade line, held in the near hand.
    const sw = f.char.rig.weapon > 0 ? model('sword') : null;
    if (sw) {
      const s = sw.clone(true);
      s.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          const m = ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).clone();
          m.metalness = Math.max(m.metalness, 0.6);
          m.roughness = Math.min(m.roughness, 0.35);
          (o as THREE.Mesh).material = m;
          this.flashMats.push(m);
        }
      });
      this.sword = new THREE.Group();
      this.sword.add(s);
      this.swordLen = f.char.rig.weapon / 4.63;
      this.root.add(this.sword);
    }
  }

  /** The head's place in the world, after the last update. */
  headPos(out: THREE.Vector3): THREE.Vector3 | null {
    const h = this.rt.bones.head;
    if (!h) return null;
    this.root.updateMatrixWorld(true);
    return h.getWorldPosition(out);
  }

  update(j: Joints, tint: THREE.Color | null): void {
    const f = this.f;
    const root = this.root;
    const s = this.scale;
    // Pose in the body frame: no mirror and no offset while the bones are aimed.
    root.position.set(0, 0, 0);
    root.scale.set(1, 1, 1);
    this.inner.position.set(0, 0, 0);
    this.inner.scale.setScalar(s);
    this.inner.rotation.y = Math.PI / 2;
    root.updateMatrixWorld(true);
    this.rt.pose(root, j, j.headAng);
    // Put the hips where the game's hips are, centered on the play plane.
    const hips = this.rt.bones.hips;
    if (hips) {
      hips.getWorldPosition(this.v);
      this.inner.position.set(j.hip.x - this.v.x, j.hip.y - this.v.y, -this.v.z);
    }
    // Bulk widens the build in the model's own side-to-side and front-to-back directions.
    const b = this.look.bulk;
    this.inner.scale.set(s * b, s, s * b);
    // Turn a little toward the camera, as Smash does, so the face and chest show.
    this.inner.rotation.y = Math.PI / 2 - TURN;
    if (this.sword) {
      this.inner.updateMatrixWorld(true);
      const hand = this.rt.bones.handN;
      if (hand) hand.getWorldPosition(this.v);
      const dx = j.wpnTip.x - j.wpn.x;
      const dy = j.wpnTip.y - j.wpn.y;
      const len = Math.hypot(dx, dy) || 1;
      this.sword.position.set(this.v.x, this.v.y, this.v.z);
      this.sword.quaternion.setFromUnitVectors(UP, new THREE.Vector3(dx / len, dy / len, 0));
      this.sword.scale.setScalar(this.swordLen);
    }
    for (const m of this.flashMats) {
      if (tint) {
        if (!m.userData.e) m.userData.e = { c: m.emissive.clone(), i: m.emissiveIntensity };
        m.emissive.copy(tint);
        m.emissiveIntensity = 0.9;
      } else if (m.userData.e) {
        m.emissive.copy(m.userData.e.c);
        m.emissiveIntensity = m.userData.e.i;
        m.userData.e = null;
      }
    }
    root.position.set(f.x, f.y, 0);
    root.scale.set(f.facing, 1, 1);
  }
}

/** How far fighters turn toward the camera from pure side-on, in radians. */
const TURN = 0.38;

const WHITE = new THREE.Color('#ffffff');
const CHARGE = new THREE.Color('#fff2b0');

export class FighterView {
  readonly root = new THREE.Group();
  private stand: Mannequin;
  private body: ModelBody | null = null;
  private robot: RobotBody | null = null;
  f: Fighter;

  constructor(f: Fighter) {
    this.f = f;
    this.stand = new Mannequin(f);
    this.root.add(this.stand.root);
    this.tryModel();
  }

  private tryModel(): void {
    if (ROBOTS.has(this.f.char.id)) {
      if (this.robot) return;
      this.robot = new RobotBody(this.f);
      this.root.remove(this.stand.root);
      this.root.add(this.robot.root);
      return;
    }
    const look = LOOKS_3D[this.f.char.id];
    const base = look ? model(look.body) : null;
    if (!look || !base) return;
    if (this.f.char.rig.weapon > 0 && !model('sword')) return;
    this.body = new ModelBody(this.f, look, base);
    this.root.remove(this.stand.root);
    this.root.add(this.body.root);
  }

  /** The head's place in the world (the stand-in's head before the model loads). */
  headPos(out: THREE.Vector3): THREE.Vector3 {
    if (this.robot) return this.robot.headPos(out);
    if (this.body) {
      const p = this.body.headPos(out);
      if (p) return p;
    }
    const j = computeJoints(this.f.char.rig, this.f.display, tmpJ);
    return out.set(this.f.x + j.head.x * this.f.facing, this.f.y + j.head.y, 0);
  }

  /** Use this view for another fighter of the same character and palette (menus reuse views). */
  bind(f: Fighter): void {
    this.f = f;
    this.stand.f = f;
    if (this.body) this.body.f = f;
    if (this.robot) this.robot.f = f;
  }

  update(t: number, tintOverride?: string | null): void {
    const f = this.f;
    if (!this.body && !this.robot) {
      this.tryModel();
      if (!this.body && !this.robot) {
        this.stand.update(t);
        return;
      }
    }
    const blink = f.isIntangible() && (f.invincible > 0 || f.state === 'respawn') && t % 8 < 4;
    this.root.visible = f.state !== 'dead' && !blink;
    if (!this.root.visible) return;
    let tint: THREE.Color | null = null;
    if (f.hitlag > 0 && f.pending && f.hitlag % 4 < 2) tint = WHITE;
    if (f.state === 'attack' && f.charging && t % 6 < 3) tint = CHARGE;
    if (tintOverride) tint = new THREE.Color(tintOverride);
    const j = computeJoints(f.char.rig, f.display, tmpJ);
    if (this.robot) this.robot.update(j, tint, t);
    else this.body?.update(j, tint);
  }
}
