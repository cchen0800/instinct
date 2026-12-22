// A fighter built from a few bold solid shapes in flat colors, like a clean Smash-style figure.
// It reads the character's LookDef (body sizes and parts) and palette, the same data the old 2D
// drawing used, so every fighter gets a body with no extra work. Each piece rides on one bone of
// the game's 2D skeleton, so the body always matches the hit circles.
// Proportions are a little chunky on purpose: a bigger head, hands and feet than real life.
import * as THREE from 'three';
import type { Fighter } from '../sim/fighter.ts';
import type { Joints, Pt } from '../sim/rig.ts';
import type { LookPart, Palette } from '../sim/types.ts';
import { type BodyMat, flatMat, halo, isReal } from './flat.ts';

const UP = new THREE.Vector3(0, 1, 0);
const dirV = new THREE.Vector3();

/** How far the body turns toward the camera from pure side-on, in radians. */
const TURN = 0.38;
/** Extra size for the head, hands and feet. */
const HEAD_K = 0.92;
const HAND_K = 1.0;
const FOOT_K = 1.05;

const STEEL = '#e4e8ee';

function mix(a: string, b: string, k: number): THREE.Color {
  return new THREE.Color(a).lerp(new THREE.Color(b), k);
}

/** A piece group that sits at one joint and points at the next. */
class Segment {
  readonly group = new THREE.Group();
  private stretch = new THREE.Group();
  constructor(z: number) {
    this.group.position.z = z;
    this.group.add(this.stretch);
  }
  /** Parts that stretch with the bone (round tubes and boxes, which do not look warped). */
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
    this.group.position.x = a.x;
    this.group.position.y = a.y;
    this.group.quaternion.setFromUnitVectors(UP, dirV.set(dx / len, dy / len, 0));
    this.stretch.scale.set(1, len, 1);
    for (const c of this.group.children) if (c !== this.stretch) c.position.y = (c.userData.at as number) * len;
  }
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const x = new THREE.Mesh(g, m);
  x.castShadow = true;
  // Lifelike: an arm or a blade also throws its shadow on the body behind it.
  x.receiveShadow = isReal();
  return x;
}

/** A round tube from y = 0 to y = 1. */
function tube(rBottom: number, rTop: number, m: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(rTop, rBottom, 1, 28, 1, true);
  g.translate(0, 0.5, 0);
  return mesh(g, m);
}

function ball(r: number, m: THREE.Material): THREE.Mesh {
  return mesh(new THREE.SphereGeometry(r, 28, 20), m);
}

/** An egg shape from y = 0 to y = 1, stretched with the bone. */
function egg(w: number, d: number, m: THREE.Material): THREE.Mesh {
  const g = new THREE.SphereGeometry(0.5, 28, 20);
  g.translate(0, 0.5, 0);
  const x = mesh(g, m);
  x.scale.set(w, 1, d);
  return x;
}

interface Mats {
  main: THREE.Material;
  mainFar: THREE.Material;
  pants: THREE.Material;
  pantsFar: THREE.Material;
  skin: THREE.Material;
  skinFar: THREE.Material;
  glove: THREE.Material;
  gloveFar: THREE.Material;
  boot: THREE.Material;
  bootFar: THREE.Material;
  hair: THREE.Material;
  accent: THREE.Material;
  light: THREE.Material;
  dark: THREE.Material;
  eye: THREE.Material;
  white: THREE.Material;
  steel: THREE.Material;
  glow: BodyMat;
  pad: THREE.Material;
}

