// The "Letters" look: the 3D scene drawn as rows of small letters on a black ground.
//
// How it works, in three steps:
// 1. The 3D scene is drawn into a small hidden picture, a few pixels per letter cell.
// 2. The screen is cut into a grid of cells. Each cell reads its piece of that picture and picks a
//    letter by brightness: a dot or a dash where it is dark, a heavy letter like M where it is bright.
//    The letter keeps a little of the scene's color, so each fighter is still told apart.
// 3. Where the scene is empty, the cell shows the background: a wider grid of dim symbols
//    (+ - < > = ~) that drift sideways row by row, and here and there a cloud of faint letters.
//
// Hit sparks, trails and shots come in as a second small picture and turn into bright symbols.
import * as THREE from 'three';
import { MONO, fonts } from '../render/fonts.ts';

/** Letters for the scene, from the darkest part to the brightest. */
const RAMP = '.:-~=+jfraohmNHM';
/** Symbols for the empty background. */
const SYMBOLS = '+-<>=~;,';
/** Symbols for hit sparks, trails and shots. */
const SPARKS = '*x#/';
const CHARS = RAMP + SYMBOLS + SPARKS;

/** Width of a letter cell as a share of its height. */
export const CELL_ASPECT = 0.56;

let atlas: THREE.CanvasTexture | null = null;
let atlasFor = -1;

