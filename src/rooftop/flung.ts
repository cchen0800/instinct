// What becomes of a body that was knocked out over the top, on the lifelike maps. Either it tumbles away into the
// distance and ends as a twinkle, or it slams into the screen and slides down it. Only a picture: the fighter is
// already out, and comes back when the rules say so. The last fighter out gets the plain burst, as the match is over.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Match } from '../sim/match.ts';
import type { SimEvent } from '../sim/types.ts';
import { rgba } from '../render/colors.ts';
import type { Backdrop } from './lens.ts';

/** Steps: how long the body flies away, the twinkle after it, when it meets the glass, and when it is gone from it. */
export const AWAY = 46, SMACK = 13;
const TWINKLE = 24, SLID = 64;

interface Item { i: number; way: 'sky' | 'screen'; age: number; from: number; side: number; seed: number; color: string }
/** Where to draw a body: its middle as a share of the screen, its size in screen heights, its turn, and how solid it is. */
export interface FarBody { i: number; x: number; y: number; size: number; turn: number; flat: number; k: number }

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

  private sky(f: Item, n: number): { x: number; y: number; size: number; turn: number } {
    // As a thing thrown far away looks: quick at first, then hardly moving, close to the line of the sky.
    const u = Math.min(1, n / AWAY), far = 1 / (1 + 9 * u ** 1.7);
    return { x: f.from + f.side * 0.2 * (1 - far), y: 0.13 - 0.38 * far + 0.02 * Math.sin(u * Math.PI), size: 0.7 * far, turn: f.side * (0.42 * n - 0.0022 * n * n) };
  }

  places(part: number): FarBody[] {
    const out: FarBody[] = [];
    for (const f of this.list) {
      const n = f.age + part - 1;
      if (f.way === 'sky') {
        if (n < AWAY) out.push({ i: f.i, ...this.sky(f, n), flat: 0, k: Math.min(1, n / 2) });
      } else if (n < SMACK) {
        const u = n / SMACK, near = 1 / (1 + 7 * (1 - u) ** 1.2);
        out.push({ i: f.i, x: f.from + (0.5 + f.side * -0.08 - f.from) * near, y: -0.08 + 0.54 * near, size: 1.42 * near, turn: f.side * (1 - u) * 5.5, flat: 0, k: 1 });
      } else {
        // Flat against it, a moment of rest, then down.
        const q = n - SMACK, slip = Math.max(0, q - 9), give = Math.exp(-q / 3) * Math.cos(q * 0.9);
        out.push({ i: f.i, x: 0.5 - f.side * 0.08, y: 0.46 + 0.0011 * slip ** 2 * (1 + slip / 60), size: 1.42 + 0.12 * give, turn: f.side * -0.006 * slip, flat: 0.14 * give, k: 1 });
      }
    }
    return out;
  }

  /** The light around them: a trail and a twinkle in the sky, or cracks in the glass. */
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
      } else if (n >= SMACK) {
        const q = n - SMACK, x = (0.5 - f.side * 0.08) * W, y = 0.46 * H, rnd = (i: number) => { const v = Math.sin(i * 91.7 + f.seed) * 4375.5; return v - Math.floor(v); };
        if (q < 7) {
          ctx.fillStyle = rgba('#ffffff', 0.4 * (1 - q / 7));
          ctx.fillRect(0, 0, W, H);
        }
        // Cracks: a dark line and a bright one beside it, so they read on any map.
        const grow = Math.min(1, (q + 1) / 3), a = 0.85 * (1 - Math.max(0, q - 26) / (SLID - SMACK - 26));
        const pts: [number, number][][] = [];
        for (let i = 0; i < 13; i++) {
          let ang = (i / 13) * Math.PI * 2 + rnd(i) * 0.35, r = H * 0.1;
          const line: [number, number][] = [[x + Math.cos(ang) * r, y + Math.sin(ang) * r]], end = H * (0.3 + 0.42 * rnd(i + 20)) * grow;
          for (let k = 0; r < end && k < 9; k++) {
            r += H * (0.035 + 0.05 * rnd(i * 9 + k));
            ang += (rnd(i * 7 + k * 3) - 0.5) * 0.3;
            line.push([x + Math.cos(ang) * r, y + Math.sin(ang) * r]);
          }
          pts.push(line);
        }
        for (const [at, off] of [[2, 0], [4, 1]]) for (let i = 0; i < 13; i++) if (rnd(i + 50 + off) > 0.3) {
          const p = pts[i][at], o = pts[(i + 1) % 13][at];
          if (p && o) pts.push([p, o]);
        }
        for (const [c, w, d] of [['#000000', 1.7, 1.2], ['#ffffff', 1.1, 0]] as const) {
          ctx.strokeStyle = rgba(c, a * (d ? 0.4 : 1));
          ctx.lineWidth = w * (H / 720);
          ctx.beginPath();
          for (const l of pts) l.forEach(([px, py], i) => (i ? ctx.lineTo(px + d, py + d) : ctx.moveTo(px + d, py + d)));
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
}

const SIZE = 768, LAYER = 1;

/** Draws one body by itself, cut out, and lays it over the finished picture at any place, size and turn. */
export class FarView {
  private target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
  private cam = new THREE.PerspectiveCamera(20, 1, 10, 200);
  private mat: THREE.ShaderMaterial;
  private quad: FullScreenQuad;

  constructor(look: Backdrop) {
    this.cam.layers.set(LAYER);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: this.target.texture }, uAt: { value: new THREE.Vector4() }, uTurn: { value: new THREE.Vector4() } },
      vertexShader: `uniform vec4 uAt, uTurn; varying vec2 v;
        void main(){ v = uv; vec2 q = position.xy * vec2(1.0 + uTurn.z, 1.0 - uTurn.z);
          q = vec2(q.x * uTurn.x - q.y * uTurn.y, q.x * uTurn.y + q.y * uTurn.x);
          gl_Position = vec4(uAt.xy + q * uAt.zw, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `uniform sampler2D t; uniform vec4 uTurn; varying vec2 v;
        vec3 aces(vec3 c) { return clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
        void main(){
          vec4 o = texture2D(t, v);
          float a = clamp(o.a, 0.0, 1.0);
          if (a < 0.004) discard;
          vec3 c = pow(aces(o.rgb / a * ${look.exposure.toFixed(3)} * 0.62), vec3(1.0 / 2.2));
          gl_FragColor = vec4(c, a * uTurn.w);
        }`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  draw(gl: THREE.WebGLRenderer, scene: THREE.Scene, body: THREE.Object3D, x: number, y: number, at: FarBody, aspect: number): void {
    body.traverse((o) => o.layers.enable(LAYER));
    this.cam.position.set(x, y + 1, 72);
    this.cam.lookAt(x, y, 0);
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
    // The turn is made in square units, before the picture is fitted to the shape of the screen.
    this.mat.uniforms.uTurn.value.set(Math.cos(at.turn), Math.sin(at.turn), at.flat, at.k);
    this.quad.render(gl);
    gl.autoClear = auto;
  }
}
