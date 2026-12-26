// The match display: one ruled cell per fighter along the bottom (name, stocks left, damage),
// plus the countdown and GAME text. Drawn in screen space, over the letters.
import { Fighter } from '../sim/fighter.ts';
import type { Match } from '../sim/match.ts';
import { fighterColor, percentColor, rgba } from './colors.ts';
import { MONO, SANS } from './fonts.ts';
import { UI, dotWords, panel } from './ui.ts';

export const FONT = SANS;

type Ctx = CanvasRenderingContext2D;

export class Hud {
  /** Training: stocks never run out, so show an infinity sign. */
  infinite = false;
  private shown: number[] = [];
  private shake: number[] = [];
  private flash: number[] = [];
  private matchRef: Match | null = null;

  private setup(m: Match): void {
    this.matchRef = m;
    this.shown = m.fighters.map((f) => f.percent);
    this.shake = m.fighters.map(() => 0);
    this.flash = m.fighters.map(() => 0);
  }

  update(m: Match): void {
    if (this.matchRef !== m) this.setup(m);
    m.fighters.forEach((f, i) => {
      const d = f.percent - this.shown[i];
      if (d > 0.05) {
        this.shake[i] = Math.min(18, 4 + d * 0.9);
        this.flash[i] = 8;
      }
      this.shown[i] = f.percent;
      if (this.shake[i] > 0) this.shake[i] *= 0.82;
      if (this.shake[i] < 0.3) this.shake[i] = 0;
      if (this.flash[i] > 0) this.flash[i]--;
    });
  }

  /** 1: solid. Lower while a fighter stands behind the boxes. */
  private solid = 1;
  private sheet: HTMLCanvasElement | null = null;

  /** `at` turns a place in the world into one on the screen. */
  draw(ctx: Ctx, m: Match, W: number, H: number, dpr: number, t: number, at?: (x: number, y: number) => readonly [number, number]): void {
    if (this.matchRef !== m) this.setup(m);
    const n = m.fighters.length;
    const scale = Math.min(1.25, Math.max(0.7, Math.min(W / 1280, H / 720)));
    // The cells touch and share their edges, like one instrument.
    const cw = Math.round(Math.min(210 * scale, (W * 0.92) / n));
    const ch = Math.round(66 * scale);
    const x0 = Math.round((W - cw * n) / 2);
    const y0 = Math.round(H - ch - 16 * scale);
    const behind = !!at && m.fighters.some((f) => {
      if (f.state === 'dead') return false;
      const [x, foot] = at(f.x, f.y), [, head] = at(f.x, f.y + f.attrs.height), half = (foot - head) * 0.3;
      return x + half > x0 && x - half < x0 + cw * n && foot > y0 + 2 && head < y0 + ch;
    });
    this.solid += ((behind ? 0.42 : 1) - this.solid) * 0.18;
    const paint = (c: Ctx): void => {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      m.fighters.forEach((f, i) => this.drawPanel(c, m, f, i, x0 + cw * i, y0, cw + (i < n - 1 ? 1 : 0), ch, scale, t));
    };
    if (this.solid > 0.97) return paint(ctx);
    // See-through: painted on a sheet of its own first, so the boxes and their numbers fade as one.
    const c = (this.sheet ??= document.createElement('canvas'));
    if (c.width !== ctx.canvas.width || c.height !== ctx.canvas.height) Object.assign(c, { width: ctx.canvas.width, height: ctx.canvas.height });
    const s = c.getContext('2d') as Ctx;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.clearRect(0, 0, c.width, c.height);
    paint(s);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = this.solid;
    const top = Math.max(0, Math.floor((y0 - 30) * dpr)), tall = c.height - top;
    ctx.drawImage(c, 0, top, c.width, tall, 0, top, c.width, tall);
    ctx.restore();
  }

