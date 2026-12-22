// Far scenery behind each stage, in the style of Monument Valley: a soft pastel sky, haze, and
// quiet geometric monuments floating in the distance (towers with domes, arches, stairs, islands).
// Everything far away fades into the haze, so the stage and fighters stay the brightest things.
import * as THREE from 'three';
import { Rng } from '../sim/rng.ts';
import type { StageTheme } from '../sim/stage.ts';
import { isReal, moodOf, softDot, solidMat } from './flat.ts';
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
function flat(color: THREE.ColorRepresentation): THREE.Material {
  return solidMat(color);
}

// ---------------------------------------------------------------- lifelike air and light

/** What floats in the air of each stage in the Lifelike look. */
interface Air {
  /** Cloud color and how many. */
  cloud: string;
  clouds: number;
  cloudAlpha: number;
  /** Slanted beams of light from the sun. */
  shafts: number;
  shaftColor: string;
  /** Small drifting specks: dust, pollen, embers. `rise` is how fast they climb. */
  motes: number;
  moteColor: string;
  moteSize: number;
  rise: number;
  /** Glow around the sun disc. */
  sunGlow: number;
}

const AIRS: Record<StageTheme, Air> = {
  dusk: { cloud: '#ffe3d6', clouds: 14, cloudAlpha: 0.75, shafts: 5, shaftColor: '#fff0d8', motes: 90, moteColor: '#fff2d0', moteSize: 1.7, rise: 0.012, sunGlow: 0.9 },
  void: { cloud: '#8a72c8', clouds: 10, cloudAlpha: 0.34, shafts: 3, shaftColor: '#cfc4ff', motes: 110, moteColor: '#d8d0ff', moteSize: 1.5, rise: 0.006, sunGlow: 0.8 },
  city: { cloud: '#ffffff', clouds: 16, cloudAlpha: 0.8, shafts: 3, shaftColor: '#ffffff', motes: 60, moteColor: '#ffffff', moteSize: 1.4, rise: 0.008, sunGlow: 0 },
  forge: { cloud: '#ffcfa8', clouds: 12, cloudAlpha: 0.6, shafts: 4, shaftColor: '#ffe0b0', motes: 140, moteColor: '#ffb060', moteSize: 1.9, rise: 0.05, sunGlow: 1.0 },
  grid: { cloud: '#ffffff', clouds: 0, cloudAlpha: 0, shafts: 0, shaftColor: '#ffffff', motes: 40, moteColor: '#8fe3c0', moteSize: 1.2, rise: 0.004, sunGlow: 0 },
};

let cloudTex: THREE.CanvasTexture | null = null;

/** One puffy cloud: many soft white blobs, flat along the bottom. */
function cloudTexture(): THREE.CanvasTexture {
  if (cloudTex) return cloudTex;
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const r = new Rng(4242);
  for (let i = 0; i < 46; i++) {
    const x = W * 0.5 + (r.next() - 0.5) * W * 0.62;
    const k = 1 - Math.abs(x - W * 0.5) / (W * 0.36);
    const rad = 26 + r.next() * 44 * Math.max(0.35, k);
    const y = H * 0.62 - r.next() * 70 * Math.max(0.2, k);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,0.5)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.2)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Fade the underside so the cloud sits on a soft flat base.
  g.globalCompositeOperation = 'destination-out';
  const fade = g.createLinearGradient(0, H * 0.6, 0, H * 0.86);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fade;
  g.fillRect(0, H * 0.6, W, H * 0.4);
  cloudTex = new THREE.CanvasTexture(c);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  return cloudTex;
}

let shaftTex: THREE.CanvasTexture | null = null;

/** A beam: bright along its middle, fading to the sides and toward its far end. */
function shaftTexture(): THREE.CanvasTexture {
  if (shaftTex) return shaftTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const across = g.createLinearGradient(0, 0, 64, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)');
  across.addColorStop(0.5, 'rgba(255,255,255,1)');
  across.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = across;
  g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = 'destination-in';
  const along = g.createLinearGradient(0, 0, 0, 256);
  along.addColorStop(0, 'rgba(0,0,0,0.9)');
  along.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = along;
  g.fillRect(0, 0, 64, 256);
  shaftTex = new THREE.CanvasTexture(c);
  shaftTex.colorSpace = THREE.SRGBColorSpace;
  return shaftTex;
}

let moteTex: THREE.CanvasTexture | null = null;

