// HARRIER in 3D: a hound that fights standing on its hind legs, and a small bird that rides on its
// head. Like TALOS's body, every part is a simple solid shape that rides one bone of the game's 2D
// skeleton, so the hitboxes and the body stay together. The rig's legs are the hound's hind legs and
// its arms are the front legs. The bird flies out to the hit for the moves it leads, and carries the
// hound in the up special. The ghost archer of the down special stands beside them while it is out.
// The near side of the body sits in front of the play plane, the far side behind it.
import * as THREE from 'three';
import { BIRD_LEADS, spiritOf } from '../characters/harrier.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Joints, Pt } from '../sim/rig.ts';
import type { HitboxDef, MoveDef, Palette } from '../sim/types.ts';
import { type BodyMat, flatMat, halo, isReal } from './flat.ts';

/** Every material the duo uses, in one place so the look is easy to swap. */
function makeMats(p: Palette) {
  const ghost = flatMat(p.glow, 2);
  ghost.transparent = true;
  ghost.opacity = 0.75;
  ghost.depthWrite = false;
  return {
    /** The hound's coat. */
    fur: flatMat(p.main, 0, 'fur'),
    /** Ears and the tail tip. */
    dark: flatMat(p.dark, 0, 'fur'),
    /** Muzzle, chest and paws. */
    pale: flatMat(p.light, 0, 'fur'),
    /** Noses and eyes. */
    eye: flatMat(p.eye, 0, 'leather'),
    /** The bird's feathers. */
    bird: flatMat(p.accent, 0, 'hair'),
    /** The bird's beak. */
    beak: flatMat(p.skin, 0, 'leather'),
    /** The ghost archer, half see-through. */
    ghost,
  };
}
type Mats = ReturnType<typeof makeMats>;

const UP = new THREE.Vector3(0, 1, 0);
const dirV = new THREE.Vector3();

/** How far the body turns toward the camera from pure side-on, in radians. */
const TURN = 0.38;

function mesh(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const x = new THREE.Mesh(g, m);
  x.castShadow = true;
  x.receiveShadow = isReal();
  return x;
}
const ball = (r: number, m: THREE.Material): THREE.Mesh => mesh(new THREE.SphereGeometry(r, 26, 18), m);
/** A rod from y = 0 to y = 1, r0 at the bottom and r1 at the top. */
function rod(r0: number, r1: number, m: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r1, r0, 1, 24);
  g.translate(0, 0.5, 0);
  return mesh(g, m);
}
function at<T extends THREE.Object3D>(o: T, x: number, y: number, z = 0, sx = 1, sy = 1, sz = 1): T {
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  return o;
}

