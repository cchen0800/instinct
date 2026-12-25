// Flower banks and blossom trees. Every petal and leaf is a small flat shape cut out in the shader, so
// thousands of them stay cheap. All original: no scans here except the tree's wood.
import * as THREE from 'three';
import { land } from './ground.ts';

type Rnd = () => number;
const V = THREE.Vector3;
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Height of the flower bank behind the road (0 where there is none). It rises toward the back, with gaps to see through. */
export function bankAt(x: number, z: number): number {
  if (z > -10 || z < -44) return 0;
  const edge = -13 - 2.2 * Math.sin(x * 0.09) - 1.2 * Math.sin(x * 0.23 + 1);
  const inn = smooth((edge - z) / 7);
  const along = 0.62 + 0.38 * Math.sin(x * 0.052 + 0.9) + 0.16 * Math.sin(x * 0.17 + 2);
  const lumps = 0.35 * Math.sin(x * 0.61 + z * 0.4) + 0.3 * Math.sin(z * 0.8 - x * 0.33);
  return inn * Math.max(0, 1.9 + along * 5.6 * smooth((edge - z) / 20) + lumps) * smooth((68 - Math.abs(x)) / 5);
}

const FLOWER = [0xe0559a, 0xf08fc0, 0xf6eef4, 0x7d6be0, 0x4f74e6, 0xb478e8, 0xf4c6dd];
const RED = [0xd81f26, 0xf0564a, 0xe83a5c];

/** kind: 'floret' has four round petals, 'leaf' a pointed oval, 'spray' a cluster of small blossoms. */
function cutout(kind: 'floret' | 'leaf' | 'spray', cut: boolean): THREE.MeshLambertMaterial {
  const shape = {
    floret: `float r = length(vQ), a = atan(vQ.y, vQ.x); if (r > 0.50 + 0.48 * pow(abs(cos(2.0 * a)), 0.6)) discard;
      diffuseColor.rgb *= mix(0.62, 1.12, smoothstep(0.1, 0.8, r)) * (0.92 + 0.12 * cos(8.0 * a)); if (r < 0.13) diffuseColor.rgb = vec3(0.75, 0.72, 0.35);`,
    leaf: `float w = 0.62 * (1.0 - vQ.y * vQ.y) * (1.0 - 0.25 * vQ.y); if (abs(vQ.x) > w) discard;
      float vein = 1.0 - smoothstep(0.0, 0.07, abs(vQ.x)); float rib = smoothstep(0.75, 1.0, sin((vQ.y - abs(vQ.x) * 0.9) * 17.0)); diffuseColor.rgb *= 0.88 + 0.35 * vein + 0.10 * rib;`,
    spray: `vec2 g = vQ * 4.0; vec2 id = floor(g + 0.5); vec2 h = vec2(h21(id + vS * 91.0 + 3.0), h21(id + vS * 57.0 + 9.0)); vec2 f = g - id - (h - 0.5) * 0.7; float r = length(f);
      if (length(id) > 3.0 + 1.4 * (h.x - 0.5) || r > 0.30 + 0.17 * abs(cos(2.5 * atan(f.y, f.x) + h.x * 6.0)) || h.y < 0.22) discard; diffuseColor.rgb *= 0.72 + 0.5 * h.x;`,
  }[kind];
  return land(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), (s) => {
    s.vertexShader = s.vertexShader.replace('varying vec3 vW;', 'varying vec3 vW; varying vec2 vQ; varying vec2 vS; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvQ = position.xy * 2.0;`)
      .replace('#include <project_vertex>', `
        #ifdef USE_INSTANCING
        { vec3 o = instanceMatrix[3].xyz; vS = fract(o.xz * 0.37 + o.y * 0.21); float sway = sin(uTime * 1.7 + o.x * 0.09 + o.z * 0.13) * 0.6 + sin(uTime * 3.9 + o.x * 1.3) * 0.25;
          vec3 push = vec3(sway, 0.0, sway * 0.35) * ${kind === 'spray' ? '0.30' : '0.10'}; transformed += (transpose(mat3(instanceMatrix)) * push) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz); }
        #endif
        #include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('varying vec3 vW;', 'varying vec3 vW; varying vec2 vQ; varying vec2 vS;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ ${shape} }`)
      // The sun shines through thin petals and leaves.
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * ${kind === 'leaf' ? 'vec3(0.10, 0.16, 0.03)' : 'vec3(0.16, 0.13, 0.15)'} * smoothstep(0.0, 1.0, reflectedLight.directDiffuse.g * 3.0 + 0.25);\n#include <opaque_fragment>`);
  }, kind, cut);
}

