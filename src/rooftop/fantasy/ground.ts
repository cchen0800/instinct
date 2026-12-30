// The fantasy land's ground, grass and the rules every surface there shares: the part of the cliff in
// front of the fight is cut along the line of sight, so it never hides a fighter who is off the edge.
import * as THREE from 'three';
import { NOISE } from '../neon/air.ts';
import { MIRROR, mirror } from '../mirror.ts';

export const FRONT = 40;
export const NEAR_BACK = -46;
/** Shared by every material here. */
export const shared = {
  uEye: { value: new THREE.Vector3(0, 20, 100) },
  uHalf: { value: 69.6 },
  uTime: { value: 0 },
  /** Fighters: x, y, and 1 when one is under the cliff top, where the rock in front opens up. */
  uWho: { value: [new THREE.Vector4(0, 999, 0, 0), new THREE.Vector4(0, 999, 0, 0)] },
};
const HEAD = /* glsl */ `
varying vec3 vW; uniform vec3 uEye; uniform float uHalf, uTime; uniform vec4 uWho[2];
${NOISE}
void sightCut() {
  if (vW.z <= 0.0) return;
  vec2 p = uEye.xy + (vW.xy - uEye.xy) * uEye.z / max(uEye.z - vW.z, 1.0);
  if (abs(p.x) > uHalf) discard;
  for (int i = 0; i < 2; i++) if (uWho[i].z > 0.5 && distance(p, uWho[i].xy) < 12.0 + 4.0 * vn(p * 0.35)) discard;
}
// Slow cloud shadows on the land behind the fight.
float cloudShade() { if (vW.z > -46.0) return 1.0; return mix(1.0, 0.45, smoothstep(0.50, 0.66, fbm(vW.xz * 0.0052 + vec2(uTime * 0.010, 0.0))) * smoothstep(-46.0, -110.0, vW.z)); }
vec3 mist(vec3 c) { float d = max(distance(vW, uEye) - 240.0, 0.0); c = mix(c, vec3(0.070, 0.115, 0.165), 1.0 - exp(-d * 0.00026)); return mix(c, vec3(0.26, 0.34, 0.40), 0.8 * smoothstep(-10.0, -95.0, vW.y) * smoothstep(-20.0, 0.0, 30.0 - vW.z) * step(vW.z, 38.0) * step(-140.0, vW.z)); }
`;
type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };
/** Give a standard material the cut, the haze and the cloud shadows. */
/** cut = false: for things that are all behind the fight. The graphics chip can then skip whatever is hidden. */
export function land<T extends THREE.Material>(m: T, extra?: (s: Shader) => void, key = '', cut = true): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      vW = (modelMatrix * wp).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${cut ? HEAD : HEAD.replace(/discard/g, 'return')}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${cut ? 'sightCut();' : ''}`)
      .replace('#include <opaque_fragment>', 'outgoingLight = mist(outgoingLight * cloudShade());\n#include <opaque_fragment>');
    extra?.(s as Shader);
  };
  m.customProgramCacheKey = () => `land${key}${cut}`;
  return m;
}

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
/** Height of the land. Exactly 0 where the fight is; behind it the meadow falls away toward the valley. */
export function heightAt(x: number, z: number): number {
  if (z > NEAR_BACK) return 0;
  const d = NEAR_BACK - z;
  const k = Math.min(1, d / 50);
  return k * ((noise(x * 0.016 + 5, z * 0.02) - 0.55) * 17 + (noise(x * 0.06, z * 0.06) - 0.5) * 3) - Math.max(0, d - 40) ** 1.25 * 0.075;
}
export const LAND_END = -330;

/** Old paving in the middle of the fight, grass taking it back at the sides. */
export function groundMaterial(cobbleC: THREE.Texture, cobbleN: THREE.Texture, grassC: THREE.Texture): THREE.MeshStandardMaterial {
  return land(new THREE.MeshStandardMaterial({ map: cobbleC, normalMap: cobbleN, roughness: 0.92, normalScale: new THREE.Vector2(1.5, 1.5) }), (s) => {
    s.uniforms.tGrass = { value: grassC };
    Object.assign(s.uniforms, mirror);
    s.fragmentShader = `uniform sampler2D tGrass;\n${MIRROR}${s.fragmentShader}`.replace('#include <map_fragment>', `
      float road = smoothstep(13.0, 5.0, abs(vW.z + 1.0) + (fbm(vW.xz * 0.11) - 0.5) * 17.0);
      { vec3 stone = texture2D(map, vMapUv).rgb * (0.62 + 0.75 * fbm(vW.xz * 0.05 + 9.0));
        vec3 a = texture2D(tGrass, vW.xz / 21.0).rgb, b = texture2D(tGrass, vW.zx / 57.0 + 0.3).rgb;
        vec3 turf = (a * 0.6 + b * 0.4) * vec3(0.36, 0.56, 0.17) * (0.55 + 0.8 * fbm(vW.xz * 0.045));
        float moss = smoothstep(0.50, 0.72, fbm(vW.xz * 0.23 + 3.0));
        stone = mix(stone, stone * vec3(0.50, 0.68, 0.28), moss * 0.85);
        diffuseColor.rgb = mix(turf, stone, road); }
      // Last night's rain: shallow puddles in the worn middle of the road, damp stone around them.
      float worn = smoothstep(10.0, 5.0, abs(vW.z - 1.0)) * mix(0.55, 1.0, road);
      // Water lies between the stones first, and only the highest stones stand out of it.
      float dip = fbm(vW.xz * vec2(0.060, 0.13) + 31.0) + 0.16 * (0.5 - smoothstep(0.03, 0.22, dot(texture2D(map, vMapUv).rgb, vec3(0.333))));
      float damp = worn * smoothstep(0.24, 0.38, dip), pool = smoothstep(0.45, 0.70, worn) * smoothstep(0.405, 0.455, dip);
      diffuseColor.rgb *= mix(1.0, 0.50, damp) * mix(1.0, 0.40, pool);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.42, damp * 0.8), 0.06, pool);')
      .replace('#include <opaque_fragment>', `{ vec3 up = inverseTransformDirection(normal, viewMatrix); vec3 toC = normalize(cameraPosition - vW); float f = 0.45 + 0.55 * pow(1.0 - max(toC.y, 0.0), 4.0);
          vec4 who = bodies(up.xz * vec2(0.06, 0.10), mix(0.62, 0.06, pool)) * mix(0.20 * road + 0.45 * damp, 0.95, pool) * f;
          outgoingLight = outgoingLight * (1.0 - who.a) + who.rgb; }
        #include <opaque_fragment>`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normalize(vNormal), normal, 0.25 + 0.75 * road));\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(0.02 * sin(uTime * 1.3 + vW.x * 1.7), 1.0, 0.03 * sin(uTime * 1.7 + vW.z * 2.3 + vW.x), 0.0)).xyz), pool * 0.94));');
  }, 'ground');
}