/** A piece that runs along one bone: rods stretch with the bone, balls keep their shape. */
class Segment {
  readonly group = new THREE.Group();
  private stretch = new THREE.Group();
  private z: number;
  constructor(z: number) {
    this.z = z;
    this.group.add(this.stretch);
  }
  rod(m: THREE.Object3D): this {
    this.stretch.add(m);
    return this;
  }
  /** A part at a fraction of the bone's length (x is toward the bone's front side). */
  fixed(m: THREE.Object3D, frac: number): this {
    m.userData.at = frac;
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

/** The small bird: a round body, a head with a beak, two wings that flap and a short tail. */
class Bird {
  readonly group = new THREE.Group();
  private wings: THREE.Group[] = [];
  constructor(M: Mats) {
    const g = this.group;
    g.scale.setScalar(1.15);
    g.add(at(ball(1.25, M.bird), 0, 0, 0, 1.15, 0.95, 0.95));
    g.add(at(ball(0.95, M.pale), 0.45, -0.25, 0, 1, 0.9, 0.85));
    g.add(at(ball(0.82, M.bird), 1.05, 0.85));
    const beak = mesh(new THREE.ConeGeometry(0.34, 0.95, 8), M.beak);
    beak.rotation.z = -Math.PI / 2;
    g.add(at(beak, 2.0, 0.72));
    for (const z of [0.5, -0.5]) g.add(at(ball(0.17, M.eye), 1.5, 1.05, z));
    const tail = mesh(new THREE.ConeGeometry(0.55, 1.3, 6), M.bird);
    tail.rotation.z = Math.PI / 2 - 0.4;
    g.add(at(tail, -1.55, 0.35, 0, 1, 1, 0.45));
    for (const s of [1, -1]) {
      const w = new THREE.Group();
      w.position.set(-0.1, 0.35, s * 0.85);
      w.add(at(ball(1, M.bird), -0.25, 0, s * 0.85, 1.15, 0.16, 0.95));
      this.wings.push(w);
      g.add(w);
    }
  }
  /** Wings: 0 = folded along the sides, 1 = full flapping; `phase` drives the beat. */
  flap(k: number, phase: number): void {
    const beat = Math.sin(phase);
    const a = 1.25 * (1 - k) + k * (0.25 + beat * 0.85);
    this.wings[0].rotation.x = -a;
    this.wings[1].rotation.x = a;
  }
}

/** The ghost archer: a hooded robe, a bow held out in front, and an arrow on the string. */
class Archer {
  readonly group = new THREE.Group();
  private arrow: THREE.Group;
  private string: THREE.Mesh;
  private mat: BodyMat;
  constructor(M: Mats) {
    this.mat = M.ghost;
    const g = this.group;
    const robe = mesh(new THREE.ConeGeometry(2.6, 9.5, 10), M.ghost);
    g.add(at(robe, 0, 4.75));
    g.add(at(ball(1.7, M.ghost), 0.2, 10.4));
    // The bow: half a ring standing upright in front of the chest.
    const bow = mesh(new THREE.TorusGeometry(3.4, 0.28, 6, 16, Math.PI), M.ghost);
    bow.rotation.z = -Math.PI / 2;
    g.add(at(bow, 3.6, 7.2));
    this.string = mesh(new THREE.CylinderGeometry(0.07, 0.07, 6.8, 4), M.ghost);
    g.add(at(this.string, 3.6, 7.2));
    // Both arms reach for the bow.
    for (const z of [0.9, -0.9]) {
      const arm = mesh(new THREE.CylinderGeometry(0.4, 0.4, 3.4, 6), M.ghost);
      arm.rotation.z = Math.PI / 2;
      g.add(at(arm, 1.9, 7.4, z));
    }
    this.arrow = new THREE.Group();
    const shaft = mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 5), M.ghost);
    shaft.rotation.z = Math.PI / 2;
    const tip = mesh(new THREE.ConeGeometry(0.4, 1, 6), M.ghost);
    tip.rotation.z = -Math.PI / 2;
    this.arrow.add(at(shaft, 0, 0), at(tip, 3.4, 0));
    g.add(at(this.arrow, 4.4, 7.2));
  }
  /** `draw` 0..1 pulls the string back; `shot` hides the arrow; `fade` 0..1 shows the archer. */
  pose(draw: number, shot: boolean, fade: number): void {
    const back = 1.8 * draw;
    this.string.position.x = 3.6 - back;
    this.string.scale.y = 1 - 0.1 * draw;
    this.arrow.visible = !shot;
    this.arrow.position.x = 4.4 - back;
    this.mat.opacity = 0.75 * fade;
  }
}

/** Move id for a move definition (the viewer shows moves without setting moveId). */
const idCache = new WeakMap<object, Map<MoveDef, string>>();
function moveIdOf(f: Fighter): string {
  if (f.state !== 'attack' || !f.move) return '';
  let map = idCache.get(f.char);
  if (!map) {
    map = new Map(Object.entries(f.char.moves).map(([k, v]) => [v, k]));
    idCache.set(f.char, map);
  }
  return map.get(f.move) ?? f.moveId;
}

function boxAt(h: HitboxDef, j: Joints): Pt {
  const b = h.bone && h.bone !== 'wpn' ? j[h.bone] : { x: 0, y: 0 };
  return { x: b.x + (h.x ?? 0), y: b.y + (h.y ?? 0) };
}

/**
 * Where the bird flies for a move it leads: the hitbox that is out now, or the next or last one,
 * and how far along the way it is (0 = on the head, 1 = at the hit).
 */
