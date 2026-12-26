// A heavy body meets the floor: the ground cracks open with light in it, slabs tip up around the place, stones fly and
// bounce, and a wall of dust rolls outward. All of it is solid 3D that takes the map's own light. Only a picture.
import * as THREE from 'three';
import { rooftop } from './mode.ts';

const STONE = { fantasy: 0x83796a, neon: 0x343b46, la: 0x8d7a78 }[rooftop.city];
const DUST = { fantasy: [0.78, 0.68, 0.52], neon: [0.42, 0.50, 0.60], la: [0.74, 0.60, 0.54] }[rooftop.city];
const ROCKS = 90, SLABS = 34, LIFE = 104;

interface Rock { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; floor: number; life: number; ax: THREE.Vector3; ang: number; spin: number }
interface Slab { x: number; y: number; z: number; way: number; tilt: number; w: number; h: number; d: number; age: number; late: number }
interface Mark { crack: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; wave: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; age: number; size: number }

/** A stone with flat faces: a ball of twenty triangles, pushed about. */
function stone(seed: number, flat: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position'), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = Math.sin(v.x * 7.3 + seed) * Math.cos(v.y * 5.9 + seed * 2) * Math.sin(v.z * 6.7 + seed * 3);
    v.multiplyScalar(0.82 + 0.34 * k);
    p.setXYZ(i, v.x, v.y * flat, v.z);
  }
  g.computeVertexNormals();
  return g;
}

const CRACK_FRAG = /* glsl */ `
uniform float uAge, uSeed; uniform vec3 uColor; varying vec2 v;
vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p + uSeed) * 43758.5453); }
// Distance to the nearest seam between random pieces.
float seam(vec2 x) { vec2 n = floor(x), f = fract(x), mg, mr; float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r = g + h2(n + g) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
  md = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 g = mg + vec2(float(i), float(j)), r = g + h2(n + g) - f; if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); }
  return md; }
void main() {
  float r = length(v), a = atan(v.y, v.x);
  if (r > 1.0) discard;
  // Pieces are long and thin going outward, small near the middle.
  vec2 polar = vec2(a * 2.55, log(r + 0.05) * 1.9);
  float big = seam(polar), small = seam(polar * 2.3 + 7.0);
  float reach = min(1.0, uAge / 5.0), jag = 0.72 + 0.28 * sin(a * 7.0 + uSeed) * sin(a * 3.0 - uSeed);
  float on = 1.0 - smoothstep(jag * reach * 0.82, jag * reach, r);
  float wide = 0.085 * (1.0 - r) + 0.012;
  float gap = (1.0 - smoothstep(wide * 0.5, wide, big)) * on, fine = (1.0 - smoothstep(0.012, 0.05, small)) * on * (1.0 - smoothstep(0.35, 0.75, r)) * 0.7;
  float cut = max(gap, fine), lip = (1.0 - smoothstep(wide, wide * 2.4, big)) * on - gap;
  float heat = exp(-uAge * 0.055) * (1.1 - r), fade = 1.0 - smoothstep(66.0, ${LIFE}.0, uAge);
  vec3 c = vec3(0.012, 0.010, 0.014) * cut + mix(uColor, vec3(1.0), 0.35) * cut * heat * 3.4 + uColor * lip * heat * 0.9;
  float crater = (1.0 - smoothstep(0.0, 0.34, r)) * on * 0.4;
  float al = clamp(cut * 0.93 + crater + max(lip, 0.0) * 0.25, 0.0, 1.0) * fade;
  gl_FragColor = vec4(c * fade, al);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const WAVE_FRAG = /* glsl */ `
