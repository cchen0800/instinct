// Visual effects in world space: hit sparks, dust, launch trails, shockwaves, KO blasts.
import type { EnterFx, HitEffect } from '../sim/types.ts';
import { rgba } from './colors.ts';

type Kind = 'spark' | 'ray' | 'ring' | 'dust' | 'smoke' | 'ember' | 'debris' | 'bolt' | 'slash' | 'koBlast' | 'twinkle' | 'glint';

interface Fx {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  color2: string;
  ang: number;
  vr: number;
  add: boolean;
  seed: number;
}

const FX_COLORS: Record<HitEffect, [string, string]> = {
  normal: ['#ffffff', '#ffe066'],
  fire: ['#fff1a8', '#ff6a1a'],
  elec: ['#ffffff', '#5fe3ff'],
  slash: ['#ffffff', '#9fd0ff'],
  dark: ['#e8c8ff', '#7a2bff'],
  ice: ['#ffffff', '#9ff3ff'],
  rock: ['#fff3d0', '#c98a4b'],
  wind: ['#ffffff', '#a8ffd9'],
};

export class Effects {
  list: Fx[] = [];
  private seed = 1;

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private add(f: Partial<Fx> & { kind: Kind; x: number; y: number; life: number }): void {
    if (this.list.length > 900) return;
    this.list.push({
      vx: 0, vy: 0, size: 1, color: '#ffffff', color2: '#ffffff', ang: 0, vr: 0, add: false, seed: this.rand(),
      max: f.life,
      ...f,
    });
  }

  update(): void {
    for (const f of this.list) {
      f.life--;
      f.x += f.vx;
      f.y += f.vy;
      f.ang += f.vr;
      switch (f.kind) {
        case 'dust':
        case 'smoke':
          f.vx *= 0.9;
          f.vy = f.vy * 0.9 + 0.02;
          break;
        case 'ember':
          f.vx *= 0.94;
          f.vy = f.vy * 0.94 + 0.03;
          break;
        case 'debris':
          f.vy -= 0.09;
          f.vx *= 0.98;
          break;
      }
    }
    this.list = this.list.filter((f) => f.life > 0);
  }

  // ------------------------------------------------------------ spawners

  hit(x: number, y: number, dmg: number, fx: HitEffect, ang: number, strong: boolean): void {
    const [c1, c2] = FX_COLORS[fx];
    const size = 2.8 + Math.min(14, dmg * 0.45) + (strong ? 3 : 0);
    const life = 9 + Math.min(8, Math.floor(dmg * 0.3)) + (strong ? 4 : 0);
    this.add({ kind: 'spark', x, y, life, size, color: c1, color2: c2, ang: ang * (Math.PI / 180), add: true });
    const rays = 5 + Math.min(7, Math.floor(dmg / 3));
    for (let i = 0; i < rays; i++) {
      const a = (ang * Math.PI) / 180 + (this.rand() - 0.5) * 2.4;
      this.add({ kind: 'ray', x, y, life: life - 2, size: size * (0.9 + this.rand() * 0.9), color: c1, color2: c2, ang: a, add: true });
    }
    if (dmg >= 9 || strong) this.add({ kind: 'ring', x, y, life: 14, size: size * 1.6, color: c2, add: true });
    if (fx === 'fire') {
      for (let i = 0; i < 8 + dmg * 0.5; i++) {
        const a = this.rand() * Math.PI * 2;
        const s = 0.3 + this.rand() * 0.9;
        this.add({ kind: 'ember', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 0.2, life: 18 + this.rand() * 14, size: 0.5 + this.rand() * 0.9, color: '#ffb02e', color2: '#ff4a12', add: true });
      }
    }
    if (fx === 'elec') {
      for (let i = 0; i < 5; i++) this.add({ kind: 'bolt', x, y, life: 8, size: size * 1.4, color: '#e9fbff', color2: '#47d6ff', ang: this.rand() * Math.PI * 2, add: true });
    }
    if (fx === 'slash') this.add({ kind: 'slash', x, y, life: 10, size: size * 1.8, color: '#ffffff', color2: c2, ang: (ang * Math.PI) / 180 + Math.PI / 2, add: true });
    if (strong) {
      for (let i = 0; i < 10; i++) {
        const a = this.rand() * Math.PI * 2;
        const s = 0.6 + this.rand() * 1.6;
        this.add({ kind: 'debris', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 0.6, life: 30 + this.rand() * 20, size: 0.4 + this.rand() * 0.6, color: c2, ang: this.rand() * 6, vr: (this.rand() - 0.5) * 0.4, add: true });
      }
    }
  }

