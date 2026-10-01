// Each fighter's 3D look: which base body, how its costume is colored, and the props it wears.
//
// The base bodies are bare, so the costume comes from coloring each body region by the bone that
// moves it: a suit on the torso, sleeves, gloves, pants and boots. The head (and any region marked
// 'skin') keeps the model's own skin and face texture.
// Props are sized in the model's units (meters; the body is about 1.8 tall) and placed while the
// model stands in its rest pose, then attached to a bone so they move with it.
import * as THREE from 'three';
import type { Palette } from '../sim/types.ts';
import type { ModelId } from './models.ts';

export type Region = 'head' | 'chest' | 'hips' | 'upperArm' | 'foreArm' | 'hand' | 'thigh' | 'shin' | 'foot';

/** A region's color: a palette key, a mix of two keys, or 'skin' for the textured skin. */
export type Paint = keyof Palette | 'skin' | [keyof Palette, keyof Palette, number];

export interface Look3D {
  body: Exclude<ModelId, 'sword'>;
  costume: Record<Region, Paint>;
  /** Surface finish of the suit. */
  rough: number;
  metal: number;
  /** Extra width and depth for a bulkier build (1 = as modeled). */
  bulk: number;
  props: (ctx: PropCtx) => void;
}

export interface PropCtx {
  pal: Palette;
  /** Rest-pose positions in model space. */
  head: THREE.Vector3;
  headR: number;
  shoulderN: THREE.Vector3;
  shoulderF: THREE.Vector3;
  /** Add a prop at its rest-pose place and tie it to a bone. */
  add: (bone: 'head' | 'chest' | 'upperArmN' | 'upperArmF' | 'hips', obj: THREE.Object3D) => void;
  mat: (color: string, opts?: { rough?: number; metal?: number; glow?: number }) => THREE.MeshStandardMaterial;
}

/** Which region a bone belongs to, from its name (Unreal-style names in the base rig). */
export function regionOf(bone: string): Region {
  const n = bone.toLowerCase();
  if (/head|neck/.test(n)) return 'head';
  if (/hand|thumb|index|middle|ring|pinky/.test(n)) return 'hand';
  if (/lowerarm/.test(n)) return 'foreArm';
  if (/upperarm/.test(n)) return 'upperArm';
  if (/foot|ball/.test(n)) return 'foot';
  if (/calf/.test(n)) return 'shin';
  if (/thigh/.test(n)) return 'thigh';
  if (/pelvis|root/.test(n)) return 'hips';
  return 'chest';
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A ring of cone spikes over the top and back of the head. */
function spikes(c: PropCtx, n: number, len: number, mat: THREE.Material): void {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    const ang = (-0.15 + k * 1.05) * Math.PI; // from the brow, over the top, to the back
    const cone = new THREE.Mesh(new THREE.ConeGeometry(c.headR * 0.42, len * (0.8 + 0.4 * Math.sin(k * Math.PI)), 6), mat);
    const dir = V(0, Math.cos(ang) * 0.9 + 0.2, -Math.sin(ang)).normalize();
    // Lean back, as if swept by speed.
    dir.add(V(0, 0, -0.5)).normalize();
    cone.position.copy(c.head).addScaledVector(V(0, Math.cos(ang), -Math.sin(ang)), c.headR * 0.85);
    cone.position.x += (i % 2 ? 1 : -1) * c.headR * 0.25;
    cone.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
    cone.position.addScaledVector(dir, len * 0.4);
    cone.castShadow = true;
    g.add(cone);
  }
  // A cap of hair under the spikes.
  const cap = new THREE.Mesh(new THREE.SphereGeometry(c.headR * 1.06, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), mat);
  cap.position.copy(c.head).add(V(0, c.headR * 0.08, -c.headR * 0.12));
  cap.rotation.x = -0.35;
  cap.castShadow = true;
  g.add(cap);
  c.add('head', g);
}

