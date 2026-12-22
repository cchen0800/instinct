// Pieces the menu screens share: the page margins, the heading at the top of a screen, the line
// above the button hints, cells that share their edges, a row of a list, and text that wraps.
import { BODY, MONO, UI, label, panel, rule, text } from './ui.ts';

type Ctx = CanvasRenderingContext2D;

/** The size of a small capital label. Never under 11 pixels, so it stays readable on a small window. */
export function lab(s: number): number {
  return Math.max(11, Math.round(12 * s));
}

/** Where things go on a menu screen, in screen pixels. `s` is the screen's scale (1 at 1280 x 720). */
export function page(W: number, H: number, s: number): { m: number; top: number; bottom: number; w: number; h: number } {
  const m = Math.round(40 * s);
  const top = Math.round(96 * s);
  const bottom = H - 52;
  return { m, top, bottom, w: W - m * 2, h: bottom - top };
}

/**
 * The top of a menu screen: a small line that says where you are, the screen's name under it, an
 * optional note on the right, and a line across the screen. Content starts on that line.
 */
export function head(ctx: Ctx, W: number, s: number, where: string, title: string, right = ''): void {
  const m = Math.round(40 * s);
  label(ctx, where, m, 30 * s, lab(s), UI.faint);
  text(ctx, title, m, 64 * s, { size: 30 * s });
  if (right) label(ctx, right, W - m, 66 * s, lab(s), UI.dim, 'right');
  rule(ctx, m, Math.round(96 * s), W - m, Math.round(96 * s));
}

/** The line above the button hints at the bottom of a screen. */
export function foot(ctx: Ctx, W: number, H: number, s: number): void {
  const m = Math.round(40 * s);
  rule(ctx, m, H - 52, W - m, H - 52);
}

/**
 * A cell of a grid. Cells that touch share one line, not two side by side: each cell reaches one
 * pixel into the next. `on` draws it white (the chosen thing).
 */
export function cell(ctx: Ctx, x: number, y: number, w: number, h: number, fill: 'soft' | 'solid' | 'white' | 'lime' | 'none' = 'soft', stroke: string | null = UI.rule): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const x1 = Math.round(x + w);
  const y1 = Math.round(y + h);
  panel(ctx, x0, y0, x1 - x0 + 1, y1 - y0 + 1, { fill, stroke });
}

/** A 1 pixel outline around a cell, drawn over its shared edges: the mark for "this one". */
export function outline(ctx: Ctx, x: number, y: number, w: number, h: number, color: string = UI.ink): void {
  cell(ctx, x, y, w, h, 'none', color);
}

export interface RowOpts {
  /** A two-digit number in front of the name, like "01". */
  index?: string;
  /** The setting's value, on the right. */
  value?: string;
  /** Text size. */
  size?: number;
}

/**
 * One row of a list: the name on the left in capitals, the value on the right. The chosen row is
 * white with black words, and its value sits between two small arrows.
 */
export function row(ctx: Ctx, name: string, x: number, y: number, w: number, h: number, on: boolean, s: number, o: RowOpts = {}): void {
  cell(ctx, x, y, w, h, on ? 'white' : 'soft');
  const size = o.size ?? Math.max(12, 14 * s);
  const ink = on ? '#000000' : UI.ink;
  const quiet = on ? 'rgba(0,0,0,0.5)' : UI.faint;
  const cy = y + h / 2 + 0.5;
  const pad = 16 * s;
  let lx = x + pad;
  if (o.index) {
    text(ctx, o.index, lx, cy, { size, font: MONO, color: quiet });
    lx += size * 2.6;
  }
  text(ctx, name.toUpperCase(), lx, cy, { size, font: MONO, color: ink });
  if (o.value !== undefined) {
    const v = on ? `‹  ${o.value}  ›` : o.value;
    text(ctx, v.toUpperCase(), x + w - pad, cy, { size, font: MONO, color: on ? ink : UI.dim, align: 'right' });
  } else if (on) text(ctx, '›', x + w - pad, cy - 1, { size: size * 1.2, font: MONO, color: ink, align: 'right' });
}

/** Break a sentence into lines no wider than w. */
export function wrap(ctx: Ctx, str: string, w: number, size: number, font: string = BODY): string[] {
  ctx.save();
  ctx.font = `400 ${size}px ${font}`;
  const out: string[] = [];
  let line = '';
  for (const word of str.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (line && ctx.measureText(next).width > w) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  ctx.restore();
  return out;
}

/** Text that wraps to fit width w. (x, y) is the middle of the first line's left end. Returns the height used. */
export function lines(ctx: Ctx, str: string, x: number, y: number, w: number, size: number, color: string = UI.dim, font: string = BODY): number {
  const lh = size * 1.45;
  const ls = wrap(ctx, str, w, size, font);
  ls.forEach((l, i) => text(ctx, l, x, y + i * lh, { size, font, color }));
  return ls.length * lh;
}

/** "01", "02", ... */
export function num(i: number): string {
  return String(i).padStart(2, '0');
}
