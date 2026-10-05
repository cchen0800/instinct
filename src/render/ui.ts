// Menu drawing in a calm, classical style (Infinity Blade meets Monument Valley): spaced capitals
// in Optima, straight thin-lined panels, a twilight backdrop with pastel towers, the logo, button
// hints, and "puppets" (fighters animated outside a match, for character select and results).
// Older screens still pass comic-style options (italic, skew, outline, shine); text() ignores them.
import type { DeviceId } from '../game/input.ts';
import { Fighter, type StateId } from '../sim/fighter.ts';
import type { CharacterDef } from '../sim/types.ts';
import { OUTLINE, PORT_COLORS, rgba, shade } from './colors.ts';
import { drawFighterAny } from '../render3d/snapshot.ts';

type Ctx = CanvasRenderingContext2D;

/** Optima ships with macOS, so the game keeps its typeface offline. */
export const DISPLAY = `Optima, 'Gill Sans', 'Avenir Next', 'Helvetica Neue', sans-serif`;
export const BODY = `'Avenir Next', Optima, 'Helvetica Neue', Arial, sans-serif`;

export const UI = {
  bg0: '#16122b',
  bg1: '#2c2249',
  ink: '#f6efe4',
  dim: '#c2b6cf',
  faint: '#776d8f',
  gold: '#d9b26a',
  hot: '#e2806f',
  cool: '#78b8c8',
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
  ctx.globalAlpha *= o.alpha ?? 1;
  // Display text is light and widely spaced; body text is regular weight.
  const display = (o.font ?? DISPLAY) === DISPLAY;
  const weight = display ? 500 : Math.min(o.weight ?? 500, 600);
  ctx.font = `${weight} ${o.size}px ${o.font ?? DISPLAY}`;
  (ctx as Ctx & { letterSpacing: string }).letterSpacing = display ? `${(o.size * 0.14).toFixed(1)}px` : '0px';
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.baseline ?? 'middle';
  let w = ctx.measureText(s).width;
  if (o.maxWidth && w > o.maxWidth) {
    const k = o.maxWidth / w;
    ctx.scale(k, 1);
    w = o.maxWidth;
  }
  // A soft shadow keeps text readable over the bright pastel scenes.
  ctx.shadowColor = 'rgba(10,6,24,0.45)';
  ctx.shadowBlur = o.size * 0.18;
  ctx.fillStyle = o.color ?? UI.ink;
  ctx.fillText(s, 0, 0);
  ctx.restore();
  return w;
}

/**
 * A panel: a straight rectangle with a thin line (the old slanted look is gone; `lean` is ignored).
 * Bright fills are toned down so panels sit quietly over the scene.
 */
export function slant(ctx: Ctx, x: number, y: number, w: number, h: number, lean: number, fill: string | CanvasGradient, stroke?: string, lw = 3): void {
  void lean;
  const x0 = x + Math.max(0, lean) * 0.5;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y, w, h);
  ctx.globalAlpha *= 0.82;
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.globalAlpha /= 0.82;
  // A twilight wash mutes whatever bright color a screen passed in.
  ctx.fillStyle = 'rgba(44,34,73,0.5)';
  ctx.fill();
  ctx.lineWidth = Math.min(lw, 1.5);
  ctx.strokeStyle = stroke ?? 'rgba(246,239,228,0.18)';
  ctx.stroke();
  ctx.restore();
}

