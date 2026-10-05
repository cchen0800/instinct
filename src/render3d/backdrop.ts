// Far scenery behind each stage, in the style of Monument Valley: a soft pastel sky, haze, and
// quiet geometric monuments floating in the distance (towers with domes, arches, stairs, islands).
// Everything far away fades into the haze, so the stage and fighters stay the brightest things.
import * as THREE from 'three';
import { Rng } from '../sim/rng.ts';
import type { StageTheme } from '../sim/stage.ts';
import { solidMat } from './flat.ts';
import { STAGE_LOOKS } from './stage-mesh.ts';

/** How much farther the scenery sits than it was first laid out, to suit the narrow camera. */
const SPREAD = 1.73;

export interface Backdrop {
  root: THREE.Group;
  update(t: number): void;
}

interface Sky {
  stops: [number, string][];
  haze: string;
  stars: boolean;
  sun: string | null;
}

const SKIES: Record<StageTheme, Sky> = {
  dusk: { stops: [[0, '#f7c9b6'], [0.45, '#f3a9a4'], [0.8, '#d98fa8'], [1, '#b38bb5']], haze: '#f0b7ad', stars: false, sun: '#fff1d6' },
  void: { stops: [[0, '#1d1640'], [0.5, '#3a2a6b'], [0.85, '#6a4f99'], [1, '#9a78b8']], haze: '#5a4589', stars: true, sun: '#ffe7b0' },
  city: { stops: [[0, '#cfeee6'], [0.5, '#a9dcd8'], [0.85, '#86c3cf'], [1, '#6aa6c4']], haze: '#b4e0da', stars: false, sun: null },
  forge: { stops: [[0, '#f6c79a'], [0.45, '#ee9f74'], [0.8, '#d27560'], [1, '#a25a5a']], haze: '#eaa47e', stars: false, sun: '#ffe2b0' },
  grid: { stops: [[0, '#1b2433'], [1, '#2a3648']], haze: '#243044', stars: false, sun: null },
};

/**
 * The Training Arena's back wall: a grid of lines just behind the stage. One small square is
 * 10 units and every fifth line is brighter, so you can read how far a move reaches or launches.
 */
function gridWall(): THREE.Group {
  const g = new THREE.Group();
  const Z = -26;
  const X = 400;
  const Y0 = -200;
  const Y1 = 300;
  const fine: number[] = [];
  const bold: number[] = [];
  for (let x = -X; x <= X; x += 10) (x % 50 === 0 ? bold : fine).push(x, Y0, Z, x, Y1, Z);
  for (let y = Y0; y <= Y1; y += 10) (y % 50 === 0 ? bold : fine).push(-X, y, Z, X, y, Z);
  const lines = (pts: number[], color: number, opacity: number) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity, fog: false }));
  };
  g.add(lines(fine, 0x8fa3bd, 0.22), lines(bold, 0xb9c9dc, 0.5));
  // The floor line and the middle line stand out.
  g.add(lines([-X, 0, Z, X, 0, Z, 0, Y0, Z, 0, Y1, Z], 0x8fe3c0, 0.8));
  return g;
}

