// Far scenery behind each stage: a sky, fog, and a few large shapes far back for depth.
import * as THREE from 'three';
import { Rng } from '../sim/rng.ts';
import type { StageTheme } from '../sim/stage.ts';
import { THEMES } from '../render/stage-draw.ts';

export interface Backdrop {
  root: THREE.Group;
  update(t: number): void;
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

/** A row of jagged peaks, as a flat shape facing the camera. */
function ridge(r: Rng, n: number, span: number, base: number, amp: number, color: string, z: number): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(-span, base - 400);
  for (let i = 0; i <= n; i++) s.lineTo(-span + (i / n) * span * 2, base + r.range(0.2, 1) * amp);
  s.lineTo(span, base - 400);
  s.closePath();
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color, fog: true }));
  m.position.z = z;
  return m;
}

export function buildBackdrop(theme: StageTheme, scene: THREE.Scene): Backdrop {
  const art = THEMES[theme];
  const r = new Rng(theme.length * 131 + 7);
  const root = new THREE.Group();
  scene.background = skyTexture(art.sky);
  const fogColor = new THREE.Color(art.sky[Math.floor(art.sky.length * 0.6)][1]);
  scene.fog = new THREE.Fog(fogColor, 400, 2600);
  const spin: THREE.Object3D[] = [];

  // Stars for the night skies.
  if (theme === 'void' || theme === 'city' || theme === 'dusk') {
    const n = theme === 'void' ? 1400 : 500;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = r.range(-2600, 2600);
      pos[i * 3 + 1] = r.range(theme === 'dusk' ? 500 : -400, 1800);
      pos[i * 3 + 2] = -2200 + r.range(-200, 200);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 4, sizeAttenuation: true, transparent: true, opacity: 0.8, fog: false })));
  }

  if (theme === 'void') {
    // A huge planet below and behind the stage, lit from one side.
    const planet = new THREE.Mesh(new THREE.SphereGeometry(900, 64, 48), new THREE.MeshStandardMaterial({ color: 0x2a2f6a, roughness: 0.8, emissive: 0x0a0c24 }));
    planet.position.set(300, -1150, -1900);
    root.add(planet);
    spin.push(planet);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1300, 6, 8, 160), new THREE.MeshBasicMaterial({ color: 0x6ef3ff, transparent: true, opacity: 0.35, fog: false }));
    halo.position.copy(planet.position);
    halo.rotation.x = 1.25;
    root.add(halo);
  } else if (theme === 'dusk') {
    // A low sun and layered mountains fading into the haze.
    const sun = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }));
    sun.position.set(-300, 40, -2300);
    root.add(sun);
    root.add(ridge(r, 30, 2600, -260, 380, art.far, -1700));
    root.add(ridge(r, 24, 2000, -230, 260, art.near, -1100));
  } else if (theme === 'city') {
    // Towers with lit windows.
    const box = new THREE.BoxGeometry(1, 1, 1);
    const dark = new THREE.MeshStandardMaterial({ color: 0x141a3a, roughness: 0.6, metalness: 0.4 });
    const lit = new THREE.MeshStandardMaterial({ color: 0x141a3a, emissive: 0xffd27a, emissiveIntensity: 0.55 });
    for (let row = 0; row < 2; row++) {
      const z = row ? -1500 : -800;
      for (let x = -1800; x < 1800; x += r.range(50, 110)) {
        const w = r.range(40, 90);
        const h = r.range(200, 700) * (row ? 1.4 : 1);
        const b = new THREE.Mesh(box, dark);
        b.scale.set(w, h, w);
        b.position.set(x, -300 + h / 2, z + r.range(-80, 80));
        root.add(b);
        // A few lit window bands.
        for (let k = 0; k < 4; k++) {
          if (!r.chance(0.6)) continue;
          const band = new THREE.Mesh(box, lit);
          band.scale.set(w * 1.01, r.range(4, 10), w * 1.01);
          band.position.set(b.position.x, -300 + r.range(0.2, 0.95) * h, b.position.z);
          root.add(band);
        }
      }
    }
  } else if (theme === 'forge') {
    // Rock pillars over a sea of lava.
    const lava = new THREE.Mesh(new THREE.PlaneGeometry(6000, 3000), new THREE.MeshStandardMaterial({ color: 0x2a0800, emissive: 0xff4a10, emissiveIntensity: 0.9 }));
    lava.rotation.x = -Math.PI / 2;
    lava.position.set(0, -260, -1200);
    root.add(lava);
    const rock = new THREE.MeshStandardMaterial({ color: 0x1c0d0a, roughness: 1 });
    for (let i = 0; i < 26; i++) {
      const h = r.range(200, 900);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(r.range(15, 50), r.range(60, 140), h, 6), rock);
      p.position.set(r.range(-1800, 1800), -260 + h / 2, r.range(-2200, -500));
      p.rotation.y = r.range(0, 3);
      root.add(p);
    }
    const glow = new THREE.PointLight(0xff5a1a, 3, 900, 1.2);
    glow.position.set(0, -150, -100);
    root.add(glow);
  }

  return {
    root,
    update(t: number): void {
      for (const s of spin) s.rotation.y = t * 0.0004;
    },
  };
}
