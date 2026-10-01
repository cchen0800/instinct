// Menu drawing: bold slanted text, angled panels, the animated backdrop, the logo, button hints,
// and "puppets" (fighters animated outside a match, for character select and results).
import type { DeviceId } from '../game/input.ts';
import { Fighter, type StateId } from '../sim/fighter.ts';
import type { CharacterDef } from '../sim/types.ts';
import { OUTLINE, PORT_COLORS, rgba, shade } from './colors.ts';
import { drawFighterAny } from '../render3d/snapshot.ts';

type Ctx = CanvasRenderingContext2D;

export const DISPLAY = `'Avenir Next Condensed', 'Avenir Next', Futura, Impact, 'Arial Black', sans-serif`;
export const BODY = `'Avenir Next', 'Helvetica Neue', Arial, sans-serif`;

export const UI = {
  bg0: '#07060f',
  bg1: '#141127',
  ink: '#f4f1ff',
  dim: '#9d97bd',
  faint: '#5d587a',
  gold: '#ffd447',
  hot: '#ff3b4e',
  cool: '#3b8bff',
};

export interface TextOpts {
  size: number;
  color?: string;
  weight?: number;
  italic?: boolean;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  /** Outline width as a share of the size (0 = none). */
  outline?: number;
  outlineColor?: string;
  font?: string;
  alpha?: number;
  /** Horizontal shear, negative leans right. */
  skew?: number;
  /** Vertical gradient from white to color (logo style). */
  shine?: boolean;
  maxWidth?: number;
}

