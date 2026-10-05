// 3D stage pieces as simple flat shapes: a pale slab on top, plain stepped tiers below, and a
// pointed finial underneath, each in one flat color. The top of each piece sits exactly on the
// surface fighters stand on, and the tiers cover the solid's collision box.
import * as THREE from 'three';
import type { Match } from '../sim/match.ts';
import type { StageDef, StageTheme } from '../sim/stage.ts';
import { flatMat } from './flat.ts';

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

function flat(color: number, glow = 0): THREE.MeshToonMaterial {
  return flatMat(color, glow);
}

function box(w: number, h: number, d: number, m: THREE.Material): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.castShadow = true;
  b.receiveShadow = true;
  return b;
}

export function buildStage(def: StageDef): StageMeshes {
  const look = STAGE_LOOKS[def.theme];
  const root = new THREE.Group();
  const top = flat(look.top);
  const tiers = look.tiers.map((c) => flat(c));
  const trim = flat(look.trim, look.glow);

  for (const s of def.solids) {
    const w = s.x2 - s.x1;
    const cx = (s.x1 + s.x2) / 2;
    const h = s.top - s.bottom;
    // The walking slab, with a thin trim line along its front edge.
    const slab = box(w, 2, DEPTH, top);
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

  const plats = def.platforms.map(() => {
    const g = new THREE.Group();
    const slab = box(1, 1.4, PLAT_DEPTH, top);
    slab.position.y = -0.7;
    const under = box(1, 1.4, PLAT_DEPTH - 4, tiers[0]);
    under.position.y = -2.1;
    const lip = box(1, 0.4, 0.5, trim);
    lip.position.set(0, -0.2, PLAT_DEPTH / 2 + 0.25);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5, 4), tiers[1]);
    fin.rotation.set(Math.PI, Math.PI / 4, 0);
    fin.position.y = -5.3;
    fin.castShadow = true;
    g.add(slab, under, lip, fin);
    root.add(g);
    return { g, slab, under, lip };
  });

  return {
    root,
    update(m: Match): void {
      m.stage.plats.forEach((p, i) => {
        const v = plats[i];
        if (!v) return;
        const w = p.x2 - p.x1;
        v.g.position.set((p.x1 + p.x2) / 2, p.y, 0);
        v.slab.scale.x = w + 0.4;
        v.under.scale.x = w * 0.8;
        v.lip.scale.x = w + 0.4;
      });
    },
  };
}
