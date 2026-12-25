// The neon city's sky, haze and rain. Every surface fades into the same haze, so near and far agree.
import * as THREE from 'three';

export const NOISE = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;

/** The color of thick air in a direction: teal on the left, warm rose on the right, brighter near the streets. */
export const AIR = /* glsl */ `
vec3 airColor(vec3 d) {
  float side = smoothstep(-0.45, 0.45, d.x);
  vec3 lo = mix(vec3(0.034, 0.112, 0.148), vec3(0.205, 0.082, 0.088), side);
  vec3 hi = mix(vec3(0.012, 0.030, 0.052), vec3(0.036, 0.020, 0.046), side);
  return mix(lo, hi, smoothstep(-0.12, 0.55, d.y));
}
vec3 inAir(vec3 c, vec3 wp, vec3 cam) {
  vec3 v = wp - cam; float d = length(v);
  float low = 1.0 + 2.2 * (1.0 - smoothstep(-520.0, 60.0, wp.y));
  float k = 1.0 - exp(-pow(max(d - 170.0, 0.0) * 0.00040 * low, 1.1));
  return mix(c, airColor(v / d), k);
}`;

/** Make a standard material fade into the city's haze. */
export function hazy<T extends THREE.Material>(m: T, extra?: (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }) => void): T {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAir;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      vAir = (modelMatrix * wp).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAir;\n${AIR}`).replace('#include <opaque_fragment>', 'outgoingLight = inAir(outgoingLight, vAir, cameraPosition);\n#include <opaque_fragment>');
    extra?.(s);
  };
  m.customProgramCacheKey = () => 'hazy' + (extra?.toString() ?? '');
  return m;
}

export function nightSky(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(13000, 40, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${NOISE}${AIR} varying vec3 vD; void main(){ vec3 d = normalize(vD); vec3 c = airColor(d);
      // Low cloud, lit from below by the city.
      if (d.y > 0.01) { vec2 p = d.xz / (d.y + 0.16); float n = fbm(p * 1.3 + 4.0); c = mix(c, c * 2.6 + vec3(0.020, 0.014, 0.020), smoothstep(0.42, 0.80, n) * smoothstep(0.02, 0.2, d.y)); }
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

/** Thin rain, moved entirely on the graphics card, in a box that follows the camera. */
export function rain(count: number): { mesh: THREE.Mesh; time: { value: number }; eye: { value: THREE.Vector3 } } {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index;
  g.setAttribute('position', q.attributes.position);
  const a = new Float32Array(count * 4);
  for (let i = 0; i < a.length; i++) a[i] = Math.random();
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = count;
  const time = { value: 0 };
  const eye = { value: new THREE.Vector3() };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: time, uEye: eye },
    vertexShader: `attribute vec4 aR; uniform float uT; uniform vec3 uEye; varying vec2 vU; varying vec3 vC;
      void main(){ vec3 b = vec3(190.0, 130.0, 170.0); vec3 p = aR.xyz * b; p.y -= uT * (150.0 + 60.0 * aR.w); p.x -= uT * 9.0;
      p = mod(p - vec3(uEye.xy, 0.0) + b * 0.5, b) - b * 0.5 + vec3(uEye.xy, -b.z * 0.36);
      vU = position.xy; p += vec3(position.x * 0.09 + position.y * 0.30, position.y * (4.0 + 3.0 * aR.w), 0.0);
      vC = mix(vec3(0.35, 0.65, 0.80), vec3(0.85, 0.55, 0.60), smoothstep(-60.0, 60.0, p.x - uEye.x)) * (0.10 + 0.16 * aR.w);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'varying vec2 vU; varying vec3 vC; void main(){ gl_FragColor = vec4(vC * (1.0 - abs(vU.x) * 2.0) * (0.5 - abs(vU.y)) * 2.0, 1.0); }',
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  return { mesh, time, eye };
}