/** Clouds, light beams and drifting specks for one stage. Returns what moves each frame. */
function buildAir(theme: StageTheme, root: THREE.Group, r: Rng, sunAt: THREE.Vector3 | null): (t: number) => void {
  const air = AIRS[theme];
  const moves: ((t: number) => void)[] = [];

  // Clouds in three bands of distance. Near ones are bigger and drift faster.
  for (let i = 0; i < air.clouds; i++) {
    const band = i % 3;
    const z = [-2100, -1300, -620][band];
    const w = r.range(380, 760) * [1.9, 1.3, 0.85][band];
    const mat = new THREE.MeshBasicMaterial({ map: cloudTexture(), color: air.cloud, transparent: true, opacity: air.cloudAlpha * [0.75, 0.9, 0.55][band], depthWrite: false, fog: false, toneMapped: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.5), mat);
    const span = [3600, 2600, 1700][band];
    const x0 = r.range(-span, span);
    const y = r.range(-260, 520) * (band === 2 ? 0.7 : 1);
    const speed = [0.05, 0.09, 0.16][band] * r.range(0.7, 1.3);
    m.position.set(x0, y, z);
    m.renderOrder = -5 + band;
    root.add(m);
    moves.push((t) => {
      m.position.x = ((((x0 + t * speed + span) % (span * 2)) + span * 2) % (span * 2)) - span;
    });
  }

  // Beams of light fanning down from the sun.
  if (air.shafts && sunAt) {
    for (let i = 0; i < air.shafts; i++) {
      const len = r.range(1500, 2300);
      const mat = new THREE.MeshBasicMaterial({ map: shaftTexture(), color: air.shaftColor, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
      const g = new THREE.PlaneGeometry(r.range(160, 340), len);
      g.translate(0, -len / 2, 0);
      const m = new THREE.Mesh(g, mat);
      m.position.set(sunAt.x, sunAt.y, sunAt.z + 40 + i * 6);
      const a = 0.25 + (i / Math.max(1, air.shafts - 1)) * 0.95 + r.range(-0.06, 0.06);
      m.rotation.z = a;
      m.renderOrder = -6;
      root.add(m);
      const ph = r.range(0, 6.28);
      const base = r.range(0.07, 0.13);
      moves.push((t) => {
        mat.opacity = base * (0.7 + 0.3 * Math.sin(t * 0.006 + ph));
        m.rotation.z = a + Math.sin(t * 0.0025 + ph) * 0.025;
      });
    }
  } else if (air.shafts) {
    // No sun in the sky: soft beams fall straight down from above.
    for (let i = 0; i < air.shafts; i++) {
      const len = 1600;
      const mat = new THREE.MeshBasicMaterial({ map: shaftTexture(), color: air.shaftColor, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
      const g = new THREE.PlaneGeometry(r.range(200, 420), len);
      g.translate(0, -len / 2, 0);
      const m = new THREE.Mesh(g, mat);
      m.position.set(r.range(-900, 900), 900, -900 - i * 20);
      m.rotation.z = -0.32 + r.range(-0.05, 0.05);
      m.renderOrder = -6;
      root.add(m);
      const ph = r.range(0, 6.28);
      moves.push((t) => (mat.opacity = 0.09 * (0.7 + 0.3 * Math.sin(t * 0.006 + ph))));
    }
  }

  // Specks in the air around the stage, mostly behind the fighters.
  if (air.motes) {
    const n = air.motes;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      seed[i * 4] = r.range(-330, 330);
      seed[i * 4 + 1] = r.range(-120, 260);
      seed[i * 4 + 2] = r.range(0.4, 1.6);
      seed[i * 4 + 3] = r.range(0, 6.28);
      pos[i * 3 + 2] = r.chance(0.18) ? r.range(24, 60) : r.range(-260, -30);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (!moteTex) moteTex = softDot(32, 0.1);
    const mat = new THREE.PointsMaterial({ map: moteTex, color: air.moteColor, size: air.moteSize, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    root.add(pts);
    const H = 380;
    moves.push((t) => {
      for (let i = 0; i < n; i++) {
        const k = seed[i * 4 + 2];
        const ph = seed[i * 4 + 3];
        const y = seed[i * 4 + 1] + 120 + t * air.rise * 60 * k * 0.3;
        pos[i * 3] = seed[i * 4] + Math.sin(t * 0.008 * k + ph) * 14 + t * 0.01 * k;
        pos[i * 3 + 1] = (((y % H) + H) % H) - 120;
      }
      g.attributes.position.needsUpdate = true;
    });
  }
  return (t) => {
    for (const f of moves) f(t);
  };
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

  const real = isReal();
  if (theme === 'grid') {
    root.add(gridWall());
    const airMove = real ? buildAir(theme, root, r, null) : null;
    return { root, update(t: number): void { airMove?.(t); } };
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
    if (real && AIRS[theme].sunGlow) {
      // A wide soft glow around the disc, so the sun looks bright instead of painted on.
      for (const [size, a] of [[900, 0.4], [2200, 0.15]] as const) {
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: softDot(128, 0.05), color: moodOf(theme).sun, transparent: true, opacity: a * AIRS[theme].sunGlow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
        glow.position.set(-420, 180, -2290);
        glow.renderOrder = -8;
        root.add(glow);
      }
    }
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
  // Lifelike: clouds, beams and specks. Their depths are final, so they join after the spread.
  const airMove = real ? buildAir(theme, root, r, sky.sun ? new THREE.Vector3(-420, 180, -2300 * SPREAD) : null) : null;
  return {
    root,
    update(t: number): void {
      // Monuments bob very slowly, as if floating.
      for (const d of drift) d.o.position.y = d.y + Math.sin(t * 0.008 + d.k) * 6;
      airMove?.(t);
    },
  };
}
