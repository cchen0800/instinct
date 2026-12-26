// What becomes of a body that was knocked out over the top, on the lifelike maps. Either it tumbles away into the
// distance and ends as a twinkle, or it slams into the screen and slides down it. Only a picture: the fighter is
// already out, and comes back when the rules say so. The last fighter out gets the plain burst, as the match is over.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { type Part, sheet } from './warmup.ts';
import type { Match } from '../sim/match.ts';
import type { SimEvent } from '../sim/types.ts';
import { rgba } from '../render/colors.ts';
import { CLEAR, FALL } from './glass.ts';
import type { Backdrop } from './lens.ts';

/** Steps: how long the body flies away, the twinkle after it, when it meets the glass, and when it is gone from it. */
export const AWAY = 46, SMACK = 13;
const TWINKLE = 24, SLID = SMACK + CLEAR;

interface Item { i: number; way: 'sky' | 'screen'; age: number; from: number; side: number; seed: number; color: string }
/**
 * Where to draw a body: its middle as a share of the screen, its size in screen heights, and how solid it is.
 * roll, pitch, yaw: how the camera stands round it. far: how far off that camera is; close by, hands and face look large.
 */
export interface FarBody { i: number; x: number; y: number; size: number; roll: number; pitch: number; yaw: number; far: number; k: number; /** thrown at the screen, arms and legs wide */ sprawl: boolean }

export interface Pane { n: number; x: number; y: number; color: string }
const GLASS_Y = 0.5, GLASS_X = (f: Item): number => 0.5 - f.side * 0.08;

export type KoEvent = Extract<SimEvent, { t: 'ko' }>;
/** Which of the two it will be, or null for the burst at the edge. The sound asks too, so both always agree. */
export function flungWay(m: Match, e: KoEvent): Item['way'] | null {
  if (e.side !== 'top' || m.fighters[e.v].stocks <= 0) return null;
  return (e.v + m.frame) % 5 < 2 ? 'screen' : 'sky';
}

export class Flung {
  private list: Item[] = [];

  clear(): void {
    this.list.length = 0;
  }
  /** x: where the fighter left, as a share of the screen's width. */
  add(m: Match, e: KoEvent, x: number, color: string): 'sky' | 'screen' | null {
    const way = flungWay(m, e);
    if (way) this.list.push({ i: e.v, way, age: 0, from: Math.min(0.82, Math.max(0.18, x)), side: x < 0.5 ? 1 : -1, seed: m.frame % 97, color });
    return way;
  }
  /** Returns true on the step a body meets the glass. */
  tick(): boolean {
    let hit = false;
    for (const f of this.list) if (++f.age === SMACK && f.way === 'screen') hit = true;
    this.list = this.list.filter((f) => f.age < (f.way === 'sky' ? AWAY + TWINKLE : SLID));
    return hit;
  }

  private sky(f: Item, n: number): { x: number; y: number; size: number } {
    // As a thing thrown far away looks: quick at first, then hardly moving, close to the line of the sky.
    const u = Math.min(1, n / AWAY), far = 1 / (1 + 9 * u ** 1.7);
    return { x: f.from + f.side * 0.2 * (1 - far), y: 0.13 - 0.38 * far + 0.02 * Math.sin(u * Math.PI), size: 0.7 * far };
  }

  places(part: number): FarBody[] {
    const out: FarBody[] = [];
    for (const f of this.list) {
      const n = f.age + part - 1;
      if (f.way === 'sky') {
        const spin = 0.4 * n - 0.0022 * n * n;
        if (n < AWAY) out.push({ i: f.i, ...this.sky(f, n), roll: f.side * spin, pitch: spin * 0.55, yaw: spin * 0.3, far: 72, k: Math.min(1, n / 2), sprawl: false });
      } else if (n < SMACK) {
        const u = n / SMACK, near = 1 / (1 + 7 * (1 - u) ** 1.2), left = 1 - u;
        out.push({ i: f.i, x: f.from + (GLASS_X(f) - f.from) * near, y: -0.08 + (GLASS_Y + 0.08) * near, size: 1.2 * near, roll: f.side * left * 4.6, pitch: -left * 3.4, yaw: 0.62 + left * 2.2, far: 72 - 44 * u * u, k: 1, sprawl: true });
      } else {
        // Flat against it, a moment of rest, a slow slide, and then it drops away with the pane.
        const q = n - SMACK, slip = Math.max(0, q - 8), drop = Math.max(0, q - FALL + 2), give = Math.exp(-q / 3) * Math.cos(q * 0.9);
        out.push({ i: f.i, x: GLASS_X(f), y: GLASS_Y + 0.0012 * slip + 0.0021 * drop * drop, size: 1.2 + 0.12 * give - 0.004 * drop, roll: f.side * (-0.006 * slip - 0.016 * drop), pitch: 0.10 * give + 0.02 * drop, yaw: 0.62, far: 28 + 6 * (1 - give) * 0.4, k: 1, sprawl: true });
      }
    }
    return out;
  }

  /** The pane of glass while it is broken: steps since the blow, where it landed, and its color. */
  pane(part: number): Pane | null {
    const f = this.list.find((q) => q.way === 'screen' && q.age >= SMACK);
    return f ? { n: f.age - SMACK + part, x: GLASS_X(f), y: GLASS_Y, color: f.color } : null;
  }

