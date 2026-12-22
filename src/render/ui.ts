// Menu drawing. The look is a dark instrument panel: a near-black ground, thin grey rules, regular
// weight type, small capital labels in a fixed-width face, square white buttons, and a little green
// for "on" or "ready". Behind every menu is the same field of drifting symbols that matches use.
// Also here: button hints, the logo, and "puppets" (fighters animated outside a match).
// Older screens still pass comic-style options (italic, skew, outline, shine); text() ignores them.
import type { DeviceId } from '../game/input.ts';
import { Fighter, type StateId } from '../sim/fighter.ts';
import type { CharacterDef } from '../sim/types.ts';
import { PORT_COLORS } from './colors.ts';
import { MONO, SANS } from './fonts.ts';
import { drawFighterAny } from '../render3d/snapshot.ts';

type Ctx = CanvasRenderingContext2D;

/** Reading text: Geist, regular weight. */
export const DISPLAY = SANS;
export const BODY = SANS;
export { MONO };

export const UI = {
  /** The ground every screen sits on. */
  bg0: '#0e0e0e',
  /** A panel one step lighter than the ground. */
  bg1: '#131313',
  /** Thin lines between panels and cells. */
  rule: '#202020',
  ink: '#ffffff',
  /** Second-level text: half white. */
  dim: '#878787',
  /** Third-level text and quiet labels. */
  faint: '#565656',
  /** "On", "ready", a good number. Small marks only, never a button fill. */
  green: '#85ed75',
  /** One loud surface per screen at most (the winner's panel). Black text goes on it. */
  lime: '#e3ff50',
  /** Old names, kept so older screens still build. */
  gold: '#85ed75',
  hot: '#ffffff',
  cool: '#878787',
};

export interface TextOpts {
  size: number;
  color?: string;
  weight?: number;
  italic?: boolean;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  outline?: number;
  outlineColor?: string;
  font?: string;
  alpha?: number;
  skew?: number;
  shine?: boolean;
  maxWidth?: number;
  /** Letter spacing in pixels. */
  track?: number;
}

/** Draw text in screen pixels (call after setting the dpr transform). Returns its width. */
export function text(ctx: Ctx, s: string, x: number, y: number, o: TextOpts): number {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= o.alpha ?? 1;
  // Weight stays regular: size, place and brightness carry the order of things.
  const weight = Math.min(o.weight ?? 400, 500) >= 500 && o.font === MONO ? 500 : 400;
  ctx.font = `${weight} ${o.size}px ${o.font ?? DISPLAY}`;
  (ctx as Ctx & { letterSpacing: string }).letterSpacing = `${o.track ?? 0}px`;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.baseline ?? 'middle';
  let w = ctx.measureText(s).width;
  if (o.maxWidth && w > o.maxWidth) {
    const k = o.maxWidth / w;
    ctx.scale(k, 1);
    w = o.maxWidth;
  }
  ctx.fillStyle = o.color ?? UI.ink;
  ctx.fillText(s, 0, 0);
  ctx.restore();
  return w;
}

/** A small label in capitals, fixed-width face: section names, values, tags. Returns its width. */
export function label(ctx: Ctx, s: string, x: number, y: number, size = 12, color: string = UI.dim, align: CanvasTextAlign = 'left', alpha = 1): number {
  return text(ctx, s.toUpperCase(), x, y, { size, color, align, font: MONO, alpha });
}

/** A straight 1 pixel line. */
export function rule(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, color: string = UI.rule): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
  ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
  ctx.stroke();
  ctx.restore();
}

export interface PanelOpts {
  /** 'soft' (default) is the ground with a faint lift, 'solid' hides what is behind it, 'white' is a chosen row or a button, 'lime' is the one loud panel, 'none' draws the outline only. */
  fill?: 'soft' | 'solid' | 'white' | 'lime' | 'none';
  /** Outline color, or null for no outline. */
  stroke?: string | null;
}

/** A square-cornered panel with a thin outline. Panels that touch share their edges. */
export function panel(ctx: Ctx, x: number, y: number, w: number, h: number, o: PanelOpts = {}): void {
  const fill = o.fill ?? 'soft';
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  ctx.save();
  if (fill !== 'none') {
    ctx.fillStyle = fill === 'white' ? '#ffffff' : fill === 'lime' ? UI.lime : fill === 'solid' ? '#101010' : 'rgba(14,14,14,0.82)';
    ctx.fillRect(rx, ry, rw, rh);
    if (fill === 'soft') {
      ctx.fillStyle = 'rgba(255,255,255,0.02)';
      ctx.fillRect(rx, ry, rw, rh);
    }
  }
  const stroke = o.stroke === undefined ? (fill === 'white' || fill === 'lime' ? null : UI.rule) : o.stroke;
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
  }
  ctx.restore();
}