  shieldHit(x: number, y: number, color: string): void {
    this.add({ kind: 'ring', x, y, life: 10, size: 5, color, add: true });
    for (let i = 0; i < 4; i++) this.add({ kind: 'ray', x, y, life: 7, size: 4, color: '#ffffff', color2: color, ang: this.rand() * Math.PI * 2, add: true });
  }

  parry(x: number, y: number): void {
    this.add({ kind: 'ring', x, y, life: 18, size: 16, color: '#ffffff', add: true });
    this.add({ kind: 'ring', x, y, life: 12, size: 9, color: '#9ff0ff', add: true });
    for (let i = 0; i < 10; i++) this.add({ kind: 'ray', x, y, life: 12, size: 9, color: '#ffffff', color2: '#7fe9ff', ang: (i / 10) * Math.PI * 2, add: true });
  }

  shieldBreak(x: number, y: number, color: string): void {
    for (let i = 0; i < 24; i++) {
      const a = this.rand() * Math.PI * 2;
      const s = 0.5 + this.rand() * 1.5;
      this.add({ kind: 'debris', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 0.8, life: 40, size: 0.6 + this.rand() * 0.8, color, ang: this.rand() * 6, vr: 0.3, add: true });
    }
    this.add({ kind: 'ring', x, y, life: 22, size: 22, color, add: true });
  }

  dust(x: number, y: number, dir: number, n = 3, big = false): void {
    for (let i = 0; i < n; i++) {
      this.add({
        kind: 'dust', x: x - dir * (1 + this.rand() * 2), y: y + 0.5 + this.rand(),
        vx: -dir * (0.2 + this.rand() * 0.5), vy: 0.08 + this.rand() * 0.15,
        life: 18 + this.rand() * 10, size: (big ? 2.4 : 1.5) + this.rand() * 1.2, color: '#e9e2d8',
      });
    }
  }

  landDust(x: number, y: number, hard: boolean): void {
    for (const d of [-1, 1]) {
      for (let i = 0; i < (hard ? 4 : 2); i++) {
        this.add({ kind: 'dust', x: x + d * (1 + this.rand() * 1.5), y: y + 0.4, vx: d * (0.3 + this.rand() * (hard ? 0.9 : 0.4)), vy: 0.05 + this.rand() * 0.1, life: 16 + this.rand() * 10, size: (hard ? 2.2 : 1.4) + this.rand(), color: '#e9e2d8' });
      }
    }
  }

  /** Lights and dust of a fighter coming in before the bell. */
  enter(x: number, y: number, fx: EnterFx, color: string): void {
    const burst = (dy: number, big: number, kind: HitEffect, ang: number) => this.hit(x, y + dy, big, kind, ang, false);
    switch (fx) {
      case 'slam': this.landDust(x, y, true); this.landDust(x, y, true); burst(1, 9, 'rock', 90); break;
      case 'step': this.landDust(x, y, false); break;
      case 'smoke': case 'mist': case 'dark': this.landDust(x, y, true); break;
      case 'fire': case 'hands': burst(fx === 'hands' ? 11 : 1, 8, 'fire', 90); break;
      case 'blue': burst(1, 8, 'elec', 90); break;
      case 'pool': burst(1, 3, 'elec', 90); break;
      case 'jet': burst(0, 3, 'fire', -90); break;
      default: this.glint(x + 4, y + 14, '#ffffff'); if (fx !== 'glint') this.shieldHit(x, y + 11, color);
    }
  }

  jumpRing(x: number, y: number, air: boolean): void {
    if (air) this.add({ kind: 'ring', x, y: y + 1, life: 14, size: 6, color: '#ffffff', add: true });
    else this.dust(x, y, 0, 2, false);
  }

