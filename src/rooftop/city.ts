// Everything past the roof: the sky, downtown in layers, hills, and traffic far below. All shapes are
// original. It is a handful of draw calls: towers are copies of one box, and their windows, lit rooms
// and reflections are worked out on the graphics card, with no textures.
import * as THREE from 'three';
import { SKY_GLSL, SUN_COLOR, skyUniforms } from './light.ts';

/** The same sun as the roof's, turned a little so towers glow on their left side and rest in shade in front. */
const CITY_SUN = new THREE.Vector3(-0.92, 0.3, -0.1).normalize();

/** Street level. The roof is about 100 meters up. */
export const GROUND = -860;

const HAZE = /* glsl */ `
uniform vec3 uCam;
vec3 haze(vec3 c, vec3 wp) {
  vec3 v = wp - uCam; float d = length(v); vec3 dir = v / d;
  vec3 air = skyColor(normalize(vec3(dir.x, 0.035, dir.z)));
  // Thicker near the ground, like evening smog.
  float low = 1.0 + 1.1 * (1.0 - smoothstep(-860.0, 100.0, wp.y));
  float k = 1.0 - exp(-pow(d * 0.00021 * low, 1.25));
  // Near haze is the blue of evening shade. Only far away does it take the color of the glowing sky.
  vec3 cool = vec3(0.075, 0.098, 0.160) + air * 0.20;
  return mix(c, mix(cool, air * 0.80, smoothstep(1200.0, 7500.0, d)), k);
}
`;