function skyTexture(stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  for (const [s, col] of stops) grad.addColorStop(s, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Far scenery has no light at all: each shape is one solid color, faded by the haze. */
function flat(color: THREE.ColorRepresentation): THREE.MeshBasicMaterial {
  return solidMat(color);
}

/** A tower: a square or round shaft, a band, and a dome or pointed roof. */
function tower(r: Rng, mats: THREE.Material[], scale: number): THREE.Group {
  const g = new THREE.Group();
  const round = r.chance(0.5);
  const w = r.range(18, 34) * scale;
  const h = r.range(80, 220) * scale;
  const shaft = new THREE.Mesh(round ? new THREE.CylinderGeometry(w / 2, w / 2, h, 12) : new THREE.BoxGeometry(w, h, w), mats[0]);
  shaft.position.y = h / 2;
  g.add(shaft);
  const band = new THREE.Mesh(round ? new THREE.CylinderGeometry(w * 0.62, w * 0.62, w * 0.25, 12) : new THREE.BoxGeometry(w * 1.25, w * 0.25, w * 1.25), mats[1]);
  band.position.y = h;
  g.add(band);
  const roof = r.chance(0.5)
    ? new THREE.Mesh(new THREE.SphereGeometry(w * 0.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats[2])
    : new THREE.Mesh(new THREE.ConeGeometry(w * 0.7, w * 1.4, round ? 12 : 4), mats[2]);
  roof.position.y = h + w * (roof.geometry.type === 'ConeGeometry' ? 0.82 : 0.12);
  if (!round) roof.rotation.y = Math.PI / 4;
  g.add(roof);
  // A floating island of tiers underneath.
  const isle = new THREE.Mesh(new THREE.ConeGeometry(w * 1.3, w * 2.2, 4), mats[1]);
  isle.rotation.set(Math.PI, Math.PI / 4, 0);
  isle.position.y = -w * 1.1;
  g.add(isle);
  return g;
}

/** A free-standing arch: two pillars and a curved top. */
function arch(r: Rng, m: THREE.Material, scale: number): THREE.Group {
  const g = new THREE.Group();
  const w = r.range(40, 80) * scale;
  const h = r.range(50, 110) * scale;
  const t = w * 0.18;
  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(t, h, t), m);
    p.position.set((side * (w - t)) / 2, h / 2, 0);
    g.add(p);
  }
  const top = new THREE.Mesh(new THREE.TorusGeometry((w - t) / 2, t / 2, 6, 16, Math.PI), m);
  top.position.y = h;
  g.add(top);
  return g;
}

/** A floating flight of stairs. */
function stairs(r: Rng, m: THREE.Material, scale: number): THREE.Group {
  const g = new THREE.Group();
  const n = Math.round(r.range(5, 10));
  const step = 9 * scale;
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(step * 1.4, step * 0.6, step * 3), m);
    s.position.set(i * step * 1.4, i * step * 0.6, 0);
    g.add(s);
  }
  return g;
}

export function buildBackdrop(theme: StageTheme, scene: THREE.Scene): Backdrop {
  const sky = SKIES[theme];
  const look = STAGE_LOOKS[theme];
  const r = new Rng(theme.length * 131 + 7);
  const root = new THREE.Group();
  scene.background = skyTexture(sky.stops);
  scene.fog = new THREE.Fog(new THREE.Color(sky.haze), 300, 2200);
  const mats = [flat(look.tiers[0]), flat(look.tiers[2]), flat(look.top), flat(look.tiers[1])];
  const drift: { o: THREE.Object3D; y: number; k: number }[] = [];

  if (theme === 'grid') {
    root.add(gridWall());
    return { root, update(): void {} };
  }

  if (sky.stars) {
    const n = 900;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = r.range(-2600, 2600);
      pos[i * 3 + 1] = r.range(0, 1800);
      pos[i * 3 + 2] = -2400;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xfff4e0, size: 3.5, transparent: true, opacity: 0.85, fog: false })));
  }
  if (sky.sun) {
    const sun = new THREE.Mesh(new THREE.CircleGeometry(150, 48), new THREE.MeshBasicMaterial({ color: sky.sun, fog: false }));
    sun.position.set(-420, 180, -2300);
    root.add(sun);
  }

  // Monuments in two rings of distance, kept away from the middle so the stage reads clearly.
  for (let i = 0; i < 14; i++) {
    const far = i % 2 === 0;
    const z = far ? r.range(-1500, -1000) : r.range(-750, -380);
    const side = i % 4 < 2 ? -1 : 1;
    const x = side * r.range(far ? 150 : 220, far ? 1300 : 800);
    const y = r.range(-160, 60);
    const scale = far ? 1.6 : 1;
    const kind = r.next();
    const o = kind < 0.55 ? tower(r, mats, scale) : kind < 0.8 ? arch(r, mats[1], scale) : stairs(r, mats[3], scale);
    o.position.set(x, y, z);
    o.rotation.y = r.range(-0.6, 0.6);
    root.add(o);
    drift.push({ o, y, k: r.range(0, 6.28) });
  }

  // The camera's view is narrow, which makes far things fill more of the screen. Move every
  // piece farther away (without making it bigger), so it keeps its size on screen.
  // Only the depth changes: the same sideways place at a greater depth keeps the same spot on screen.
  for (const c of root.children) {
    if (c instanceof THREE.Points) c.geometry.scale(1, 1, SPREAD);
    else c.position.z *= SPREAD;
  }
  return {
    root,
    update(t: number): void {
      // Monuments bob very slowly, as if floating.
      for (const d of drift) d.o.position.y = d.y + Math.sin(t * 0.008 + d.k) * 6;
    },
  };
}
