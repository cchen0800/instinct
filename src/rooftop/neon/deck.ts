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
import tileC from '../../assets/neon/long_white_tiles-color.webp?url';
import tileN from '../../assets/neon/long_white_tiles-normal.webp?url';
import tileA from '../../assets/neon/long_white_tiles-rough.webp?url';
import faceC from '../../assets/neon/rectangular_facade_tiles-color.webp?url';
import faceN from '../../assets/neon/rectangular_facade_tiles-normal.webp?url';
import faceA from '../../assets/neon/rectangular_facade_tiles-rough.webp?url';
import concC from '../../assets/neon/ribbed_concrete_wall-color.webp?url';
import concN from '../../assets/neon/ribbed_concrete_wall-normal.webp?url';
import concA from '../../assets/neon/ribbed_concrete_wall-rough.webp?url';
import type { Match } from '../../sim/match.ts';
import type { StageDef } from '../../sim/stage.ts';
import { Kit } from '../roof.ts';
import { type Stance, bystander, loadHuman } from '../human.ts';
import { hazy } from './air.ts';
import { WetFloor } from './floor.ts';
import { loadProps, tex } from './load.ts';
import { type Pane, rooms } from './rooms.ts';
import { type Sign, lightbox, neon, panel } from './signs.ts';

export const FRONT = 8;
const BACK = -64;
/** Height of each board of the shelf, in its own units, from its feet. */
const SHELF = [1.35, 6.4, 11.4, 16.4, 21.4];
/** How far a seated body sinks so that its hips meet the stool. */
const SEAT = -1.35;
/** Game units in one meter: Blaze is 15.4 units tall. */
const M = 8.6;

export interface Deck {
  root: THREE.Group;
  /** Hidden while the floor's reflection is drawn. */
  below: THREE.Group;
  /** Small things inside the shops. Too small to see in a puddle or to throw a visible shadow. */
  fine: THREE.Group;
  floor: WetFloor;
  update(m: Match, t: number): void;
}