  trail(x: number, y: number, speed: number, color: string): void {
    this.add({ kind: 'smoke', x: x + (this.rand() - 0.5) * 1.5, y: y + (this.rand() - 0.5) * 1.5, life: 26 + this.rand() * 10, size: 1.6 + Math.min(3.5, speed * 0.7) + this.rand(), color: '#f4f1ee', color2: color });
  }

  glint(x: number, y: number, color: string): void {
    this.add({ kind: 'glint', x, y, life: 10, size: 4, color, add: true });
  }

  koBlast(x: number, y: number, side: string, color: string): void {
    const ang = side === 'left' ? 0 : side === 'right' ? Math.PI : side === 'top' ? -Math.PI / 2 : Math.PI / 2;
    this.add({ kind: 'koBlast', x, y, life: 60, size: 150, color, color2: '#ffffff', ang, add: true });
    for (let i = 0; i < 30; i++) {
      const a = ang + (this.rand() - 0.5) * 1.4;
      const s = 1 + this.rand() * 3.5;
      this.add({ kind: 'debris', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 40 + this.rand() * 30, size: 0.8 + this.rand() * 1.5, color: i % 3 === 0 ? '#ffffff' : color, ang: this.rand() * 6, vr: 0.2, add: true });
    }
  }

  /** A bomb going off: a fireball the size of the blast, a shock ring, embers and smoke. */
  explosion(x: number, y: number, r: number): void {
    this.add({ kind: 'spark', x, y, life: 16, size: r * 1.1, color: '#fff1a8', color2: '#ff6a1a', ang: Math.PI / 2, add: true });
    this.add({ kind: 'ring', x, y, life: 16, size: r * 1.2, color: '#ffb02e', add: true });
    for (let i = 0; i < 18; i++) {
      const a = this.rand() * Math.PI * 2;
      const s = 0.4 + this.rand() * 1.2;
      this.add({ kind: 'ember', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 0.3, life: 20 + this.rand() * 16, size: 0.6 + this.rand() * 1.0, color: '#ffb02e', color2: '#ff4a12', add: true });
    }
    for (let i = 0; i < 7; i++) {
      const a = this.rand() * Math.PI * 2;
      this.add({ kind: 'smoke', x: x + Math.cos(a) * r * 0.4, y: y + Math.sin(a) * r * 0.4, vx: Math.cos(a) * 0.3, vy: 0.15, life: 40 + this.rand() * 20, size: r * 0.35 + this.rand() * 2, color: '#6a645e', color2: '#2a2622' });
    }
  }

  twinkle(x: number, y: number): void {
    this.add({ kind: 'twinkle', x, y, life: 40, size: 5, color: '#ffffff', add: true });
  }

  // ------------------------------------------------------------ drawing

