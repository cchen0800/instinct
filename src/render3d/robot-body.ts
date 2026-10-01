// A rigid automaton body (TALOS). Robots have no skin to stretch, so every part is a solid piece
// riding on one bone of the game's 2D skeleton: the piece sits at the joint and points at the next.
// The look is geometric and mythic: bronze plates, ivory stone, dark iron joints, a glowing core.
// The near side of the body sits in front of the play plane, the far side behind it.
import * as THREE from 'three';
import type { Fighter } from '../sim/fighter.ts';
import type { Joints, Pt } from '../sim/rig.ts';

const UP = new THREE.Vector3(0, 1, 0);
const dirV = new THREE.Vector3();

/** How far the body turns toward the camera from pure side-on, in radians. */
const TURN = 0.38;

interface Mats {
  bronze: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
}

/** A piece built along +Y from 0 to 1, stretched to the bone's length each frame. */
class Segment {
  readonly group = new THREE.Group();
  private stretch = new THREE.Group();
  private z: number;
  constructor(z: number) {
    this.z = z;
    this.group.add(this.stretch);
  }
  /** Parts that stretch with the bone (prisms only, so stretching does not warp them). */
  addStretch(m: THREE.Object3D): this {
    this.stretch.add(m);
    return this;
  }
  /** Parts that keep their shape, placed at a fraction of the bone's length. */
  addFixed(m: THREE.Object3D, at: number): this {
    m.userData.at = at;
    this.group.add(m);
    return this;
  }
  set(a: Pt, b: Pt): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 0.001;
    this.group.position.set(a.x, a.y, this.z);
    this.group.quaternion.setFromUnitVectors(UP, dirV.set(dx / len, dy / len, 0));
    this.stretch.scale.set(1, len, 1);
    for (const c of this.group.children) if (c !== this.stretch) c.position.y = (c.userData.at as number) * len;
  }
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const x = new THREE.Mesh(g, m);
  x.castShadow = true;
  x.receiveShadow = true;
  return x;
}

/** A prism from y = 0 to y = 1, wider at one end. */
function prism(rBottom: number, rTop: number, sides: number, m: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(rTop, rBottom, 1, sides);
  g.translate(0, 0.5, 0);
  return mesh(g, m);
}

export class RobotBody {
  readonly root = new THREE.Group();
  f: Fighter;
  private inner = new THREE.Group();
  private mats: Mats;
  private segs: Record<string, Segment> = {};
  private torso: THREE.Group;
  private head: THREE.Group;
  private pelvis: THREE.Mesh;
  private core: THREE.Mesh;
  private pads: THREE.Mesh[] = [];
  private flashMats: THREE.MeshStandardMaterial[];
  private w: number;