/**
 * A button or a chosen row's label. `on` draws it white with black capitals and a small arrow;
 * off draws a quiet see-through box. Width follows the words. Returns the width.
 */
export function button(ctx: Ctx, s: string, x: number, y: number, on = true, size = 12): number {
  ctx.save();
  ctx.font = `400 ${size}px ${MONO}`;
  const pad = Math.round(size * 0.67);
  const h = Math.round(size * 2.33);
  const arrow = on ? size * 0.9 : 0;
  const w = Math.round(ctx.measureText(s.toUpperCase()).width + pad * 2 + arrow);
  ctx.fillStyle = on ? '#ffffff' : 'rgba(255,255,255,0.1)';
  ctx.fillRect(Math.round(x), Math.round(y - h / 2), w, h);
  if (!on) {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y - h / 2) + 0.5, w - 1, h - 1);
  }
  ctx.restore();
  text(ctx, s.toUpperCase(), x + pad, y + 0.5, { size, font: MONO, color: on ? '#000000' : 'rgba(255,255,255,0.8)' });
  if (on) text(ctx, '›', x + w - pad, y, { size: size * 1.2, font: MONO, color: '#000000', align: 'right' });
  return w;
}

/** A small filled dot: green for on or ready, grey for off. */
export function dot(ctx: Ctx, x: number, y: number, color: string = UI.green, r = 3): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Old name for a panel. Older screens pass a bright fill for the chosen row: a near-solid white
 * fill still means "chosen" and draws white; every other fill becomes the quiet panel.
 */
export function slant(ctx: Ctx, x: number, y: number, w: number, h: number, lean: number, fill: string | CanvasGradient, stroke?: string, lw = 3): void {
  void lean;
  void lw;
  void stroke;
  const m = typeof fill === 'string' ? /^rgba\(255,\s*255,\s*255,\s*([\d.]+)\)$/.exec(fill) : null;
  const white = fill === '#ffffff' || (m !== null && Number(m[1]) > 0.8);
  panel(ctx, x, y, w, h, { fill: white ? 'white' : 'soft' });
}

export function setScreen(ctx: Ctx, dpr: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/** Set by the renderer: draws the moving field of symbols behind a menu. Returns false if it cannot. */
export const field: { draw: ((t: number) => boolean) | null } = { draw: null };

/**
 * The menu background: the drifting field of symbols, darker on the left where the words go.
 * The colors older screens pass are ignored.
 */
export function backdrop(ctx: Ctx, W: number, H: number, t: number, accent?: string, accent2?: string): void {
  void accent;
  void accent2;
  ctx.clearRect(0, 0, W, H);
  if (!field.draw?.(t)) {
    ctx.fillStyle = UI.bg0;
    ctx.fillRect(0, 0, W, H);
  }
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(14,14,14,0.78)');
  g.addColorStop(0.55, 'rgba(14,14,14,0.3)');
  g.addColorStop(1, 'rgba(14,14,14,0.1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const b = ctx.createLinearGradient(0, H * 0.7, 0, H);
  b.addColorStop(0, 'rgba(14,14,14,0)');
  b.addColorStop(1, 'rgba(14,14,14,0.7)');
  ctx.fillStyle = b;
  ctx.fillRect(0, H * 0.7, W, H * 0.3);
}

const dotCache = new Map<string, HTMLCanvasElement>();

/**
 * Words drawn as a grid of small dots, like a display made of lamps. Returns the picture, cached.
 * `step` is the space between dots in pixels.
 */
export function dotWords(s: string, size: number, step: number, dpr: number): HTMLCanvasElement {
  const key = `${s}|${Math.round(size)}|${step}|${dpr}|${document.fonts.check(`500 ${Math.round(size)}px ${MONO}`)}`;
  let c = dotCache.get(key);
  if (c) return c;
  const src = document.createElement('canvas');
  const sx = src.getContext('2d')!;
  const font = `500 ${size}px ${MONO}`;
  sx.font = font;
  const w = Math.ceil(sx.measureText(s).width + size * 0.2);
  const h = Math.ceil(size * 1.2);
  src.width = w;
  src.height = h;
  sx.font = font;
  sx.textBaseline = 'middle';
  sx.fillStyle = '#fff';
  sx.fillText(s, size * 0.1, h / 2);
  const data = sx.getImageData(0, 0, w, h).data;
  c = document.createElement('canvas');
  c.width = Math.ceil(w * dpr);
  c.height = Math.ceil(h * dpr);
  const cx = c.getContext('2d')!;
  cx.scale(dpr, dpr);
  cx.fillStyle = '#fff';
  const r = Math.max(0.6, step * 0.24);
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2; x < w; x += step) {
      const a = data[(Math.floor(y) * w + Math.floor(x)) * 4 + 3];
      if (a < 110) continue;
      cx.beginPath();
      cx.arc(x, y, r, 0, Math.PI * 2);
      cx.fill();
    }
  }
  dotCache.set(key, c);
  return c;
}

