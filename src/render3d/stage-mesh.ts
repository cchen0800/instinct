// 3D stage pieces: simple shapes in the flat look, and cut stone with grain, seams and worn
// edges in the Lifelike look. In both: a pale slab on top, plain stepped tiers below, and a
// pointed finial underneath, each in one flat color. The top of each piece sits exactly on the
// surface fighters stand on, and the tiers cover the solid's collision box.
import * as THREE from 'three';
import type { Match } from '../sim/match.ts';
import type { StageDef, StageTheme } from '../sim/stage.ts';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { type BodyMat, flatMat, isReal } from './flat.ts';

/** How deep the stage runs into the screen. */
const DEPTH = 40;
const PLAT_DEPTH = 18;

export interface StageLook {
  /** The walking surface. */
  top: number;
  /** Tiers below, from the top down. */
  tiers: number[];
  /** Dark inside of the arches. */
  shade: number;
  /** Thin trim along edges, and its glow (0 = none). */
  trim: number;
  glow: number;
}

export const STAGE_LOOKS: Record<StageTheme, StageLook> = {
  dusk: { top: 0xf6e7d2, tiers: [0xe8b9a0, 0xd99a8c, 0xc27f86, 0xa86a82], shade: 0x6b4a6e, trim: 0xfff4e0, glow: 0 },
  void: { top: 0xe9e4f5, tiers: [0xc9bfe6, 0xa99bd6, 0x8a7cc4, 0x6d60a8], shade: 0x2d2550, trim: 0xffd98a, glow: 1.6 },
  city: { top: 0xf1f0e4, tiers: [0xa8d8cf, 0x86c4bd, 0x6aaeb0, 0x55969f], shade: 0x2f5a66, trim: 0xffffff, glow: 0 },
  forge: { top: 0xf3d9b8, tiers: [0xe0a070, 0xcc8358, 0xb06a48, 0x8f533c], shade: 0x4a2a24, trim: 0xffc070, glow: 1.2 },
  grid: { top: 0xe6ecf2, tiers: [0x9fb0c4, 0x8496ad, 0x6b7d95, 0x55667e], shade: 0x2a3648, trim: 0x8fe3c0, glow: 1.2 },
};

export interface StageMeshes {
  root: THREE.Group;
  update(m: Match): void;
}

/** One texture tile covers this many world units, so stone grain is the same size on every piece. */
const TILE = 48;