  draw(ctx: CanvasRenderingContext2D): void {
    const normal = this.list.filter((f) => !f.add);
    const additive = this.list.filter((f) => f.add);
    for (const f of normal) this.drawOne(ctx, f);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of additive) this.drawOne(ctx, f);
    ctx.restore();
  }

  private drawOne(ctx: CanvasRenderingContext2D, f: Fx): void {
    const k = f.life / f.max; // 1 -> 0
    const t = 1 - k;
    ctx.globalAlpha = 1;
    switch (f.kind) {
      case 'spark': {
        const s = f.size * (0.6 + 0.6 * Math.sqrt(t));
        // A short flash of light instead of a cartoon star.
        ctx.globalAlpha = k;
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, s);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.25, f.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, s, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'ray': {
        const d0 = f.size * 0.25 * t;
        const d1 = f.size * (0.6 + 0.9 * t);
        const w = Math.max(0.05, f.size * 0.12 * k);
        ctx.globalAlpha = k;
        ctx.beginPath();
        const cx = Math.cos(f.ang);
        const sy = Math.sin(f.ang);
        ctx.moveTo(f.x + cx * d0 - sy * w, f.y + sy * d0 + cx * w);
        ctx.lineTo(f.x + cx * d1, f.y + sy * d1);
        ctx.lineTo(f.x + cx * d0 + sy * w, f.y + sy * d0 - cx * w);
        ctx.closePath();
        ctx.fillStyle = f.color2;
        ctx.fill();
        break;
      }
      case 'ring': {
        ctx.globalAlpha = k * 0.9;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * (0.3 + 0.9 * Math.sqrt(t)), 0, Math.PI * 2);
        ctx.lineWidth = Math.max(0.1, f.size * 0.12 * k);
        ctx.strokeStyle = f.color;
        ctx.stroke();
        break;
      }
      case 'dust': {
        ctx.globalAlpha = k * 0.3;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * (0.4 + t * 0.7), 0, Math.PI * 2);
        ctx.fillStyle = f.color;
        ctx.fill();
        break;
      }
      case 'smoke': {
        ctx.globalAlpha = k * 0.35;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * (0.5 + t * 0.9), 0, Math.PI * 2);
        ctx.fillStyle = t < 0.25 ? f.color2 : f.color;
        ctx.fill();
        break;
      }
      case 'ember': {
        ctx.globalAlpha = k;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * (0.5 + k * 0.5), 0, Math.PI * 2);
        ctx.fillStyle = k > 0.5 ? f.color : f.color2;
        ctx.fill();
        break;
      }
      case 'debris': {
        ctx.globalAlpha = Math.min(1, k * 1.5);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.ang);
        ctx.fillStyle = f.color;
        ctx.fillRect(-f.size / 2, -f.size / 2, f.size, f.size);
        ctx.restore();
        break;
      }
      case 'bolt': {
        ctx.globalAlpha = k;
        ctx.beginPath();
        let x = f.x;
        let y = f.y;
        ctx.moveTo(x, y);
        const steps = 5;
        for (let i = 1; i <= steps; i++) {
          const d = (f.size * i) / steps;
          const jit = (Math.sin(f.seed * 99 + i * 7.3) * f.size) / 6;
          x = f.x + Math.cos(f.ang) * d - Math.sin(f.ang) * jit;
          y = f.y + Math.sin(f.ang) * d + Math.cos(f.ang) * jit;
          ctx.lineTo(x, y);
        }
        ctx.lineWidth = 0.45;
        ctx.strokeStyle = f.color2;
        ctx.stroke();
        ctx.lineWidth = 0.18;
        ctx.strokeStyle = f.color;
        ctx.stroke();
        break;
      }
      case 'slash': {
        ctx.globalAlpha = k;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * (0.6 + 0.4 * t), f.ang - 0.9, f.ang + 0.9);
        ctx.lineWidth = f.size * 0.18 * k;
        ctx.strokeStyle = f.color2;
        ctx.stroke();
        break;
      }
      case 'koBlast': {
        // A tapered beam of light shooting back toward the stage.
        const len = f.size * (0.4 + 0.6 * Math.min(1, t * 3));
        const w = 18 * (1 - t) + 4;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.ang);
        const g = ctx.createLinearGradient(0, 0, len, 0);
        g.addColorStop(0, rgba('#ffffff', 0.95 * k));
        g.addColorStop(0.3, colorA(f.color, 0.8 * k));
        g.addColorStop(1, colorA(f.color, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -w * 0.4);
        ctx.lineTo(len, -w * 1.6);
        ctx.lineTo(len, w * 1.6);
        ctx.lineTo(0, w * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, -w * 0.15);
        ctx.lineTo(len * 0.8, -w * 0.5);
        ctx.lineTo(len * 0.8, w * 0.5);
        ctx.lineTo(0, w * 0.15);
        ctx.fillStyle = rgba('#ffffff', 0.8 * k);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'twinkle': {
        ctx.globalAlpha = Math.sin(t * Math.PI);
        star(ctx, f.x, f.y, f.size * (1 + Math.sin(t * 20) * 0.3), f.size * 0.18, 4, t * 2, '#ffffff');
        break;
      }
      case 'glint': {
        ctx.globalAlpha = k;
        star(ctx, f.x, f.y, f.size * (0.5 + t), f.size * 0.12, 4, 0.4, f.color);
        break;
      }
    }
    ctx.globalAlpha = 1;
  }
}

function colorA(hex: string, a: number): string {
  return rgba(hex, Math.max(0, Math.min(1, a)));
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r1: number, r2: number, n: number, rot: number, color: string): void {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = rot + (i / (n * 2)) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}
