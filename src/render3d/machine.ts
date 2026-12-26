// What the machine bodies (VESPER, ROB, POCKET) share: worn painted metal, a kit that joins small parts into
// one mesh, a few turned and boxed shapes, and the bookkeeping for pictures drawn between two steps.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Pt } from '../sim/rig.ts';

const mix = THREE.MathUtils.lerp;
export type Stops = [string, string, string];
export type Mat = THREE.MeshStandardMaterial;

/** Painted or bare metal. Paint blends through three colors from y0 to y1, with chips, grime and brushed marks. */
export function metal(stops: Stops, y0: number, y1: number, rough: number, shine: number, chips: number): Mat {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: shine, envMapIntensity: 1 });
  const c = stops.map((x) => new THREE.Color(x));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uC: { value: c }, uSpan: { value: new THREE.Vector3(y0, y1, chips) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt; uniform vec3 uC[3]; uniform vec3 uSpan;
        float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float wear, grime;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float k = clamp((vAt.y - uSpan.x) / (uSpan.y - uSpan.x), 0.0, 1.0) * 2.0;
        vec3 g = mix(mix(uC[0], uC[1], smoothstep(0.0, 1.0, k)), uC[2], smoothstep(1.0, 2.0, k));
        float a = n3(vAt * 2.1 + 7.0), b = n3(vAt * 9.0), s = n3(vAt * vec3(3.0, 40.0, 3.0));
        wear = uSpan.z * smoothstep(0.66, 0.74, a * 0.62 + b * 0.38);
        grime = smoothstep(0.35, 0.8, n3(vAt * 1.3 + 31.0)) * 0.4;
        g = mix(g * (0.94 + 0.12 * s), g * vec3(0.42, 0.38, 0.34), grime);
        diffuseColor.rgb = mix(g, vec3(0.36, 0.35, 0.34), wear);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + grime * 0.45 + (s - 0.5) * 0.14 - wear * 0.1, 0.12, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.95, wear);');
  };
  m.customProgramCacheKey = () => 'machine-metal';
  return m;
}

/** Collects shapes for one moving part and joins those of one material into a single mesh. */
export class Kit {
  private bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(m: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this {
    const q = g.index ? g.toNonIndexed() : g;
    q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n);
    q.clearGroups();
    const bin = this.bins.get(m);
    if (bin) bin.push(q);
    else this.bins.set(m, [q]);
    return this;
  }
  build(): THREE.Group {
    const out = new THREE.Group();
    for (const [m, list] of this.bins) {
      const x = new THREE.Mesh(mergeGeometries(list), m);
      x.castShadow = x.receiveShadow = true;
      out.add(x);
    }
    return out;
  }
}

/** A turned part with crisp edges, from [radius, height] points listed from the bottom up. */
export const turned = (pts: [number, number][], n = 56) => toCreasedNormals(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n), 0.5);
export const rod = (r: number, len: number, r2 = r, n = 24) => new THREE.CylinderGeometry(r2, r, len, n);
export const box = (x: number, y: number, z: number, r = 0.08) => new RoundedBoxGeometry(x, y, z, 3, r);
/** A round hub lying across the body, as at an elbow. */
export const HUB = Math.PI / 2;

/** Lay a part built along +Y, `len` long, from p to q. */
export function lay(o: THREE.Object3D, p: Pt, q: Pt, len: number, z: number): void {
  o.position.set(p.x, p.y, z);
  o.rotation.set(0, 0, -Math.atan2(q.x - p.x, q.y - p.y));
  o.scale.y = Math.max(0.05, Math.hypot(q.x - p.x, q.y - p.y) / len);
}

/** Remembers where every part stood at the last two steps, and can stand them anywhere between. */
export class Poses {
  private poses: Float32Array[] = [];
  private parts: readonly THREE.Object3D[];
  constructor(parts: readonly THREE.Object3D[]) {
    this.parts = parts;
  }

  keep(): void {
    const at = this.poses.length > 1 && this.poses[0] !== this.poses[1] ? this.poses[0] : new Float32Array(this.parts.length * 10);
    this.parts.forEach((o, i) => { o.position.toArray(at, i * 10); o.quaternion.toArray(at, i * 10 + 3); o.scale.toArray(at, i * 10 + 7); });
    this.poses = [this.poses[1] ?? at, at];
  }

  forget(): void {
    this.poses = [];
  }

  show(k: number): void {
    const [a, b] = this.poses;
    if (!b) return;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 14) k = 1;
    const q = new THREE.Quaternion();
    this.parts.forEach((o, i) => {
      const n = i * 10;
      o.position.set(mix(a[n], b[n], k), mix(a[n + 1], b[n + 1], k), mix(a[n + 2], b[n + 2], k));
      o.quaternion.fromArray(a, n + 3).slerp(q.fromArray(b, n + 3), k);
      o.scale.set(mix(a[n + 7], b[n + 7], k), mix(a[n + 8], b[n + 8], k), mix(a[n + 9], b[n + 9], k));
    });
  }
}