/** All of the body's materials, from the palette. Far-side limbs are a little darker, so they read behind. */
function makeMats(pal: Palette, parts: LookPart[]): Mats {
  const has = (k: LookPart['kind']) => parts.some((p) => p.kind === k);
  // Lifelike: real light already shades the far side, so far limbs are only a touch darker.
  const farK = isReal() ? 0.93 : 0.8;
  const pair = (c: THREE.Color, kind: Parameters<typeof flatMat>[2] = 'cloth') => [flatMat(c, 0, kind), flatMat(c.clone().multiplyScalar(farK), 0, kind)] as const;
  const [main, mainFar] = pair(new THREE.Color(pal.main));
  const [pants, pantsFar] = pair(mix(pal.dark, pal.main, 0.32));
  const [skin, skinFar] = pair(new THREE.Color(pal.skin), 'skin');
  const [glove, gloveFar] = pair(has('gloves') ? mix(pal.dark, pal.light, 0.35) : new THREE.Color(pal.skin), has('gloves') ? 'leather' : 'skin');
  const [boot, bootFar] = pair(has('boots') ? mix(pal.main, pal.dark, 0.6) : new THREE.Color(pal.skin), has('boots') ? 'leather' : 'skin');
  return {
    main, mainFar, pants, pantsFar, skin, skinFar, glove, gloveFar, boot, bootFar,
    hair: flatMat(mix(pal.dark, pal.main, 0.15), 0, 'hair'),
    accent: flatMat(pal.accent),
    light: flatMat(pal.light),
    dark: flatMat(pal.dark, 0, 'leather'),
    eye: flatMat(pal.eye, 0, 'leather'),
    white: flatMat('#ffffff'),
    steel: flatMat(STEEL, 0, 'metal'),
    glow: flatMat(pal.glow, 1.4),
    pad: flatMat(mix(pal.light, pal.main, 0.45), 0, 'leather'),
  };
}

/** A part that hangs behind the body (scarf tail, ponytail, tail): a chain of pieces that sway. */
class Trail {
  readonly root = new THREE.Group();
  private links: THREE.Group[] = [];
  private len: number;
  /** Where the chain points now, and how fast it is swinging. It chases its target like a rope. */
  private cur = NaN;
  private vel = 0;
  private lastT = -1;
  constructor(n: number, len: number, r0: number, r1: number, m: THREE.Material, flat = false) {
    this.len = len / n;
    let parent: THREE.Object3D = this.root;
    for (let i = 0; i < n; i++) {
      const k = i / n;
      const r = r0 + (r1 - r0) * k;
      const g = new THREE.Group();
      const piece = flat ? mesh(new THREE.BoxGeometry(r * 2, this.len * 1.05, r * 0.5), m) : tube(r, r * 0.85, m);
      if (flat) piece.position.y = this.len / 2;
      else piece.scale.y = this.len * 1.05;
      g.add(piece);
      g.position.y = i === 0 ? 0 : this.len;
      parent.add(g);
      this.links.push(g);
      parent = g;
    }
  }
  /** Point the chain at `base` radians from straight down, bending more with each link. */
  pose(base: number, wave: number, t: number, phase: number): void {
    let swing = 0;
    if (isReal()) {
      // Follow through: the chain lags behind a sudden move, overshoots, and settles.
      const dt = t - this.lastT;
      if (Number.isNaN(this.cur) || dt < 0 || dt > 6) {
        this.cur = base;
        this.vel = 0;
      } else if (dt > 0) {
        for (let k = 0; k < dt; k++) {
          this.vel = (this.vel + (base - this.cur) * 0.085) * 0.84;
          this.cur += this.vel;
        }
      }
      this.lastT = t;
      swing = Math.max(-0.5, Math.min(0.5, -this.vel * 2.2));
      base = this.cur;
    }
    this.links.forEach((g, i) => {
      g.rotation.z = (i === 0 ? base : swing * (0.5 + i * 0.3)) + Math.sin(t * 0.12 + phase + i * 0.9) * wave * (0.4 + i * 0.25);
    });
  }
}

export class ShapeBody {
  readonly root = new THREE.Group();
  f: Fighter;
  private inner = new THREE.Group();
  private mats: Mats;
  private all: BodyMat[] = [];
  private chest: THREE.Mesh | null = null;
  private eyes: THREE.Mesh[] = [];
  private segs: Record<string, Segment> = {};
  private head = new THREE.Group();
  private sword: Segment | null = null;
  private scarf: { ring: THREE.Mesh; tails: Trail[] } | null = null;
  private pony: Trail | null = null;
  private tail: Trail | null = null;
  private band: Trail[] = [];
  private pads: THREE.Mesh[] = [];
  private belt: THREE.Group | null = null;
  private shoulderW: number;