class Batch {
  private m: THREE.Matrix4[] = [];
  private c: THREE.Color[] = [];
  private q = new THREE.Quaternion();
  private z = new V(0, 0, 1);
  add(at: THREE.Vector3, dir: THREE.Vector3, size: number, color: THREE.Color, spin: number): void {
    this.q.setFromUnitVectors(this.z, dir).multiply(new THREE.Quaternion().setFromAxisAngle(this.z, spin));
    this.m.push(new THREE.Matrix4().compose(at, this.q, new V(size, size, size)));
    this.c.push(color);
  }
  /** The same in strips from left to right, so only the ones in view are drawn. */
  strips(mat: THREE.Material, cast: boolean, wide: number): THREE.InstancedMesh[] {
    const parts = new Map<number, Batch>();
    this.m.forEach((x, i) => {
      const k = Math.floor(x.elements[12] / wide);
      const b = parts.get(k) ?? new Batch();
      parts.set(k, b);
      b.m.push(x);
      b.c.push(this.c[i]);
    });
    return [...parts.values()].map((b) => {
      const im = b.mesh(mat, cast);
      im.computeBoundingSphere();
      if (im.boundingSphere) im.boundingSphere.radius += 3;
      im.frustumCulled = true;
      return im;
    });
  }
  mesh(mat: THREE.Material, cast: boolean): THREE.InstancedMesh {
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, this.m.length);
    this.m.forEach((x, i) => { im.setMatrixAt(i, x); im.setColorAt(i, this.c[i]); });
    im.castShadow = cast;
    im.receiveShadow = true;
    im.frustumCulled = false;
    return im;
  }
}

/** The banks: a dark mound, leaves over it, and round flower heads standing out of the leaves in drifts of one color. */
export function flowerBanks(rnd: Rnd, dense: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const g = new THREE.PlaneGeometry(140, 34, 140, 34).rotateX(-Math.PI / 2).translate(0, 0, -27);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, bankAt(p.getX(i), p.getZ(i)) * 0.9 - 0.45);
  g.computeVertexNormals();
  const mound = new THREE.Mesh(g, land(new THREE.MeshLambertMaterial({ color: 0x0c1a08 }), undefined, 'mound', false));
  mound.receiveShadow = true;
  out.push(mound);
  const up = new V(0, 1, 0);
  for (const front of [false, true]) {
    const heads = new Batch(), leaves = new Batch();
    const spot = (): [number, number, number] | null => {
      if (front) {
        // In front of the road: low clumps, leaving the middle open.
        const x = (rnd() * 2 - 1) * 66, z = 20 + rnd() * 15;
        const clump = Math.sin(x * 0.13 + 2) + 0.7 * Math.sin(x * 0.31 + z * 0.12);
        return clump > 0.35 ? [x, z, Math.min(2.2, 0.9 + clump * 0.8)] : null;
      }
      const x = (rnd() * 2 - 1) * 67, z = -11 - rnd() * 31;
      const h = bankAt(x, z);
      return h > 0.6 ? [x, z, h] : null;
    };
    const slope = (x: number, z: number) => front ? up.clone() : new V(bankAt(x - 0.7, z) - bankAt(x + 0.7, z), 1.4, bankAt(x, z - 0.7) - bankAt(x, z + 0.7)).normalize();
    for (let i = 0; i < (front ? 5200 : 15000) * dense; i++) {
      const s = spot();
      if (!s) continue;
      const [x, z, h] = s;
      const low = front ? rnd() : 1;
      const n = slope(x, z).add(new V((rnd() - 0.5) * 1.5, (rnd() - 0.2) * 0.8, (rnd() - 0.3) * 1.5)).normalize();
      const c = new THREE.Color().setHSL(0.245 + rnd() * 0.06, 0.40 + rnd() * 0.18, 0.085 + 0.12 * rnd() * (0.4 + 0.6 * low));
      leaves.add(new V(x, h * low - 0.15 + rnd() * 0.5, z), n, 1.25 + rnd() * 1.1, c, rnd() * 6.283);
    }
    const n = Math.round((front ? 330 : 1150) * dense);
    for (let i = 0; i < n; i++) {
      const s = spot();
      if (!s) continue;
      const [x, z, h] = s;
      const drift = Math.sin(x * 0.12 + 1.3 * Math.sin(z * 0.17)) + 0.8 * Math.sin(z * 0.23 + x * 0.05 + 2);
      if (rnd() > 0.55 + 0.4 * Math.sin(x * 0.21 + z * 0.3)) continue;
      const red = front ? x > 20 : x > 34 && z > -24;
      const list = red ? RED : FLOWER;
      const pick = Math.floor(((drift + 1.8) / 3.6) * list.length + (rnd() - 0.5) * 1.5);
      const base = new THREE.Color(list[(pick + list.length * 2) % list.length]);
      const r = (red ? 0.62 : 0.95) * (0.75 + rnd() * 0.5);
      const c = new V(x, h + r * 0.45, z);
      const petals = Math.round(26 + r * 12);
      for (let k = 0; k < petals; k++) {
        // Even spread over the dome that can be seen.
        const y = 1 - 1.35 * ((k + 0.5) / petals), a = k * 2.399963 + i, q = Math.sqrt(Math.max(0, 1 - y * y));
        const d = new V(Math.cos(a) * q, y, Math.sin(a) * q);
        const at = c.clone().addScaledVector(d, r * (0.92 + rnd() * 0.16));
        const col = base.clone().multiplyScalar((0.55 + 0.45 * smooth((y + 0.5) / 1.2)) * (0.85 + rnd() * 0.3));
        heads.add(at, d.add(new V((rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5)).normalize(), r * (0.62 + rnd() * 0.16), col, rnd() * 6.283);
      }
    }
    out.push(...leaves.strips(cutout('leaf', front), !front, 20), ...heads.strips(cutout('floret', front), true, 20));
  }
  return out;
}