  private drawPanel(ctx: Ctx, m: Match, f: Fighter, i: number, x: number, y: number, w: number, h: number, s: number, t: number): void {
    void t;
    const port = fighterColor(m, f);
    const out = f.state === 'dead';
    panel(ctx, x, y, w, h);
    const pad = 12 * s;

    // Top line: a dot in the player's color, who it is, and the fighter's name.
    ctx.save();
    ctx.globalAlpha = out ? 0.4 : 1;
    ctx.fillStyle = port;
    ctx.beginPath();
    ctx.arc(x + pad + 3 * s, y + 15 * s, 3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `400 ${Math.max(10, 11 * s)}px ${MONO}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const tag = f.cpuLevel > 0 ? `CPU ${f.cpuLevel}` : `P${f.id + 1}`;
    ctx.fillStyle = UI.ink;
    ctx.fillText(tag, x + pad + 11 * s, y + 15.5 * s);
    const tw = ctx.measureText(tag).width;
    ctx.fillStyle = UI.dim;
    ctx.fillText(f.char.name.toUpperCase(), x + pad + 11 * s + tw + 7 * s, y + 15.5 * s);

    // Stocks left: small squares at the right of the top line.
    const sq = 6 * s;
    const sr = x + w - pad;
    if (this.infinite) {
      ctx.textAlign = 'right';
      ctx.fillStyle = UI.dim;
      ctx.fillText('∞', sr, y + 15.5 * s);
    } else if (f.stocks <= 6) {
      ctx.fillStyle = UI.ink;
      for (let k = 0; k < f.stocks; k++) ctx.fillRect(Math.round(sr - sq - k * (sq + 4 * s)), Math.round(y + 15 * s - sq / 2), Math.round(sq), Math.round(sq));
    } else {
      ctx.textAlign = 'right';
      ctx.fillStyle = UI.ink;
      ctx.fillText(`× ${f.stocks}`, sr, y + 15.5 * s);
    }

    // Damage: a large plain number. It turns from white toward red as it climbs, and shakes on a hit.
    const shake = this.shake[i];
    const ox = shake ? (Math.random() * 2 - 1) * shake * s * 0.4 : 0;
    const oy = shake ? (Math.random() * 2 - 1) * shake * s * 0.4 : 0;
    const px = x + pad + ox;
    const py = y + h - 13 * s + oy;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (!out) {
      const pct = f.percent;
      const whole = Math.floor(pct);
      const dec = Math.floor((pct - whole) * 10);
      const col = this.flash[i] > 4 ? '#ffffff' : percentColor(pct);
      ctx.font = `400 ${34 * s}px ${SANS}`;
      ctx.fillStyle = col;
      ctx.fillText(`${whole}`, px, py);
      const wNum = ctx.measureText(`${whole}`).width;
      ctx.font = `400 ${15 * s}px ${SANS}`;
      ctx.globalAlpha = 0.6;
      ctx.fillText(`.${dec}%`, px + wNum + 1 * s, py);
    } else {
      ctx.font = `400 ${Math.max(10, 11 * s)}px ${MONO}`;
      ctx.fillStyle = UI.faint;
      ctx.fillText(f.stocks > 0 ? 'RETURNING' : 'OUT', px, py - 4 * s);
    }
    ctx.restore();
  }
}

/** Draw the countdown's words ahead of time, so the first one does not hold up the fight. */
export function warmWords(dpr: number): void {
  for (const w of ['3', '2', '1', 'GO', 'GAME']) dotWords(w, 180, 7, dpr);
}

/**
 * Big centered words made of dots, like a lamp display: the countdown, GO and GAME.
 * Small text (the match clock) is plain fixed-width type instead. `fill` and `skew` are kept for
 * old callers and ignored: the words are white.
 */
export function bigText(ctx: Ctx, text: string, x: number, y: number, size: number, fill: string, dpr: number, alpha = 1, skew = 0): void {
  void skew;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (size < 60) {
    ctx.font = `400 ${Math.round(size * 0.6)}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 20;
    const h = Math.round(size * 1.1);
    panel(ctx, x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = fill === '#ffffff' ? UI.ink : fill;
    ctx.fillText(text, x, y + 1);
  } else {
    // One picture per word, drawn once at a fixed size and scaled to fit, so a growing word costs nothing.
    const img = dotWords(text.replace('!', ''), 180, 7, dpr);
    const k = (size * 0.8) / 180;
    const w = (img.width / dpr) * k;
    const h = (img.height / dpr) * k;
    // A soft dark patch behind it, so the dots read over a bright map.
    const g = ctx.createRadialGradient(x, y, 0, x, y, w * 0.62);
    g.addColorStop(0, 'rgba(8,8,12,0.42)');
    g.addColorStop(0.6, 'rgba(8,8,12,0.24)');
    g.addColorStop(1, 'rgba(8,8,12,0)');
    ctx.save();
    ctx.translate(0, y * 0.45);
    ctx.scale(1, 0.55);
    ctx.fillStyle = g;
    ctx.fillRect(x - w, y - w, w * 2, w * 2);
    ctx.restore();
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  }
  ctx.restore();
}

export function vignette(ctx: Ctx, W: number, H: number, dpr: number, color: string, a: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
  g.addColorStop(0, rgba(color, 0));
  g.addColorStop(1, rgba(color, a));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}