  constructor(f: Fighter) {
    this.f = f;
    const L = f.char.look;
    const rig = f.char.rig;
    const parts = L.parts;
    const has = (k: LookPart['kind']) => parts.some((p) => p.kind === k);
    const M = (this.mats = makeMats(f.palette, parts));
    for (const m of Object.values(M)) if (m instanceof THREE.MeshToonMaterial || m instanceof THREE.MeshStandardMaterial) this.all.push(m);

    const limb = L.limb * 0.92;
    const armZ = L.chest * 0.62;
    const legZ = L.waist * 0.5;
    this.shoulderW = armZ;
    const seg = (key: string, z: number) => {
      const s = new Segment(z);
      this.segs[key] = s;
      this.inner.add(s.group);
      return s;
    };

    // Legs and arms, far side first. Far pieces sit behind the play plane, near pieces in front.
    for (const side of ['F', 'N'] as const) {
      const far = side === 'F';
      const pick = (near: THREE.Material, farM: THREE.Material) => (far ? farM : near);
      const pants = pick(M.pants, M.pantsFar);
      const boot = pick(M.boot, M.bootFar);
      const sleeve = pick(M.main, M.mainFar);
      const skin = pick(M.skin, M.skinFar);
      const glove = pick(M.glove, M.gloveFar);
      const zl = far ? -legZ : legZ;
      const za = far ? -armZ : armZ;
      seg('thigh' + side, zl)
        .addStretch(tube(limb * 1.12, limb * 1.0, pants))
        .addFixed(ball(limb * 1.12, pants), 0);
      const shin = seg('shin' + side, zl)
        .addStretch(tube(limb * 1.0, limb * 0.92, pants))
        .addFixed(ball(limb * 1.0, pants), 0)
        .addFixed(ball(limb * 0.92, has('boots') ? boot : pants), 1.0);
      if (has('boots')) {
        const cuff = tube(limb * 1.08, limb * 1.14, boot);
        cuff.scale.y = rig.shin * 0.42;
        shin.addFixed(cuff, 0.58);
      }
      // A rounded boot from the heel to past the toe.
      const fw = L.foot * FOOT_K;
      const footEgg = egg(fw * 1.0, fw * 1.05, boot);
      footEgg.position.y = -0.25;
      footEgg.scale.y = 1.6;
      seg('foot' + side, zl).addStretch(footEgg);
      seg('upper' + side, za)
        .addStretch(tube(limb * 0.98, limb * 0.9, sleeve))
        .addFixed(ball(limb * 1.0, sleeve), 0);
      seg('fore' + side, za)
        .addStretch(tube(limb * 0.9, limb * 0.8, has('gloves') ? sleeve : skin))
        .addFixed(ball(limb * 0.9, sleeve), 0)
        .addFixed(ball(L.hand * HAND_K, glove), 1.0);
    }

    // Torso: a tapered body from the waist to the chest, with round shoulders and hips.
    const torso = seg('torso', 0);
    const body = tube(L.waist, L.chest, M.main);
    body.scale.z = 0.78;
    torso.addStretch(body);
    const chest = ball(L.chest, M.main);
    chest.scale.set(1, 0.62, 0.78);
    torso.addFixed(chest, 0.9);
    this.chest = chest;
    const hips = ball(L.waist * 1.05, M.pants);
    hips.scale.set(1, 0.7, 0.85);
    torso.addFixed(hips, 0.06);
    seg('neck', 0).addStretch(tube(limb * 0.75, limb * 0.75, M.skin));
    if (has('belt')) {
      this.belt = new THREE.Group();
      const ring = mesh(new THREE.CylinderGeometry(L.waist * 1.06, L.waist * 1.06, L.waist * 0.32, 18), M.dark);
      ring.scale.z = 0.86;
      const buckle = mesh(new THREE.BoxGeometry(L.waist * 0.2, L.waist * 0.38, L.waist * 0.5), M.accent);
      buckle.position.set(L.waist * 1.02, 0, 0);
      this.belt.add(ring, buckle);
      this.inner.add(this.belt);
    }
    if (has('shoulders')) {
      const size = (parts.find((p) => p.kind === 'shoulders') as { size: number }).size;
      for (const z of [-1, 1]) {
        const pad = mesh(new THREE.SphereGeometry(limb * 1.7 * size, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), M.pad);
        pad.scale.set(1.1, 0.8, 1.0);
        this.pads.push(pad);
        this.inner.add(pad);
      }
    }

    this.buildHead(parts, L.eyes, rig.headR * HEAD_K);
    this.inner.add(this.head);

    for (const p of parts) {
      if (p.kind === 'scarf') {
        const ring = mesh(new THREE.TorusGeometry(limb * 1.25, limb * 0.55, 8, 18), M.accent);
        ring.rotation.x = Math.PI / 2;
        const tails = [new Trail(4, p.len, limb * 0.75, limb * 0.5, M.accent, true), new Trail(3, p.len * 0.75, limb * 0.6, limb * 0.4, M.accent, true)];
        tails[1].root.position.z = -limb * 0.6;
        this.scarf = { ring, tails };
        this.inner.add(ring, ...tails.map((x) => x.root));
      }
      if (p.kind === 'tail') {
        this.tail = new Trail(4, p.len, limb * 0.9, limb * 0.4, M.main);
        this.inner.add(this.tail.root);
      }
      if (p.kind === 'sword') {
        const s = new Segment(armZ + 0.4);
        const blade = mesh(new THREE.BoxGeometry(0.62, 1, 0.16), M.steel);
        blade.geometry.translate(0, 0.5, 0);
        s.addStretch(blade);
        const tip = mesh(new THREE.ConeGeometry(0.44, 1.1, 4), M.steel);
        tip.geometry.rotateY(Math.PI / 4);
        tip.geometry.translate(0, 0.55, 0);
        tip.scale.set(0.7, 1, 0.26);
        s.addFixed(tip, 1.0);
        s.addFixed(mesh(new THREE.BoxGeometry(2.0, 0.42, 0.5), M.accent), 0.02);
        const grip = mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.4, 8), M.dark);
        s.addFixed(grip, -0.06);
        this.sword = s;
        this.inner.add(s.group);
      }
    }

    this.inner.rotation.y = -TURN;
    this.root.add(this.inner);
  }

  /** The head: a big round skull, hair or helmet, simple eyes, and the look's head parts. */
  private buildHead(parts: LookPart[], eyes: string, R: number): void {
    const M = this.mats;
    const h = this.head;
    h.add(ball(R, M.skin));
    // Hair: a cap over the top and back of the head.
    const cap = mesh(new THREE.SphereGeometry(R * 1.06, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), M.hair);
    cap.rotation.z = 0.32;
    cap.position.set(-R * 0.06, R * 0.04, 0);
    h.add(cap);
    if (eyes === 'visor' || parts.some((p) => p.kind === 'visor')) {
      const visor = mesh(new THREE.BoxGeometry(R * 0.5, R * 0.36, R * 1.7), M.dark);
      visor.position.set(R * 0.78, R * 0.16, 0);
      const line = mesh(new THREE.BoxGeometry(R * 0.1, R * 0.08, R * 1.6), M.glow);
      line.position.set(R * 1.04, R * 0.16, 0);
      h.add(visor, line);
      const hl = halo(this.f.palette.glow, R * 2.2, 0.45);
      if (hl) {
        hl.position.set(R * 1.1, R * 0.16, 0);
        h.add(hl);
      }
    } else {
      // Eyes are two narrow slits, angled down toward the nose: calm and a little stern.
      for (const z of [R * 0.36, -R * 0.3]) {
        const eye = mesh(new THREE.BoxGeometry(R * 0.12, R * 0.11, R * 0.34), eyes === 'glow' ? M.glow : M.eye);
        if (eyes === 'glow') {
          const hl = halo(this.f.palette.glow, R * 1.1, 0.5);
          if (hl) eye.add(hl);
        } else this.eyes.push(eye);
        eye.position.set(R * 0.95, R * 0.12, z);
        eye.rotation.y = z > 0 ? -0.35 : 0.35;
        eye.rotation.x = z > 0 ? 0.22 : -0.22;
        h.add(eye);
      }
    }
    for (const p of parts) {
      if (p.kind === 'spikes') {
        const m = p.color === 'accent' ? M.accent : p.color === 'light' ? M.light : p.color === 'dark' ? M.dark : M.main;
        for (let i = 0; i < p.n; i++) {
          // Spikes fan from the crown toward the back of the head.
          const a = 0.35 + (i / Math.max(1, p.n - 1)) * 1.5;
          const cone = mesh(new THREE.ConeGeometry(R * 0.32, p.len * 1.1, 6), m);
          cone.geometry.translate(0, p.len * 0.55, 0);
          cone.position.set(-Math.sin(a - 0.35) * R * 0.75, Math.cos(a - 0.35) * R * 0.75, ((i % 2) - 0.5) * R * 0.5);
          cone.rotation.z = a;
          h.add(cone);
        }
      }
      if (p.kind === 'band') {
        const ring = mesh(new THREE.TorusGeometry(R * 1.0, R * 0.12, 6, 24), M.accent);
        ring.rotation.set(Math.PI / 2, 0.18, 0);
        ring.position.y = R * 0.36;
        h.add(ring);
        // Two short ties behind the head.
        for (const z of [0.25, -0.25]) {
          const tie = new Trail(2, R * 1.2, R * 0.13, R * 0.1, M.accent, true);
          tie.root.position.set(-R * 0.98, R * 0.36, z * R);
          h.add(tie.root);
          this.band.push(tie);
        }
      }
      if (p.kind === 'ponytail') {
        this.pony = new Trail(3, p.len, R * 0.26, R * 0.14, M.hair);
        this.pony.root.position.set(-R * 0.8, R * 0.4, 0);
        h.add(this.pony.root);
      }
      if (p.kind === 'ears') {
        for (const z of [R * 0.45, -R * 0.45]) {
          const ear = mesh(new THREE.ConeGeometry(R * 0.3, p.len, 6), M.main);
          ear.position.set(-R * 0.15, R * 0.85 + p.len * 0.35, z);
          ear.rotation.z = 0.3;
          h.add(ear);
        }
      }
    }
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
    S.torso.set(j.hip, j.neck);
    S.neck.set(j.neck, j.head);
    this.head.position.set(j.head.x, j.head.y, 0);
    this.head.rotation.set(0, 0, (-j.headAng * Math.PI) / 180);
    const q = S.torso.group.quaternion;
    if (this.belt) {
      this.belt.position.set(j.hip.x + (j.neck.x - j.hip.x) * 0.14, j.hip.y + (j.neck.y - j.hip.y) * 0.14, 0);
      this.belt.quaternion.copy(q);
    }
    if (this.pads.length) {
      this.pads[0].position.set(j.shoulderN.x, j.shoulderN.y + 0.15, this.shoulderW);
      this.pads[1].position.set(j.shoulderF.x, j.shoulderF.y + 0.15, -this.shoulderW);
      for (const p of this.pads) p.quaternion.copy(q);
    }
    if (this.sword) this.sword.set(j.wpn, j.wpnTip);

    // Trailing parts lean back more the faster the fighter moves, and flip when the pose mirrors.
    const back = f.display.sx < 0 ? -1 : 1;
    const speed = Math.max(-1.5, Math.min(1.5, (f.vx + f.kbx) * f.facing));
    const lift = Math.max(-1, Math.min(1, (f.vy + f.kby) * 0.5));
    const lean = back * (-0.5 - Math.max(0, speed) * 0.45 + lift * 0.3);
    if (this.scarf) {
      this.scarf.ring.position.set(j.neck.x, j.neck.y, 0);
      this.scarf.ring.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
      this.scarf.tails.forEach((tl, i) => {
        tl.root.position.set(j.neck.x - back * 0.6, j.neck.y - 0.2, i ? -0.5 : 0.3);
        tl.root.rotation.set(0, 0, Math.PI);
        tl.pose(lean - back * 0.4, 0.25, t, i * 1.7);
      });
    }
    if (this.tail) {
      this.tail.root.position.set(j.hip.x - back * 1.2, j.hip.y, 0);
      this.tail.pose(-back * 2.0, 0.3, t, 0);
    }
    if (this.pony) {
      this.pony.root.rotation.set(0, 0, Math.PI);
      this.pony.pose(lean * 0.8 - back * 0.3, 0.18, t, 0.6);
    }
    for (const [i, b] of this.band.entries()) {
      b.root.rotation.set(0, 0, Math.PI);
      b.pose(-back * 0.9, 0.3, t, i * 1.3);
    }

    if (isReal()) {
      // Breathing: the chest swells a little, deeper while standing still.
      const calm = f.state === 'idle' || f.state === 'crouch' || f.state === 'shield' ? 1 : 0.35;
      const br = 1 + Math.sin(t * 0.075 + f.id * 1.7) * 0.03 * calm;
      this.chest?.scale.set(br, 0.62 * (1 + (br - 1) * 0.6), 0.78 * br);
      // Blink: the eyes close for a few frames every few seconds.
      const bt = (t + f.id * 97) % 230;
      const lid = bt < 7 ? Math.max(0.12, Math.abs(bt - 3.5) / 3.5) : 1;
      for (const e of this.eyes) e.scale.y = f.display.face === 'closed' || f.display.face === 'hurt' ? 0.25 : lid;
    }
    this.mats.glow.emissiveIntensity = (isReal() ? 1.6 : 1.2) + Math.sin(t * 0.06) * 0.3;
    for (const m of this.all) {
      if (m === this.mats.glow) continue;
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