  constructor(f: Fighter) {
    this.f = f;
    const pal = f.palette;
    const std = (c: string, rough: number, metal: number) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: rough, metalness: metal, flatShading: true });
    this.mats = {
      bronze: std(pal.main, 0.32, 0.9),
      stone: std(pal.light, 0.85, 0.05),
      iron: std(pal.dark, 0.5, 0.7),
      glow: new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.glow), emissive: new THREE.Color(pal.glow), emissiveIntensity: 2.4 }),
    };
    const M = this.mats;
    this.flashMats = [M.bronze, M.stone, M.iron];
    const W = f.attrs.width;
    this.w = W * 0.42;
    const rig = f.char.rig;
    const limb = W * 0.2;

    const seg = (key: string, z: number) => {
      const s = new Segment(z);
      this.segs[key] = s;
      this.inner.add(s.group);
      return s;
    };
    // Legs: stone thighs with bronze bands, bronze greaves, wedge feet.
    for (const [side, z] of [['N', this.w], ['F', -this.w]] as const) {
      seg('thigh' + side, z)
        .addStretch(prism(limb * 1.15, limb * 0.95, 8, M.stone))
        .addFixed(mesh(new THREE.SphereGeometry(limb * 1.2, 10, 8), M.iron), 0)
        .addFixed(mesh(new THREE.CylinderGeometry(limb * 1.28, limb * 1.28, limb * 0.5, 8), M.bronze), 0.55);
      seg('shin' + side, z)
        .addStretch(prism(limb * 1.0, limb * 1.25, 8, M.bronze))
        .addFixed(mesh(new THREE.SphereGeometry(limb * 1.05, 10, 8), M.iron), 0)
        .addFixed(mesh(new THREE.OctahedronGeometry(limb * 1.05, 0), M.bronze), 0.02);
      const footG = new THREE.CylinderGeometry(limb * 0.6, limb * 1.3, 1, 4);
      footG.rotateY(Math.PI / 4);
      footG.translate(0, 0.5, 0);
      seg('foot' + side, z).addStretch(mesh(footG, M.iron));
      seg('upper' + side, z * 1.5)
        .addStretch(prism(limb * 0.95, limb * 0.8, 8, M.stone))
        .addFixed(mesh(new THREE.SphereGeometry(limb * 1.0, 10, 8), M.iron), 0);
      seg('fore' + side, z * 1.5)
        .addStretch(prism(limb * 0.85, limb * 1.15, 8, M.bronze))
        .addFixed(mesh(new THREE.SphereGeometry(limb * 0.85, 10, 8), M.iron), 0)
        .addFixed(mesh(new THREE.BoxGeometry(limb * 2.0, limb * 1.6, limb * 1.7), M.iron), 1.0);
      const pad = mesh(new THREE.SphereGeometry(limb * 2.0, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), M.bronze);
      pad.scale.set(1.15, 0.8, 1.05);
      this.pads.push(pad);
      this.inner.add(pad);
    }

    // Torso: a tapered stone column wrapped in a bronze chest plate, with a glowing core.
    this.torso = new THREE.Group();
    const col = prism(W * 0.55, W * 0.8, 6, M.stone);
    col.scale.z = 0.8;
    const plate = prism(W * 0.68, W * 0.98, 6, M.bronze);
    plate.scale.set(1, 0.55, 0.85);
    plate.position.y = 0.45;
    this.torso.add(col, plate);
    this.inner.add(this.torso);
    this.core = mesh(new THREE.CylinderGeometry(W * 0.22, W * 0.22, W * 0.12, 16), M.glow);
    this.inner.add(this.core);

    this.pelvis = mesh(new THREE.BoxGeometry(W * 1.2, W * 0.55, W * 1.1), M.iron);
    this.inner.add(this.pelvis);

    // Head: an octagonal helm with one glowing eye band and a bronze crest.
    this.head = new THREE.Group();
    const hr = rig.headR;
    const helm = mesh(new THREE.CylinderGeometry(hr * 0.8, hr * 0.9, hr * 1.7, 8), M.bronze);
    const face = mesh(new THREE.BoxGeometry(hr * 0.9, hr * 1.1, hr * 0.5), M.stone);
    face.position.set(hr * 0.55, -hr * 0.05, 0);
    const eye = mesh(new THREE.BoxGeometry(hr * 0.2, hr * 0.22, hr * 1.2), M.glow);
    eye.position.set(hr * 0.98, hr * 0.15, 0);
    const crest = mesh(new THREE.BoxGeometry(hr * 1.6, hr * 0.5, hr * 0.18), M.bronze);
    crest.position.set(-hr * 0.1, hr * 1.0, 0);
    crest.rotation.z = 0.25;
    this.head.add(helm, face, eye, crest);
    this.head.scale.setScalar(0.78);
    this.inner.add(this.head);

    this.inner.rotation.y = -TURN;
    this.root.add(this.inner);
  }

  headPos(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.head.getWorldPosition(out);
  }

  update(j: Joints, tint: THREE.Color | null, t: number): void {
    const f = this.f;
    const S = this.segs;
    S.thighN.set(j.hipN, j.kneeN);
    S.shinN.set(j.kneeN, j.footN);
    S.footN.set(j.footN, j.toeN);
    S.thighF.set(j.hipF, j.kneeF);
    S.shinF.set(j.kneeF, j.footF);
    S.footF.set(j.footF, j.toeF);
    S.upperN.set(j.shoulderN, j.elbowN);
    S.foreN.set(j.elbowN, j.handN);
    S.upperF.set(j.shoulderF, j.elbowF);
    S.foreF.set(j.elbowF, j.handF);
    // Torso along hip to neck.
    const dx = j.neck.x - j.hip.x;
    const dy = j.neck.y - j.hip.y;
    const len = Math.hypot(dx, dy) || 0.001;
    this.torso.position.set(j.hip.x, j.hip.y, 0);
    this.torso.quaternion.setFromUnitVectors(UP, dirV.set(dx / len, dy / len, 0));
    this.torso.scale.set(1, len, 1);
    // The core sits on the chest, pushed out along the torso's forward side.
    const fx = dy / len;
    const fy = -dx / len;
    const reach = this.f.attrs.width * 0.62;
    this.core.position.set(j.hip.x + dx * 0.62 + fx * reach, j.hip.y + dy * 0.62 + fy * reach, 0);
    this.core.quaternion.setFromUnitVectors(UP, dirV.set(fx, fy, 0));
    this.pelvis.position.set(j.hip.x, j.hip.y - 0.3, 0);
    this.pelvis.quaternion.copy(this.torso.quaternion);
    this.pads[0].position.set(j.shoulderN.x, j.shoulderN.y + 0.1, this.w * 1.5);
    this.pads[1].position.set(j.shoulderF.x, j.shoulderF.y + 0.1, -this.w * 1.5);
    for (const p of this.pads) p.quaternion.copy(this.torso.quaternion);
    this.head.position.set(j.head.x, j.head.y, 0);
    this.head.rotation.set(0, 0, (-j.headAng * Math.PI) / 180);
    // The core and eye breathe slowly.
    this.mats.glow.emissiveIntensity = 2.0 + Math.sin(t * 0.06) * 0.6;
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
    this.root.position.set(f.x, f.y, 0);
    this.root.scale.set(f.facing, 1, 1);
  }
}