/** One row of every character, white on clear, for the shader to copy letters from. */
function glyphs(): THREE.CanvasTexture {
  if (atlas && atlasFor === fonts.version) return atlas;
  const ch = 64;
  const cw = Math.round(ch * CELL_ASPECT);
  const c = atlas?.image instanceof HTMLCanvasElement ? atlas.image : document.createElement('canvas');
  c.width = cw * CHARS.length;
  c.height = ch;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.font = `500 ${Math.round(ch * 0.86)}px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...CHARS].forEach((s, i) => g.fillText(s, i * cw + cw / 2, ch * 0.52));
  if (!atlas) {
    atlas = new THREE.CanvasTexture(c);
    atlas.minFilter = THREE.LinearFilter;
    atlas.magFilter = THREE.LinearFilter;
    atlas.generateMipmaps = false;
  }
  atlas.needsUpdate = true;
  atlasFor = fonts.version;
  return atlas;
}

const VERT = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tScene;  // fighters
uniform sampler2D tBack;   // the stage
uniform float uBack;       // 1 when there is a stage picture
uniform sampler2D tFx;
uniform sampler2D tAtlas;
uniform vec2 uOrigin;   // bottom-left corner of the drawing area, in screen pixels
uniform vec2 uSize;     // size of the drawing area
uniform vec2 uCell;     // size of one letter cell
uniform vec2 uUv;       // the share of the hidden picture that is in use
uniform vec2 uTexel;    // one pixel of the hidden picture
uniform float uTime;
uniform float uSeed;
uniform float uBg;      // 1 draws the background field, 0 leaves empty cells clear
uniform float uFx;      // 1 when there is a picture of sparks and shots
uniform float uDim;     // 0..1 darkens the scene (the slow-motion KO moment)
uniform vec3 uTint;     // the stage's own color, used faintly in the background
const float N = ${CHARS.length}.0;
const float RAMP = ${RAMP.length}.0;
const float SYM = ${SYMBOLS.length}.0;
const float SPK = ${SPARKS.length}.0;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 1.7) * 0.15;
}
float glyph(float index, vec2 f) {
  if (f.x < 0.0 || f.x > 1.0 || f.y < 0.0 || f.y > 1.0) return 0.0;
  return texture2D(tAtlas, vec2((index + f.x) / N, 1.0 - f.y)).a;
}

void main() {
  // p counts from the top-left corner of the drawing area, so the grid stays still when the window grows.
  vec2 p = vec2(gl_FragCoord.x - uOrigin.x, uOrigin.y + uSize.y - gl_FragCoord.y);
  vec2 cell = floor(p / uCell);
  vec2 f = fract(p / uCell);
  vec2 uv = (cell + 0.5) * uCell / uSize;
  uv = vec2(uv.x, 1.0 - uv.y);
  vec2 suv = clamp(uv, 0.0, 1.0) * uUv;

  // The fighters in this cell: the average of the few pixels under it.
  vec4 s = 0.5 * (texture2D(tScene, suv + vec2(0.0, uTexel.y)) + texture2D(tScene, suv - vec2(0.0, uTexel.y)));
  float cov = s.a;
  vec3 col = s.rgb / max(cov, 0.001);
  col = col / (1.0 + 0.35 * col);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  float top = max(col.r, max(col.g, col.b));
  float lum = dot(col, vec3(0.3, 0.55, 0.15));
  float solid = smoothstep(0.04, 0.45, cov);
  // A fighter is never dim, even in dark clothes: light and shade only move it within the bright letters.
  float v = clamp(0.4 + 0.7 * pow(mix(lum, top, 0.5), 0.8), 0.0, 1.0) * (0.3 + 0.7 * solid);
  // Mostly white letters, with a good part of the surface's own color, so fighters are told apart.
  vec3 hue = mix(vec3(1.0), col / max(top, 0.001), 0.72);
  float idx = floor(v * (RAMP - 0.01));
  float ink = glyph(idx, f);
  vec3 scene = hue * (ink * (0.35 + 0.85 * v) + 0.2 * v) * step(0.02, cov);

  // The stage: the same idea, but grey and dimmer, so it sits behind the fighters.
  if (uBack > 0.5) {
    vec4 b = 0.5 * (texture2D(tBack, suv + vec2(0.0, uTexel.y)) + texture2D(tBack, suv - vec2(0.0, uTexel.y)));
    float bcov = b.a;
    vec3 bc = b.rgb / max(bcov, 0.001);
    bc = pow(clamp(bc / (1.0 + 0.35 * bc), 0.0, 1.0), vec3(1.0 / 2.2));
    float bsolid = smoothstep(0.04, 0.45, bcov);
    float bv = clamp(pow(dot(bc, vec3(0.3, 0.55, 0.15)), 0.85) * (0.35 + 0.65 * bsolid) * 0.95, 0.0, 1.0);
    // The lit top of the ground stays clear; its shaded face sinks to a few dots.
    bv = clamp(pow(bv, 1.6) * 1.7, 0.0, 1.0) * (1.0 - 0.6 * uDim);
    float bInk = glyph(floor(bv * (RAMP - 0.01)), f);
    vec3 stage = vec3(bInk * (0.25 + 0.75 * bv) + 0.1 * bv + 0.015) * step(0.02, bcov);
    scene = mix(stage, scene, solid);
    solid = max(solid, bsolid);
    cov = max(cov, bcov);
  }

  vec3 outc = vec3(0.0);
  float alpha = 0.0;
  if (uBg > 0.5) {
    // Background: wide cells of dim symbols. Each row drifts at its own slow speed.
    vec2 big = uCell * 4.0;
    vec2 q = p / big;
    float row = floor(q.y);
    float speed = (hash(vec2(row, uSeed)) - 0.5) * 0.5;
    q.x += uTime * speed + hash(vec2(uSeed, row)) * 40.0;
    vec2 qc = floor(q);
    vec2 qf = fract(q);
    float h = hash(qc + uSeed);
    float sym = floor(hash(qc * 1.7 + 3.1 + uSeed) * SYM);
    float on = step(h, 0.62);
    float blink = 0.5 + 0.5 * sin(uTime * (0.4 + h * 1.4) + h * 40.0);
    float bInk = glyph(RAMP + sym, (qf - 0.5) * 1.7 + 0.5) * on;
    vec3 back = mix(vec3(1.0), uTint, 0.35) * bInk * (0.1 + 0.16 * h + 0.07 * blink);
    // Clouds of small letters, thicker toward the top of the screen.
    float n = fbm(vec2(p.x, p.y * 1.5) / uSize.y * 2.6 + vec2(uTime * 0.008 + uSeed * 3.0, uSeed));
    n += (1.0 - p.y / uSize.y) * 0.16 - 0.06;
    float m = smoothstep(0.68, 0.86, n);
    if (m > 0.0) {
      float pick = hash(cell + floor(uTime * 0.6 + hash(cell) * 5.0));
      float li = 6.0 + floor(pick * (RAMP - 6.0));
      float lInk = glyph(li, f);
      back = mix(back, mix(vec3(1.0), uTint, 0.25) * lInk * (0.07 + 0.3 * m * hash(cell + 9.0)), smoothstep(0.0, 0.25, m));
    }
    back *= 1.0 - 0.75 * uDim;
    outc = vec3(0.055) + back * (1.0 - solid) + scene;
    // The body of a thing is a shade darker than the ground, so its outline reads as a shape.
    outc -= 0.03 * solid;
    alpha = 1.0;
  } else {
    outc = scene;
    alpha = clamp(max(scene.r, max(scene.g, scene.b)) * 1.6 + solid * 0.7, 0.0, 1.0);
  }

  if (uFx > 0.5) {
    vec4 e = texture2D(tFx, clamp(uv, 0.0, 1.0));
    vec3 ec = e.rgb * e.a;
    float el = max(ec.r, max(ec.g, ec.b));
    // Only the bright heart of a spark becomes symbols; its soft glow is left out.
    if (el > 0.14) {
      float pick = hash(cell + floor(uTime * 9.0));
      float eInk = glyph(RAMP + SYM + floor(pick * SPK), f);
      float k = smoothstep(0.14, 0.45, el);
      outc += mix(vec3(1.0), ec / el, 0.8) * eInk * k * min(1.0, 0.4 + el) + ec * 0.12 * k;
    }
  }
  gl_FragColor = vec4(clamp(outc, 0.0, 1.0), alpha);
}`;

export interface AsciiOpts {
  /** The drawing area on the canvas, in device pixels, counted from the bottom-left corner. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Height of one letter cell in device pixels. */
  cell: number;
  /** Time in seconds, for the drifting background. */
  time: number;
  /** Draw the background field of symbols. Off leaves empty cells clear. */
  bg: boolean;
  /** A number that gives each stage its own background pattern. */
  seed?: number;
  tint?: THREE.Color;
  /** A small picture of sparks, trails and shots, covering the same area. */
  fx?: THREE.Texture | null;
  /** 0..1 darkens everything but the sparks. */
  dim?: number;
  /** Lay the letters over what is already drawn (one letter fighter in a 3D match) instead of replacing it. */
  over?: boolean;
}

export class AsciiPass {
  private rt: THREE.WebGLRenderTarget;
  private back: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: THREE.ShaderMaterial;
  private clear = new THREE.Color();

  constructor() {
    this.rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.back = this.rt.clone();
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.NoBlending,
      uniforms: {
        tScene: { value: this.rt.texture },
        tBack: { value: this.back.texture },
        uBack: { value: 0 },
        tFx: { value: null },
        tAtlas: { value: null },
        uOrigin: { value: new THREE.Vector2() },
        uSize: { value: new THREE.Vector2() },
        uCell: { value: new THREE.Vector2() },
        uUv: { value: new THREE.Vector2() },
        uTexel: { value: new THREE.Vector2() },
        uTime: { value: 0 },
        uSeed: { value: 0 },
        uBg: { value: 1 },
        uFx: { value: 0 },
        uDim: { value: 0 },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  /**
   * Draw `scene` as letters into the given area of the canvas. Pass a null scene for the background alone.
   * `split` is for a match: it is called with false to show only the stage, then with true to show
   * only the fighters, so each gets its own picture and its own treatment. Without it the whole
   * scene is treated as fighters.
   */
  render(gl: THREE.WebGLRenderer, scene: THREE.Scene | null, camera: THREE.Camera | null, o: AsciiOpts, split?: (fighters: boolean) => void): void {
    const ch = Math.max(4, Math.round(o.cell));
    const cw = Math.max(2, Math.round(ch * CELL_ASPECT));
    // The hidden picture has 2 pixels across and 4 down for each cell, so thin limbs do not flicker.
    const rw = Math.max(2, Math.ceil(o.w / cw) * 2);
    const rh = Math.max(2, Math.ceil(o.h / ch) * 4);
    if (rw > this.rt.width || rh > this.rt.height) {
      const nw = Math.max(rw, this.rt.width);
      const nh = Math.max(rh, this.rt.height);
      this.rt.setSize(nw, nh);
      this.back.setSize(nw, nh);
    }

    const oldTarget = gl.getRenderTarget();
    const oldAlpha = gl.getClearAlpha();
    gl.getClearColor(this.clear);
    // A hidden picture keeps its own drawing area; only the part in use is cleared and drawn.
    gl.setClearColor(0x000000, 0);
    for (const target of split ? [this.back, this.rt] : [this.rt]) {
      target.viewport.set(0, 0, rw, rh);
      target.scissor.set(0, 0, rw, rh);
      target.scissorTest = true;
      gl.setRenderTarget(target);
      gl.clear();
      split?.(target === this.rt);
      if (scene && camera) gl.render(scene, camera);
    }
    gl.setRenderTarget(oldTarget);
    gl.setClearColor(this.clear, oldAlpha);

    const u = this.mat.uniforms;
    u.tAtlas.value = glyphs();
    u.uBack.value = split ? 1 : 0;
    u.tFx.value = o.fx ?? null;
    u.uFx.value = o.fx ? 1 : 0;
    u.uOrigin.value.set(o.x, o.y);
    u.uSize.value.set(o.w, o.h);
    u.uCell.value.set(cw, ch);
    u.uUv.value.set(rw / this.rt.width, rh / this.rt.height);
    u.uTexel.value.set(1 / this.rt.width, 1 / this.rt.height);
    u.uTime.value = o.time;
    u.uSeed.value = o.seed ?? 0;
    u.uBg.value = o.bg ? 1 : 0;
    u.uDim.value = o.dim ?? 0;
    if (o.tint) u.uTint.value.copy(o.tint);
    else u.uTint.value.setRGB(1, 1, 1);
    // setViewport and setScissor count in CSS pixels times the pixel ratio; undo that so the area is exact.
    const pr = gl.getPixelRatio();
    gl.setScissorTest(true);
    gl.setViewport(o.x / pr, o.y / pr, o.w / pr, o.h / pr);
    gl.setScissor(o.x / pr, o.y / pr, o.w / pr, o.h / pr);
    // Over a drawn scene the letters are added on top and their dark backing dims what is behind.
    this.mat.blending = o.over ? THREE.CustomBlending : THREE.NoBlending;
    this.mat.blendSrc = THREE.OneFactor;
    this.mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    this.mat.blendSrcAlpha = THREE.OneFactor;
    this.mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    const oldAuto = gl.autoClear;
    gl.autoClear = false;
    gl.render(this.quadScene, this.quadCam);
    gl.autoClear = oldAuto;
    gl.setScissorTest(false);
  }
}