/** Draw text in screen pixels (call after setting the dpr transform). */
export function text(ctx: Ctx, s: string, x: number, y: number, o: TextOpts): number {
  ctx.save();
  ctx.translate(x, y);
  if (o.skew) ctx.transform(1, 0, o.skew, 1, 0, 0);
  ctx.globalAlpha *= o.alpha ?? 1;
  ctx.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 800} ${o.size}px ${o.font ?? DISPLAY}`;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.baseline ?? 'middle';
  ctx.lineJoin = 'round';
  let w = ctx.measureText(s).width;
  if (o.maxWidth && w > o.maxWidth) {
    const k = o.maxWidth / w;
    ctx.scale(k, 1);
    w = o.maxWidth;
  }
  if (o.outline) {
    ctx.lineWidth = o.size * o.outline;
    ctx.strokeStyle = o.outlineColor ?? OUTLINE;
    ctx.strokeText(s, 0, 0);
  }
  const color = o.color ?? UI.ink;
  if (o.shine) {
    const g = ctx.createLinearGradient(0, -o.size * 0.5, 0, o.size * 0.5);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, color);
    g.addColorStop(1, shade(color, 0.55));
    ctx.fillStyle = g;
  } else ctx.fillStyle = color;
  ctx.fillText(s, 0, 0);
  ctx.restore();
  return w;
}

/** A parallelogram panel leaning right by `lean` pixels over its height. */
export function slant(ctx: Ctx, x: number, y: number, w: number, h: number, lean: number, fill: string | CanvasGradient, stroke?: string, lw = 3): void {
  ctx.beginPath();
  ctx.moveTo(x + lean, y);
  ctx.lineTo(x + w + lean, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

export function setScreen(ctx: Ctx, dpr: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/** The animated menu background: dark gradient, drifting light streaks, slow sparks. */
export function backdrop(ctx: Ctx, W: number, H: number, t: number, accent: string = UI.hot, accent2: string = UI.cool): void {
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, UI.bg1);
  g.addColorStop(1, UI.bg0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Big soft color pools.
  const pool = (cx: number, cy: number, r: number, c: string, a: number) => {
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, rgba(c, a));
    rg.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  };
  pool(W * (0.15 + 0.05 * Math.sin(t * 0.004)), H * 0.2, Math.max(W, H) * 0.55, accent, 0.18);
  pool(W * (0.85 + 0.05 * Math.cos(t * 0.003)), H * 0.85, Math.max(W, H) * 0.6, accent2, 0.16);
  // Diagonal streaks.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const speed = 0.6 + (i % 3) * 0.35;
    const span = W + H;
    const x = ((i * 397 + t * speed * 2.2) % span) - H;
    const wdt = 18 + (i % 4) * 26;
    const a = 0.025 + (i % 3) * 0.012;
    ctx.fillStyle = rgba(i % 2 ? accent : accent2, a);
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + wdt, H);
    ctx.lineTo(x + wdt + H * 0.6, 0);
    ctx.lineTo(x + H * 0.6, 0);
    ctx.closePath();
    ctx.fill();
  }
  // Sparks.
  for (let i = 0; i < 40; i++) {
    const sx = (i * 173.3 + t * (0.15 + (i % 5) * 0.05)) % W;
    const sy = H - ((i * 97.1 + t * (0.3 + (i % 7) * 0.08)) % (H + 40));
    const r = 0.8 + (i % 3) * 0.6;
    ctx.fillStyle = rgba(i % 2 ? '#ffffff' : accent, 0.15 + 0.1 * Math.sin(t * 0.05 + i));
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Vignette.
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

/** The INSTINCT logo, centered at (x, y). */
export function logo(ctx: Ctx, x: number, y: number, size: number, t: number, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  // Slash behind the word.
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.08);
  const sw = size * 3.9;
  const sh = size * 0.32;
  const sg = ctx.createLinearGradient(-sw / 2, 0, sw / 2, 0);
  sg.addColorStop(0, rgba(UI.hot, 0));
  sg.addColorStop(0.3, rgba(UI.hot, 0.85));
  sg.addColorStop(0.7, rgba('#ff9a3d', 0.85));
  sg.addColorStop(1, rgba('#ff9a3d', 0));
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.moveTo(-sw / 2, sh * 0.2);
  ctx.lineTo(sw / 2, -sh * 0.6);
  ctx.lineTo(sw / 2, -sh * 0.1);
  ctx.lineTo(-sw / 2, sh * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Glow.
  ctx.save();
  ctx.shadowColor = rgba('#ff7a3d', 0.65);
  ctx.shadowBlur = size * 0.35;
  text(ctx, 'INSTINCT', x, y, { size, italic: true, weight: 900, align: 'center', color: '#ffd447', outline: 0.16, skew: -0.18, shine: true });
  ctx.restore();
  // Moving highlight across the letters.
  const k = ((t % 240) / 240) * 2 - 0.5;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.35 * alpha;
  ctx.font = `italic 900 ${size}px ${DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.18, 1, 0, 0);
  const w = ctx.measureText('INSTINCT').width;
  const hg = ctx.createLinearGradient(-w / 2 + k * w - size, 0, -w / 2 + k * w + size, 0);
  hg.addColorStop(0, 'rgba(255,255,255,0)');
  hg.addColorStop(0.5, 'rgba(255,255,255,1)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg;
  ctx.fillText('INSTINCT', 0, 0);
  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------- button hints

export type Glyph = 'ok' | 'back' | 'start' | 'x' | 'y' | 'l' | 'r' | 'move' | 'lr';

/** The key or button for a menu action on this device. */
export function glyphLabel(g: Glyph, dev: DeviceId): string {
  const pad = dev.startsWith('pad');
  if (pad) return { ok: '✕', back: '○', start: 'OPTIONS', x: '□', y: '△', l: 'L1', r: 'R1', move: '◆', lr: 'L1/R1' }[g];
  return { ok: 'J', back: 'ESC', start: 'ENTER', x: 'X', y: 'C', l: 'Q', r: 'E', move: 'ARROWS', lr: 'Q/E' }[g];
}

/** A row of [button, meaning] hints along the bottom of the screen. */
export function hints(ctx: Ctx, items: [Glyph, string][], dev: DeviceId, x: number, y: number, align: 'left' | 'right' | 'center' = 'right', size = 15): void {
  ctx.save();
  ctx.font = `700 ${size}px ${BODY}`;
  const pad = size * 0.45;
  const gap = size * 1.3;
  const parts = items.map(([g, label]) => {
    const key = glyphLabel(g, dev);
    ctx.font = `800 ${size * 0.82}px ${BODY}`;
    const kw = Math.max(size * 1.3, ctx.measureText(key).width + pad * 2);
    ctx.font = `700 ${size}px ${BODY}`;
    const lw = ctx.measureText(label).width;
    return { key, label, kw, lw, w: kw + pad + lw };
  });
  const total = parts.reduce((a, p) => a + p.w, 0) + gap * (parts.length - 1);
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  for (const p of parts) {
    const kh = size * 1.35;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundRect(ctx, cx, y - kh / 2, p.kw, kh, kh * 0.3);
    ctx.fill();
    ctx.fillStyle = '#16131f';
    ctx.font = `800 ${size * 0.82}px ${BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.key, cx + p.kw / 2, y + 1);
    ctx.fillStyle = UI.ink;
    ctx.font = `700 ${size}px ${BODY}`;
    ctx.textAlign = 'left';
    ctx.fillText(p.label, cx + p.kw + pad, y + 1);
    cx += p.w + gap;
  }
  ctx.restore();
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// ---------------------------------------------------------------- puppets

/** A fighter animated outside a match, for menus. */
export class Puppet {
  readonly f: Fighter;
  private t = 0;
  constructor(char: CharacterDef, palette: number, facing: 1 | -1 = 1) {
    this.f = new Fighter(0, char, { palette, team: 0, stocks: 1, cpuLevel: 0, name: '' });
    this.f.spawn(0, 0, facing);
    this.play('idle');
  }

  play(state: StateId): void {
    this.f.go(state);
    this.f.sf = 0;
    this.t = 0;
  }

  tick(): void {
    this.t++;
    this.f.sf++;
    this.f.idleT++;
    this.f.updateAnim();
  }

  /** Draw with the feet at screen (x, y), `px` screen pixels per world unit. */
  draw(ctx: Ctx, x: number, y: number, px: number, dpr: number, o: { time: number; tint?: string | null; alpha?: number } = { time: 0 }): void {
    ctx.save();
    ctx.setTransform(px * dpr, 0, 0, -px * dpr, x * dpr, y * dpr);
    drawFighterAny(ctx, this.f, { time: o.time, tint: o.tint ?? null, alpha: o.alpha ?? 1 });
    ctx.restore();
  }
}

export function portColor(i: number): string {
  return PORT_COLORS[i % 4];
}

/** Ease out with a little overshoot, 0..1. */
export function outBack(t: number): number {
  const c = 1.70158;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

export function outCubic(t: number): number {
  const u = 1 - Math.min(1, Math.max(0, t));
  return 1 - u * u * u;
}