  /** The light around them: a trail and a twinkle in the sky, or the flash of the blow against the glass. */
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number, part: number): void {
    for (const f of this.list) {
      const n = f.age + part - 1;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      if (f.way === 'sky') {
        ctx.globalCompositeOperation = 'lighter';
        if (n > 1 && n < AWAY + 10) {
          for (let i = 0; i < 14; i++) {
            const a = n - i * 0.9, b = a - 0.9;
            if (b < 0 || a > AWAY) continue;
            const p = this.sky(f, a), q = this.sky(f, b);
            ctx.strokeStyle = rgba(i < 3 ? '#ffffff' : f.color, 0.42 * (1 - i / 14) * (n > AWAY ? 1 - (n - AWAY) / 10 : 1));
            ctx.lineWidth = Math.max(1, p.size * H * 0.13 * (1 - i / 14));
            ctx.beginPath();
            ctx.moveTo(p.x * W, p.y * H);
            ctx.lineTo(q.x * W, q.y * H);
            ctx.stroke();
          }
        }
        const v = (n - AWAY + 2) / TWINKLE;
        if (v > 0 && v < 1) {
          const p = this.sky(f, AWAY), r = H * 0.13 * Math.sin(Math.PI * v ** 0.55), a = 1 - v * v;
          ctx.translate(p.x * W, p.y * H);
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.75 + 1);
          g.addColorStop(0, rgba('#ffffff', 0.95 * a));
          g.addColorStop(0.2, rgba(f.color, 0.55 * a));
          g.addColorStop(1, rgba(f.color, 0));
          ctx.fillStyle = g;
          ctx.fillRect(-r - 1, -r - 1, r * 2 + 2, r * 2 + 2);
          ctx.rotate(0.35 * v);
          ctx.fillStyle = rgba('#ffffff', a);
          for (let i = 0; i < 8; i++) {
            ctx.rotate(Math.PI / 4);
            const l = r * (i % 2 ? 0.42 : 1.15), w = r * 0.05 + 0.6;
            ctx.beginPath();
            ctx.moveTo(-w, 0);
            ctx.lineTo(0, -l);
            ctx.lineTo(w, 0);
            ctx.fill();
          }
        }
      } else if (n >= SMACK && n < SMACK + 6) {
        ctx.fillStyle = rgba('#ffffff', 0.45 * (1 - (n - SMACK) / 6));
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }
  }
}

const SIZE = 1024, LAYER = 1;

/** Draws one body by itself, cut out, and lays it over the finished picture at any place, size and turn. */
export class FarView {
  private target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
  private cam = new THREE.PerspectiveCamera(20, 1, 10, 200);
  private mat: THREE.ShaderMaterial;
  private quad: FullScreenQuad;
  private turn = new THREE.Euler();

  constructor(look: Backdrop) {
    this.cam.layers.set(LAYER);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: this.target.texture }, uAt: { value: new THREE.Vector4() }, uK: { value: 1 } },
      vertexShader: 'uniform vec4 uAt; varying vec2 v; void main(){ v = uv; gl_Position = vec4(uAt.xy + position.xy * uAt.zw, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `uniform sampler2D t; uniform float uK; varying vec2 v;
        vec3 aces(vec3 c) { return clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
        void main(){
          vec4 o = texture2D(t, v);
          float a = clamp(o.a, 0.0, 1.0);
          if (a < 0.004) discard;
          vec3 c = pow(aces(o.rgb / a * ${look.exposure.toFixed(3)} * 0.85), vec3(1.0 / 2.2));
          gl_FragColor = vec4(c, a * uK);
        }`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  parts(): Part[] {
    return [{ what: sheet(this.mat), to: null }];
  }

  draw(gl: THREE.WebGLRenderer, scene: THREE.Scene, body: THREE.Object3D, x: number, y: number, at: FarBody, aspect: number): void {
    body.traverse((o) => o.layers.enable(LAYER));
    // The camera goes round the body, which itself stays where it was: that is how it tumbles.
    this.cam.quaternion.setFromEuler(this.turn.set(at.pitch, at.yaw, at.roll, 'YXZ'));
    this.cam.position.set(0, 0, at.far).applyQuaternion(this.cam.quaternion);
    this.cam.position.x += x;
    this.cam.position.y += y;
    this.cam.fov = (2 * Math.atan(12.7 / at.far) * 180) / Math.PI;
    this.cam.near = Math.max(1, at.far - 26);
    this.cam.far = at.far + 40;
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
    const { background } = scene, shadows = gl.shadowMap.autoUpdate, auto = gl.autoClear, alpha = gl.getClearAlpha();
    const color = gl.getClearColor(new THREE.Color());
    gl.shadowMap.autoUpdate = false;
    scene.background = null;
    gl.setRenderTarget(this.target);
    gl.setClearColor(0, 0);
    gl.clear();
    gl.autoClear = false;
    gl.render(scene, this.cam);
    scene.background = background;
    gl.setClearColor(color, alpha);
    gl.shadowMap.autoUpdate = shadows;
    gl.setRenderTarget(null);
    this.mat.uniforms.uAt.value.set(at.x * 2 - 1, 1 - at.y * 2, at.size / aspect, at.size);
    this.mat.uniforms.uK.value = at.k;
    this.quad.render(gl);
    gl.autoClear = auto;
  }
}