/** Several sizes of noise added up, about 0 to 1. */
const patches = (x: number, y: number) => { let a = 0.5, s = 0; for (let i = 0; i < 5; i++) { s += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 17; a *= 0.5; } return s; };

/** Real blades: each one is a bent strip that moves with the wind and steps aside for feet. */
export function grass(count: number, seed: number, front: boolean, spot: (r: () => number) => [x: number, z: number, h: number, w: number] | null, strip: number): THREE.Mesh[] {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) >>> 8) / 16777216;
  const all: number[][] = [];
  for (let i = 0; i < count; i++) {
    const q = spot(rnd);
    if (!q) continue;
    const b = [q[0], heightAt(q[0], q[1]) - 0.05, q[1], q[2] * (0.6 + 0.7 * rnd()), rnd() * 6.2832, 0.25 + rnd() * 0.75, rnd(), q[3], patches(q[0] * 0.045 + 2, q[1] * 0.045 + 2)];
    if (q[1] > 0 === front) all.push(b);
  }
  // The field is cut into strips from left to right, so only the ones in view are drawn.
  const strips = new Map<number, number[][]>();
  for (const b of all) {
    const k = Math.floor(b[0] / strip);
    if (!strips.has(k)) strips.set(k, []);
    strips.get(k)?.push(b);
  }
  const m = bladeMaterial(front);
  return [...strips.values()].map((b) => bladeMesh(b, front, m));
}