uniform float uAge, uSeed, uThick; uniform vec3 uDust, uColor; varying vec2 v; varying float vFace;
float h(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  vec3 p = vec3(cos(v.x * 6.2832) * 5.0, v.y * 2.2 - uAge * 0.07, sin(v.x * 6.2832) * 5.0) + uSeed;
  float n = n3(p) * 0.55 + n3(p * 2.1 + 4.0) * 0.3 + n3(p * 4.3) * 0.15;
  float top = 1.0 - smoothstep(0.15, 0.95, v.y + (0.5 - n) * 0.9);
  float fade = pow(1.0 - clamp(uAge / 34.0, 0.0, 1.0), 1.3);
  // Seen along its own surface the wall would show as a hard line, so it thins out there.
  float a = top * smoothstep(0.25, 0.62, n + 0.25 * (1.0 - v.y)) * fade * uThick * smoothstep(0.05, 0.75, vFace);
  // Lit from above, darker in the folds, with the color of the blow low down at the start.
  vec3 c = uDust * (0.35 + 0.85 * smoothstep(0.3, 0.75, n) * (0.5 + 0.5 * v.y)) + uColor * exp(-uAge * 0.2) * (1.0 - v.y) * 1.4;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Slams {
  readonly root = new THREE.Group();
  private rocks: Rock[] = [];
  private slabs: Slab[] = [];
  private marks: Mark[] = [];
  private rockMesh: THREE.InstancedMesh;
  private slabMesh: THREE.InstancedMesh;
  private flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private wall = new THREE.CylinderGeometry(1, 0.86, 1, 72, 6, true).translate(0, 0.5, 0);
  private s = 11;

  constructor() {
    const mat = new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.92, flatShading: true });
    this.rockMesh = new THREE.InstancedMesh(stone(1.3, 0.8), mat, ROCKS);
    this.slabMesh = new THREE.InstancedMesh(stone(4.1, 0.55), mat, SLABS);
    for (const m of [this.rockMesh, this.slabMesh]) {
      m.count = 0;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      this.root.add(m);
    }
    for (let i = 0; i < 2; i++) {
      const shared = () => ({ uAge: { value: 0 }, uSeed: { value: 0 }, uColor: { value: new THREE.Color() } });
      const VERT = 'varying vec2 v; varying float vFace; void main(){ v = uv; vFace = abs(normalize(normalMatrix * normal).z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
      const over = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
      const crack = new THREE.Mesh(this.flat, new THREE.ShaderMaterial({ ...over, vertexShader: VERT.replace('v = uv', 'v = uv * 2.0 - 1.0'), fragmentShader: CRACK_FRAG, uniforms: shared(), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      const wave = new THREE.Mesh(this.wall, new THREE.ShaderMaterial({ ...over, vertexShader: VERT, fragmentShader: WAVE_FRAG, side: THREE.DoubleSide, uniforms: { ...shared(), uThick: { value: 1 }, uDust: { value: new THREE.Vector3(...(DUST as [number, number, number])) } } }));
      crack.renderOrder = 3;
      wave.renderOrder = 6;
      crack.frustumCulled = wave.frustumCulled = false;
      crack.visible = wave.visible = false;
      this.root.add(crack, wave);
      this.marks.push({ crack, wave, age: LIFE, size: 1 });
    }
  }

  private rnd(): number {
    this.s = (this.s * 16807) % 2147483647;
    return this.s / 2147483647;
  }

  clear(): void {
    this.rocks.length = this.slabs.length = 0;
    for (const m of this.marks) m.age = LIFE;
  }

  /** power: 1 for a normal fighter's entrance. Below 0.6 there is only dust and a few stones. */
  add(x: number, y: number, power: number, color: string): void {
    const m = this.marks.reduce((a, b) => (b.age > a.age ? b : a));
    const seed = this.rnd() * 60;
    m.age = 0;
    m.size = power;
    for (const o of [m.crack, m.wave]) {
      o.position.set(x, y + 0.06, 0.5);
      o.material.uniforms.uSeed.value = seed;
      (o.material.uniforms.uColor.value as THREE.Color).set(color);
    }
    const n = Math.round(34 * power);
    for (let i = 0; i < n; i++) {
      if (this.rocks.length >= ROCKS) this.rocks.shift();
      const a = this.rnd() * Math.PI * 2, v = (0.18 + this.rnd() * 0.5) * (0.6 + 0.5 * power), big = this.rnd() ** 3;
      this.rocks.push({ x: x + Math.cos(a) * 1.5, y: y + 0.4, z: Math.sin(a) * 1.5, vx: Math.cos(a) * v, vy: 0.45 + this.rnd() * 0.85 * power, vz: Math.sin(a) * v * 0.6, size: (0.16 + 0.75 * big) * power, floor: y, life: 62 + this.rnd() * 36, ax: new THREE.Vector3(this.rnd() - 0.5, this.rnd() - 0.5, this.rnd() - 0.5).normalize(), ang: this.rnd() * 6, spin: (this.rnd() - 0.5) * 0.7 });
    }
    if (power < 0.6) return;
    for (let i = 0; i < 17; i++) {
      if (this.slabs.length >= SLABS) this.slabs.shift();
      const a = (i / 17) * Math.PI * 2 + this.rnd() * 0.3, r = (4.6 + this.rnd() * 3.4) * power;
      this.slabs.push({ x: x + Math.cos(a) * r, y, z: Math.sin(a) * r * 0.75, way: a, tilt: 0.45 + this.rnd() * 0.55, w: (0.9 + this.rnd() * 0.9) * power, h: (0.55 + this.rnd() * 0.6) * power, d: (0.9 + this.rnd() * 1.1) * power, age: 0, late: r * 0.35 });
    }
  }

  tick(): void {
    let n = 0;
    for (const r of this.rocks) {
      if (--r.life <= 0) continue;
      r.x += r.vx; r.y += r.vy; r.z += r.vz;
      r.vy -= 0.062;
      r.ang += r.spin;
      if (r.y < r.floor + r.size * 0.5 && r.vy < 0) {
        r.y = r.floor + r.size * 0.5;
        r.vy = r.vy < -0.16 ? -r.vy * 0.36 : 0;
        r.vx *= 0.6; r.vz *= 0.6; r.spin *= 0.5;
      }
      this.rocks[n++] = r;
    }
    this.rocks.length = n;
    for (const s of this.slabs) s.age++;
    this.slabs = this.slabs.filter((s) => s.age < LIFE);
    for (const m of this.marks) m.age++;
  }

  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private m4 = new THREE.Matrix4();
  private at = new THREE.Vector3();
  private by = new THREE.Vector3();
  /** ago: how much of a step to go back, for a picture between two steps. */
  show(ago: number): void {
    let i = 0;
    for (const r of this.rocks) {
      const k = r.size * Math.min(1, r.life / 14);
      this.m4.compose(this.at.set(r.x - r.vx * ago, r.y - r.vy * ago, r.z - r.vz * ago), this.q.setFromAxisAngle(r.ax, r.ang - r.spin * ago), this.by.setScalar(k));
      this.rockMesh.setMatrixAt(i++, this.m4);
    }
    this.rockMesh.count = i;
    i = 0;
    for (const s of this.slabs) {
      // Thrown up past its place, settles, and later sinks back.
      const n = s.age - ago - s.late, up = n <= 0 ? 0 : Math.min(1, n / 5), over = up + (n > 0 ? Math.sin(Math.min(1, n / 13) * Math.PI) * 0.35 : 0);
      const sink = Math.max(0, (n - 58) / 30), rise = over * (1 - Math.min(1, sink) ** 2);
      this.q.setFromAxisAngle(this.by.set(0, 1, 0), -s.way);
      this.q2.setFromAxisAngle(this.by.set(0, 0, 1), s.tilt * rise);
      this.m4.compose(this.at.set(s.x, s.y - s.h * 1.05 + s.h * 1.25 * rise, s.z), this.q.multiply(this.q2), this.by.set(s.w, s.h, s.d));
      this.slabMesh.setMatrixAt(i++, this.m4);
    }
    this.slabMesh.count = i;
    this.rockMesh.instanceMatrix.needsUpdate = this.slabMesh.instanceMatrix.needsUpdate = true;
    for (const { crack, wave, age, size } of this.marks) {
      const n = Math.max(0, age - ago), u = Math.min(1, n / 34), go = 1 - (1 - u) ** 2.6;
      crack.visible = age < LIFE && size >= 0.6;
      crack.scale.set(15 * size, 1, 10.5 * size);
      crack.material.uniforms.uAge.value = n;
      wave.visible = u < 1;
      const r = (2.5 + 19 * go) * (0.45 + 0.55 * size);
      wave.scale.set(r, (5.6 - 1.6 * u) * (0.4 + 0.6 * size) * Math.min(1, 0.3 + n / 5), r * 0.62);
      wave.material.uniforms.uAge.value = n;
      wave.material.uniforms.uThick.value = 0.55 + 0.35 * size;
    }
  }
}
