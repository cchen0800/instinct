// Drawing for the instructions: keycaps, rows of "keys + what they do", and one fighter's guide.
import { GUIDES } from '../characters/guides.ts';
import { fillKeys, labels, layout } from '../game/keys.ts';
import type { CharacterDef } from '../sim/types.ts';
import { BODY, MONO, UI, label, text } from './ui.ts';

type Ctx = CanvasRenderingContext2D;

/** One key: a square box with a thin outline and the key's name inside. `hot` draws it white. Returns its width. */
export function keycap(ctx: Ctx, key: string, x: number, y: number, size: number, hot = false): number {
  ctx.save();
  // The letters never go under 11 pixels.
  const fs = Math.max(11, size * 0.72);
  ctx.font = `400 ${fs}px ${MONO}`;
  const pad = size * 0.38;
  const w = Math.round(Math.max(size * 1.3, ctx.measureText(key).width + pad * 2));
  const h = Math.round(Math.max(size * 1.3, fs + 6));
  const rx = Math.round(x);
  const ry = Math.round(y - h / 2);
  ctx.fillStyle = hot ? '#ffffff' : 'rgba(255,255,255,0.04)';
  ctx.fillRect(rx, ry, w, h);
  if (!hot) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.strokeRect(rx + 0.5, ry + 0.5, w - 1, h - 1);
  }
  ctx.fillStyle = hot ? '#000000' : UI.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(key, rx + w / 2, ry + h / 2 + 0.5);
  ctx.restore();
  return w;
}

/** Keycaps joined by "+" or "/" (for example ['S', '+', 'J']). Returns the total width. */
export function keyCombo(ctx: Ctx, keys: string[], x: number, y: number, size: number, hot = false): number {
  let cx = x;
  for (const k of keys) {
    if (k === '+' || k === '/' || k === 'or' || k === 'then') {
      const w = text(ctx, k, cx + size * 0.2, y, { size: Math.max(11, size * 0.72), font: MONO, color: UI.faint });
      cx += w + size * 0.45;
    } else cx += keycap(ctx, k, cx, y, size, hot) + size * 0.22;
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
export function para(ctx: Ctx, s: string, x: number, y: number, w: number, size: number, color: string = UI.ink, weight = 400): number {
  void weight;
  ctx.save();
  ctx.font = `400 ${size}px ${BODY}`;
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
  const lh = size * 1.4;
  lines.forEach((l, i) => text(ctx, l, x, y + i * lh, { size, font: BODY, color }));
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
  const small = Math.max(11, size * 0.72);
  const line = (yy: number) => {
    ctx.save();
    ctx.fillStyle = UI.rule;
    ctx.fillRect(Math.round(x), Math.round(yy), Math.round(w), 1);
    ctx.restore();
  };
  let cy = y;
  cy += para(ctx, g.style, x, cy, w, size * 1.05) + size * 0.9;
  label(ctx, 'SPECIAL MOVES', x, cy, small, UI.faint);
  cy += size * 1.1;
  const keyW = size * 8.8;
  const nameW = size * 7.6;
  // Each move is a row between two thin lines: its keys, its name, what it does.
  for (const [keys, name, what] of g.specials) {
    line(cy);
    const h = Math.max(size * 1.3, para(ctx, fillKeys(what), x + keyW + nameW, cy + size * 1.15, w - keyW - nameW, size * 0.88, UI.dim));
    keyCombo(ctx, splitKeys(keys), x, cy + size * 1.15, size * 0.85);
    text(ctx, name, x + keyW, cy + size * 1.15, { size: size * 0.95, font: BODY, color: UI.ink, maxWidth: nameW - size * 0.4 });
    cy += h + size * 1.0;
  }
  line(cy);
  cy += size * 1.5;
  label(ctx, 'TIPS', x, cy, small, UI.faint);
  cy += size * 1.5;
  for (const tip of g.tips) {
    cy += para(ctx, '·  ' + fillKeys(tip), x, cy, w, size * 0.88, UI.dim) + size * 0.3;
  }
  return cy - y;
}

/** The short list of keyboard keys every player needs first, for the layout in use. */
export function keyBasics(): [string[], string][] {
  const k = labels();
  if (layout().id === 'stick') {
    return [
      [['W', 'A', 'S', 'D'], 'Move, jump and aim'],
      [['←', '→'], 'Tilts'],
      [['↑'], 'Smash'],
      [['↓'], 'Special'],
      [['Q'], 'Shield'],
      [['E'], 'Grab'],
    ];
  }
  if (layout().id === 'direct') {
    return [
      [['A', 'D'], 'Move'],
      [['W'], 'Jump'],
      [['←', '↑', '↓', '→'], 'Attack that way'],
      [[k.special], 'Special'],
      [[k.shield], 'Shield'],
      [k.smash, 'Smash'],
      [k.grab, 'Grab'],
    ];
  }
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