function bladeMesh(blades: number[][], front: boolean, m: THREE.Material): THREE.Mesh {
  // Nearest first: blades hidden behind others are then never colored in.
  // One half stands before the other in the list, so a slow Mac can draw only the first half and still have an even field.
  const half = (k: number) => blades.filter((_, i) => i % 2 === k).sort((a, b) => b[2] - a[2]);
  blades.splice(0, blades.length, ...half(0).concat(half(1)));
  const P = blades.flatMap((b) => b.slice(0, 4)), R = blades.flatMap((b) => b.slice(4, 8)), B = blades.map((b) => b[8]);
  const g = new THREE.InstancedBufferGeometry();
  const v: number[] = [];
  // Blades close to the camera bend in three places. The ones behind the fight are a few dots wide: one bend is enough.
  for (const [y, w] of front ? [[0, 1], [0.38, 0.85], [0.72, 0.52]] : [[0, 1], [0.52, 0.8]]) v.push(-w, y, 0, w, y, 0);
  v.push(0, 1, 0);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(v.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(front ? [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6] : [0, 1, 2, 1, 3, 2, 2, 3, 4]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4));
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(new Float32Array(R), 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(B), 1));
  g.instanceCount = P.length / 4;
  // Room for the blades' height, and for the wind.
  g.boundingSphere = new THREE.Box3().setFromPoints(blades.map((b) => new THREE.Vector3(b[0], b[1] + b[3] / 2, b[2]))).getBoundingSphere(new THREE.Sphere());
  g.boundingSphere.radius += 6;
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  return mesh;
}

function bladeMaterial(front: boolean): THREE.Material {
  return land(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), (sh) => {
    sh.vertexShader = sh.vertexShader.replace('varying vec3 vW;', `varying vec3 vW; varying vec3 vG; varying vec2 vLand; attribute vec4 aP, aR; attribute float aB; uniform float uTime; uniform vec4 uWho[2];\n${NOISE}`)
      .replace('#include <beginnormal_vertex>', 'vec2 face = vec2(cos(aR.x), sin(aR.x)); vec3 objectNormal = normalize(vec3(-face.y * 0.55, 1.0, face.x * 0.55));')
      .replace('#include <begin_vertex>', `
        float t = position.y, h = aP.w;
        float gust = sin(aP.x * 0.045 - uTime * 1.5 + sin(aP.z * 0.05) * 1.6) * 0.5 + 0.5;
        vec2 wind = vec2(0.16 + 0.42 * gust + 0.10 * sin(uTime * 4.6 + aR.z * 40.0), 0.06 * sin(uTime * 3.1 + aR.z * 17.0));
        vec2 bend = vec2(-face.y, face.x) * aR.y * 0.62 + wind;
        for (int i = 0; i < 2; i++) { vec2 d = vec2(aP.x - uWho[i].x, aP.z); float near = (1.0 - smoothstep(1.5, 6.5, length(d))) * (1.0 - smoothstep(0.5, 7.0, abs(uWho[i].y))); bend += normalize(d + 0.001) * near * 1.5; h *= 1.0 - 0.45 * near; }
        vec3 transformed = aP.xyz + vec3(face.x, 0.0, face.y) * position.x * aR.w + vec3(bend.x, 0.0, bend.y) * h * t * t;
        transformed.y += h * t * (1.0 - 0.28 * dot(bend, bend) * t);
        vG = vec3(t, aR.z, aP.x);
        // Patches of color and cloud shadow are the same over a whole blade, so they are worked out here and not for every dot.
        vLand = vec2(aB, aP.z > -46.0 ? 1.0 : mix(1.0, 0.45, smoothstep(0.50, 0.66, fbm(aP.xz * 0.0052 + vec2(uTime * 0.010, 0.0))) * smoothstep(-46.0, -110.0, aP.z)));`);
    sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vW;', 'varying vec3 vW; varying vec3 vG; varying vec2 vLand;')
      .replace('cloudShade());', 'vLand.y);')
      .replace('#include <map_fragment>', `{ float big = vLand.x;
          vec3 lo = vec3(0.020, 0.040, 0.008), hi = mix(vec3(0.092, 0.148, 0.026), vec3(0.225, 0.215, 0.066), smoothstep(0.35, 0.75, big * 0.8 + vG.y * 0.35));
          if (vG.y > 0.93) hi = vec3(0.42, 0.34, 0.15);
          diffuseColor.rgb = mix(lo, hi, vG.x * (0.6 + 0.4 * vG.x)) * (0.8 + 0.4 * vG.y); }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      // Sun shining through the tips.
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vec3(1.0, 1.05, 0.35) * vG.x * 0.35 * reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.02));\n#include <opaque_fragment>');
  }, 'grass', front);
}