const NOISE = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
`;

export function buildSky(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(13000, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms(),
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
${SKY_GLSL}${NOISE}
varying vec3 vD;
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vD);
  vec3 c = skyColor(d);
  if (d.y > 0.004) {
    // Long streaks of high cloud, lit from below by the sun.
    vec2 p = d.xz / (d.y + 0.09);
    float n = fbm(p * vec2(0.55, 1.5) + vec2(3.1, 0.7));
    float k = smoothstep(0.50, 0.78, n) * smoothstep(0.01, 0.12, d.y);
    float side = clamp(dot(normalize(d.xz), normalize(uGlow.xz)) * 0.5 + 0.5, 0.0, 1.0);
    vec3 lit = mix(vec3(0.46, 0.25, 0.26), vec3(2.0, 0.78, 0.24), pow(side, 2.2));
    vec3 cl = mix(vec3(0.105, 0.11, 0.20), lit, smoothstep(0.52, 0.72, fbm(p * vec2(0.55, 1.5) + vec2(3.0, 0.86))));
    c = mix(c, cl, k * 0.72);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

const TOWER_VERT = /* glsl */ `
attribute vec4 aLook; attribute vec3 aTint;
varying vec3 vW, vN, vL, vLN; varying vec4 vLook; varying vec3 vTint; varying float vH;
void main() {
  mat3 m = mat3(instanceMatrix);
  vec3 s = vec3(length(m[0]), length(m[1]), length(m[2]));
  vL = position * s; vLN = normal; vH = s.y;
  vN = normalize(m * (normal / (s * s)));
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz; vLook = aLook; vTint = aTint;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const TOWER_FRAG = /* glsl */ `
${SKY_GLSL}${HAZE}${NOISE}
uniform vec3 uSun, uSunColor;
varying vec3 vW, vN, vL, vLN; varying vec4 vLook; varying vec3 vTint; varying float vH;
void main() {
  vec3 n = normalize(vN);
  float sun = max(dot(n, uSun), 0.0);
  vec3 toCam = normalize(uCam - vW);
  // Light on plain wall: the warm sun on faces turned to it, cool sky on the rest.
  vec3 amb = mix(vec3(0.052, 0.072, 0.128), vec3(0.120, 0.140, 0.225), n.y * 0.5 + 0.5);
  vec3 wall = vTint * (amb * 1.25 + uSunColor * sun * 3.4);
  vec3 c;
  if (n.y > 0.5) {
    c = wall * (0.55 + 0.25 * vn(vW.xz * 0.05));
  } else {
    float u = abs(vLN.x) > 0.5 ? vL.z : vL.x, v = vL.y + vH * 0.5;
    vec2 size = vLook.zw; vec2 q = vec2(u, v) / size; vec2 id = floor(q), f = fract(q);
    vec2 fw = max(fwidth(q), vec2(1e-4));
    float blur = smoothstep(0.35, 0.9, max(fw.x, fw.y));
    // Style: 0 windows cut in stone, 1 glass with thin bars, 2 long bands of glass, 3 a lit office floor.
    vec2 pad = vLook.y < 0.5 ? vec2(0.22, 0.20) : vLook.y < 1.5 ? vec2(0.045, 0.06) : vLook.y < 2.5 ? vec2(0.0, 0.25) : vec2(0.02, 0.07);
    vec2 e = smoothstep(pad - fw, pad + fw, f) * smoothstep(pad - fw, pad + fw, 1.0 - f);
    if (pad.x == 0.0) e.x = 1.0;
    float area = (1.0 - 2.0 * pad.x) * (1.0 - 2.0 * pad.y);
    float win = mix(e.x * e.y, area, blur);
    // A thin upright bar splits each pane, and the wall above throws a shadow on the glass.
    float bar = vLook.y < 0.5 ? smoothstep(0.02, 0.05, abs(f.x - 0.5)) : vLook.y > 1.5 && vLook.y < 2.5 ? smoothstep(0.02, 0.06, abs(fract(q.x) - 0.5) ) : 1.0;
    win *= mix(bar, 0.94, max(blur, smoothstep(0.02, 0.09, fw.x)));
    float shade = mix(smoothstep(0.0, 0.26, 1.0 - pad.y - f.y) * 0.65 + 0.35, 0.8, blur);
    float r = h21(id + vLook.x * 91.7);
    float room = h21(vec2(floor(id.x / 4.0), id.y) + vLook.x * 37.0);
    vec3 refl = skyColor(reflect(-toCam, n) + vec3(0.02 * (r - 0.5), 0.05 * (r - 0.5), 0.0));
    float fres = 0.26 + 0.66 * pow(1.0 - max(dot(toCam, n), 0.0), 3.0);
    vec3 glass = (vec3(0.010, 0.013, 0.020) + refl * fres * (0.65 + 0.5 * r)) * shade;
    float on = step(0.72 + 0.16 * fract(vLook.x * 7.3), r * 0.5 + room * 0.5);
    vec3 lamp = mix(vec3(1.0, 0.42, 0.12), vec3(0.95, 0.66, 0.36), step(0.93, room));
    glass += lamp * on * (0.16 + 0.50 * r) * mix(0.35 + 0.65 * smoothstep(0.15, 0.75, f.y), 0.7, blur);
    // A few panes catch the sun straight on.
    glass += vec3(1.9, 0.80, 0.24) * step(0.955, h21(id * 1.7 + vLook.x * 53.0)) * step(0.5, vLook.y) * (1.0 - step(2.5, vLook.y)) * smoothstep(-300.0, 250.0, vW.y) * 0.55;
    if (vLook.y > 2.5) {
      // Behind the glass: ceiling lights, a paler back wall, and dark shapes of desks and people.
      float ceil = smoothstep(0.80, 0.84, f.y) * (1.0 - smoothstep(0.88, 0.92, f.y)) * step(0.18, f.x) * step(f.x, 0.82);
      float cell = floor(q.x * 3.0), cx = fract(q.x * 3.0) - 0.5, kind = h21(vec2(cell, 5.0));
      // Tables, round-backed chairs, a few plants.
      float desk = step(f.y, 0.17) * step(abs(cx), 0.42);
      desk = max(desk, kind > 0.55 ? 1.0 - step(0.16, length(vec2(cx * 0.9, f.y - 0.2))) : 0.0);
      desk = max(desk, kind < 0.2 ? (1.0 - step(0.17, length(vec2(cx, (f.y - 0.36) * 0.8)) + 0.05 * vn(vec2(q.x * 90.0, f.y * 40.0)))) : 0.0);
      desk = clamp(desk, 0.0, 1.0);
      float dim = 0.35 + 0.65 * step(0.35, h21(vec2(floor(id.x / 2.0), 11.0)));
      glass = refl * fres * 0.6 + vec3(0.20, 0.108, 0.050) * dim * (0.30 + 0.70 * f.y) * (1.0 - 0.7 * desk) + vec3(0.62, 0.38, 0.19) * ceil * dim;
    }
    // Stone: weather streaks, a darker line at every floor, and raised piers that catch the light.
    wall *= 0.74 + 0.42 * vn(vec2(u * 0.07, v * 0.015) + vLook.x * 9.0);
    wall *= mix(1.0 - 0.28 * smoothstep(0.90, 0.97, f.y), 0.97, blur);
    if (vLook.y < 0.5) wall *= mix(1.0 + 0.22 * (1.0 - smoothstep(0.05, 0.09, min(f.x, 1.0 - f.x))), 1.05, blur);
    c = mix(wall, glass, win);
    c *= mix(0.35, 1.0, smoothstep(-860.0, -180.0, vW.y));
  }
  c = haze(c, vW);
  // A veil of evening air over every tower, so the windows are quiet and the fighters stand out in front.
  c = mix(c, vec3(0.30, 0.215, 0.235) + max(c - 0.9, 0.0) * 0.4, 0.36);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface City {
  root: THREE.Group;
  update(t: number, cam: THREE.Vector3): void;
}

/** A tower material whose windows and light match the rest of downtown. Also used under the roof. */
export function towerMaterial(cam: { value: THREE.Vector3 }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ vertexShader: TOWER_VERT, fragmentShader: TOWER_FRAG, uniforms: { ...skyUniforms(), uCam: cam, uSun: { value: CITY_SUN }, uSunColor: { value: SUN_COLOR } } });
}

export interface Block { x: number; y: number; z: number; w: number; h: number; d: number; rot?: number; style?: number; win?: [number, number]; tint?: number }

/** One draw call for any number of boxes with windows. */
export function towers(blocks: Block[], mat: THREE.Material, geo: THREE.BufferGeometry = new THREE.BoxGeometry(1, 1, 1), seed = 1): THREE.InstancedMesh {
  const g = geo.clone();
  const n = blocks.length;
  const look = new Float32Array(n * 4);
  const tint = new Float32Array(n * 3);
  const im = new THREE.InstancedMesh(g, mat, n);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  blocks.forEach((b, i) => {
    o.position.set(b.x, b.y, b.z);
    o.rotation.set(0, b.rot ?? 0, 0);
    o.scale.set(b.w, b.h, b.d);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
    const [ww, wh] = b.win ?? [14, 26];
    look.set([((i * 0.618034 + seed * 0.37) % 1) + 0.01, b.style ?? 0, ww, wh], i * 4);
    c.set(b.tint ?? 0x8d857c);
    tint.set([c.r, c.g, c.b], i * 3);
  });
  g.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4));
  g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  im.frustumCulled = false;
  return im;
}

const TINTS = [0x9a958e, 0x75787f, 0xb5a591, 0x5d6877, 0x86796f, 0xaeb0b0, 0x4b586a, 0x8d857c];

export function buildCity(density: number): City {
  const root = new THREE.Group();
  const cam = { value: new THREE.Vector3() };
  const mat = towerMaterial(cam);
  let s = 20261224;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) >>> 8) / 16777216;
  const boxes: Block[] = [];
  const rounds: Block[] = [];
  const peaks: Block[] = [];
  /** A tower standing on the street with its top at `top`, sometimes with a stepped crown. */
  const tower = (x: number, z: number, w: number, d: number, top: number, style = Math.floor(rnd() * 3), tint = TINTS[Math.floor(rnd() * TINTS.length)], round = false) => {
    const win: [number, number] = style === 1 ? [7 + rnd() * 4, 15] : style === 2 ? [10 + rnd() * 6, 16] : [9 + rnd() * 4, 17];
    const h = top - GROUND;
    const steps = h > 700 && rnd() < 0.65 ? 1 + Math.floor(rnd() * 2) : 0;
    let y = GROUND;
    let ww = w;
    let dd = d;
    let left = h;
    for (let k = 0; k <= steps; k++) {
      const hh = k === steps ? left : left * (0.72 + rnd() * 0.12);
      (round ? rounds : boxes).push({ x, y: y + hh / 2, z, w: ww, h: hh, d: dd, style, win, tint });
      y += hh;
      left -= hh;
      ww *= 0.7 + rnd() * 0.12;
      dd *= 0.7 + rnd() * 0.12;
    }
    if (h > 1050 && rnd() < 0.8) {
      // The tallest towers get a crown: a pyramid, or a drum with a spire.
      const lw = ww / 0.75;
      if (rnd() < 0.5) peaks.push({ x, y: top + lw * 0.45, z, w: lw * 1.36, h: lw * 0.9, d: lw * 1.36, rot: Math.PI / 4, style: 1, win: [9, 9], tint: 0x6f8a86 });
      else rounds.push({ x, y: top + lw * 0.22, z, w: lw * 0.8, h: lw * 0.44, d: lw * 0.8, style: 2, win: [12, 14], tint });
      boxes.push({ x, y: top + lw * 0.9 + 60, z, w: 5, h: 150, d: 5, style: 0, win: [400, 400], tint: 0x5a5c62 });
      return;
    }
    // Machinery and masts on top break up the flat line.
    boxes.push({ x: x + (rnd() - 0.5) * ww * 0.3, y: top + 9, z, w: ww * 0.4, h: 18, d: dd * 0.4, style: 0, win: [400, 400], tint: 0x4c4a4c });
  };

  // Close neighbors: they frame the fight at each side and leave the middle open.
  tower(-330, -520, 170, 170, 96, 0, 0xa58e78);
  tower(-560, -900, 220, 200, 250, 1, 0x5f6975);
  tower(430, -640, 190, 180, 40, 2, 0x8d8a86);
  tower(640, -1000, 230, 210, 330, 0, 0x94765f);
  tower(150, -1050, 150, 150, -70, 0, 0x9b9184);
  tower(-120, -1300, 190, 170, -30, 2, 0x77716c);

  // Three original landmarks for the skyline: a round glass tower, a stepped stone one, a slim blade.
  tower(-420, -2300, 260, 260, 760, 1, 0x4f6272, true);
  tower(330, -2700, 240, 220, 560, 0, 0xc2ab8e);
  tower(-900, -2600, 200, 260, 900, 1, 0x566a78);
  // The heart of downtown: tall, varied, broken by one open avenue so the eye runs to the hills.
  const avenue = (x: number, z: number, half: number) => Math.abs(x - (60 + (z + 1000) * -0.055)) < half + 120;
  for (let i = 0; i < 110 * density; i++) {
    const z = -1500 - rnd() * 2900;
    const x = (rnd() * 2 - 1) * (500 - z * 0.42);
    const w = 110 + rnd() * 130;
    if (avenue(x, z, w / 2)) continue;
    const core = Math.exp(-(((x + z * -0.12 + 260) / 900) ** 2));
    const top = GROUND + 300 + rnd() * 460 + core * (300 + rnd() * 620);
    tower(x, z, w, 100 + rnd() * 120, top, undefined, undefined, core > 0.6 && rnd() < 0.16);
  }
  // Out to the edge of sight: low, wide, half lost in haze.
  for (let i = 0; i < 190 * density; i++) {
    const z = -4500 - rnd() * 4800;
    const x = (rnd() * 2 - 1) * (600 - z * 0.44);
    if (avenue(x, z, 60)) continue;
    boxes.push({ x, y: GROUND + 100, z, w: 160 + rnd() * 260, h: 200 + rnd() * rnd() * 760, d: 160 + rnd() * 200, style: Math.floor(rnd() * 3), win: [14, 20], tint: TINTS[Math.floor(rnd() * TINTS.length)] });
  }
  root.add(towers(boxes, mat));
  if (rounds.length) root.add(towers(rounds, mat, new THREE.CylinderGeometry(0.5, 0.5, 1, 28), 5));

  if (peaks.length) root.add(towers(peaks, mat, new THREE.CylinderGeometry(0.02, 0.5, 1, 4), 9));

  // Street level: dark ground, a lit avenue, and a freeway crossing it.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(16000, 11000).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { ...skyUniforms(), uCam: cam },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${SKY_GLSL}${HAZE}${NOISE} varying vec3 vW; void main(){
        float ave = 60.0 + (vW.z + 1000.0) * -0.055; float road = 1.0 - smoothstep(62.0, 70.0, abs(vW.x - ave));
        vec2 g = abs(fract(vW.xz / vec2(420.0, 520.0)) - 0.5); float grid = 1.0 - smoothstep(0.03, 0.05, min(g.x, g.y));
        vec3 c = mix(vec3(0.050,0.048,0.058), vec3(0.075,0.070,0.078), max(road, grid)) + vec3(0.42,0.23,0.10) * max(road, grid) * 0.22;
        c += vec3(0.05,0.045,0.04) * vn(vW.xz * 0.01);
        gl_FragColor = vec4(haze(c, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  ground.position.set(0, GROUND, -5600);
  root.add(ground);

  // Hills behind the city: three ridges, each paler than the last.
  for (const [z, high, k] of [[-9800, 640, 1], [-11000, 980, 2], [-12200, 1350, 3]] as const) {
    const pts: number[] = [];
    const idx: number[] = [];
    const N = 120;
    for (let i = 0; i <= N; i++) {
      const x = (i / N - 0.5) * 17000;
      const a = x * 0.0011 + k * 2.7;
      const y = high * (0.55 + 0.24 * Math.sin(a) + 0.13 * Math.sin(a * 2.7 + 1) + 0.06 * Math.sin(a * 7.3) + 0.03 * Math.sin(a * 19));
      pts.push(x, GROUND + 260 + y * 0.9, z, x, GROUND - 50, z);
      if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setIndex(idx);
    root.add(new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...skyUniforms(), uCam: cam },
      vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.0); }',
      fragmentShader: `${SKY_GLSL}${HAZE}${NOISE} varying vec3 vW; void main(){ // Folds in the hillside: sunlit on their left, blue in shade.
        float fold = vn(vec2(vW.x * 0.0042 + vW.y * 0.0016, vW.y * 0.0009 + vW.z)) + 0.5 * vn(vec2(vW.x * 0.013 + vW.y * 0.006, vW.z));
        vec3 rock = mix(vec3(0.030, 0.038, 0.080), vec3(0.62, 0.27, 0.12), smoothstep(0.75, 1.25, fold));
        gl_FragColor = vec4(haze(rock, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    })));
  }

  // Traffic: two streams down the avenue, and a freeway curving past on the right.
  const cars = Math.round(300 * density);
  const cp = new Float32Array(cars * 3);
  const cl = new Float32Array(cars * 4);
  for (let i = 0; i < cars; i++) {
    const free = i % 2;
    cl.set([rnd(), i % 4 < 2 ? 1 : -1, free, rnd()], i * 4);
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.BufferAttribute(cp, 3));
  cg.setAttribute('aCar', new THREE.BufferAttribute(cl, 4));
  const time = { value: 0 };
  const px = { value: 1 };
  const traffic = new THREE.Points(cg, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uT: time, uPx: px },
    vertexShader: /* glsl */ `attribute vec4 aCar; uniform float uT, uPx; varying vec3 vC;
      void main() {
        float dir = aCar.y; float k = fract(aCar.x + dir * uT * (0.0035 + 0.0012 * aCar.w));
        vec3 p;
        if (aCar.z < 0.5) { float z = mix(-8800.0, -1100.0, k); p = vec3(60.0 + (z + 1000.0) * -0.055 + dir * (18.0 + 22.0 * step(0.5, aCar.w)), ${GROUND + 4}.0, z); }
        else { float a = mix(-1.0, 1.0, k); p = vec3(a * 3800.0, ${GROUND + 190}.0 + 40.0 * a, -3300.0 + 700.0 * a * a + dir * 26.0 + 14.0 * step(0.5, aCar.w)); }
        // Toward us: white headlights. Away: red tail lights.
        bool head = aCar.z < 0.5 ? dir > 0.0 : dir > 0.0;
        vC = head ? vec3(1.0, 0.86, 0.62) * 1.5 : vec3(1.0, 0.12, 0.06) * 1.2;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vC *= exp(mv.z * 0.00011);
        gl_PointSize = clamp(uPx * 9500.0 / -mv.z, 1.6, 7.0);
      }`,
    fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC * smoothstep(0.5, 0.05, d), 1.0);
      #include <colorspace_fragment>
    }`.replace('smoothstep(0.5, 0.05, d)', '(1.0 - smoothstep(0.05, 0.5, d))'),
  }));
  traffic.frustumCulled = false;
  root.add(traffic);
  // The freeway deck itself.
  const deck: Block[] = [];
  for (let i = 0; i < 40; i++) {
    const a = -1 + (i + 0.5) / 20;
    deck.push({ x: a * 3800, y: GROUND + 180 + 40 * a, z: -3300 + 700 * a * a, w: 206, h: 14, d: 110, rot: -Math.atan2(1400 * a, 3800), style: 0, win: [900, 900], tint: 0x6d6862 });
  }
  root.add(towers(deck, mat, undefined, 3));

  // Red warning lights on the tallest roofs, blinking slowly.
  const tops = boxes.filter((b) => b.y + b.h / 2 > 150 && b.z < -800).slice(0, 26);
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(tops.flatMap((b) => [b.x, b.y + b.h / 2 + 6, b.z]), 3));
  const beacons = new THREE.Points(bg, new THREE.PointsMaterial({ color: 0xff3018, size: 4, sizeAttenuation: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  root.add(beacons);

  return {
    root,
    update(t, c) {
      cam.value.copy(c);
      time.value = t / 60;
      (beacons.material as THREE.PointsMaterial).opacity = 0.25 + 0.75 * Math.max(0, Math.sin(t * 0.035)) ** 3;
    },
  };
}