/** Blossom for one tree: sprays of small flowers at the ends of its twigs. */
export function blossom(spots: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, at: THREE.Matrix4[], rnd: Rnd): THREE.InstancedMesh[] {
  const b = new Batch();
  const p = new V(), mid = new V();
  for (let i = 0; i < spots.count; i++) mid.add(p.fromBufferAttribute(spots, i));
  mid.divideScalar(spots.count);
  at.forEach((m, tree) => { for (let i = 0; i < spots.count; i++) {
    p.fromBufferAttribute(spots, i);
    const d = p.clone().sub(mid).normalize().add(new V((rnd() - 0.5) * 1.2, rnd() * 0.7, (rnd() - 0.5) * 1.2)).normalize();
    const lit = 0.55 + 0.45 * smooth((p.y - mid.y + 4) / 8);
    const c = tree === 2 ? new THREE.Color().setHSL(0.24 + rnd() * 0.05, 0.42 + rnd() * 0.15, (0.20 + rnd() * 0.12) * lit) : new THREE.Color().setHSL(0.88 + rnd() * 0.07, 0.42 + rnd() * 0.2, (0.62 + rnd() * 0.18) * lit);
    b.add(p.clone().applyMatrix4(m), d, 7 + rnd() * 4.5, c, rnd() * 6.283);
  } });
  return b.strips(cutout('spray', false), true, 45);
}

/** Leaves that are never seen: a tree beside the camera whose shadow falls in patches over the road. */
export function dapple(sun: THREE.Vector3, rnd: Rnd): THREE.InstancedMesh {
  const b = new Batch();
  const dir = sun.clone().normalize();
  const c = new THREE.Color(0);
  for (const [x, z, r] of [[-62, 2, 13], [-32, -15, 9], [20, -15, 9], [44, 5, 9], [66, -16, 12], [-14, 22, 9]]) for (let i = 0; i < 95; i++) {
    const a = rnd() * 6.283, q = Math.sqrt(rnd()) * r;
    const at = new V(x + Math.cos(a) * q * 1.5, 0, z + Math.sin(a) * q).addScaledVector(dir, 95 + rnd() * 14);
    b.add(at, dir.clone().add(new V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize(), 1.6 + rnd() * 2.6, c, rnd() * 6.283);
  }
  const m = b.mesh(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), true);
  m.receiveShadow = false;
  return m;
}
