// 3D stage pieces built from the stage's collision shapes. The top of each mesh sits exactly on the
// surface fighters stand on, and the main body covers the solid's collision box.
import * as THREE from 'three';
import type { Match } from '../sim/match.ts';
import type { StageDef, StageTheme } from '../sim/stage.ts';

/** How deep the stage runs into the screen. */
const DEPTH = 44;
const PLAT_DEPTH = 20;

interface StageLook {
  body: number;
  top: number;
  edge: number;
  roughness: number;
  metalness: number;
}

const LOOKS: Record<StageTheme, StageLook> = {
  dusk: { body: 0x6b5a52, top: 0x9c8a6c, edge: 0xffc68a, roughness: 0.9, metalness: 0.05 },
  void: { body: 0x1e2236, top: 0x2b3150, edge: 0x6ef3ff, roughness: 0.35, metalness: 0.7 },
  city: { body: 0x4a4f63, top: 0x8a90a8, edge: 0xffd27a, roughness: 0.55, metalness: 0.5 },
  forge: { body: 0x3a2c28, top: 0x5a4640, edge: 0xff7a2a, roughness: 0.8, metalness: 0.3 },
};

export interface StageMeshes {
  root: THREE.Group;
  update(m: Match): void;
}

export function buildStage(def: StageDef): StageMeshes {
  const look = LOOKS[def.theme];
  const root = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: look.body, roughness: look.roughness, metalness: look.metalness });
  const top = new THREE.MeshStandardMaterial({ color: look.top, roughness: look.roughness * 0.8, metalness: look.metalness });
  const edge = new THREE.MeshStandardMaterial({ color: look.edge, emissive: look.edge, emissiveIntensity: 1.6, roughness: 0.4 });

  for (const s of def.solids) {
    const w = s.x2 - s.x1;
    const h = s.top - s.bottom;
    // Side profile: straight sides under the lip, then the underside tapers to a point.
    const shape = new THREE.Shape();
    shape.moveTo(s.x1, s.top);
    shape.lineTo(s.x2, s.top);
    shape.lineTo(s.x2, s.top - h * 0.3);
    shape.quadraticCurveTo(s.x2 - w * 0.01, s.bottom + h * 0.1, s.x2 - w * 0.12, s.bottom);
    shape.lineTo(s.x2 - w * 0.3, s.bottom - h * 0.35);
    shape.lineTo(s.x1 + w * 0.3, s.bottom - h * 0.35);
    shape.lineTo(s.x1 + w * 0.12, s.bottom);
    shape.quadraticCurveTo(s.x1 + w * 0.01, s.bottom + h * 0.1, s.x1, s.top - h * 0.3);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 0.8, bevelSegments: 3, curveSegments: 24 });
    geo.translate(0, -1.6, -DEPTH / 2);
    const mesh = new THREE.Mesh(geo, body);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    root.add(mesh);
    // A flat top slab, so the floor reads as a clean surface.
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 1.6, DEPTH + 2.4), top);
    slab.position.set((s.x1 + s.x2) / 2, s.top - 0.8, 0);
    slab.receiveShadow = true;
    root.add(slab);
    // A thin glowing strip along the front edge.
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 1.8, 0.35, 0.35), edge);
    strip.position.set((s.x1 + s.x2) / 2, s.top - 0.2, DEPTH / 2 + 1.25);
    root.add(strip);
  }

  const plats = def.platforms.map(() => {
    const g = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1, 1.6, PLAT_DEPTH), top);
    slab.position.y = -0.8;
    slab.castShadow = true;
    slab.receiveShadow = true;
    const under = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, PLAT_DEPTH - 3), body);
    under.position.y = -2.0;
    under.scale.x = 0.9;
    under.castShadow = true;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1, 0.28, 0.3), edge);
    strip.position.set(0, -0.2, PLAT_DEPTH / 2 + 0.1);
    g.add(slab, under, strip);
    root.add(g);
    return { g, slab, under, strip };
  });

  return {
    root,
    update(m: Match): void {
      m.stage.plats.forEach((p, i) => {
        const v = plats[i];
        if (!v) return;
        const w = p.x2 - p.x1;
        v.g.position.set((p.x1 + p.x2) / 2, p.y, 0);
        v.slab.scale.x = w + 0.6;
        v.under.scale.x = w * 0.9;
        v.strip.scale.x = w + 0.6;
      });
    },
  };
}
