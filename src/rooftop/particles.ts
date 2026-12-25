// Dust, sparks, chips and embers for the rooftop. One pool of flat squares drawn in one call and used
// again and again. They only decorate: every one starts from an event the game already sent.
import * as THREE from 'three';
import type { Match } from '../sim/match.ts';
import type { SimEvent } from '../sim/types.ts';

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
        r: 0.24, g: 0.18, b: 0.165, a: a * (0.6 + this.rnd() * 0.5), drag: 0.90, fall: -0.002,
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

  /** Turn one step's events into effects. Returns nothing the game can read. */
  consume(m: Match, events: readonly SimEvent[]): void {
    for (const e of events) {
      switch (e.t) {
        case 'hit': {
          const heavy = e.kb >= 90 || e.dmg >= 13;
          const mid = e.dmg >= 7;
          const a = (e.ang * Math.PI) / 180;
          const v = m.fighters[e.v];
          const floor = m.groundYBelow(v.x, v.y) ?? -1e9;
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
          this.dust(e.x, e.y, e.hard ? 22 : 9, e.hard ? 1.25 : 0.6, e.hard ? 2.9 : 1.9, e.hard ? 0.62 : 0.4);
          // The dust sheet under a hard landing: low, wide, quick.
          if (e.hard) for (const d of [-1, 1]) this.add(0, e.x + d * 2, e.y + 0.6, { z: 3, vx: d * 0.9, life: 16, size: 5, grow: 0.35, r: 0.26, g: 0.2, b: 0.18, a: 0.55, drag: 0.88 });
          if (e.hard && f.y === e.y) this.chips(e.x, e.y + 0.3, 4, 0.55, e.y);
          break;
        }
        case 'dash': this.dust(e.x, e.y, 6, 0.6, 1.9, 0.38, -e.dir); break;
        case 'jump': if (!e.air) this.dust(e.x, e.y, 6, 0.42, 1.7, 0.34); else this.dust(e.x, e.y, 4, 0.3, 1.5, 0.16); break;
        case 'blast': this.flash(e.x, e.y, 900); this.chips(e.x, e.y, 10, 1.3, -1e9); break;
        case 'ko': this.flash(e.x, e.y, 700, 1, 0.8, 0.6); break;
      }
    }
  }

  /** One game step. */
  tick(m: Match): void {
    this.light.intensity = this.light.intensity > 4 ? this.light.intensity * 0.72 : 0;
    for (const f of m.fighters) {
      const sp = Math.hypot(f.kbx, f.kby);
      if (f.state === 'hitstun' && sp > 1.5 && f.hitlag === 0) this.add(0, f.x, f.centerY(), { z: -2, vx: f.kbx * 0.12, vy: f.kby * 0.12, life: 24, size: 2.4 + sp * 0.5, grow: 0.12, r: 0.34, g: 0.27, b: 0.26, a: 0.42 });
      if (f.state === 'run' && m.frame % 8 === 0) this.dust(f.x, f.y, 2, 0.35, 1.3, 0.26, -f.facing);
      if (f.state === 'runBrake' && m.frame % 2 === 0) this.dust(f.x + f.facing * 2, f.y, 2, 0.5, 1.5, 0.34, f.facing);
      // Fire moves shed embers from the fist or foot that carries them.
      const tr = f.trail;
      if (tr.length > 1 && f.move?.trail) {
        const p = tr[tr.length - 1];
        for (let i = 0; i < 2; i++) this.add(3, p.x + (this.rnd() - 0.5) * 1.2, p.y + (this.rnd() - 0.5) * 1.2, { z: 3, vx: (this.rnd() - 0.5) * 0.25, vy: 0.06 + this.rnd() * 0.14, life: 9 + this.rnd() * 11, size: 1.1 + this.rnd() * 1.7, r: 2.1, g: 0.66, b: 0.13, a: 0.75, drag: 0.92 });
        if (this.light.intensity < 130) this.flash(p.x, p.y, 130);
      }
    }
    for (const p of m.projectiles) if (p.def.look === 'fireball') {
      this.add(3, p.x, p.y, { z: 1, vy: 0.08, vx: p.vx * 0.2, life: 14, size: 2.6, grow: -0.12, r: 2.2, g: 0.6, b: 0.1, a: 0.6 });
      if (this.light.intensity < 200) this.flash(p.x, p.y, 200);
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