function birdTarget(mv: MoveDef, mf: number, j: Joints): { p: Pt; w: number } | null {
  const hits = mv.hit.filter((h) => !h.grab && !h.reflect);
  if (!hits.length) return null;
  const a = Math.min(...hits.map((h) => h.f[0]));
  const b = Math.max(...hits.map((h) => h.f[1]));
  const live = hits.filter((h) => mf >= h.f[0] && mf <= h.f[1]);
  const pick = (list: HitboxDef[]) => list.find((h) => !h.bone && h.sweet) ?? list.find((h) => !h.bone) ?? list[0];
  let h: HitboxDef;
  if (live.length) h = pick(live);
  else if (mf < a) h = pick(hits.filter((x) => x.f[0] === a));
  else {
    // Between two hits, wait at the next one; after the last, fly home.
    const next = hits.filter((x) => x.f[0] > mf);
    const n0 = next.length ? Math.min(...next.map((x) => x.f[0])) : 0;
    h = pick(next.length ? next.filter((x) => x.f[0] === n0) : hits.filter((x) => x.f[1] === b));
  }
  const w = mf < a ? Math.min(1, Math.max(0, (mf - (a - 7)) / 7)) : mf > b ? 1 - Math.min(1, (mf - b) / 9) : 1;
  return { p: boxAt(h, j), w };
}

export class HarrierBody {
  readonly root = new THREE.Group();
  f: Fighter;
  private inner = new THREE.Group();
  private mats: Mats;
  private segs: Record<string, Segment> = {};
  private torso: Segment;
  private head = new THREE.Group();
  private tail = new THREE.Group();
  private bird: Bird;
  private archer: Archer;
  private flashMats: BodyMat[];
  private w: number;