interface StoneTex {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

const stoneCache = new Map<string, StoneTex>();

/**
 * Stone drawn in code: fine grain, soft blotches, a few hairline cracks, and, for `blocks`, the
 * seams of stacked masonry. The picture is near white, so the material's own color tints it.
 * A second picture holds the height of the same marks, so seams and cracks catch the light.
 */
function stone(kind: 'slab' | 'blocks'): StoneTex {
  const hit = stoneCache.get(kind);
  if (hit) return hit;
  const N = 512;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    return [c, c.getContext('2d') as CanvasRenderingContext2D] as const;
  };
  const [cc, g] = mk();
  const [bc, b] = mk();
  g.fillStyle = '#f4f2ee';
  g.fillRect(0, 0, N, N);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, N, N);
  let s = kind === 'slab' ? 71 : 913;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) >>> 8) / 16777216;
  // Soft blotches: weather stains, lighter and darker.
  for (let i = 0; i < 60; i++) {
    const x = rnd() * N;
    const y = rnd() * N;
    const r = 30 + rnd() * 90;
    const dark = rnd() < 0.6;
    for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, dark ? 'rgba(120,112,104,0.10)' : 'rgba(255,255,255,0.14)');
      gr.addColorStop(1, 'rgba(128,128,128,0)');
      g.fillStyle = gr;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  // Grain: one random speck per pixel, in both pictures.
  const gi = g.getImageData(0, 0, N, N);
  const bi = b.getImageData(0, 0, N, N);
  for (let i = 0; i < N * N; i++) {
    const n = (rnd() - 0.5) * 22;
    gi.data[i * 4] += n;
    gi.data[i * 4 + 1] += n;
    gi.data[i * 4 + 2] += n * 0.9;
    const h = 128 + (rnd() - 0.5) * 60;
    bi.data[i * 4] = bi.data[i * 4 + 1] = bi.data[i * 4 + 2] = h;
  }
  g.putImageData(gi, 0, 0);
  b.putImageData(bi, 0, 0);
  const line = (x1: number, y1: number, x2: number, y2: number, w: number, a: number) => {
    for (const [ctx, col] of [[g, `rgba(70,62,66,${a})`], [b, `rgba(0,0,0,${Math.min(1, a * 1.8)})`]] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    // A thin light edge under each seam, where the block's lip catches the sun.
    g.strokeStyle = `rgba(255,255,255,${a * 0.5})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x1 + 1, y1 + w * 0.5 + 1);
    g.lineTo(x2 + 1, y2 + w * 0.5 + 1);
    g.stroke();
  };
  if (kind === 'blocks') {
    // Courses of stone, each row shifted by half a block.
    const rows = 4;
    const rh = N / rows;
    for (let r = 0; r < rows; r++) {
      line(0, r * rh, N, r * rh, 2.5, 0.22);
      const cols = 2;
      for (let c = 0; c < cols; c++) {
        const x = ((c + (r % 2) * 0.5 + 0.13 * r) * N) / cols;
        line(x % N, r * rh, x % N, (r + 1) * rh, 2, 0.17);
      }
    }
  } else {
    // Large pavers.
    line(0, 2, N, 2, 3, 0.26);
    line(N * 0.5, 0, N * 0.5, N, 2.5, 0.22);
    line(0, N * 0.5, N, N * 0.5, 2.5, 0.22);
  }
  // Hairline cracks: short wandering lines.
  for (let i = 0; i < 7; i++) {
    let x = rnd() * N;
    let y = rnd() * N;
    let a = rnd() * 6.28;
    for (let k = 0; k < 10; k++) {
      const nx = x + Math.cos(a) * 12;
      const ny = y + Math.sin(a) * 12;
      line(x, y, nx, ny, 1, 0.09);
      x = nx;
      y = ny;
      a += (rnd() - 0.5) * 1.3;
    }
  }
  // Pits and chips.
  for (let i = 0; i < 110; i++) {
    const x = rnd() * N;
    const y = rnd() * N;
    const r = 0.6 + rnd() * 1.8;
    g.fillStyle = `rgba(80,72,76,${0.06 + rnd() * 0.12})`;
    b.fillStyle = 'rgba(0,0,0,0.7)';
    g.beginPath();
    g.arc(x, y, r, 0, 6.3);
    g.fill();
    b.beginPath();
    b.arc(x, y, r, 0, 6.3);
    b.fill();
  }
  const wrap = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const out = { map: wrap(cc, true), bump: wrap(bc, false) };
  stoneCache.set(kind, out);
  return out;
}

/** Stone in one color. Flat look: a plain flat color. */
function rock(color: number, kind: 'slab' | 'blocks', glow = 0): BodyMat {
  const m = flatMat(color, glow, 'stone');
  if (m instanceof THREE.MeshStandardMaterial && !glow) {
    const t = stone(kind);
    m.map = t.map;
    m.bumpMap = t.bump;
    m.bumpScale = 1.6;
    m.roughness = kind === 'slab' ? 0.72 : 0.92;
  }
  return m;
}

/** Give a box's faces texture coordinates in world units, so the stone is never stretched. */
function worldUV(g: THREE.BufferGeometry, w: number, h: number, d: number): void {
  const uv = g.attributes.uv;
  const n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const su = ax > ay && ax > az ? d : w;
    const sv = ay > ax && ay > az ? d : h;
    uv.setXY(i, (uv.getX(i) * su) / TILE, (uv.getY(i) * sv) / TILE);
  }
}

function box(w: number, h: number, d: number, m: THREE.Material, round = 0): THREE.Mesh {
  const g = round && isReal() ? new RoundedBoxGeometry(w, h, d, 3, round) : new THREE.BoxGeometry(w, h, d);
  if (isReal()) worldUV(g, w, h, d);
  const b = new THREE.Mesh(g, m);
  b.castShadow = true;
  b.receiveShadow = true;
  return b;
}

export function buildStage(def: StageDef): StageMeshes {
  const look = STAGE_LOOKS[def.theme];
  const root = new THREE.Group();
  const top = rock(look.top, 'slab');
  const tiers = look.tiers.map((c) => rock(c, 'blocks'));
  const trim = flatMat(look.trim, look.glow, 'stone');

  for (const s of def.solids) {
    const w = s.x2 - s.x1;
    const cx = (s.x1 + s.x2) / 2;
    const h = s.top - s.bottom;
    // The walking slab, with a thin trim line along its front edge.
    const slab = box(w, 2, DEPTH, top, 0.35);
    slab.position.set(cx, s.top - 1, 0);
    root.add(slab);
    const lip = box(w + 0.6, 0.5, 0.6, trim);
    lip.position.set(cx, s.top - 0.25, DEPTH / 2 + 0.3);
    root.add(lip);
    // The first tier: one plain block the full width of the stage.
    const t1h = h * 0.45;
    const front = box(w, t1h, DEPTH, tiers[0]);
    front.position.set(cx, s.top - 2 - t1h / 2, 0);
    root.add(front);
    // Stepped tiers below, each narrower, down past the bottom of the collision box.
    let y = s.top - 2 - t1h;
    const rest = h - 2 - t1h;
    const steps = [0.95, 0.78, 0.58];
    steps.forEach((k, i) => {
      const th = (rest * (i === 0 ? 1 : 0.6)) / 1 + (i === 0 ? 0 : 3);
      const b = box(w * k, th, DEPTH * (0.95 - i * 0.12), tiers[Math.min(i + 1, tiers.length - 1)]);
      b.position.set(cx, y - th / 2, 0);
      root.add(b);
      y -= th;
    });
    // A pointed finial hanging underneath.
    const fin = new THREE.Mesh(new THREE.ConeGeometry(w * 0.16, h * 0.8, 4), tiers[tiers.length - 1]);
    fin.rotation.x = Math.PI;
    fin.rotation.y = Math.PI / 4;
    fin.position.set(cx, y - h * 0.4, 0);
    fin.castShadow = true;
    root.add(fin);
  }

  // Platforms keep their width, so each is built at its real size.
  const plats = def.platforms.map((p) => {
    const w = p.x2 - p.x1;
    const g = new THREE.Group();
    const slab = box(w + 0.4, 1.4, PLAT_DEPTH, top, 0.3);
    slab.position.y = -0.7;
    const under = box(w * 0.8, 1.4, PLAT_DEPTH - 4, tiers[0]);
    under.position.y = -2.1;
    const lip = box(w + 0.4, 0.4, 0.5, trim);
    lip.position.set(0, -0.2, PLAT_DEPTH / 2 + 0.25);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5, 4), tiers[1]);
    fin.rotation.set(Math.PI, Math.PI / 4, 0);
    fin.position.y = -5.3;
    fin.castShadow = true;
    g.add(slab, under, lip, fin);
    root.add(g);
    return g;
  });

  return {
    root,
    update(m: Match): void {
      m.stage.plats.forEach((p, i) => plats[i]?.position.set((p.x1 + p.x2) / 2, p.y, 0));
    },
  };
}
