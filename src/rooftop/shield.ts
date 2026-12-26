// The shield on the lifelike maps: a ball of raised six-sided plates in 3D. Its far side shows behind the fighter and
// its near side in front. A blow pushes the plates in and sends a wave of light over them. As the shield wears down,
// plates go out one by one, and when it breaks they fly apart. It reads the fight and never changes it.
import * as THREE from 'three';
import { rooftop } from './mode.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Match } from '../sim/match.ts';
import type { SimEvent } from '../sim/types.ts';

const HITS = 4, BREAK = 46;
/** The Rooftop has no final color pass to hold bright light back, so the shield is dimmer there. */
const GAIN = rooftop.city === 'la' ? '0.52' : '1.0';

/** Triangles of a ball. Each corner of a large triangle is the middle of one plate, so where two corners are equally near, two plates meet. */
function ball(): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1, 3).getAttribute('position'), cut = 4;
  const pos: number[] = [], bary: number[] = [], a: number[] = [], b: number[] = [], c: number[] = [], mid: number[] = [];
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), p = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < base.count; i += 3) {
    A.fromBufferAttribute(base, i).normalize();
    B.fromBufferAttribute(base, i + 1).normalize();
    C.fromBufferAttribute(base, i + 2).normalize();
    // When the shield breaks, each large triangle flies off as one piece.
    m.copy(A).add(B).add(C).normalize();
    const put = (u: number, v: number): void => {
      const w = 1 - u - v;
      p.set(0, 0, 0).addScaledVector(A, w).addScaledVector(B, u).addScaledVector(C, v).normalize();
      pos.push(p.x, p.y, p.z);
      bary.push(w, u, v);
      a.push(A.x, A.y, A.z); b.push(B.x, B.y, B.z); c.push(C.x, C.y, C.z);
      mid.push(m.x, m.y, m.z);
    };
    for (let x = 0; x < cut; x++) for (let y = 0; y < cut - x; y++) {
      const tri = (q: [number, number][]): void => {
        for (const [s, t] of q) put(s / cut, t / cut);
      };
      tri([[x, y], [x + 1, y], [x, y + 1]]);
      if (x + y < cut - 1) tri([[x + 1, y], [x + 1, y + 1], [x, y + 1]]);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [n, d] of [['position', pos], ['aBary', bary], ['aA', a], ['aB', b], ['aC', c], ['aMid', mid]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(d, 3));
  return g;
}

const COMMON = /* glsl */ `
uniform vec4 uHits[${HITS}]; uniform float uTime, uHp, uStun, uOpen, uBreak, uSide; uniform vec3 uColor; uniform mat3 uTurn;
float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.1370) * 91.7); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
// How hard a place is being pushed in by the blows, and the bright front of each wave.
vec2 waves(vec3 d) {
  vec2 o = vec2(0.0);
  for (int i = 0; i < ${HITS}; i++) { vec4 h = uHits[i]; if (h.w < 0.0) continue;
    float away = acos(clamp(dot(d, h.xyz), -1.0, 1.0)), n = h.w;
    o.x += exp(-away * away * 5.0) * exp(-n * 0.16) * cos(n * 0.55);
    o.y += exp(-pow((away - n * 0.105) * 5.5, 2.0)) * exp(-n * 0.075); }
  return o;
}`;
const VERT = /* glsl */ `
attribute vec3 aBary, aA, aB, aC, aMid;
varying vec3 vBary, vA, vB, vC, vN, vW, vV; varying float vGone;
${COMMON}
mat3 turn(vec3 k, float a) { float c = cos(a), s = sin(a), t = 1.0 - c; return mat3(t*k.x*k.x+c, t*k.x*k.y+s*k.z, t*k.x*k.z-s*k.y, t*k.x*k.y-s*k.z, t*k.y*k.y+c, t*k.y*k.z+s*k.x, t*k.x*k.z+s*k.y, t*k.y*k.z-s*k.x, t*k.z*k.z+c); }
void main() {
  vec3 d = normalize(position), p = position, n = d;
  vBary = aBary; vA = aA; vB = aB; vC = aC;
  vec2 w = waves(d);
  // Every plate stands a little proud, and breathes.
  p *= 1.0 + 0.012 * sin(uTime * 0.09 + d.y * 5.0) - 0.2 * w.x + 0.05 * w.y;
  vGone = 0.0;
  if (uBreak > 0.0) {
    float r = hash(aMid), go = 1.0 - exp(-uBreak * 0.07 * (0.6 + r));
    mat3 m = turn(normalize(vec3(r - 0.5, hash(aMid.yzx) - 0.5, hash(aMid.zxy) - 0.4)), uBreak * (0.12 + 0.3 * r));
    p = aMid * (1.0 + go * (1.1 + 2.2 * r)) + m * (position - aMid) * (1.0 + 0.4 * r);
    p.y -= uBreak * uBreak * 0.0016 * (0.6 + r);
    n = m * d;
    vGone = clamp(uBreak / ${BREAK}.0 + (r - 0.5) * 0.35, 0.0, 1.0);
  }
  vN = normalize(mat3(modelMatrix) * n);
  vec4 q = modelMatrix * vec4(p, 1.0);
  vW = q.xyz; vV = normalize(cameraPosition - q.xyz);
  gl_Position = projectionMatrix * viewMatrix * q;
}`;
const FRAG = /* glsl */ `
varying vec3 vBary, vA, vB, vC, vN, vW, vV; varying float vGone;
${COMMON}
void main() {
  // Which plate this is, and how far it is to the seam.
  float hi = max(vBary.x, max(vBary.y, vBary.z)), lo = min(vBary.x, min(vBary.y, vBary.z)), mid = 1.0 - hi - lo, edge = hi - mid;
  vec3 cell = normalize(vBary.x >= hi ? vA : vBary.y >= hi ? vB : vC);
  vec3 n = normalize(vN), v = normalize(vV);
  if (dot(n, v) < 0.0) n = -n;
  float soft = fwidth(edge) * 1.3;
  float seam = 1.0 - smoothstep(0.035, 0.035 + soft + 0.02, edge);
  float bevel = 1.0 - smoothstep(0.05, 0.24, edge);
  // The rim of each plate slopes down to the seam, so it takes the light on one side and loses it on the other.
  vec3 mid3 = uTurn * cell, slope = normalize(n * sign(dot(n, mid3)) - mid3 + 1e-4) * sign(dot(n, mid3));
  vec3 q = normalize(n + slope * bevel * 0.75 * uSide);
  float facing = abs(dot(n, v)), rim = pow(1.0 - facing, 2.6);
  vec3 r = reflect(-v, q);
  float key = pow(max(dot(r, normalize(vec3(-0.45, 0.75, 0.5))), 0.0), 26.0), fill = pow(max(dot(r, normalize(vec3(0.75, 0.1, 0.55))), 0.0), 9.0);
  float sky = smoothstep(-0.2, 0.9, r.y);
  float id = hash(cell), id2 = hash(cell.zxy + 3.1);
  vec2 w = waves(cell);
  // Plates that are worn out go dark, and flicker first.
  float worn = smoothstep(uHp - 0.06, uHp + 0.05, id * 0.92), flick = step(0.45, fract(uTime * 0.11 + id2 * 7.0));
  float live = 1.0 - worn * mix(1.0, 0.75, flick * step(id * 0.92, uHp + 0.12));
  float pulse = pow(0.5 + 0.5 * sin(uTime * 0.05 + id * 40.0), 6.0) * 0.5 + pow(0.5 + 0.5 * sin(cell.y * 7.0 - uTime * 0.07), 14.0) * 0.6;
  // Fine lines inside a plate: a smaller six-sided line, like cut glass.
  float inner = (1.0 - smoothstep(0.0, soft + 0.018, abs(edge - 0.42))) * 0.4;
  vec3 hot = mix(uColor, vec3(1.0), 0.65), danger = mix(vec3(1.0, 0.22, 0.10), uColor, smoothstep(0.18, 0.5, uHp));
  vec3 c = vec3(0.0); float a = 0.0;
  c += uColor * (0.07 + 0.16 * sky + 0.22 * pulse * live); a += 0.10 + 0.10 * pulse * live;
  c += mix(danger, hot, 0.35) * seam * (0.75 + 0.9 * rim) * (0.25 + 0.75 * live); a += seam * 0.55;
  c += hot * inner * live * 0.55; a += inner * 0.18;
  c += danger * rim * 1.25; a += rim * 0.62;
  c += vec3(1.0) * (key * 1.5 + fill * 0.22) * (0.35 + 0.65 * live); a += key * 0.75 + fill * 0.08;
  c += hot * (w.y * 1.0 + max(w.x, 0.0) * 0.9) * (0.18 + 1.1 * seam + 0.3 * id); a += w.y * 0.24 + max(w.x, 0.0) * 0.3;
  c += hot * uStun * (0.03 + 0.5 * seam); a += uStun * 0.04;
  // The fighter must stay easy to see. The near side is almost clear in the middle, and only its edge is thick.
  // The far side darkens what lies behind, so the body stands out against it.
  float middle = smoothstep(0.30, 0.72, facing) * (1.0 - step(0.001, uBreak));
  if (uSide < 0.0) { c *= mix(0.5, 0.30, middle); a = a * mix(0.55, 0.35, middle) + 0.26 * middle; }
  else { float k = mix(1.0, 0.16 + 0.30 * clamp(w.y + max(w.x, 0.0), 0.0, 1.0), middle); c *= k; a *= k; }
  // It is put together plate by plate as it goes up, and taken apart as it drops.
  float show = smoothstep(id - 0.15, id + 0.15, uOpen * 1.3);
  a = clamp(a, 0.0, 0.92) * show; c *= show;
  if (uBreak > 0.0) { float k = 1.0 - vGone; c = c * 1.5 * k + uColor * pow(k, 5.0) * 0.5; a = min(1.0, a * 1.5) * k; }
  if (a < 0.004) discard;
  gl_FragColor = vec4(c * ${GAIN}, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Bubble {
  readonly root = new THREE.Group();
  private u = {
    uHits: { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 1, -1)) },
    uTime: { value: 0 }, uHp: { value: 1 }, uStun: { value: 0 }, uOpen: { value: 0 }, uBreak: { value: 0 }, uColor: { value: new THREE.Color() }, uTurn: { value: new THREE.Matrix3() },
  };
  private mats: THREE.ShaderMaterial[] = [];
  private next = 0;
  private open = 0;
  private stun = 0;
  private broke = -1;
  private at = new THREE.Vector3();
  private size = 1;

  constructor(geo: THREE.BufferGeometry, color: string) {
    this.u.uColor.value.set(color);
    for (const side of [-1, 1]) {
      const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.u, uSide: { value: side } }, transparent: true, depthWrite: false, side: side < 0 ? THREE.BackSide : THREE.FrontSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
      const mesh = new THREE.Mesh(geo, m);
      mesh.renderOrder = side < 0 ? 5 : 7;
      mesh.frustumCulled = false;
      this.mats.push(m);
      this.root.add(mesh);
    }
    this.root.visible = false;
  }

  hit(x: number, y: number, f: Fighter): void {
    // The blow lands on the near side of the ball, so its wave can be seen.
    const v = new THREE.Vector3((x - f.x) / this.size, (y - f.y - f.attrs.height * 0.52) / this.size, 0);
    if (v.length() > 0.88) v.setLength(0.88);
    v.z = Math.sqrt(1 - v.lengthSq());
    v.applyQuaternion(this.root.quaternion.clone().invert());
    this.u.uHits.value[this.next++ % HITS].set(v.x, v.y, v.z, 0);
  }
  shatter(f: Fighter): void {
    this.broke = 0;
    this.size = Math.max(this.size, f.attrs.shieldR * 0.75);
    this.u.uHp.value = 0.6;
  }
  tick(f: Fighter): void {
    const on = f.isShielding();
    this.open = Math.min(1, Math.max(0, this.open + (on ? 0.2 : -0.17)));
    this.stun += ((f.state === 'shieldStun' ? 1 : 0) - this.stun) * 0.45;
    if (this.broke >= 0 && ++this.broke > BREAK) this.broke = -1;
    if (on) this.broke = -1;
    for (const h of this.u.uHits.value) if (h.w >= 0 && ++h.w > 40) h.w = -1;
  }
  /** Place it at the fighter, who may stand between two steps. ago: how much of a step to go back. */
  show(f: Fighter, t: number, ago: number): void {
    const breaks = this.broke >= 0;
    this.root.visible = this.open > 0.01 || breaks;
    if (!this.root.visible) return;
    const hp = Math.max(0, f.shield) / 50;
    if (f.isShielding()) {
      this.at.set(f.x, f.y + f.attrs.height * 0.52, 0);
      this.size = f.attrs.shieldR * (0.32 + 0.68 * hp);
      this.u.uHp.value = hp;
    } else if (!breaks) this.at.set(f.x, f.y + f.attrs.height * 0.52, 0);
    const o = this.open;
    this.root.position.copy(this.at);
    // It springs up a little too large, then settles.
    this.root.scale.setScalar(this.size * (breaks ? 1 : 0.72 + 0.28 * o + 0.16 * Math.sin(o * Math.PI)));
    this.root.rotation.set(0.35, t * 0.006, 0.12);
    this.u.uTurn.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(this.root.quaternion));
    this.u.uTime.value = t;
    this.u.uOpen.value = breaks ? 1 : o;
    this.u.uStun.value = this.stun;
    this.u.uBreak.value = breaks ? Math.max(0.01, this.broke - ago) : 0;
  }
  dispose(): void {
    for (const m of this.mats) m.dispose();
  }
}

export class Shields {
  readonly root = new THREE.Group();
  private geo = ball();
  private list: Bubble[] = [];

  setMatch(m: Match, colorOf: (id: string) => string): void {
    for (const b of this.list) {
      this.root.remove(b.root);
      b.dispose();
    }
    this.list = m.fighters.map((f) => new Bubble(this.geo, colorOf(f.char.id)));
    for (const b of this.list) this.root.add(b.root);
  }
  consume(m: Match, events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.t === 'shieldHit' || e.t === 'parry') this.list[e.v]?.hit(e.x, e.y, m.fighters[e.v]);
      else if (e.t === 'shieldBreak') this.list[e.v]?.shatter(m.fighters[e.v]);
    }
  }
  tick(m: Match): void {
    m.fighters.forEach((f, i) => this.list[i]?.tick(f));
  }
  show(m: Match, t: number, ago: number): void {
    m.fighters.forEach((f, i) => this.list[i]?.show(f, t, ago));
  }
}
