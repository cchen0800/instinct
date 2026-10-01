// Each knight's 3D look: which base body, the cloth and leather under the armor, and the armor
// itself. The style is Infinity Blade: full plate in polished metal, faces hidden under helms.
//
// The base bodies are bare, so the under layer comes from coloring each body region by the bone
// that moves it. Armor pieces are sized in the model's units (meters; the body is about 1.8 tall),
// placed while the model stands in its rest pose (a T-pose facing +z, right arm toward -x), then
// tied to a bone so they move with it.
import * as THREE from 'three';
import type { Palette } from '../sim/types.ts';
import type { ModelId } from './models.ts';
import type { BoneKey } from './retarget.ts';

export type Region = 'head' | 'chest' | 'hips' | 'upperArm' | 'foreArm' | 'hand' | 'thigh' | 'shin' | 'foot';

/** A region's color: a palette key, a mix of two keys, a plain color, or 'skin' for the textured skin. */
export type Paint = keyof Palette | 'skin' | `#${string}` | [keyof Palette, keyof Palette, number];

export interface Look3D {
  body: Exclude<ModelId, 'sword'>;
  costume: Record<Region, Paint>;
  /** Surface finish of the under layer. */
  rough: number;
  metal: number;
  /** Extra width and depth for a bulkier build (1 = as modeled). */
  bulk: number;
  props: (ctx: PropCtx) => void;
}