export const LOOKS_3D: Record<string, Look3D> = {
  blaze: {
    body: 'male',
    costume: { head: 'skin', chest: 'main', hips: 'dark', upperArm: 'main', foreArm: 'skin', hand: 'light', thigh: ['dark', 'main', 0.3], shin: ['dark', 'main', 0.3], foot: ['main', 'dark', 0.35] },
    rough: 0.7,
    metal: 0,
    bulk: 1,
    props: (c) => {
      spikes(c, 7, c.headR * 1.5, c.mat(c.pal.accent, { rough: 0.5, glow: 0.35 }));
      const band = new THREE.Mesh(new THREE.TorusGeometry(c.headR * 1.02, c.headR * 0.14, 8, 32), c.mat(c.pal.main, { rough: 0.6 }));
      band.position.copy(c.head).add(V(0, c.headR * 0.25, 0));
      band.rotation.x = Math.PI / 2 - 0.2;
      c.add('head', band);
    },
  },
  volt: {
    body: 'male',
    costume: { head: 'skin', chest: 'main', hips: 'dark', upperArm: 'main', foreArm: 'main', hand: 'light', thigh: 'dark', shin: 'dark', foot: 'light' },
    rough: 0.35,
    metal: 0.45,
    bulk: 0.92,
    props: (c) => {
      // A sleek flight helmet over the top and back of the head, and a glowing visor across the eyes.
      const shell = c.mat(c.pal.main, { rough: 0.25, metal: 0.6 });
      const helm = new THREE.Mesh(new THREE.SphereGeometry(c.headR * 1.1, 28, 20), shell);
      helm.scale.set(1, 1.02, 1.12);
      helm.position.copy(c.head).add(V(0, c.headR * 0.08, -c.headR * 0.12));
      helm.castShadow = true;
      c.add('head', helm);
      const visor = new THREE.Mesh(new THREE.CapsuleGeometry(c.headR * 0.2, c.headR * 1.3, 4, 12), c.mat(c.pal.glow, { glow: 2.4, rough: 0.1 }));
      visor.rotation.z = Math.PI / 2;
      visor.position.copy(c.head).add(V(0, -c.headR * 0.02, c.headR * 1.12));
      c.add('head', visor);
      // Two swept-back fins.
      for (const side of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.ConeGeometry(c.headR * 0.2, c.headR * 1.5, 4), shell);
        fin.position.copy(c.head).add(V(side * c.headR * 0.5, c.headR * 1.0, -c.headR * 0.55));
        fin.rotation.set(-1.0, 0, -side * 0.2);
        fin.castShadow = true;
        c.add('head', fin);
      }
    },
  },
  granite: {
    body: 'male',
    costume: { head: 'main', chest: 'main', hips: 'dark', upperArm: 'main', foreArm: 'main', hand: 'dark', thigh: 'main', shin: 'main', foot: 'dark' },
    rough: 0.95,
    metal: 0.05,
    bulk: 1.35,
    props: (c) => {
      const stone = c.mat(c.pal.main, { rough: 1 });
      stone.flatShading = true;
      const darkStone = c.mat(c.pal.dark, { rough: 1 });
      darkStone.flatShading = true;
      const glow = c.mat(c.pal.glow, { glow: 3 });
      const rock = (r: number, mat: THREE.Material, detail = 1) => {
        const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, detail), mat);
        m.castShadow = true;
        return m;
      };
      // Boulder pauldrons on both shoulders.
      for (const [bone, at] of [['upperArmN', c.shoulderN], ['upperArmF', c.shoulderF]] as const) {
        const pad = rock(c.headR * 1.35, stone, 0);
        pad.position.copy(at).add(V(at.x > 0 ? 0.05 : -0.05, 0.06, 0));
        pad.scale.set(1.15, 0.85, 1.05);
        c.add(bone, pad);
      }
      // A rough stone mask over the head, with a glowing slit for eyes.
      const mask = rock(c.headR * 1.25, darkStone, 1);
      mask.scale.set(1, 1.05, 1.05);
      mask.position.copy(c.head);
      c.add('head', mask);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(c.headR * 1.3, c.headR * 0.16, c.headR * 0.2), glow);
      slit.position.copy(c.head).add(V(0, c.headR * 0.1, c.headR * 1.2));
      c.add('head', slit);
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(c.headR * 0.32, c.headR * 1.4, 5), stone);
        horn.position.copy(c.head).add(V(side * c.headR * 1.05, c.headR * 0.95, -c.headR * 0.1));
        horn.rotation.z = -side * 0.55;
        horn.castShadow = true;
        c.add('head', horn);
      }
      // A stone breastplate with glowing seams.
      const plate = rock(c.headR * 1.9, stone, 0);
      plate.scale.set(1.2, 1.0, 0.55);
      plate.position.set(0, c.shoulderN.y - c.headR * 1.5, c.headR * 0.75);
      c.add('chest', plate);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(c.headR * 0.12, c.headR * 1.8, c.headR * 0.1), glow);
      seam.position.set(0, c.shoulderN.y - c.headR * 1.5, c.headR * 1.82);
      seam.rotation.z = 0.35;
      c.add('chest', seam);
    },
  },
  kestrel: {
    body: 'female',
    costume: { head: 'skin', chest: 'main', hips: 'dark', upperArm: 'main', foreArm: 'dark', hand: 'dark', thigh: 'dark', shin: ['dark', 'main', 0.4], foot: ['dark', 'main', 0.4] },
    rough: 0.55,
    metal: 0.2,
    bulk: 1,
    props: (c) => {
      const hair = c.mat(c.pal.accent, { rough: 0.6 });
      const cap = new THREE.Mesh(new THREE.SphereGeometry(c.headR * 1.07, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), hair);
      cap.position.copy(c.head).add(V(0, c.headR * 0.06, -c.headR * 0.1));
      cap.rotation.x = -0.3;
      cap.castShadow = true;
      c.add('head', cap);
      // A high ponytail: a chain of tapering pieces down the back.
      let at = c.head.clone().add(V(0, c.headR * 0.55, -c.headR * 0.95));
      for (let i = 0; i < 5; i++) {
        const r = c.headR * (0.36 - i * 0.055);
        const seg = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), hair);
        seg.scale.set(1, 1.6, 1);
        seg.position.copy(at);
        seg.castShadow = true;
        c.add('head', seg);
        at = at.clone().add(V(0, -c.headR * 0.42, -c.headR * 0.18));
      }
      // A thin silver circlet.
      const circ = new THREE.Mesh(new THREE.TorusGeometry(c.headR * 1.04, c.headR * 0.05, 6, 32), c.mat('#d9dde6', { rough: 0.2, metal: 0.9 }));
      circ.position.copy(c.head).add(V(0, c.headR * 0.3, 0));
      circ.rotation.x = Math.PI / 2 - 0.25;
      c.add('head', circ);
      // Shoulder guard on the sword arm.
      const pad = new THREE.Mesh(new THREE.SphereGeometry(c.headR * 0.75, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), c.mat('#c9ced8', { rough: 0.3, metal: 0.85 }));
      pad.position.copy(c.shoulderN).add(V(0, 0.02, 0));
      pad.castShadow = true;
      c.add('upperArmN', pad);
    },
  },
};
