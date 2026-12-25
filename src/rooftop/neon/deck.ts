// The deck the fight happens on: a market terrace high on the side of a megatower. The walking surface,
// both ledges and the moving platform come from the stage's own numbers. Shops, signs, pipes and
// clutter stand well behind the fighters.
import * as THREE from 'three';
import blueC from '../../assets/neon/blue_metal_plate-color.webp?url';
import blueN from '../../assets/neon/blue_metal_plate-normal.webp?url';
import blueA from '../../assets/neon/blue_metal_plate-rough.webp?url';
import plateC from '../../assets/neon/metal_plate_02-color.webp?url';
import plateN from '../../assets/neon/metal_plate_02-normal.webp?url';
import plateA from '../../assets/neon/metal_plate_02-rough.webp?url';
import treadC from '../../assets/neon/metal_plate-color.webp?url';
import treadN from '../../assets/neon/metal_plate-normal.webp?url';
import treadA from '../../assets/neon/metal_plate-rough.webp?url';
import gridC from '../../assets/neon/rusty_metal_grid-color.webp?url';
import gridN from '../../assets/neon/rusty_metal_grid-normal.webp?url';
import gridA from '../../assets/neon/rusty_metal_grid-rough.webp?url';
import shutC from '../../assets/neon/painted_metal_shutter-color.webp?url';
import shutN from '../../assets/neon/painted_metal_shutter-normal.webp?url';
import shutA from '../../assets/neon/painted_metal_shutter-rough.webp?url';
import ribC from '../../assets/neon/container_side-color.webp?url';
import ribN from '../../assets/neon/container_side-normal.webp?url';
import ribA from '../../assets/neon/container_side-rough.webp?url';
import type { Match } from '../../sim/match.ts';
import type { StageDef } from '../../sim/stage.ts';
import { Kit } from '../roof.ts';
import { hazy } from './air.ts';
import { WetFloor } from './floor.ts';
import { loadProps, tex } from './load.ts';
import { type Pane, rooms } from './rooms.ts';
import { type Sign, lightbox, neon, panel } from './signs.ts';

export const FRONT = 8;
const BACK = -64;
/** Game units in one meter: Blaze is 15.4 units tall. */
const M = 8.6;

export interface Deck {
  root: THREE.Group;
  /** Hidden while the floor's reflection is drawn. */
  below: THREE.Group;
  floor: WetFloor;
  update(m: Match, t: number): void;
}