export interface PropCtx {
  pal: Palette;
  /** Rest-pose place of a bone, in model space. */
  pos: (bone: BoneKey) => THREE.Vector3;
  /** Center and radius of the head. */
  head: THREE.Vector3;
  headR: number;
  /** Add a piece at its rest-pose place and tie it to a bone. */
  add: (bone: BoneKey, obj: THREE.Object3D) => void;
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
const Y = V(0, 1, 0);

function piece(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const x = new THREE.Mesh(g, m);
  x.castShadow = true;
  x.receiveShadow = true;
  return x;
}

/** Place a piece built along +Y so it runs from a toward b, starting and ending at fractions of the way. */
function along(obj: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, from: number, to: number): THREE.Object3D {
  const d = b.clone().sub(a);
  const len = d.length();
  obj.position.copy(a).addScaledVector(d, (from + to) / 2);
  obj.quaternion.setFromUnitVectors(Y, d.normalize());
  obj.scale.y = len * (to - from);
  return obj;
}

// ---------------------------------------------------------------- the armor kit

interface Kit {
  plate: THREE.Material;
  trim: THREE.Material;
  dark: THREE.Material;
  glow: THREE.Material;
}

/** Plate cylinders around both limbs of one side: a vambrace on the forearm, a greave on the shin, a cuisse on the thigh. */
function limbArmor(c: PropCtx, k: Kit, side: 'N' | 'F', heavy: number): void {
  const L = (s: string) => (s + side) as BoneKey;
  const tube = (r0: number, r1: number, sides = 10) => piece(new THREE.CylinderGeometry(r1, r0, 1, sides, 1, false), k.plate);
  // Vambrace.
  c.add(L('foreArm'), along(tube(0.052 * heavy, 0.062 * heavy), c.pos(L('foreArm')), c.pos(L('hand')), 0.3, 0.95));
  // Gauntlet cuff.
  const cuff = piece(new THREE.CylinderGeometry(0.07 * heavy, 0.065 * heavy, 0.05, 10), k.trim);
  c.add(L('foreArm'), along(cuff, c.pos(L('foreArm')), c.pos(L('hand')), 0.86, 0.98));
  // Upper arm plate.
  c.add(L('upperArm'), along(tube(0.062 * heavy, 0.058 * heavy), c.pos(L('upperArm')), c.pos(L('foreArm')), 0.25, 0.8));
  // Cuisse (thigh plate) and greave (shin plate), with a pointed knee cop.
  c.add(L('thigh'), along(tube(0.1 * heavy, 0.085 * heavy), c.pos(L('thigh')), c.pos(L('shin')), 0.15, 0.85));
  c.add(L('shin'), along(tube(0.07 * heavy, 0.06 * heavy), c.pos(L('shin')), c.pos(L('foot')), 0.1, 0.92));
  const cop = piece(new THREE.OctahedronGeometry(0.06 * heavy, 0), k.trim);
  cop.position.copy(c.pos(L('shin'))).add(V(0, 0, 0.05));
  cop.scale.set(1, 1.3, 0.8);
  c.add(L('shin'), cop);
  // Pauldron: three curved lames stacked down the shoulder, each a narrow band of a faceted dome.
  const sh = c.pos(L('upperArm'));
  const out = sh.x < 0 ? -1 : 1;
  for (let i = 0; i < 3; i++) {
    const r = 0.12 * heavy * (1 - i * 0.08);
    const g = new THREE.SphereGeometry(r, 9, 4, 0, Math.PI * 2, 0, Math.PI * (0.32 + i * 0.04));
    const p = piece(g, i === 0 ? k.plate : i === 1 ? k.trim : k.plate);
    p.position.copy(sh).add(V(out * (0.02 + i * 0.035), 0.05 - i * 0.045, 0));
    p.rotation.z = -out * (0.5 + i * 0.22);
    p.scale.set(1.05, 0.7, 1.1);
    c.add(L('upperArm'), p);
  }
}

/** Breastplate, backplate and a skirt of plates at the waist. */
function cuirass(c: PropCtx, k: Kit, heavy: number): void {
  const chest = c.pos('chest');
  const hips = c.pos('hips');
  const mid = chest.clone().lerp(hips, 0.35);
  const plate = piece(new THREE.SphereGeometry(0.2, 10, 8), k.plate);
  plate.scale.set(1.0 * heavy, 1.35, 0.72 * heavy);
  plate.position.copy(mid).add(V(0, 0.02, 0.0));
  c.add('chest', plate);
  // A raised ridge down the middle of the breastplate.
  for (const side of [-1, 1]) {
    const ridge = piece(new THREE.BoxGeometry(0.025, 0.3, 0.03), k.trim);
    ridge.position.copy(mid).add(V(side * 0.05, 0.05, 0.14 * heavy));
    ridge.rotation.z = side * 0.35;
    c.add('chest', ridge);
  }
  // Gorget around the neck.
  const gorget = piece(new THREE.CylinderGeometry(0.075, 0.12 * heavy, 0.08, 14), k.trim);
  gorget.position.copy(c.pos('neck')).add(V(0, -0.02, 0));
  c.add('chest', gorget);
  // Faulds: overlapping waist plates.
  for (let i = 0; i < 2; i++) {
    const f = piece(new THREE.CylinderGeometry(0.17 * heavy - i * 0.005, 0.19 * heavy + i * 0.01, 0.07, 16, 1, true), i ? k.trim : k.plate);
    f.position.copy(hips).add(V(0, 0.07 - i * 0.06, 0));
    f.scale.z = 0.8;
    c.add('hips', f);
  }
}

type Helm = 'great' | 'crested' | 'visor' | 'circlet';

function helm(c: PropCtx, k: Kit, kind: Helm, crest: THREE.Material, heavy: number): void {
  const R = c.headR;
  const h = c.head;
  if (kind === 'circlet') return;
  // A faceted shell, long front to back, with a raised ridge over the crown.
  const shell = piece(new THREE.SphereGeometry(R * 1.12, 10, 8), k.plate);
  shell.scale.set(0.95, 1.05, 1.15);
  shell.position.copy(h).add(V(0, R * 0.04, -R * 0.05));
  c.add('head', shell);
  const ridge = piece(new THREE.TorusGeometry(R * 1.16, R * 0.07, 4, 12, Math.PI * 1.1), k.trim);
  ridge.position.copy(h).add(V(0, R * 0.04, -R * 0.05));
  ridge.rotation.y = Math.PI / 2;
  ridge.rotation.z = -0.05;
  c.add('head', ridge);
  // A neck guard flaring out at the back.
  const tail = piece(new THREE.ConeGeometry(R * 1.05, R * 0.7, 10, 1, true, Math.PI * 0.6, Math.PI * 0.8), k.plate);
  tail.position.copy(h).add(V(0, -R * 0.75, -R * 0.15));
  c.add('head', tail);
  if (kind === 'great') {
    // A tall bucket helm with a flat face and a dark eye slit.
    const face = piece(new THREE.CylinderGeometry(R * 1.0, R * 1.05, R * 1.7, 10), k.plate);
    face.position.copy(h).add(V(0, -R * 0.15, R * 0.05));
    c.add('head', face);
    const slit = piece(new THREE.BoxGeometry(R * 1.3, R * 0.14, R * 0.2), k.glow);
    slit.position.copy(h).add(V(0, R * 0.12, R * 1.0));
    c.add('head', slit);
    for (const side of [-1, 1]) {
      const horn = piece(new THREE.ConeGeometry(R * 0.22 * heavy, R * 1.6, 8), k.trim);
      horn.position.copy(h).add(V(side * R * 1.05, R * 0.9, -R * 0.1));
      horn.rotation.z = -side * 0.7;
      horn.rotation.x = -0.3;
      c.add('head', horn);
    }
  } else {
    // An open-faced sallet with a visor and a dark gap for the eyes.
    const visor = piece(new THREE.SphereGeometry(R * 1.17, 10, 4, -0.9, 1.8, Math.PI * 0.38, Math.PI * 0.32), k.plate);
    visor.position.copy(h).add(V(0, -R * 0.05, R * 0.02));
    c.add('head', visor);
    const gap = piece(new THREE.BoxGeometry(R * 1.2, R * 0.1, R * 0.15), kind === 'visor' ? k.glow : k.dark);
    gap.position.copy(h).add(V(0, R * 0.2, R * 1.08));
    c.add('head', gap);
    const chin = piece(new THREE.ConeGeometry(R * 0.95, R * 0.9, 8, 1, true), k.plate);
    chin.rotation.x = Math.PI;
    chin.position.copy(h).add(V(0, -R * 0.62, R * 0.12));
    c.add('head', chin);
  }
  if (kind === 'crested') {
    // A tall plume of crest plates, swept back.
    for (let i = 0; i < 6; i++) {
      const fin = piece(new THREE.BoxGeometry(R * 0.08, R * (0.9 - i * 0.08), R * 0.5), crest);
      fin.position.copy(h).add(V(0, R * (1.15 - i * 0.12), R * (0.55 - i * 0.38)));
      fin.rotation.x = -0.2 - i * 0.28;
      c.add('head', fin);
    }
  }
  if (kind === 'visor') {
    // Swept fins at the temples.
    for (const side of [-1, 1]) {
      const fin = piece(new THREE.ConeGeometry(R * 0.16, R * 1.6, 4), k.trim);
      fin.position.copy(h).add(V(side * R * 0.75, R * 0.65, -R * 0.65));
      fin.rotation.set(-1.15, 0, -side * 0.35);
      c.add('head', fin);
    }
  }
}

/** A half cape hanging from the shoulders down the back. */
function cape(c: PropCtx, m: THREE.Material, len: number): void {
  const chest = c.pos('chest');
  const g = new THREE.CylinderGeometry(0.2, 0.3, len, 16, 1, true, Math.PI * 0.6, Math.PI * 0.8);
  g.translate(0, -len / 2, 0);
  const cloth = piece(g, m);
  cloth.position.copy(chest).add(V(0, 0.12, -0.04));
  cloth.scale.z = 0.7;
  (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  c.add('chest', cloth);
}

/** A cloth hood over the back and top of the helm, with a dark rim around the face. */
function hood(c: PropCtx, m: THREE.Material): void {
  const R = c.headR;
  // Only the back and the top: the front stays open so the visor shows.
  const g = new THREE.SphereGeometry(R * 1.24, 12, 8, -Math.PI * 0.12, Math.PI * 1.24, 0, Math.PI * 0.7);
  const cloth = piece(g, m);
  cloth.rotation.y = Math.PI;
  cloth.scale.set(1, 1.05, 1.1);
  cloth.position.copy(c.head).add(V(0, R * 0.1, -R * 0.14));
  (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  c.add('head', cloth);
  // The hood drapes down onto the shoulders.
  const drape = piece(new THREE.CylinderGeometry(R * 1.05, R * 1.7, R * 1.0, 12, 1, true, Math.PI * 0.55, Math.PI * 0.9), m);
  drape.position.copy(c.pos('neck')).add(V(0, -R * 0.05, -R * 0.1));
  c.add('chest', drape);
}

/** Two long scarf tails hanging from the back of the neck. */
function scarfTails(c: PropCtx, m: THREE.Material, len: number): void {
  const neck = c.pos('neck');
  for (const [side, l] of [[-1, len], [1, len * 0.8]] as const) {
    const g = new THREE.BoxGeometry(0.08, l, 0.012);
    g.translate(0, -l / 2, 0);
    const tail = piece(g, m);
    tail.position.copy(neck).add(V(side * 0.035, 0.02, -0.11));
    tail.rotation.set(0.18, 0, side * 0.1);
    c.add('chest', tail);
  }
}

/** A plain launch tube slung across the back: a dark cylinder with two bands. Not a gun. */
function backTube(c: PropCtx, k: Kit): void {
  const chest = c.pos('chest');
  const tube = new THREE.Group();
  tube.add(piece(new THREE.CylinderGeometry(0.055, 0.055, 0.85, 12), k.plate));
  for (const y of [-0.3, 0.3]) {
    const band = piece(new THREE.CylinderGeometry(0.062, 0.062, 0.05, 12), k.trim);
    band.position.y = y;
    tube.add(band);
  }
  tube.position.copy(chest).add(V(0, -0.02, -0.17));
  tube.rotation.z = 0.9;
  c.add('chest', tube);
}

function kit(c: PropCtx, plate: string, trim: string, opts: { rough?: number } = {}): Kit {
  // Smooth shading on low-segment shapes: angular outlines without the mirror-ball look that
  // flat facets give polished metal.
  const metal = (color: string, rough: number) => c.mat(color, { metal: 0.9, rough: rough + 0.08 });
  return {
    plate: metal(plate, opts.rough ?? 0.28),
    trim: metal(trim, 0.22),
    dark: c.mat('#0a0a0e', { rough: 0.6 }),
    glow: c.mat(c.pal.glow, { glow: 2.6 }),
  };
}

/** Leather and cloth under the armor. Faces stay hidden under the helms. */
const UNDER = (cloth: Paint): Record<Region, Paint> => ({
  head: 'skin',
  chest: cloth,
  hips: '#1c1712',
  upperArm: cloth,
  foreArm: '#231c16',
  hand: '#2a221b',
  thigh: '#1c1712',
  shin: '#231c16',
  foot: '#2a221b',
});

export const LOOKS_3D: Record<string, Look3D> = {
  // The Ember Knight: blackened steel with gold trim, a crimson plume.
  blaze: {
    body: 'male',
    costume: UNDER('main'),
    rough: 0.85,
    metal: 0,
    bulk: 1,
    props: (c) => {
      const k = kit(c, '#3b3a40', '#c9a24a');
      cuirass(c, k, 1.05);
      limbArmor(c, k, 'N', 1.05);
      limbArmor(c, k, 'F', 1.05);
      helm(c, k, 'crested', c.mat(c.pal.main, { rough: 0.7, glow: 0.25 }), 1);
      cape(c, c.mat(c.pal.main, { rough: 0.9 }), 0.85);
    },
  },
  // The Storm Ranger: pale silver, light armor, a glowing visor and temple fins.
  volt: {
    body: 'male',
    costume: UNDER('dark'),
    rough: 0.8,
    metal: 0,
    bulk: 0.92,
    props: (c) => {
      const k = kit(c, '#c8ccd6', c.pal.main, { rough: 0.2 });
      cuirass(c, k, 0.95);
      limbArmor(c, k, 'N', 0.92);
      limbArmor(c, k, 'F', 0.92);
      helm(c, k, 'visor', k.trim, 1);
    },
  },
  // The Colossus (until TALOS replaces him): heavy bronze, a horned great helm.
  granite: {
    body: 'male',
    costume: UNDER('dark'),
    rough: 0.85,
    metal: 0,
    bulk: 1.35,
    props: (c) => {
      const k = kit(c, '#8a5a2b', '#d9b26a', { rough: 0.35 });
      cuirass(c, k, 1.2);
      limbArmor(c, k, 'N', 1.25);
      limbArmor(c, k, 'F', 1.25);
      helm(c, k, 'great', k.trim, 1.3);
    },
  },
  // The Ghost Soldier: matte gunmetal plate over dark leather, a visored helm under a hood,
  // long scarf tails, and a launch tube slung on the back.
  wraith: {
    body: 'male',
    costume: { ...UNDER('dark'), chest: '#2a2723', upperArm: '#2a2723' },
    rough: 0.92,
    metal: 0,
    bulk: 1,
    props: (c) => {
      const k = kit(c, '#4a4d52', '#2c2e32', { rough: 0.62 });
      cuirass(c, k, 0.96);
      limbArmor(c, k, 'N', 0.94);
      limbArmor(c, k, 'F', 0.94);
      helm(c, k, 'visor', k.trim, 1);
      const cloth = c.mat(c.pal.dark, { rough: 0.95 });
      hood(c, cloth);
      scarfTails(c, c.mat(c.pal.accent, { rough: 0.95, metal: 0 }), 0.55);
      backTube(c, k);
    },
  },
  // The Duelist: bright silver over deep cloth, a sallet, a cape, a long sword.
  kestrel: {
    body: 'female',
    costume: UNDER('main'),
    rough: 0.85,
    metal: 0,
    bulk: 1,
    props: (c) => {
      const k = kit(c, '#d7dbe3', c.pal.accent, { rough: 0.18 });
      cuirass(c, k, 0.9);
      limbArmor(c, k, 'N', 0.88);
      limbArmor(c, k, 'F', 0.88);
      helm(c, k, 'crested', c.mat(c.pal.accent, { rough: 0.6 }), 0.9);
      cape(c, c.mat(c.pal.main, { rough: 0.9 }), 0.95);
    },
  },
};