export function setScreen(ctx: Ctx, dpr: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/**
 * The menu background: a twilight sky, a pale sun, and layers of pastel towers and arches that
 * drift very slowly, like the far scenery of the stages.
 */
export function backdrop(ctx: Ctx, W: number, H: number, t: number, accent: string = UI.hot, accent2: string = UI.cool): void {
  void accent;
  void accent2;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1b1636');
  g.addColorStop(0.55, '#3a2c5e');
  g.addColorStop(0.85, '#8a6a92');
  g.addColorStop(1, '#d9a3a0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Pale sun with a soft halo.
  const sx = W * 0.72;
  const sy = H * 0.58;
  const sr = Math.min(W, H) * 0.16;
  const halo = ctx.createRadialGradient(sx, sy, sr * 0.8, sx, sy, sr * 3);
  halo.addColorStop(0, 'rgba(255,226,196,0.35)');
  halo.addColorStop(1, 'rgba(255,226,196,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f7dcc4';
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();
  // Faint stars high up.
  for (let i = 0; i < 50; i++) {
    const x = (i * 211.7) % W;
    const y = ((i * 97.3) % (H * 0.5));
    ctx.fillStyle = `rgba(255,244,224,${0.25 + 0.2 * Math.sin(t * 0.02 + i)})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  // Two layers of monuments: towers with domes or spires, and arches.
  const layer = (color: string, base: number, scale: number, speed: number, seed: number) => {
    ctx.fillStyle = color;
    const span = W + 400;
    for (let i = 0; i < 9; i++) {
      const k = (seed * 31 + i * 57) % 97;
      const w = (30 + (k % 5) * 12) * scale;
      const h = (90 + (k % 7) * 40) * scale;
      const x = ((i * span) / 9 + t * speed) % span - 200;
      const y = base - h;
      if (k % 3 === 2) {
        // An arch.
        const aw = w * 2.2;
        ctx.fillRect(x, y + h * 0.3, w * 0.4, h * 0.7);
        ctx.fillRect(x + aw - w * 0.4, y + h * 0.3, w * 0.4, h * 0.7);
        ctx.beginPath();
        ctx.arc(x + aw / 2, y + h * 0.3, aw / 2, Math.PI, 0);
        ctx.arc(x + aw / 2, y + h * 0.3, aw / 2 - w * 0.4, 0, Math.PI, true);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, w, h + H);
        ctx.fillRect(x - w * 0.15, y, w * 1.3, w * 0.22);
        ctx.beginPath();
        if (k % 2) ctx.arc(x + w / 2, y, w * 0.5, Math.PI, 0);
        else {
          ctx.moveTo(x - w * 0.1, y);
          ctx.lineTo(x + w / 2, y - w * 1.2);
          ctx.lineTo(x + w * 1.1, y);
        }
        ctx.fill();
      }
    }
  };
  layer('rgba(122,94,142,0.55)', H * 0.86, 1.0, 0.05, 3);
  layer('rgba(70,52,102,0.85)', H * 1.0, 1.4, 0.09, 7);
  // Gentle vignette.
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.8);
  v.addColorStop(0, 'rgba(10,6,24,0)');
  v.addColorStop(1, 'rgba(10,6,24,0.45)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

/** The INSTINCT logo, centered at (x, y): spaced capitals between two thin gold rules. */
export function logo(ctx: Ctx, x: number, y: number, size: number, t: number, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const s = size * 0.72;
  const w = text(ctx, 'INSTINCT', x, y, { size: s, align: 'center', color: '#f6efe4' });
  const breathe = 0.6 + 0.4 * Math.sin(t * 0.03);
  ctx.strokeStyle = rgba(UI.gold, 0.5 + 0.3 * breathe);
  ctx.lineWidth = 1.2;
  for (const dy of [-s * 0.78, s * 0.78]) {
    ctx.beginPath();
    ctx.moveTo(x - w * 0.62, y + dy);
    ctx.lineTo(x + w * 0.62, y + dy);
    ctx.stroke();
  }
  // A small diamond on each rule.
  ctx.fillStyle = UI.gold;
  for (const dy of [-s * 0.78, s * 0.78]) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy - 5);
    ctx.lineTo(x + 5, y + dy);
    ctx.lineTo(x, y + dy + 5);
    ctx.lineTo(x - 5, y + dy);
    ctx.closePath();
    ctx.fill();
  }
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

/** A row of [button, meaning] hints along the bottom of the screen. */
export function hints(ctx: Ctx, items: [Glyph, string][], dev: DeviceId, x: number, y: number, align: 'left' | 'right' | 'center' = 'right', size = 15): void {
  ctx.save();
  ctx.font = `500 ${size}px ${BODY}`;
  const pad = size * 0.45;
  const gap = size * 1.3;
  const parts = items.map(([g, label]) => {
    const key = glyphLabel(g, dev);
    ctx.font = `600 ${size * 0.78}px ${BODY}`;
    const kw = Math.max(size * 1.3, ctx.measureText(key).width + pad * 2);
    ctx.font = `500 ${size}px ${BODY}`;
    const lw = ctx.measureText(label).width;
    return { key, label, kw, lw, w: kw + pad + lw };
  });
  const total = parts.reduce((a, p) => a + p.w, 0) + gap * (parts.length - 1);
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  for (const p of parts) {
    const kh = size * 1.35;
    roundRect(ctx, cx, y - kh / 2, p.kw, kh, kh * 0.2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(246,239,228,0.6)';
    ctx.stroke();
    ctx.fillStyle = UI.ink;
    ctx.font = `600 ${size * 0.78}px ${BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.key, cx + p.kw / 2, y + 1);
    ctx.fillStyle = UI.ink;
    ctx.font = `500 ${size}px ${BODY}`;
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