export function buildDeck(def: StageDef, cube: { value: THREE.CubeTexture | null }): Deck {
  const root = new THREE.Group();
  const below = new THREE.Group();
  root.add(below);
  let seed = 4;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) >>> 8) / 16777216;
  const { x1, x2, top, bottom } = def.solids[0];
  const W = x2 - x1;
  const mid = (x1 + x2) / 2;

  const scan = (c: string, n: string, a: string, color: number, o: THREE.MeshStandardMaterialParameters = {}) => {
    const arm = tex(a);
    return hazy(new THREE.MeshStandardMaterial({ map: tex(c, true), normalMap: tex(n), roughnessMap: arm, color, roughness: 0.8, metalness: 0.45, ...o }));
  };
  const flat = (o: THREE.MeshStandardMaterialParameters) => hazy(new THREE.MeshStandardMaterial(o));
  const lamp = (r: number, g: number, b: number) => {
    const m = new THREE.MeshBasicMaterial({ toneMapped: false });
    m.color.setRGB(r, g, b);
    return hazy(m);
  };
  const mats: Record<string, THREE.Material> = {
    blue: scan(blueC, blueN, blueA, 0xa9b4c0, { normalScale: new THREE.Vector2(0.6, 0.6) }), plate: scan(plateC, plateN, plateA, 0xb4b8c4), tread: scan(treadC, treadN, treadA, 0xb0b0b8, { roughness: 0.55 }),
    grid: scan(gridC, gridN, gridA, 0x8a9296), shut: scan(shutC, shutN, shutA, 0x80868e), rib: scan(ribC, ribN, ribA, 0x59626a),
    dark: flat({ color: 0x16181b, roughness: 0.5, metalness: 0.5 }), steel: flat({ color: 0x878e96, roughness: 0.32, metalness: 0.9 }), rubber: flat({ color: 0x0b0b0d, roughness: 0.7 }),
    cloth: flat({ color: 0x7c1f22, roughness: 0.85, side: THREE.DoubleSide }), cloth2: flat({ color: 0x1f4b52, roughness: 0.85, side: THREE.DoubleSide }),
    warm: lamp(5.5, 2.7, 1.0), cool: lamp(1.0, 4.2, 5.2), rose: lamp(5.2, 0.7, 1.5), white: lamp(5, 5, 4.7), amber: lamp(5.0, 2.1, 0.25), red: lamp(6, 0.35, 0.2),
  };

  const floor = new WetFloor(x1, x2, FRONT, BACK, top);
  root.add(floor.mesh);

  const k = new Kit();
  const panes: Pane[] = [];
  const signs: Sign[] = [];
  const sign = (s: Sign, x: number, y: number, z: number, frame = true) => {
    s.mesh.position.set(x, y, z);
    const g = s.mesh.geometry as THREE.PlaneGeometry;
    const { width: w, height: h } = g.parameters;
    if (frame) k.box('dark', w + 0.8, h + 0.8, 1.6, x, y, z - 0.95).box('steel', w + 1.1, 0.3, 2.2, x, y + h / 2 + 0.5, z - 0.7);
    for (const e of [-0.35, 0.35]) k.box('dark', 0.35, 0.35, 3, x + e * w, y + h * 0.3, z - 3);
    signs.push(s);
    root.add(s.mesh);
  };

  /** One building: a row of shops with floors above. Front face at z. */
  const building = (a: number, b: number, z: number, tall: number, bays: ('bar' | 'shop' | 'shut' | 'door')[], skin: [string, string]) => {
    const w = b - a;
    const c = (a + b) / 2;
    const bw = w / bays.length;
    k.box(skin[0], w, tall, 30, c, tall / 2, z - 16.2);
    bays.forEach((kind, i) => {
      const x = a + bw * (i + 0.5);
      // Piers and a lintel stand out from the glass, so shop fronts have real depth.
      if (kind === 'bar' || kind === 'shop') {
        panes.push({ x, y: 12.1, z: z - 0.6, w: bw - 2.4, h: 19, kind: kind === 'bar' ? 1 : 2, seed: rnd() });
        k.box('plate', bw - 2.2, 2.8, 2.6, x, 1.4, z + 0.2).box('steel', bw - 2.2, 0.35, 3, x, 2.9, z + 0.3);
      } else if (kind === 'shut') k.box('shut', bw - 2.4, 21, 0.5, x, 10.5, z - 0.4);
      else k.box('grid', bw - 2.6, 21, 0.6, x, 10.5, z - 0.4).box('dark', 7.4, 18.4, 0.6, x, 9.2, z + 0.1).box('rib', 6.6, 17.6, 0.5, x, 8.8, z + 0.4).box('steel', 0.4, 2.2, 0.8, x + 2.4, 8.5, z + 0.8).box('white', 3.2, 0.4, 0.8, x, 19.6, z + 1.2);
    });
    for (let i = 0; i <= bays.length; i++) {
      const x = a + bw * i;
      k.box(skin[1], 2.4, 25, 3.6, Math.min(b - 1.2, Math.max(a + 1.2, x)), 12.5, z + 0.8);
    }
    k.box(skin[1], w, 4.6, 4.6, c, 24, z + 1).box('dark', w, 0.8, 5.4, c, 26.7, z + 1.4).box('dark', w, 1, 5, c, 21.4, z + 0.8);
    // Floors above: windows set back between posts and heavy bands.
    const F = 23;
    const n = Math.floor((tall - 28) / F);
    const uw = w / Math.max(2, Math.round(w / 12.5));
    for (let f = 0; f < n; f++) {
      const y = 30 + f * F;
      for (let x = a + uw / 2; x < b; x += uw) {
        const r = rnd();
        if (r < 0.17) k.box(r < 0.09 ? 'grid' : 'rib', uw - 1.6, 13, 0.6, x, y + 11, z - 0.2);
        else panes.push({ x, y: y + 11, z: z - 0.5, w: uw - 2, h: 12.6, kind: 0, seed: rnd() });
        k.box(skin[(f + 1) % 2], 1.8, F - 6, 2.6, x - uw / 2 + (x - uw / 2 < a + 0.5 ? 0.9 : 0), y + 11, z + 0.4);
        if (rnd() < 0.35) k.box('dark', uw - 1.5, 0.6, 2.8, x, y + 4.4, z + 1.2);
      }
      k.box(skin[f % 2], w, 6.4, 3.4, c, y + 21, z + 0.5).box('dark', w, 0.5, 4, c, y + 17.7, z + 0.8);
      if (f % 2) k.box('steel', w, 0.5, 0.7, c, y + 23, z + 2.5);
    }
    k.box(skin[1], 2.4, tall - 26, 3.6, b - 1.2, 26 + (tall - 26) / 2, z + 0.8);
  };
  building(x1, -19, -36, 176, ['door', 'bar', 'bar', 'shut'], ['plate', 'blue']);
  building(24, x2, -38, 176, ['shop', 'shop', 'door'], ['blue', 'plate']);

  // Awning and hanging lanterns over the noodle bar, menu boards, a counter with stools.
  k.add('cloth', new THREE.BoxGeometry(24.6, 0.25, 9), -44.4, 21.4, -30.8, 0.38);
  for (let i = 0; i < 5; i++) {
    const x = -54.5 + i * 5;
    k.add('red', new THREE.SphereGeometry(1.05, 14, 10), x, 17.3, -27.4).bar('dark', 0.05, [x, 18.4, -27.4], [x, 20, -27.6], 4).add('dark', new THREE.CylinderGeometry(0.5, 0.5, 0.3, 10), x, 18.35, -27.4);
  }
  for (let i = 0; i < 4; i++) k.add('steel', new THREE.CylinderGeometry(0.16, 0.16, 5, 8), -53 + i * 5.6, 2.5, -31).add('cloth', new THREE.CylinderGeometry(1.4, 1.3, 0.8, 16), -53 + i * 5.6, 5.3, -31).add('steel', new THREE.CylinderGeometry(1.2, 1.4, 0.25, 14), -53 + i * 5.6, 0.14, -31);
  k.box('plate', 23.5, 0.7, 4, -44.4, 8.6, -34.2);
  k.add('cloth2', new THREE.BoxGeometry(29, 0.25, 7), 38.8, 21.6, -33.6, 0.34);

  // Signs. Each also throws its color on the wall and floor through the lights below.
  sign(panel(23, 6.2, lightbox('麺屋 みかづき', '#ffcf8a', '#5a0e0c', 62), 1.7), -44.4, 25.6, -29.6);
  sign(panel(7.4, 30, neon('ラーメン', '#ff3a4c', 84, true), 2.6, 14, 1), -28.5, 48, -31.2);
  sign(panel(20, 9, neon('NOVA', '#33e6ff', 96), 2.5, 14), 39, 28.8, -32.4, false);
  sign(panel(6.6, 21, lightbox('薬局', '#49e6a0', '#04251a', 72, true), 1.35), 63.4, 42, -32.2);
  sign(panel(15, 7, lightbox('24H', '#e8f4ff', '#0b3a74', 74, false, 'MARKET'), 1.4), 31.5, 45, -33.2);
  sign(panel(17, 26, lightbox('空港', '#0d2230', '#ffb52e', 96, true), 1.5), -56, 66, -32.4);
  sign(panel(26, 8, neon('HOTEL KIRA', '#ff5fa8', 54), 2.4, 14, 2), 46, 72, -33);
  sign(panel(7, 28, lightbox('電脳修理', '#f3b13c', '#2a1204', 64, true), 1.3), 28.4, 86, -33.2);
  sign(panel(9, 9, neon('湯', '#ffa02e', 82), 2.4), -38, 88, -33);
  // Light tubes along shop lintels and the building corners.
  k.box('cool', 28, 0.3, 0.4, 39, 22.4, -34.4).box('warm', 23, 0.3, 0.4, -44.4, 20.4, -33);
  k.box('rose', 0.45, 110, 0.45, -18.8, 86, -34.4).box('cool', 0.45, 120, 0.45, 23.8, 82, -36.4);

  // Cables strung across the gap, sagging, with a few small lamps.
  for (let i = 0; i < 7; i++) {
    const y = 38 + i * 13 + rnd() * 5;
    const z = -34 - rnd() * 14;
    const pts = Array.from({ length: 11 }, (_, j) => new THREE.Vector3(-20 + j * 4.5, y - Math.sin((j / 10) * Math.PI) * (3 + i * 0.7) + j * (rnd() * 0.2), z));
    k.add('rubber', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.14 + rnd() * 0.12, 5));
    if (i % 3 === 0) for (const j of [2, 4, 6, 8]) k.add('amber', new THREE.SphereGeometry(0.4, 8, 6), pts[j].x, pts[j].y - 0.7, z);
  }
  // Railing at the back of the gap, with a tread-plate step.
  k.box('tread', 43, 1.2, 4, 2.5, 0.6, BACK + 2);
  for (let i = 0; i <= 8; i++) k.box('steel', 0.5, 9.4, 0.7, -18 + i * 5.1, 5.2, BACK + 1.2);
  for (const y of [9.8, 7, 4.2]) k.bar('steel', y > 9 ? 0.42 : 0.2, [-19, y, BACK + 1.2], [23.6, y, BACK + 1.2], 8);
  k.box('cool', 42, 0.2, 0.25, 2.5, 9.1, BACK + 1.5);
  // Outer rails at the far corners, behind the fight.
  for (const e of [x1 + 0.5, x2 - 0.5]) for (let z = -34; z <= -14; z += 5) k.box('steel', 0.5, 8.4, 0.5, e, 4.2, z);
  for (const e of [x1 + 0.5, x2 - 0.5]) for (const y of [8.6, 5]) k.bar('steel', 0.3, [e, y, -34], [e, y, -14], 8);

  // The deck's edge: exactly at the drop, with a light line that marks where to grab.
  const D = FRONT - BACK;
  const cz = (FRONT + BACK) / 2;
  const u = new Kit();
  u.box('steel', W, 0.9, 0.4, mid, top - 0.46, FRONT + 0.15).box('steel', 0.4, 0.9, D, x1 + 0.2, top - 0.46, cz).box('steel', 0.4, 0.9, D, x2 - 0.2, top - 0.46, cz);
  u.box('dark', W - 1.4, 1.2, D - 1.4, mid, top - 1.5, cz).box('cool', W - 12, 0.32, 0.3, mid, top - 1.35, FRONT - 0.6);
  for (const [e, d] of [[x1, 1], [x2, -1]] as const) u.box('amber', 5, 0.6, 0.3, e + d * 2.5, top - 0.5, FRONT + 0.4).box('amber', 0.3, 0.6, 7, e - d * 0.05, top - 0.5, FRONT - 3.4);
  const h = top - bottom;
  u.box('grid', W - 1, h * 0.36, D - 1, mid, top - 2 - h * 0.18, cz);
  for (let i = 0; i <= 10; i++) u.box('blue', 1.6, h * 0.36, 1.6, x1 + 1.4 + ((W - 2.8) * i) / 10, top - 2 - h * 0.18, FRONT + 0.1);
  const y2 = top - 2 - h * 0.36;
  u.box('plate', W - 5, h - (top - y2) - 1.5, D - 8, mid, (y2 + bottom) / 2 + 0.6, cz - 2).box('dark', W, 1, D, mid, y2, cz).box('steel', W - 4, 1, D - 6, mid, bottom + 0.5, cz - 2);
  for (const [y, r] of [[y2 - 2.6, 0.7], [y2 - 4.6, 0.45], [y2 - 6, 0.45]] as const) u.bar('steel', r, [x1 + 4, y, FRONT - 1.4], [x2 - 4, y, FRONT - 1.4], 10);
  for (let i = 0; i < 9; i++) u.box('dark', 0.9, 9, 1.6, x1 + 8 + ((W - 16) * i) / 8, y2 - 4.6, FRONT - 1.6);
  for (let i = 0; i < 5; i++) u.box('warm', 5, 0.3, 0.5, x1 + (W * (i + 0.5)) / 5, y2 - 0.7, FRONT - 0.1);
  for (const x of [-50, -18, 18, 50]) u.bar('dark', 1.6, [x, bottom, FRONT - 16], [x * 0.7, bottom - 70, BACK - 20], 10);
  u.box('rib', W * 0.86, 1400, 60, mid, bottom - 700, BACK - 30);
  u.build(mats, below, false);

  // The moving platform: a hovering cargo sled, as wide as the game's platform.
  const plats = def.platforms.map((p) => {
    const w = p.x2 - p.x1;
    const g = new THREE.Group();
    const q = new Kit();
    q.box('tread', w - 0.6, 0.4, 12, 0, -0.2, -1.4).box('steel', w, 0.7, 0.5, 0, -0.36, 4.8).box('steel', 0.5, 0.7, 12.6, -w / 2 + 0.25, -0.36, -1.4).box('steel', 0.5, 0.7, 12.6, w / 2 - 0.25, -0.36, -1.4);
    q.box('blue', w - 3, 1.6, 10, 0, -1.4, -1.4).box('dark', w - 9, 1.2, 8, 0, -2.6, -1.4);
    q.box('amber', 3.4, 0.36, 0.3, -w / 2 + 1.9, -0.4, 5.1).box('amber', 3.4, 0.36, 0.3, w / 2 - 1.9, -0.4, 5.1);
    for (const x of [-w * 0.34, 0, w * 0.34]) q.add('steel', new THREE.CylinderGeometry(2.7, 2.2, 1.6, 24), x, -3, -1.2).add('cool', new THREE.CylinderGeometry(1.9, 1.9, 0.3, 24), x, -3.8, -1.2);
    for (let i = -3; i <= 3; i++) q.box('dark', 0.5, 1.8, 0.8, i * w * 0.14, -1.4, 3.9);
    q.build(mats, g);
    root.add(g);
    return g;
  });

  // Scanned props, copied into place once they have loaded.
  loadProps((by) => {
    const put = new Map<string, THREE.Matrix4[]>();
    const place = (name: string, x: number, y: number, z: number, ry = 0, s = 1, rz = 0, rx = 0) => {
      const l = put.get(name) ?? [];
      l.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(M * s, M * s, M * s)));
      put.set(name, l);
    };
    // Cooling units, ducts and pipes on the upper floors.
    for (const [x, y, z] of [[-42, 52, -32.3], [-36.5, 75, -32.3], [-37, 29, -32.4], [-62, 98, -32.3], [-47, 98, -32.3], [-24, 75, -32.3], [-24, 98, -32.3], [36, 52.5, -34.3], [55, 52.5, -34.3], [55, 98, -34.3], [40, 98, -34.3], [64, 75, -34.3], [55, 29, -34.4]] as const) {
      place(rnd() < 0.5 ? 'ac' : 'ac_rust', x, y, z);
      k2.box('dark', 7.4, 0.4, 3.6, x, y - 0.2, z);
    }
    for (let i = 0; i < 7; i++) place('duct', -21.8, 31 + i * 15.4, -31.6, 0, 1, 0, -Math.PI / 2);
    for (let i = 0; i < 9; i++) for (const x of [-67.6, -65.4]) place('pipe_long', x, 27.4 + i * 16.7, -32.2);
    for (let i = 0; i < 9; i++) place('pipe_long', 67.6, 27.4 + i * 16.7, -34.2);
    for (let i = 0; i < 3; i++) place('tube', 32 + i * 12.2, 62.5, -33.8, Math.PI / 2, 1);
    place('tube_fan', -56, 78, -34.4, 0, 1.4);
    place('shutter', -25.3, 0, -35.4, 0, 1.06);
    // On the deck: utility boxes, bins, bags, crates, cartons.
    place('util_b', -13, 0, -57, 0.05); place('util_a', -4.5, 0, -57.6, -0.04);
    place('bag', -29.5, 0, -31.4, 0.7); place('bag', -25.6, 0, -30.6, 2.6, 0.9); place('bag', -27.4, 3.0, -31.8, 4, 0.8);
    place('can', -21.8, 0, -31, 0.4); place('can', 20, 0, -56, 1.9);
    place('crate', 27.2, 0, -31.6, 0.1); place('crate', 27.3, 2.1, -31.5, -0.12); place('crate', 27.1, 4.2, -31.7, 0.22); place('crate', 31.8, 0, -31.2, 0.5);
    place('carton', 31.6, 2.1, -31.3, 0.7); place('carton', 48.2, 0, -32, 0.3); place('carton', 51.6, 0, -32.4, 1.2, 1.2);
    place('barrel', 12.5, 0, -58, 1); place('barrel', 6.4, 0, -59, 2.2);
    place('extinguisher', -57.6, 5.4, -33.8, 0, 0.9);
    place('camera', -17.4, 29.5, -32, -0.7); place('camera', 22.6, 29.5, -34, 0.7);
    for (const [name, at] of put) {
      const o = by.get(name);
      if (!o) continue;
      o.updateMatrixWorld(true);
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = hazy(m.material as THREE.MeshStandardMaterial);
        if (name === 'duct' || name === 'tube') mat.color.setHex(0x5a5f66);
        const im = new THREE.InstancedMesh(m.geometry, mat, at.length);
        at.forEach((mm, i) => im.setMatrixAt(i, mm));
        im.castShadow = im.receiveShadow = true;
        im.computeBoundingSphere();
        root.add(im);
      });
    }
    k2.build(mats, root);
  });
  const k2 = new Kit();

  k.build(mats, root);
  root.add(rooms(panes, cube));

  // Real lights from the largest signs.
  const glowing: [THREE.PointLight, number][] = [];
  const bulb = (color: number, power: number, x: number, y: number, z: number, reach: number) => {
    const l = new THREE.PointLight(color, power, reach, 1.7);
    l.position.set(x, y, z);
    root.add(l);
    glowing.push([l, power]);
  };
  bulb(0xffa24a, 420, -44, 17, -22, 80);
  bulb(0xff3650, 380, -27, 46, -24, 80);
  bulb(0x3fdcff, 520, 40, 25, -24, 90);
  bulb(0xff66ae, 420, 46, 70, -24, 80);
  bulb(0xffb25a, 300, -56, 66, -24, 80);

  return {
    root, below, floor,
    update(m, t) {
      m.stage.plats.forEach((p, i) => plats[i]?.position.set((p.x1 + p.x2) / 2, p.y, 0));
      // Two old tubes buzz and drop out now and then.
      signs.forEach((s, i) => {
        if (!s.flicker) return;
        const q = Math.sin(t * 0.9 + i) + Math.sin(t * 2.3 + i * 5) + Math.sin(t * 0.021 * s.flicker + i * 3) * 2.4;
        (s.mesh.material as THREE.MeshBasicMaterial).color.setScalar(s.base * (q > 3.2 ? 0.25 : 1));
      });
    },
  };
}
