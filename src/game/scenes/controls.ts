// Controls: pick what the arrow keys do, and see the keyboard and PS5 layouts side by side.
import { audio } from '../../audio/index.ts';
import { cell, foot, head, lab, lines, num, page, row } from '../../render/menu.ts';
import { BODY, UI, backdrop, dot, hints, label, setScreen, text } from '../../render/ui.ts';
import type { App, Scene } from '../app.ts';
import { LAYOUTS, LAYOUT_IDS } from '../keys.ts';
import { MainMenu } from './main-menu.ts';

export const PAD: [string, string][] = [
  ['Move', 'Left stick (flick to dash)'],
  ['Jump', '□ or △'],
  ['Attack', '○   (flick + ○ = smash attack)'],
  ['Special', '✕'],
  ['Smash attack', 'Right stick'],
  ['Shield / dodge', 'L2 or R2'],
  ['Grab', 'L1 or R1'],
  ['Taunt', 'D-pad'],
  ['Pause', 'OPTIONS'],
  ['Show hitboxes', 'CREATE'],
  ['Fighter moves', 'R3 on fighter select, or pause'],
  ['Reset in Training', 'L3'],
];

const TIPS = [
  'Tap jump for a short hop, hold it for a full jump. Jump again in the air for a second jump.',
  'Shield, then a direction: roll or dodge in place. Let go of shield just before a hit to parry.',
  'In the air: shield plus a direction is an air dodge. Hold toward the ledge to grab it. Up + Special gets you back.',
  'Press Shield right as you hit the ground after a big hit to land safely.',
];

export class ControlsScene implements Scene {
  private t = 0;
  private readonly back: number;
  constructor(back = 3) {
    this.back = back;
  }

  tick(app: App): void {
    this.t++;
    const m = app.menu;
    if (m.left || m.right || m.l || m.r || m.ok) {
      const n = LAYOUT_IDS.length;
      const d = m.left || m.l ? -1 : 1;
      app.settings.layout = LAYOUT_IDS[(LAYOUT_IDS.indexOf(app.settings.layout) + d + n) % n];
      app.saveSettings();
      audio.sfx('menuMove');
    }
    if (m.back || m.start) {
      audio.sfx('menuBack');
      app.go(new MainMenu(this.back), true);
    }
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    backdrop(ctx, W, H, this.t);
    const s = Math.min(W / 1280, H / 720);
    const { m, top, bottom, w } = page(W, H, s);
    const L = lab(s);
    const lay = LAYOUTS[app.settings.layout];
    head(ctx, W, s, 'MAIN MENU / CONTROLS', 'Controls', `Layout ${num(LAYOUT_IDS.indexOf(app.settings.layout) + 1)} / ${num(LAYOUT_IDS.length)}`);

    // The layout switch: the one thing on this screen that changes, so it is the white row.
    const sh = Math.round(46 * s);
    row(ctx, 'ARROW KEYS', m, top, w, sh, true, s, { value: lay.name });
    // What the layout is, on its own row under the switch.
    const bh = Math.round(40 * s);
    cell(ctx, m, top + sh, w, bh);
    text(ctx, lay.blurb, m + 16 * s, top + sh + bh / 2, { size: 15 * s, font: BODY, color: UI.ink, maxWidth: w - 32 * s });

    // Three columns that share their edges: the keyboard, the controller, and notes.
    const y0 = top + sh + bh;
    const kbW = Math.round(w * 0.38);
    const colW = (w - kbW) / 2;
    const colH = bottom - Math.round(16 * s) - y0;
    const headH = Math.round(34 * s);
    const kb: [string, string][] = [...lay.rows, ['Reset in Training', 'R']];
    const rowH = Math.min(25 * s, (colH - headH - 8 * s) / Math.max(kb.length, PAD.length));
    const pad = app.dev.startsWith('pad');
    const drawCol = (title: string, rows: [string, string][], x: number, colW: number, inUse: boolean) => {
      cell(ctx, x, y0, colW, colH);
      cell(ctx, x, y0, colW, headH);
      label(ctx, title, x + 16 * s, y0 + headH / 2, L, UI.ink);
      // A small green dot marks the device in use.
      if (inUse) {
        const lw = label(ctx, 'IN USE', x + colW - 16 * s, y0 + headH / 2, L, UI.dim, 'right');
        dot(ctx, x + colW - 16 * s - lw - 10 * s, y0 + headH / 2, UI.green, 3 * s);
      }
      rows.forEach(([a, b], i) => {
        const y = y0 + headH + rowH * (i + 0.5) + 4 * s;
        text(ctx, a, x + 16 * s, y, { size: Math.max(12, 13 * s), color: UI.dim, font: BODY, maxWidth: colW * 0.38 - 24 * s });
        text(ctx, b, x + colW * 0.38, y, { size: Math.max(12, 13 * s), color: UI.ink, font: BODY, maxWidth: colW * 0.62 - 16 * s });
      });
    };
    drawCol('KEYBOARD', kb, m, kbW, !pad);
    drawCol('PS5 CONTROLLER', PAD, m + kbW, colW, pad);

    // The notes: what this layout makes harder comes first, in white. Then the tips.
    const tx = m + kbW + colW;
    cell(ctx, tx, y0, colW, colH);
    cell(ctx, tx, y0, colW, headH);
    label(ctx, 'NOTES', tx + 16 * s, y0 + headH / 2, L, UI.ink);
    let ty = y0 + headH + 22 * s;
    [lay.catch, ...TIPS].forEach((tip, i) => {
      label(ctx, num(i + 1), tx + 16 * s, ty, L, UI.faint);
      ty += lines(ctx, tip, tx + 48 * s, ty, colW - 64 * s, Math.max(12, 13 * s), i === 0 ? UI.ink : UI.dim) + 10 * s;
    });

    foot(ctx, W, H, s);
    hints(ctx, [['move', 'Change layout'], ['back', 'Done']], app.dev, W - m, H - 26);
  }
}