/** The INSTINCT name in dots. `align` says which point of the word (x, y) is: its left middle or its center. */
export function logo(ctx: Ctx, x: number, y: number, size: number, t: number, alpha = 1, align: 'left' | 'center' = 'center'): void {
  void t;
  const dpr = ctx.getTransform().a || 1;
  const step = Math.max(3, Math.round(size / 22));
  const img = dotWords('INSTINCT', size, step, dpr);
  const w = img.width / dpr;
  const h = img.height / dpr;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.drawImage(img, align === 'center' ? x - w / 2 : x, y - h / 2, w, h);
  ctx.restore();
}

// ---------------------------------------------------------------- button hints

export type Glyph = 'ok' | 'back' | 'start' | 'x' | 'y' | 'l' | 'r' | 'move' | 'lr' | 'info';

/** The key or button for a menu action on this device. */
export function glyphLabel(g: Glyph, dev: DeviceId): string {
  const pad = dev.startsWith('pad');
  if (pad) return { ok: '✕', back: '○', start: 'OPTIONS', x: '□', y: '△', l: 'L1', r: 'R1', move: '◆', lr: 'L1/R1', info: 'R3' }[g];
  return { ok: 'SPACE', back: 'ESC', start: 'ENTER', x: 'X', y: 'C', l: 'Q', r: 'E', move: 'W A S D', lr: 'Q/E', info: 'M' }[g];
}

/** A row of [button, meaning] hints along the bottom of the screen: the key in a thin box, then what it does. */
export function hints(ctx: Ctx, items: [Glyph, string][], dev: DeviceId, x: number, y: number, align: 'left' | 'right' | 'center' = 'right', size = 15): void {
  ctx.save();
  const fs = Math.max(11, Math.round(size * 0.8));
  const pad = Math.round(fs * 0.5);
  const gap = fs * 1.6;
  const font = `400 ${fs}px ${MONO}`;
  ctx.font = font;
  const parts = items.map(([g, what]) => {
    const key = glyphLabel(g, dev);
    const kw = Math.round(Math.max(fs * 1.7, ctx.measureText(key).width + pad * 2));
    const lw = ctx.measureText(what.toUpperCase()).width;
    return { key, what: what.toUpperCase(), kw, w: kw + pad + lw };
  });
  const total = parts.reduce((a, p) => a + p.w, 0) + gap * (parts.length - 1);
  let cx = Math.round(align === 'right' ? x - total : align === 'center' ? x - total / 2 : x);
  const kh = Math.round(fs * 1.8);
  for (const p of parts) {
    ctx.fillStyle = 'rgba(14,14,14,0.6)';
    ctx.fillRect(cx, Math.round(y - kh / 2), p.kw, kh);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.strokeRect(cx + 0.5, Math.round(y - kh / 2) + 0.5, p.kw - 1, kh - 1);
    ctx.font = font;
    ctx.fillStyle = UI.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.key, cx + p.kw / 2, y + 0.5);
    ctx.fillStyle = UI.dim;
    ctx.textAlign = 'left';
    ctx.fillText(p.what, cx + p.kw + pad, y + 0.5);
    cx += p.w + gap;
  }
  ctx.restore();
}

/** Kept for older callers. Corners are square now, so `r` is ignored. */
export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  void r;
  ctx.beginPath();
  ctx.rect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w), Math.round(h));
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