export function buildDeck(def: StageDef, cube: { value: THREE.CubeTexture | null }): Deck {
  const root = new THREE.Group();
  const below = new THREE.Group();
  const fine = new THREE.Group();
  root.add(below, fine);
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
    tile: scan(tileC, tileN, tileA, 0xb9b2a4, { roughness: 0.45, metalness: 0 }), face: scan(faceC, faceN, faceA, 0xc4ccd6, { roughness: 0.7, metalness: 0.1 }), conc: scan(concC, concN, concA, 0xb0b2b8, { roughness: 1, metalness: 0 }),
    wood: flat({ color: 0x4a2a17, roughness: 0.42 }), cream: flat({ color: 0x8d877b, roughness: 0.8 }),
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
    // Solid above. At street level only the closed bays are solid: open shops are real rooms.
    k.box(skin[0], w, tall - 22, 30, c, 22 + (tall - 22) / 2, z - 16.2);
    bays.forEach((kind, i) => {
      const x = a + bw * (i + 0.5);
      // Piers and a lintel stand out from the glass, so shop fronts have real depth.
      if (kind === 'bar' || kind === 'shop') {
        k.box('plate', bw - 2.2, 2.8, 2.6, x, 1.4, z + 0.2).box('steel', bw - 2.2, 0.35, 3, x, 2.9, z + 0.3);
      } else k.box(skin[0], bw, 22, 28, x, 11, z - 15.2);
      if (kind === 'shut') k.box('shut', bw - 2.4, 21, 0.5, x, 10.5, z - 0.4);
      else if (kind === 'door') k.box('grid', bw - 2.6, 21, 0.6, x, 10.5, z - 0.4).box('dark', 7.4, 18.4, 0.6, x, 9.2, z + 0.1).box('rib', 6.6, 17.6, 0.5, x, 8.8, z + 0.4).box('steel', 0.4, 2.2, 0.8, x + 2.4, 8.5, z + 0.8).box('white', 3.2, 0.4, 0.8, x, 19.6, z + 1.2);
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
  building(x1, -19, -36, 176, ['door', 'bar', 'bar', 'shut'], ['conc', 'plate']);
  building(24, x2, -38, 176, ['shop', 'shop', 'door'], ['face', 'blue']);

  /** The inside of an open shop: floor, ceiling, three walls and ceiling tubes. */
  const room = (a: number, b: number, z: number, deep: number, wall: string, tube: string) => {
    const w = b - a;
    const c = (a + b) / 2;
    k.box('tile', w, 0.2, deep, c, 0.1, z - deep / 2).box('cream', w, 0.4, deep, c, 21.6, z - deep / 2).box(wall, w, 21.4, 0.4, c, 10.7, z - deep);
    k.box(wall, 0.4, 21.4, deep, a, 10.7, z - deep / 2).box(wall, 0.4, 21.4, deep, b, 10.7, z - deep / 2);
    for (let i = 0; i < 3; i++) k.box('dark', 7, 0.5, 1.3, a + (w * (i + 0.5)) / 3, 21.2, z - deep * 0.45).box(tube, 6.4, 0.22, 0.8, a + (w * (i + 0.5)) / 3, 20.9, z - deep * 0.45);
  };
  room(24.6, 53.8, -38.8, 19, 'cream', 'white');
  room(-56.6, -32, -36.8, 16, 'tile', 'warm');
  k.box('face', 0.5, 22, 28, 24.15, 11, -53);
  // Shop: glass front with thin frames, a counter by the door. Noodle bar: kitchen counter, hood, bottle shelf, paper menus.
  for (const x of [31.6, 39.2, 46.8]) k.box('dark', 0.4, 18.6, 0.5, x, 12.2, -38.5);
  k.box('dark', 29, 0.4, 0.5, 39.2, 16.4, -38.5).box('wood', 8.4, 8.4, 3.4, 48.6, 4.2, -45).box('steel', 9, 0.4, 4, 48.6, 8.6, -45);
  k.box('steel', 23, 0.5, 5.4, -44.4, 8.2, -50).box('plate', 23, 8, 5, -44.4, 4, -50.2).box('steel', 12, 3, 5, -49, 18, -50).box('wood', 23, 0.4, 2, -44.4, 14.6, -51.6).box('wood', 23, 0.4, 2, -44.4, 12, -51.6);
  for (let i = 0; i < 9; i++) k.box('cream', 1.5, 3.8, 0.06, -42.6 + i * 1.15 * (i % 2 ? 1 : 1.02), 18.6 - (i % 3) * 0.2, -52.5);
  {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(28.4, 18.4), hazy(new THREE.MeshStandardMaterial({ color: 0x0a0f12, transparent: true, opacity: 0.16, roughness: 0.06, metalness: 0.9, envMapIntensity: 2.2, depthWrite: false })));
    glass.position.set(39.2, 12.2, -38.4);
    root.add(glass);
  }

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
  // Stenciled paint on the front plates: deck number, load limit, arrows. Worn by weather.
  const stencil = (text: string, w: number, h: number, x: number, y: number, color: string) => {
    const c = document.createElement('canvas');
    c.width = w * 40;
    c.height = h * 40;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${c.height * 0.86}px "Helvetica Neue", "Hiragino Sans", sans-serif`;
    g.fillText(text, c.width / 2, c.height * 0.54, c.width * 0.96);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 1500; i++) {
      g.globalAlpha = rnd() * 0.7;
      g.beginPath();
      g.ellipse(rnd() * c.width, rnd() * c.height, 0.4 + rnd() * rnd() * 3, 0.4 + rnd() * rnd() * 14, rnd() * 0.5 - 0.25, 0, 7);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), hazy(new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
    m.position.set(x, y, FRONT - 0.42);
    below.add(m);
  };
  const py = top - 2 - h * 0.18;
  stencil('47', 9, 6.4, x1 + 21, py, '#c9c2ae');
  stencil('第四十七層', 11.4, 2.3, x1 + 34.6, py + 1.6, '#c9c2ae');
  stencil('MARKET DECK', 11.4, 1.5, x1 + 34.6, py - 1.2, '#c9c2ae');
  stencil('MAX 40 t', 11, 2.6, x2 - 21, py + 0.6, '#d29a2a');
  stencil('▲ ▲ ▲', 9, 2, x2 - 34.6, py, '#d29a2a');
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
    place('util_b', -13, 0, -57, 0.05); place('util_a', 2.4, 0, -57.6, -0.04);
    place('bag', -29.5, 0, -31.4, 0.7); place('bag', -25.6, 0, -30.6, 2.6, 0.9); place('bag', -27.4, 3.0, -31.8, 4, 0.8);
    place('can', -21.8, 0, -31, 0.4); place('can', 20, 0, -56, 1.9);
    place('crate', 27.2, 0, -31.6, 0.1); place('crate', 27.3, 2.1, -31.5, -0.12); place('crate', 27.1, 4.2, -31.7, 0.22); place('crate', 31.8, 0, -31.2, 0.5);
    place('carton', 31.6, 2.1, -31.3, 0.7); place('carton', 48.2, 0, -32, 0.3); place('carton', 51.6, 0, -32.4, 1.2, 1.2);
    place('barrel', 12.5, 0, -58, 1); place('barrel', 6.4, 0, -59, 2.2);
    place('extinguisher', -57.6, 5.4, -33.8, 0, 0.9);
    // Shop shelves, filled board by board with scanned goods.
    const goods: [string, number, number][] = [['g_milk', 1, 0.95], ['g_tomato', 1, 1.05], ['g_beans', 1, 0.9], ['g_tin', 1, 0.95], ['g_bottle', 1, 0.95], ['g_clean', 0.9, 1.4], ['g_spray', 1, 0.75], ['g_can', 1.1, 0.8], ['g_drain', 1, 1.6], ['g_five', 0.85, 1.75], ['g_salt', 2.6, 0.8], ['g_cond', 2.6, 1]];
    const BOARDS = SHELF.map((y) => y * M * 0.1);
    const rack = (cx: number, cz: number) => {
      place('shelf', cx, 0.2, cz, 0, 0.1);
      BOARDS.forEach((y, b) => {
        for (const row of [1.2, -0.6]) for (let x = cx - 4.1, left = 0, g = goods[0]; x < cx + 4; x += g[2] * 1.06) {
          if (left-- <= 0) { g = goods[Math.floor(rnd() * goods.length)]; left = 2 + Math.floor(rnd() * 3); }
          if (b === BOARDS.length - 1 && row < 0) break;
          if (rnd() < 0.07) continue;
          place(g[0], x + g[2] / 2, 0.2 + y, cz + row + rnd() * 0.2, (rnd() - 0.5) * 0.3, g[1]);
        }
      });
    };
    for (const x of [29.6, 39.2, 48.8]) rack(x, -55);
    place('till', 47, 8.8, -45.2, -0.25, 0.62); place('tub', 27.6, 0.2, -42, 0.2, 0.8); place('tv', 52, 16.8, -53.4, -0.5, 1);
    // Kitchen.
    place('pot', -50.6, 8.4, -49.6, 0.3, 1.15); place('pot_red', -46.4, 8.4, -49.4, 0.8, 1.2); place('oven', -36.6, 8.4, -50.4, -0.1, 0.62);
    for (let i = 0; i < 8; i++) place(['w_a', 'w_b', 'w_c', 'w_d'][Math.floor(rnd() * 4)], -54 + i * 1.05, 14.8, -51.6, rnd() * 6, 0.78);
    for (let i = 0; i < 9; i++) place('bowl', -44.6 + i * 1.25, 14.8 , -51.6, rnd() * 6, 0.95);
    for (let i = 0; i < 14; i++) place(['g_salt', 'g_can', 'g_tomato', 'bowl', 'g_beans'][Math.floor(rnd() * 5)], -54.6 + i * 1.5, 12.2, -51.5, rnd() * 6, 0.85);
    place('bowl', -52.6, 8.95, -33.8, 0, 1.2); place('bowl', -41.6, 8.95, -33.9, 1, 1.2); place('w_b', -50.2, 8.95, -34.6, 0, 0.75); place('bun', -44, 8.95, -34, 0, 1.4); place('g_can', -47, 8.95, -35, 2, 0.7);
    for (const x of [-51, -44.4, -38]) place('hang', x, 12.6, -41, 0, 0.75);
    place('boombox', 14.2, 7.9, -58, 2.9, 0.8);
    // An iron fire-stair landing on the right-hand building.
    place('escape', 46.6, 50.2, -31.2, 0, 0.94); place('escape_rail', 46.6, 55.6, -31.2, 0, 0.94);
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
        const small = /^(g_|w_|bun|apple|bowl|pot|till|tv|oven|tub|shelf|hang)/.test(name);
        im.castShadow = !small;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        (small ? fine : root).add(im);
      });
    }
    k2.build(mats, root);
  });
  const k2 = new Kit();
  // People: a cook, two diners, a shop clerk, a customer, and someone watching the traffic.
  void loadHuman().then(() => {
    const down: Stance = { armL: [4, 0, -32], armR: [4, 0, 32], foreL: [-6, 0, -6], foreR: [-6, 0, 6] };
    const person = (x: number, y: number, z: number, ry: number, st: Stance, o: 'A' | 'B', cloth: number, skin: number, hair: number, s = 1) => {
      const b = bystander({ ...down, ...st }, o, cloth, skin, hair, rnd() * 1.6 - 0.5);
      b.position.set(x, y, z);
      b.rotation.y = ry;
      b.scale.multiplyScalar(s);
      // Only those out on the deck throw a shadow or show in the floor.
      if (z < -40 && z > -57) {
        b.traverse((q) => (q.castShadow = false));
        fine.add(b);
      } else root.add(b);
    };
    const sit: Stance = { thighL: [-84, 6, 4], thighR: [-84, -6, -4], shinL: [78, 0, 0], shinR: [84, 0, 0], spine1: [10, 0, 0], chest: [8, 0, 0], armL: [-34, 0, -26], armR: [-40, 0, 26], foreL: [-42, 0, 0], foreR: [-48, 0, 0] };
    person(-53, SEAT, -31.2, Math.PI - 0.12, { ...sit, head: [16, 0, 0] }, 'B', 0x4b5560, 0xe8d0c0, 0x3a2c22, 0.98);
    person(-41.8, SEAT, -31.2, Math.PI + 0.2, { ...sit, head: [4, -34, 0] }, 'A', 0x8f8a86, 0xffffff, 0xffffff, 0.94);
    person(-46.8, 0.2, -44.6, 0.35, { armL: [-30, 0, -26], armR: [-46, 0, 26], foreL: [-40, 0, 0], foreR: [-52, 0, 0], head: [18, 0, 0], spine2: [6, 0, 0] }, 'B', 0xf2f0ea, 0xf0dccc, 0x2a201a, 0.97);
    person(50.2, 0.2, -48.6, -0.25, { armL: [-26, 0, -28], armR: [-20, 0, 28], foreL: [-46, 0, 0], foreR: [-40, 0, 0], head: [10, 12, 0] }, 'B', 0x3c6a66, 0x9a7a68, 0x30241c, 0.95);
    person(35.4, 0.2, -48.4, Math.PI - 0.4, { armR: [-60, 0, 20], foreR: [-50, 0, 0], head: [-4, 10, 0], thighL: [-5, 0, 0], shinL: [8, 0, 0] }, 'A', 0x6d7884, 0xf6e6dc, 0xffffff, 0.98);
    person(-8.6, 0, -58.6, Math.PI - 0.5, { spine1: [12, 0, 0], armL: [-42, 0, -20], armR: [-42, 0, 20], foreL: [-40, 0, 0], foreR: [-40, 0, 0], head: [2, 20, 0], thighR: [-10, 0, 0], shinR: [14, 0, 0] }, 'B', 0x57524c, 0xdcc4b4, 0x5a4634, 0.96);
  });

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
  bulb(0xffb066, 420, -44.4, 18, -39, 80);
  bulb(0xeaf6ff, 420, 39.2, 18.6, -47, 62);
  bulb(0xff3650, 380, -27, 46, -24, 80);
  bulb(0x3fdcff, 520, 40, 25, -24, 90);
  bulb(0xff66ae, 420, 46, 70, -24, 80);

  return {
    root, below, fine, floor,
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
