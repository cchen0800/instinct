// Dust, sparks, chips and embers for the rooftop. One pool of flat squares drawn in one call and used
// again and again. They only decorate: every one starts from an event the game already sent.
import { shotStyle } from './attack-fx.ts';
import { rooftop } from './mode.ts';
import * as THREE from 'three';
import type { Match } from '../sim/match.ts';
import type { EnterFx, SimEvent } from '../sim/types.ts';

/** What the floor gives off when feet hit it: pale earth in the garden, grey spray on wet metal, warm grit on the roof. */
const DUST = { fantasy: [0.62, 0.53, 0.40], neon: [0.40, 0.45, 0.52], la: [0.56, 0.45, 0.40] }[rooftop.city];

/** 0 soft puff, 1 bright streak, 2 hard chip, 3 flash. */
type Kind = 0 | 1 | 2 | 3;

interface P {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; max: number; size: number; grow: number; kind: Kind;
  r: number; g: number; b: number; a: number; drag: number; fall: number; ang: number; spin: number; floor: number;
}

const VERT = /* glsl */ `
attribute vec4 aPos; attribute vec4 aCol; attribute vec4 aShape;
varying vec2 vUv; varying vec4 vCol; varying float vKind;
void main() {
  vUv = position.xy; vCol = aCol; vKind = aShape.w;
  float c = cos(aShape.z), s = sin(aShape.z);
  vec2 q = position.xy * vec2(aShape.x, aShape.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(aPos.xyz + vec3(q.x * c - q.y * s, q.x * s + q.y * c, 0.0), 1.0);
}`;
const FRAG = /* glsl */ `
varying vec2 vUv; varying vec4 vCol; varying float vKind;
void main() {
  float d = length(vUv) * 2.0; float a; vec3 c = vCol.rgb; float add = 0.0;
  if (vKind < 0.5) { a = pow(max(1.0 - d, 0.0), 1.4); }
  else if (vKind < 1.5) { a = (1.0 - smoothstep(0.2, 1.0, abs(vUv.y) * 2.0)) * smoothstep(-0.5, 0.35, vUv.x) * (1.0 - smoothstep(0.42, 0.5, vUv.x)); add = 1.0; }
  else if (vKind < 2.5) { a = 1.0; }
  else { a = pow(max(1.0 - d, 0.0), 2.4); add = 1.0; }
  a *= vCol.a; if (a < 0.003) discard;
  // To screen color first, then fade: the other way round, faint dust glows white.
  gl_FragColor = vec4(min(c, vec3(4.0)), 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
}`;

const MAX = 420;

export class Particles {
  readonly mesh: THREE.Mesh;
  /** A single warm light that jumps to the newest bright hit, so a blow lights both bodies. */
  readonly light = new THREE.PointLight(0xffa050, 0, 70, 1.6);
  private pool: P[] = [];
  private pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private col = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private shape = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private geo = new THREE.InstancedBufferGeometry();
  private s = 5;
  amount = 1;

