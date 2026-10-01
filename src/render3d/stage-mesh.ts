// 3D stage pieces in the style of Monument Valley: pale stone slabs on stepped tiers, a facade of
// arches, and a pointed finial underneath, all in soft flat colors. The top of each piece sits
// exactly on the surface fighters stand on, and the tiers cover the solid's collision box.
import * as THREE from 'three';
import type { Match } from '../sim/match.ts';
import type { StageDef, StageTheme } from '../sim/stage.ts';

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
};

export interface StageMeshes {
  root: THREE.Group;
  update(m: Match): void;
}

function flat(color: number, glow = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, flatShading: true, emissive: glow ? color : 0, emissiveIntensity: glow });
}

function box(w: number, h: number, d: number, m: THREE.Material): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.castShadow = true;
  b.receiveShadow = true;
  return b;
}

/** A flat wall with a row of round-topped arches cut through it. */
function arcade(w: number, h: number, n: number, m: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, h / 2);
  s.lineTo(-w / 2, h / 2);
  s.closePath();
  const gap = w / n;
  const aw = gap * 0.5;
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + gap * (i + 0.5);
    const hole = new THREE.Path();
    const bot = -h / 2 + h * 0.15;
    const spring = h / 2 - h * 0.18 - aw / 2;
    hole.moveTo(cx - aw / 2, bot);
    hole.lineTo(cx + aw / 2, bot);
    hole.lineTo(cx + aw / 2, spring);
    hole.absarc(cx, spring, aw / 2, 0, Math.PI, false);
    hole.lineTo(cx - aw / 2, bot);
    s.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: false, curveSegments: 10 });
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildStage(def: StageDef): StageMeshes {
  const look = STAGE_LOOKS[def.theme];
  const root = new THREE.Group();
  const top = flat(look.top);
  const tiers = look.tiers.map((c) => flat(c));
  const shade = flat(look.shade);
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
    // The first tier carries a facade of arches over a dark inside.
    const t1h = h * 0.45;
    const inside = box(w - 2, t1h, DEPTH - 6, shade);
    inside.position.set(cx, s.top - 2 - t1h / 2, -1);
    root.add(inside);
    const facade = arcade(w, t1h, Math.max(3, Math.round(w / 26)), tiers[0]);
    facade.position.set(cx, s.top - 2 - t1h / 2, DEPTH / 2 - 1.2);
    root.add(facade);
    for (const side of [-1, 1]) {
      const wall = box(1.2, t1h, DEPTH, tiers[0]);
      wall.position.set(cx + side * (w / 2 - 0.6), s.top - 2 - t1h / 2, 0);
      root.add(wall);
    }
    const back = box(w, t1h, 1.2, tiers[0]);
    back.position.set(cx, s.top - 2 - t1h / 2, -DEPTH / 2 + 0.6);
    root.add(back);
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
