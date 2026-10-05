// Drawing for the instructions: keycaps, rows of "keys + what they do", and one fighter's guide.
import { GUIDES } from '../characters/guides.ts';
import { fillKeys, labels } from '../game/keys.ts';
import type { CharacterDef } from '../sim/types.ts';
import { BODY, UI, roundRect, text } from './ui.ts';

type Ctx = CanvasRenderingContext2D;

/** One keycap with a label inside. Returns its width. */
export function keycap(ctx: Ctx, key: string, x: number, y: number, size: number, hot = false): number {
  ctx.save();
  ctx.font = `600 ${size * 0.72}px ${BODY}`;
  const pad = size * 0.4;
  const w = Math.max(size * 1.25, ctx.measureText(key).width + pad * 2);
  const h = size * 1.3;
  roundRect(ctx, x, y - h / 2, w, h, h * 0.2);
  ctx.fillStyle = hot ? 'rgba(217,178,106,0.22)' : 'rgba(246,239,228,0.08)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = hot ? UI.gold : 'rgba(246,239,228,0.6)';
  ctx.stroke();
  ctx.fillStyle = UI.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(key, x + w / 2, y + 1);
  ctx.restore();
  return w;
}

/** Keycaps joined by "+" or "/" (for example ['S', '+', 'J']). Returns the total width. */
export function keyCombo(ctx: Ctx, keys: string[], x: number, y: number, size: number, hot = false): number {
  let cx = x;
  for (const k of keys) {
    if (k === '+' || k === '/' || k === 'or' || k === 'then') {
      const w = text(ctx, k, cx + size * 0.25, y, { size: size * 0.75, font: BODY, color: UI.dim });
      cx += w + size * 0.5;
    } else cx += keycap(ctx, k, cx, y, size, hot) + size * 0.2;
  }
  return cx - x;
}

/** A list of [keys, what they do] rows. The labels line up in one column. Returns the height used. */
export function keyRows(ctx: Ctx, rows: [string[], string][], x: number, y: number, size: number, labelX: number, maxW: number): number {
  const rowH = size * 1.75;
  rows.forEach(([keys, label], i) => {
    const ry = y + i * rowH;
    keyCombo(ctx, keys, x, ry, size);
    text(ctx, label, x + labelX, ry, { size: size * 0.95, font: BODY, color: UI.ink, maxWidth: maxW - labelX });
  });
  return rows.length * rowH;
}

/** Body text that wraps onto more lines to fit width w. Returns the height used. */
export function para(ctx: Ctx, s: string, x: number, y: number, w: number, size: number, color: string = UI.ink, weight = 500): number {
  ctx.save();
  ctx.font = `${weight} ${size}px ${BODY}`;
  const lines: string[] = [];
  let line = '';
  for (const word of s.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (line && ctx.measureText(next).width > w) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  ctx.restore();
  const lh = size * 1.32;
  lines.forEach((l, i) => text(ctx, l, x, y + i * lh, { size, font: BODY, weight, color }));
  return lines.length * lh;
}

/** Turn a guide's key text like "A or D + {special}" into keycaps for the layout in use. */
export function splitKeys(s: string): string[] {
  return s.split(' ').filter(Boolean).map(fillKeys);
}

/**
 * One fighter's guide: how they win, the four specials, and tips. Draws inside a box of width w
 * starting at (x, y). Returns the height used.
 */
export function drawFighterGuide(ctx: Ctx, c: CharacterDef, x: number, y: number, w: number, size: number): number {
  const g = GUIDES[c.id];
  if (!g) return 0;
  let cy = y;
  cy += para(ctx, g.style, x, cy, w, size * 1.05) + size * 0.7;
  text(ctx, 'SPECIAL MOVES', x, cy, { size: size * 0.8, color: UI.gold });
  cy += size * 1.6;
  const keyW = size * 6.4;
  const nameW = size * 7.6;
  for (const [keys, name, what] of g.specials) {
    keyCombo(ctx, splitKeys(keys), x, cy, size * 0.85);
    text(ctx, name, x + keyW, cy, { size: size * 0.95, font: BODY, weight: 600, color: UI.gold, maxWidth: nameW - size * 0.4 });
    const h = para(ctx, fillKeys(what), x + keyW + nameW, cy, w - keyW - nameW, size * 0.88);
    cy += Math.max(size * 1.75, h + size * 0.55);
  }
  cy += size * 0.5;
  text(ctx, 'TIPS', x, cy, { size: size * 0.8, color: UI.gold });
  cy += size * 1.5;
  for (const tip of g.tips) {
    cy += para(ctx, '·  ' + fillKeys(tip), x, cy, w, size * 0.88, UI.dim) + size * 0.25;
  }
  return cy - y;
}

/** The short list of keyboard keys every player needs first, for the layout in use. */
export function keyBasics(): [string[], string][] {
  const k = labels();
  return [
    [['W', 'A', 'S', 'D'], 'Move'],
    [['W'], 'Jump'],
    [[k.attack], 'Attack'],
    [[k.special], 'Special'],
    [[k.shield], 'Shield'],
    [k.smash, 'Smash'],
    [k.grab, 'Grab'],
  ];
}