  constructor() {
    const q = new THREE.PlaneGeometry(1, 1);
    this.geo.index = q.index;
    this.geo.setAttribute('position', q.attributes.position);
    for (const [n, a] of [['aPos', this.pos], ['aCol', this.col], ['aShape', this.shape]] as const) {
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, a);
    }
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.light.position.set(0, 10, 12);
  }

  clear(): void {
    this.pool.length = 0;
  }

  /** One particle of each kind, only to make the graphics card build what it needs. */
  prime(): void {
    for (const k of [0, 1, 2, 3] as const) this.add(k, 0, -400, {});
    this.draw();
  }

  private rnd(): number {
    this.s = (this.s * 16807) % 2147483647;
    return this.s / 2147483647;
  }

  private add(kind: Kind, x: number, y: number, o: Partial<P>): void {
    if (this.pool.length >= MAX) this.pool.shift();
    const life = o.life ?? 20;
    this.pool.push({ x, y, z: 2, vx: 0, vy: 0, vz: 0, life, max: life, size: 1, grow: 0, kind, r: 1, g: 1, b: 1, a: 1, drag: 0.94, fall: 0, ang: 0, spin: 0, floor: -1e9, ...o });
  }

  private flash(x: number, y: number, power: number, r = 1, g = 0.55, b = 0.24): void {
    this.light.position.set(x, y, 11);
    this.light.color.setRGB(r, g, b);
    this.light.intensity = Math.max(this.light.intensity, power);
  }

  private dust(x: number, y: number, n: number, speed: number, size: number, a: number, dir = 0): void {
    for (let i = 0; i < n * this.amount; i++) {
      const d = dir || (i % 2 ? 1 : -1);
      const k = 0.4 + this.rnd() * 0.8;
      this.add(0, x + d * this.rnd() * 1.6, y + 0.3 + this.rnd() * 0.5, {
        z: 3 - this.rnd() * 9, vx: d * speed * k, vy: 0.03 + this.rnd() * 0.07 * speed * 2, life: 20 + this.rnd() * 22, size: size * (0.6 + this.rnd() * 0.7), grow: 0.10 + speed * 0.07,
        r: DUST[0], g: DUST[1], b: DUST[2], a: a * (0.6 + this.rnd() * 0.5), drag: 0.90, fall: -0.002,
      });
    }
  }

  private sparks(x: number, y: number, ang: number, spread: number, n: number, speed: number, floor: number, hot: [number, number, number] = [3.2, 1.5, 0.5]): void {
    for (let i = 0; i < n * this.amount; i++) {
      const a = ang + (this.rnd() - 0.5) * spread;
      const v = speed * (0.35 + this.rnd() * 0.9);
      this.add(1, x, y, { z: 3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 9 + this.rnd() * 15, size: 0.16 + this.rnd() * 0.16, r: hot[0], g: hot[1], b: hot[2], drag: 0.93, fall: 0.055, floor });
    }
  }

  private chips(x: number, y: number, n: number, speed: number, floor: number): void {
    for (let i = 0; i < n * this.amount; i++) {
      const a = 0.35 + this.rnd() * 2.4;
      const v = speed * (0.4 + this.rnd());
      const g = 0.10 + this.rnd() * 0.16;
      this.add(2, x, y, { z: 4 - this.rnd() * 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 26 + this.rnd() * 26, size: 0.12 + this.rnd() * 0.24, r: g * 1.15, g, b: g * 0.92, drag: 0.985, fall: 0.075, ang: this.rnd() * 6, spin: (this.rnd() - 0.5) * 0.7, floor });
    }
  }

  /** Glowing motes that rise and drift. */
  private motes(x: number, y: number, n: number, wide: number, c: [number, number, number], up = 0.2): void {
    for (let i = 0; i < n * this.amount; i++) {
      this.add(3, x + (this.rnd() - 0.5) * wide, y + this.rnd() * 1.2, { z: 5 - this.rnd() * 8, vx: (this.rnd() - 0.5) * 0.25, vy: up * (0.4 + this.rnd()), life: 14 + this.rnd() * 18, size: 0.8 + this.rnd() * 1.6, r: c[0], g: c[1], b: c[2], a: 0.75, drag: 0.96, fall: -0.008 });
    }
  }

  /** Light behind a body, so it stands out dark against it for a moment. */
  private halo(x: number, y: number, size: number, c: [number, number, number], n = 9): void {
    this.add(3, x, y, { z: -6, life: 24, size, grow: 0.35, r: c[0], g: c[1], b: c[2], a: 0.6, drag: 1 });
    for (let i = 0; i < n * this.amount; i++) {
      const a = (i / n) * Math.PI * 2 + this.rnd() * 0.5, v = 0.9 + this.rnd() * 0.9;
      this.add(1, x + Math.cos(a) * 3, y + Math.sin(a) * 3, { z: -5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 16 + this.rnd() * 10, size: 0.3 + this.rnd() * 0.25, r: c[0] * 1.2, g: c[1] * 1.2, b: c[2] * 1.2, a: 0.8, drag: 0.91 });
    }
  }

  /** Lights and dust of a fighter coming in before the bell. */
  private enter(x: number, y: number, fx: EnterFx, floor: number, tall: number): void {
    const mid = y + tall * 0.6;
    switch (fx) {
      case 'slam':
        this.dust(x, y, 26, 1.4, 3.1, 0.62);
        for (const d of [-1, 1]) this.add(0, x + d * 2, y + 0.6, { z: 3, vx: d, life: 18, size: 5.5, grow: 0.38, r: DUST[0], g: DUST[1], b: DUST[2], a: 0.55, drag: 0.88 });
        this.chips(x, y + 0.3, 18, 1.15, floor);
        this.flash(x, y + 5, 420, 1, 0.9, 0.78);
        break;
      case 'step': this.dust(x, y, 8, 0.6, 1.9, 0.42); break;
      case 'smoke': this.dust(x, y, 18, 0.7, 4, 0.6); break;
      case 'mist':
        for (let i = 0; i < 12 * this.amount; i++) this.add(0, x + (this.rnd() - 0.5) * 9, y + this.rnd() * tall, { z: 4 - this.rnd() * 7, vx: (this.rnd() - 0.5) * 0.4, vy: 0.05, life: 26 + this.rnd() * 18, size: 3 + this.rnd() * 3, grow: 0.08, r: 0.95, g: 0.9, b: 0.95, a: 0.4, drag: 0.92 });
        break;
      case 'dark':
        for (let i = 0; i < 14 * this.amount; i++) this.add(0, x + (this.rnd() - 0.5) * 9, y + this.rnd() * tall * 0.7, { z: 3 - this.rnd() * 6, vx: (this.rnd() - 0.5) * 0.35, vy: 0.05 + this.rnd() * 0.14, life: 24 + this.rnd() * 22, size: 3 + this.rnd() * 3, grow: 0.08, r: 0.05, g: 0.02, b: 0.1, a: 0.6, drag: 0.93 });
        this.flash(x, y + 4, 260, 0.56, 0.16, 1);
        break;
      case 'fire':
        this.sparks(x, y + 0.6, Math.PI / 2, 2.6, 20, 2, floor);
        this.motes(x, y, 14, 7, [2.6, 0.8, 0.15], 0.34);
        this.flash(x, y + 3, 520);
        break;
      case 'hands':
        this.halo(x, mid, 24, [2.2, 0.7, 0.16]);
        this.motes(x, mid, 20, 11, [2.6, 0.8, 0.15], 0.3);
        this.sparks(x, mid, Math.PI / 2, 5, 12, 1.5, floor);
        this.flash(x, mid, 420);
        break;
      case 'blue':
        this.sparks(x, y + 0.6, Math.PI / 2, 2.4, 16, 2.1, floor, [0.3, 1.5, 3.5]);
        this.halo(x, mid, 24, [0.25, 1.1, 2.6]);
        this.motes(x, y, 22, 10, [0.35, 1.7, 3.4], 0.45);
        this.flash(x, y + 4, 560, 0.2, 0.72, 1);
        break;
      case 'pool':
        this.motes(x, floor, 9, 9, [0.3, 1.5, 3.3], 0.3);
        this.motes(x, floor, 3, 8, [2.8, 0.3, 1.5], 0.3);
        this.flash(x, floor + 3, 300, 0.2, 0.72, 1);
        break;
      case 'jet':
        for (let i = 0; i < 4 * this.amount; i++) this.add(3, x + (this.rnd() - 0.5) * 3, y + 0.4, { z: 2, vx: (this.rnd() - 0.5) * 0.3, vy: -0.9 - this.rnd() * 0.6, life: 9 + this.rnd() * 6, size: 1.6, grow: -0.08, r: 0.6, g: 1.7, b: 3.2, a: 0.8, floor });
        if (y - floor < 26) this.dust(x, floor, 3, 0.9, 2.2, 0.3);
        this.flash(x, y - 1, 240, 0.4, 0.75, 1);
        break;
      case 'letters': this.motes(x, y, 10, 8, [1.6, 1.6, 1.6], 0.3); break;
      case 'glint':
        this.add(3, x + 2, mid + tall * 0.25, { z: 6, life: 10, size: 3.4, grow: 0.2, r: 2.6, g: 2.6, b: 2.8, a: 0.9, drag: 1 });
        this.halo(x, mid, 15, [1.3, 1.35, 1.5], 7);
        this.flash(x, mid, 260, 1, 0.95, 0.9);
        break;
      case 'lamp':
        this.add(3, x + 1, mid + tall * 0.2, { z: 6, life: 16, size: 9, grow: 0.5, r: 2.6, g: 2, b: 1.1, a: 0.85, drag: 1 });
        this.halo(x, mid, 26, [2.1, 1.5, 0.7], 12);
        this.motes(x, mid, 12, 9, [2.2, 1.7, 0.9], 0.16);
        this.flash(x, mid, 640, 1, 0.82, 0.5);
        break;
    }
  }

  /** Turn one step's events into effects. Returns nothing the game can read. */
  consume(m: Match, events: readonly SimEvent[]): void {
    for (const e of events) {
      switch (e.t) {
        case 'hit': {
          const heavy = e.kb >= 90 || e.dmg >= 13;
          const mid = e.dmg >= 7;
          const a = (e.ang * Math.PI) / 180;
          const v = m.fighters[e.v];
          const atk = m.fighters[e.a]?.char.id;
          const floor = m.groundYBelow(v.x, v.y) ?? -1e9;

          if (atk === 'wraith') {
            // Flare: electric cyan core flash, cobalt + hot-magenta plasma sparks & rising embers
            this.add(3, e.x, e.y, { z: 6, life: heavy ? 11 : mid ? 8 : 5, size: heavy ? 10.5 : mid ? 7.2 : 4.5, grow: heavy ? 0.8 : 0.4, r: 0.5, g: 1.9, b: 3.2, a: heavy ? 0.88 : 0.72, drag: 1 });
            this.sparks(e.x, e.y, a, heavy ? 1.6 : 2.1, heavy ? 18 : mid ? 9 : 4, heavy ? 2.7 : mid ? 1.7 : 1.0, floor, [0.3, 1.3, 3.4]);
            this.sparks(e.x, e.y, a + 0.3, heavy ? 1.8 : 2.2, heavy ? 10 : mid ? 5 : 2, heavy ? 2.3 : mid ? 1.5 : 0.9, floor, [3.2, 0.3, 1.4]);
            for (let i = 0; i < (heavy ? 12 : mid ? 6 : 3) * this.amount; i++) {
              const q = this.rnd() * 6.28;
              this.add(3, e.x, e.y, { z: 4, vx: Math.cos(q) * this.rnd() * 0.9, vy: Math.sin(q) * this.rnd() * 0.9 + 0.25, life: 16 + this.rnd() * 18, size: 0.7 + this.rnd() * 0.9, r: i % 2 ? 0.35 : 3.0, g: i % 2 ? 1.8 : 0.3, b: i % 2 ? 3.2 : 1.6, drag: 0.94, fall: -0.015 });
            }
            if (heavy && v.y - floor < 3) this.dust(v.x, floor, 12, 1.0, 3.0, 0.46);
            this.flash(e.x, e.y, heavy ? 640 : mid ? 280 : 120, 0.2, 0.72, 1.0);
            break;
          }
          if (atk === 'cirrus') {
            // Cirrus: rose-white flash, vivid magenta sparks, sunlit-cream & blush-pink cloud puffs
            this.add(3, e.x, e.y, { z: 6, life: heavy ? 10 : mid ? 8 : 5, size: heavy ? 6.4 : mid ? 4.8 : 3.4, grow: 0.2, r: 1.5, g: 1.35, b: 1.38, a: heavy ? 0.7 : 0.55, drag: 1 });
            this.sparks(e.x, e.y, a, heavy ? 1.6 : 2.1, heavy ? 12 : mid ? 7 : 4, heavy ? 2.5 : mid ? 1.6 : 1.0, floor, [2.2, 1.5, 1.8]);
            for (let i = 0; i < (heavy ? 9 : mid ? 5 : 3) * this.amount; i++) {
              const q = this.rnd() * 6.28;
              const s = 0.6 + this.rnd() * 1.3;
              const cream = i % 2 === 0;
              this.add(0, e.x, e.y, { z: 4 - this.rnd() * 4, vx: Math.cos(q) * s, vy: Math.sin(q) * s + 0.15, life: 10 + this.rnd() * 10, size: 1.5 + this.rnd() * 1.4, grow: 0.12, r: cream ? 0.98 : 0.95, g: cream ? 0.92 : 0.74, b: cream ? 0.84 : 0.82, a: 0.56, drag: 0.9, fall: -0.008 });
            }
            this.flash(e.x, e.y, heavy ? 260 : mid ? 140 : 80, 1.0, 0.82, 0.88);
            break;
          }
          if (atk === 'granite') {
            // Veil: intense electric-violet flash, violet-indigo sparks, obsidian dark ink-smoke puffs
            this.add(3, e.x, e.y, { z: 6, life: heavy ? 11 : mid ? 8 : 5, size: heavy ? 11.0 : mid ? 7.4 : 4.6, grow: heavy ? 0.85 : 0.4, r: 1.8, g: 0.45, b: 3.5, a: heavy ? 0.9 : 0.72, drag: 1 });
            this.sparks(e.x, e.y, a, heavy ? 1.7 : 2.1, heavy ? 24 : mid ? 12 : 6, heavy ? 2.6 : mid ? 1.7 : 1.0, floor, [1.6, 0.35, 3.5]);
            for (let i = 0; i < (heavy ? 14 : mid ? 8 : 4) * this.amount; i++) {
              const q = this.rnd() * 6.28;
              const s = 0.25 + this.rnd() * 0.85;
              this.add(0, e.x, e.y, { z: 3 - this.rnd() * 5, vx: Math.cos(q) * s, vy: Math.sin(q) * s + 0.08, life: 22 + this.rnd() * 20, size: 2.6 + this.rnd() * 2.2, grow: 0.14, r: 0.04, g: 0.02, b: 0.08, a: 0.78, drag: 0.91, fall: -0.004 });
            }
            if (heavy) {
              this.chips(e.x, e.y, 10, 1.15, floor);
              if (v.y - floor < 3) this.dust(v.x, floor, 14, 1.15, 3.2, 0.55);
            }
            this.flash(e.x, e.y, heavy ? 660 : mid ? 300 : 130, 0.56, 0.16, 1.0);
            break;
          }

          const fire = e.fx === 'fire';
          const [r, g, b] = fire ? [2.6, 1.0, 0.25] : e.fx === 'elec' ? [0.7, 1.6, 3] : [2.2, 1.7, 1.15];
          // Light blow: a small pop and a few sparks. Heavy blow: a wide flash, long sparks, chips and dust.
          this.add(3, e.x, e.y, { z: 6, life: heavy ? 9 : mid ? 7 : 5, size: heavy ? 9.5 : mid ? 6.5 : 4.2, grow: heavy ? 0.7 : 0.35, r, g, b, a: heavy ? 0.8 : 0.65, drag: 1 });
          this.sparks(e.x, e.y, a, heavy ? 1.5 : 2.2, heavy ? 24 : mid ? 11 : 5, heavy ? 2.6 : mid ? 1.6 : 1.0, floor, fire ? [3.4, 1.3, 0.3] : undefined);
          if (heavy) {
            this.sparks(e.x, e.y, a + Math.PI, 1.2, 7, 1.3, floor);
            this.chips(e.x, e.y, 9, 1.0, floor);
            if (v.y - floor < 3) this.dust(v.x, floor, 14, 1.1, 3.2, 0.5);
          }
          if (fire) for (let i = 0; i < 12 * this.amount; i++) {
            const q = this.rnd() * 6.28;
            this.add(3, e.x, e.y, { z: 4, vx: Math.cos(q) * this.rnd() * 0.9, vy: Math.sin(q) * this.rnd() * 0.9 + 0.25, life: 18 + this.rnd() * 22, size: 0.7 + this.rnd() * 0.9, r: 3, g: 0.9, b: 0.2, drag: 0.94, fall: -0.012 });
          }
          this.flash(e.x, e.y, heavy ? 620 : mid ? 260 : 110, r / 2.6, g / 2.6, b / 2.6);
          break;
        }
        case 'land': {
          const f = m.fighters[e.v];
          // A heavy body raises more of it.
          const big = Math.min(1.5, Math.max(0.8, f.attrs.weight / 95));
          this.dust(e.x, e.y, (e.hard ? 22 : 10) * big, (e.hard ? 1.25 : 0.7) * big, (e.hard ? 2.9 : 2.1) * big, e.hard ? 0.62 : 0.46);
          // The dust sheet under a hard landing: low, wide, quick.
          if (e.hard) for (const d of [-1, 1]) this.add(0, e.x + d * 2, e.y + 0.6, { z: 3, vx: d * 0.9, life: 16, size: 5, grow: 0.35, r: DUST[0], g: DUST[1], b: DUST[2], a: 0.55, drag: 0.88 });
          if (e.hard && f.y === e.y) this.chips(e.x, e.y + 0.3, 4, 0.55, e.y);
          break;
        }
        case 'enter': this.enter(e.x, e.y, e.fx, m.groundYBelow(e.x, e.y + 0.1) ?? e.y, m.fighters[e.v].attrs.height); break;
        case 'dash': this.dust(e.x, e.y, 8, 0.8, 2.1, 0.46, -e.dir); break;
        case 'jump': if (!e.air) this.dust(e.x, e.y, 6, 0.42, 1.7, 0.34); else this.dust(e.x, e.y, 4, 0.3, 1.5, 0.16); break;
        case 'blast':
          if (m.fighters.some((f) => f.char.id === 'wraith')) {
            this.add(3, e.x, e.y, { z: 6, life: 14, size: 12.5, grow: 1.0, r: 0.5, g: 2.1, b: 3.4, a: 0.92, drag: 1 });
            this.sparks(e.x, e.y, 0, Math.PI * 2, 18, 2.9, -1e9, [0.3, 1.5, 3.5]);
            this.sparks(e.x, e.y, 0.5, Math.PI * 2, 12, 2.5, -1e9, [3.2, 0.3, 1.5]);
            for (let i = 0; i < 14 * this.amount; i++) {
              const q = this.rnd() * 6.28;
              this.add(3, e.x, e.y, { z: 4, vx: Math.cos(q) * this.rnd() * 1.1, vy: Math.sin(q) * this.rnd() * 1.1 + 0.25, life: 20 + this.rnd() * 22, size: 0.9 + this.rnd() * 1.2, r: i % 2 ? 0.3 : 3.0, g: i % 2 ? 1.8 : 0.25, b: i % 2 ? 3.4 : 1.5, drag: 0.94, fall: -0.015 });
            }
            this.flash(e.x, e.y, 920, 0.2, 0.72, 1.0);
          } else {
            this.flash(e.x, e.y, 900);
            this.chips(e.x, e.y, 10, 1.3, -1e9);
          }
          break;
        case 'ko': this.flash(e.x, e.y, 700, 1, 0.8, 0.6); break;
      }
    }
  }

  /** One game step. */
  tick(m: Match): void {
    this.light.intensity = this.light.intensity > 4 ? this.light.intensity * 0.72 : 0;
    for (const f of m.fighters) {
      const sp = Math.hypot(f.kbx, f.kby);
      if (f.state === 'hitstun' && sp > 1.5 && f.hitlag === 0) this.add(0, f.x, f.centerY(), { z: -2, vx: f.kbx * 0.12, vy: f.kby * 0.12, life: 34, size: 3 + sp * 0.75, grow: 0.16, r: 0.5 + DUST[0] * 0.3, g: 0.5 + DUST[1] * 0.3, b: 0.52 + DUST[2] * 0.3, a: 0.4 });
      if (f.state === 'hitstun' && sp > 2.8 && f.hitlag === 0) this.sparks(f.x, f.centerY(), Math.atan2(-f.kby, -f.kbx), 0.9, 2, sp * 0.35, -1e9);
      if (f.state === 'respawn' && f.sf < 60 && m.frame % 3 === 0) this.motes(f.x, f.y, 1, 13, [1.5, 1.6, 1.8], 0.3);
      if (f.state === 'run' && m.frame % 8 === 0) this.dust(f.x, f.y, 2, 0.35, 1.3, 0.26, -f.facing);
      if (f.state === 'runBrake' && m.frame % 2 === 0) this.dust(f.x + f.facing * 2, f.y, 2, 0.5, 1.5, 0.34, f.facing);
      // Signature-frame 3D HDR bursts reflecting off the wet neon rooftop
      const cid = f.char.id;
      if (cid === 'wraith' && f.state === 'attack' && f.moveId === 'fsmash' && f.mf >= 40 && f.mf <= 46) {
        const ox = f.x + f.facing * 6;
        const oy = f.y + 9;
        const ang = f.facing > 0 ? 0 : Math.PI;
        this.sparks(ox, oy, ang, 0.85, 6, 2.8, f.y, [0.35, 1.8, 3.6]);
        this.sparks(ox, oy, ang, 1.0, 4, 2.4, f.y, [3.4, 0.35, 1.6]);
        this.add(3, ox + f.facing * 2, oy, { z: 3, vx: f.facing * 0.9, vy: (this.rnd() - 0.5) * 0.5, life: 14, size: 2.2, grow: -0.08, r: 0.4, g: 2.1, b: 3.5, a: 0.85 });
        this.flash(ox + f.facing * 4, oy, 520, 0.2, 0.72, 1.0);
      } else if (cid === 'cirrus' && f.state === 'attack' && f.moveId === 'fsmash' && f.mf >= 13 && f.mf <= 17) {
        const ox = f.x + f.facing * 6;
        const oy = f.y + 9;
        for (let i = 0; i < 3; i++) {
          const cream = i % 2 === 0;
          this.add(0, ox + (this.rnd() - 0.5) * 2, oy + (this.rnd() - 0.5) * 2, { z: 3, vx: f.facing * (0.4 + this.rnd() * 0.7), vy: (this.rnd() - 0.5) * 0.4, life: 10, size: 1.6 + this.rnd() * 1.0, grow: 0.12, r: cream ? 0.98 : 0.95, g: cream ? 0.92 : 0.78, b: cream ? 0.86 : 0.84, a: 0.52, drag: 0.9 });
        }
        this.flash(ox + f.facing * 3, oy, 110, 1.0, 0.80, 0.86);
      } else if (cid === 'granite' && f.state === 'attack' && ((f.moveId === 'fsmash' && f.mf >= 22 && f.mf <= 28) || (f.moveId === 'usmash' && f.mf >= 16 && f.mf <= 22) || ((f.moveId === 'dspecialLand' || f.moveId === 'dspecialAirLand') && f.mf >= 1 && f.mf <= 6))) {
        const ox = f.x + (f.moveId === 'fsmash' ? f.facing * 7 : 0);
        const oy = f.y + (f.moveId === 'usmash' ? 14 : f.moveId === 'fsmash' ? 9 : 2);
        const ang = f.moveId === 'usmash' ? Math.PI / 2 : f.facing > 0 ? 0 : Math.PI;
        this.sparks(ox, oy, ang, 1.2, 7, 2.7, f.y, [1.8, 0.42, 3.6]);
        for (let i = 0; i < 4; i++) {
          this.add(0, ox + (this.rnd() - 0.5) * 3, oy + (this.rnd() - 0.5) * 2, { z: 2, vx: (this.rnd() - 0.5) * 0.8, vy: 0.1 + this.rnd() * 0.35, life: 20, size: 2.8 + this.rnd() * 1.8, grow: 0.14, r: 0.04, g: 0.02, b: 0.09, a: 0.74, drag: 0.9 });
        }
        this.flash(ox, oy, 520, 0.56, 0.16, 1.0);
      }
      // Character-matched attack embers & trails
      const tr = f.trail;
      if (cid === 'wraith' && f.state === 'attack' && (tr.length > 1 || f.moveId === 'uspecial')) {
        const p = tr.length > 1 ? tr[tr.length - 1] : { x: f.x, y: f.y + 4 };
        for (let i = 0; i < 2; i++) {
          this.add(3, p.x + (this.rnd() - 0.5) * 1.4, p.y + (this.rnd() - 0.5) * 1.4, { z: 3, vx: (this.rnd() - 0.5) * 0.35, vy: 0.08 + this.rnd() * 0.16, life: 10 + this.rnd() * 12, size: 1.0 + this.rnd() * 1.6, r: i ? 2.8 : 0.3, g: i ? 0.3 : 1.8, b: i ? 1.5 : 3.2, a: 0.78, drag: 0.92 });
        }
        if (this.light.intensity < 160) this.flash(p.x, p.y, 160, 0.2, 0.72, 1.0);
      } else if (cid === 'cirrus' && f.state === 'attack' && (tr.length > 1 || /^(uspecial|sspecial|rocket)/.test(f.moveId))) {
        const p = tr.length > 1 ? tr[tr.length - 1] : { x: f.x, y: f.y + 6 };
        const cream = this.rnd() < 0.4;
        this.add(cream ? 0 : 3, p.x + (this.rnd() - 0.5) * 2.0, p.y + (this.rnd() - 0.5) * 2.0, { z: 3, vx: (this.rnd() - 0.5) * 0.3, vy: 0.06 + this.rnd() * 0.12, life: 12 + this.rnd() * 14, size: cream ? 2.2 : 1.1 + this.rnd() * 1.2, r: cream ? 0.98 : 1.6, g: cream ? 0.92 : 0.62, b: cream ? 0.84 : 1.0, a: 0.55, drag: 0.92 });
        if (this.light.intensity < 60) this.flash(p.x, p.y, 60, 1.0, 0.78, 0.86);
      } else if (cid === 'granite' && f.state === 'attack' && (tr.length > 1 || f.moveId === 'uspecial' || f.moveId === 'dspecial')) {
        const p = tr.length > 1 ? tr[tr.length - 1] : { x: f.x, y: f.y + 7 };
        this.add(0, p.x + (this.rnd() - 0.5) * 1.8, p.y + (this.rnd() - 0.5) * 1.8, { z: 2, vx: (this.rnd() - 0.5) * 0.2, vy: 0.04 + this.rnd() * 0.1, life: 16 + this.rnd() * 14, size: 2.4 + this.rnd() * 1.8, grow: 0.1, r: 0.05, g: 0.02, b: 0.1, a: 0.65, drag: 0.92 });
        this.add(3, p.x + (this.rnd() - 0.5) * 1.5, p.y + (this.rnd() - 0.5) * 1.5, { z: 3, vx: (this.rnd() - 0.5) * 0.3, vy: 0.08 + this.rnd() * 0.14, life: 9 + this.rnd() * 10, size: 1.0 + this.rnd() * 1.3, r: 1.7, g: 0.38, b: 3.4, a: 0.72, drag: 0.92 });
        if (this.light.intensity < 150) this.flash(p.x, p.y, 150, 0.56, 0.16, 1.0);
      } else if (cid === 'twenty' && f.state === 'attack' && ((f.moveId === 'nspecial' && f.mf >= 11 && f.mf <= 20 && (f.mf - 11) % 4 === 0) || f.move?.hit.some((h) => h.fx === 'fire' && h.bone === 'wpn' && h.f[0] === f.mf))) {
        // A shot: a little smoke at the muzzle, an empty case thrown out of the side, light on whatever is near.
        const t = f.world(f.joints.wpnTip.x, f.joints.wpnTip.y), w = f.world(f.joints.wpn.x, f.joints.wpn.y);
        for (let i = 0; i < 3; i++) this.add(0, t.x + (this.rnd() - 0.5), t.y + 0.8 + (this.rnd() - 0.5), { z: 2, vx: (t.x - w.x) * 0.02 + (this.rnd() - 0.5) * 0.1, vy: 0.05 + this.rnd() * 0.08, life: 18 + this.rnd() * 14, size: 1.5 + this.rnd(), grow: 0.09, r: 0.42, g: 0.42, b: 0.44, a: 0.32, drag: 0.93 });
        this.add(2, w.x + (t.x - w.x) * 0.2, w.y + 1.2, { z: 3, vx: -f.facing * (0.25 + this.rnd() * 0.25), vy: 0.7 + this.rnd() * 0.35, fall: 0.085, life: 40, size: 0.42, r: 1.3, g: 0.85, b: 0.3, a: 1 });
        this.flash(t.x, t.y + 0.8, 300, 1, 0.66, 0.32);
      } else if (cid === 'blaze' && tr.length > 1 && f.move?.trail) {
        const p = tr[tr.length - 1];
        for (let i = 0; i < 2; i++) this.add(3, p.x + (this.rnd() - 0.5) * 1.2, p.y + (this.rnd() - 0.5) * 1.2, { z: 3, vx: (this.rnd() - 0.5) * 0.25, vy: 0.06 + this.rnd() * 0.14, life: 9 + this.rnd() * 11, size: 1.1 + this.rnd() * 1.7, r: 2.1, g: 0.66, b: 0.13, a: 0.75, drag: 0.92 });
        if (this.light.intensity < 130) this.flash(p.x, p.y, 130);
      }
    }
    for (const p of m.projectiles) {
      const oid = shotStyle(p.def.id);
      if (oid === 'wraith' && (p.def.look === 'shell' || (p.def.look === 'bomb' && Math.hypot(p.vx, p.vy) > 0.35))) {
        this.add(3, p.x - p.vx * 0.4, p.y - p.vy * 0.4, { z: 2, vx: -p.vx * 0.15 + (this.rnd() - 0.5) * 0.25, vy: (this.rnd() - 0.5) * 0.25, life: 11 + this.rnd() * 8, size: 2.0, grow: -0.09, r: this.rnd() < 0.35 ? 2.8 : 0.35, g: this.rnd() < 0.35 ? 0.3 : 1.7, b: this.rnd() < 0.35 ? 1.5 : 3.2, a: 0.72 });
        if (this.light.intensity < 220) this.flash(p.x, p.y, 220, 0.2, 0.72, 1.0);
      } else if (p.def.look === 'breath') {
        this.add(3, p.x, p.y, { z: 2, vx: -p.vx * 0.08 + (this.rnd() - 0.5) * 0.2, vy: (this.rnd() - 0.5) * 0.2, life: 10, size: 1.5, grow: 0.05, r: 1.0, g: 0.93, b: 0.94, a: 0.4 });
        if (this.light.intensity < 180) this.flash(p.x, p.y, 60, 1.0, 0.86, 0.90);
      } else if (oid === 'granite' && p.def.look === 'fireball') {
        this.add(0, p.x, p.y, { z: 1, vx: p.vx * 0.18, vy: 0.08, life: 16, size: 2.8, grow: 0.06, r: 0.05, g: 0.02, b: 0.10, a: 0.62 });
        this.add(3, p.x, p.y, { z: 2, vx: p.vx * 0.22, vy: 0.08, life: 12, size: 2.2, grow: -0.1, r: 1.8, g: 0.38, b: 3.5, a: 0.68 });
        if (this.light.intensity < 210) this.flash(p.x, p.y, 210, 0.56, 0.16, 1.0);
      } else if (p.def.look === 'fireball') {
        this.add(3, p.x, p.y, { z: 1, vy: 0.08, vx: p.vx * 0.2, life: 14, size: 2.6, grow: -0.12, r: 2.2, g: 0.6, b: 0.1, a: 0.6 });
        if (this.light.intensity < 200) this.flash(p.x, p.y, 200);
      }
    }
    let n = 0;
    for (const p of this.pool) {
      if (--p.life <= 0) continue;
      p.x += p.vx; p.y += p.vy; p.z += p.vz;
      p.vx *= p.drag; p.vy = p.vy * p.drag - p.fall;
      p.size = Math.max(0.02, p.size + p.grow);
      p.ang += p.spin;
      if (p.y < p.floor + 0.15 && p.vy < 0) { p.y = p.floor + 0.15; p.vy *= -0.38; p.vx *= 0.6; p.spin *= 0.5; }
      this.pool[n++] = p;
    }
    this.pool.length = n;
  }

  /** Hand the pool to the graphics card. back: how much of a step to go back, for a picture between two steps. */
  draw(back = 0): void {
    let i = 0;
    for (const p of this.pool) {
      const k = p.life / p.max;
      const sp = Math.hypot(p.vx, p.vy);
      const streak = p.kind === 1;
      this.pos.setXYZW(i, p.x - p.vx * back, p.y - p.vy * back, p.z - p.vz * back, 1);
      const a = p.kind === 0 ? p.a * k * Math.min(1, (1 - k) * 8 + 0.3) : p.kind === 2 ? Math.min(1, k * 4) : p.a * k;
      this.col.setXYZW(i, p.r, p.g, p.b, a);
      this.shape.setXYZW(i, streak ? 0.5 + sp * 2.6 : p.size, streak ? p.size : p.size, streak ? Math.atan2(p.vy, p.vx) : p.ang, p.kind);
      i++;
    }
    this.geo.instanceCount = i;
    this.pos.needsUpdate = this.col.needsUpdate = this.shape.needsUpdate = true;
  }
}