  constructor(f: Fighter) {
    this.f = f;
    const M = (this.mats = makeMats(f.palette));
    this.flashMats = [M.fur, M.dark, M.pale, M.eye, M.bird, M.beak];
    this.w = f.attrs.width * 0.42;
    const hr = f.char.rig.headR;
    const seg = (key: string, z: number) => {
      const s = new Segment(z);
      this.segs[key] = s;
      this.inner.add(s.group);
      return s;
    };
    for (const [side, z] of [['N', this.w], ['F', -this.w]] as const) {
      // Hind legs: a thick thigh, a slim shin and a big oval paw.
      seg('thigh' + side, z).rod(rod(1.2, 0.95, M.fur)).fixed(ball(1.25, M.fur), 0);
      seg('shin' + side, z).rod(rod(0.85, 0.7, M.fur)).fixed(ball(0.9, M.fur), 0);
      seg('foot' + side, z).fixed(at(ball(1, M.pale), 0, 0, 0, 0.8, 1.45, 1.05), 0.3);
      // Front legs, used as arms, with round paws.
      seg('upper' + side, z * 1.5).rod(rod(0.85, 0.72, M.fur)).fixed(ball(0.9, M.fur), 0);
      seg('fore' + side, z * 1.5).rod(rod(0.72, 0.66, M.fur)).fixed(ball(0.75, M.fur), 0).fixed(ball(1.05, M.pale), 1);
    }
    // Body: a round belly, a deep chest and a pale bib on the front.
    this.torso = new Segment(0)
      .fixed(at(ball(1, M.fur), 0, 0, 0, 2.1, 2.0, 1.9), 0.15)
      .fixed(at(ball(1, M.fur), 0, 0, 0, 2.5, 2.3, 2.2), 0.68)
      .fixed(at(ball(1, M.pale), 1.15, 0, 0, 1.6, 2.0, 1.6), 0.62);
    this.inner.add(this.torso.group);

    // Head: a round skull, a long pale muzzle with a dark nose, and floppy ears at the sides.
    const h = this.head;
    h.add(ball(hr * 0.92, M.fur));
    h.add(at(ball(1, M.pale), hr * 0.85, -hr * 0.28, 0, hr * 0.62, hr * 0.36, hr * 0.38));
    h.add(at(ball(hr * 0.2, M.eye), hr * 1.42, -hr * 0.12));
    for (const s of [1, -1]) {
      h.add(at(ball(hr * 0.15, M.eye), hr * 0.62, hr * 0.32, s * hr * 0.52));
      const ear = at(ball(1, M.dark), -hr * 0.2, -hr * 0.05, s * hr * 0.88, hr * 0.32, hr * 0.62, hr * 0.16);
      ear.rotation.z = 0.25;
      h.add(ear);
    }
    this.inner.add(h);

    // Tail: a tapered rod from the hips, up and back, with a dark tip.
    const tailRod = rod(0.6, 0.32, M.fur);
    tailRod.scale.set(1, 3.4, 1);
    this.tail.add(tailRod, at(ball(0.45, M.dark), 0, 3.4));
    this.inner.add(this.tail);

    this.bird = new Bird(M);
    this.inner.add(this.bird.group);
    this.archer = new Archer(M);
    this.archer.group.visible = false;
    this.root.add(this.archer.group);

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
    this.torso.set(j.hip, j.neck);
    this.head.position.set(j.head.x, j.head.y, 0);
    this.head.rotation.set(0, 0, (-j.headAng * Math.PI) / 180);

    // The tail points up and back from the hips and wags; it wags faster while running.
    const busy = f.state === 'run' || f.state === 'dash' || f.state === 'attack';
    const lean = (j.torsoAng * Math.PI) / 180;
    this.tail.position.set(j.hip.x - Math.cos(lean) * 1.4, j.hip.y + Math.sin(lean) * 0.4, 0);
    this.tail.rotation.set(Math.sin(t * (busy ? 0.5 : 0.18)) * 0.4, 0, 0.55 + lean * 0.5);

    this.placeBird(j, t);
    this.placeArcher();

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

  /** On the head at rest; out at the hit for the moves it leads; above the paws in the up special. */
  private placeBird(j: Joints, t: number): void {
    const f = this.f;
    const hr = f.char.rig.headR;
    const ha = (-j.headAng * Math.PI) / 180;
    // Perched on top of the head, a little behind the middle, tilting with the head.
    const rx = j.head.x + Math.cos(ha) * -hr * 0.15 - Math.sin(ha) * (hr + 0.9);
    const ry = j.head.y + Math.sin(ha) * -hr * 0.15 + Math.cos(ha) * (hr + 0.9);
    let x = rx;
    let y = ry;
    let z = 0;
    let tilt = ha * 0.6;
    let flap = 0;
    let back = false;
    const id = moveIdOf(f);
    const mv = f.move;
    if (id === 'uspecial' || id === 'uspecialAir') {
      // Carrying the hound: the bird flies above the raised front paws, clear of the head.
      x = (j.handN.x + j.handF.x) / 2;
      y = Math.max(j.handN.y + 1.4, j.head.y + hr + 1.5);
      tilt = 0.15;
      flap = 1;
    } else if (mv && BIRD_LEADS.has(id)) {
      const g = birdTarget(mv, f.mf, j);
      if (g) {
        // The beak, not the body, meets the hit: the body stays a little short of it.
        back = g.p.x < j.hip.x - 1 && g.w > 0.5;
        const tx = g.p.x + (back ? 2.2 : -2.2);
        x = rx + (tx - rx) * g.w;
        y = ry + (g.p.y - ry) * g.w;
        z = this.w * 2.2 * g.w;
        flap = g.w;
        tilt = ha * 0.6 * (1 - g.w);
      }
    } else if (f.state === 'helpless' || (!f.grounded && f.vy > 0.6)) {
      flap = 0.5;
    }
    const b = this.bird;
    b.group.position.set(x, y + (flap ? 0 : Math.sin(t * 0.1) * 0.08), z);
    b.group.rotation.set(0, back ? Math.PI : 0, back ? -tilt : tilt);
    b.flap(flap, t * (flap >= 1 ? 0.9 : 0.6));
  }

  private placeArcher(): void {
    const f = this.f;
    const s = spiritOf(f);
    const g = this.archer.group;
    g.visible = !!s;
    if (!s) return;
    // The root is mirrored by the hound's facing; the archer keeps its own facing.
    g.position.set((s.x - f.x) * f.facing, s.y - f.y, -1.5);
    g.scale.set(s.face * f.facing * s.size, s.size, s.size);
    g.rotation.y = -TURN * s.face * f.facing;
    this.archer.pose(s.draw, s.shot, s.fade);
  }
}
