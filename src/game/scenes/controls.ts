// Controls: pick what the arrow keys do, and see the keyboard and PS5 layouts side by side.
import { audio } from '../../audio/index.ts';
import { rgba } from '../../render/colors.ts';
import { BODY, UI, backdrop, hints, setScreen, slant, text } from '../../render/ui.ts';
import type { App, Scene } from '../app.ts';
import { LAYOUTS, LAYOUT_IDS } from '../keys.ts';
import { MainMenu } from './main-menu.ts';

const PAD: [string, string][] = [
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
    backdrop(ctx, W, H, this.t, '#3b8bff', '#a66bff');
    const s = Math.min(W / 1280, H / 720);
    const lay = LAYOUTS[app.settings.layout];
    slant(ctx, -20, 22 * s, 420 * s, 58 * s, 16 * s, rgba('#000000', 0.55));
    text(ctx, 'CONTROLS', 36 * s, 51 * s, { size: 38 * s, italic: true, weight: 900, color: '#ffffff', outline: 0.12, skew: -0.15 });
    const colW = Math.min(560 * s, W * 0.44);
    const left = W / 2 - colW - 14 * s;

    // The layout switch.
    const sy = 96 * s;
    slant(ctx, left, sy, colW * 2 + 28 * s, 46 * s, 10 * s, rgba('#ffffff', 0.95));
    text(ctx, 'ARROW KEYS', left + 26 * s, sy + 23 * s, { size: 19 * s, italic: true, weight: 900, color: '#16131f', skew: -0.12 });
    text(ctx, `◀  ${lay.name}  ▶`, left + 210 * s, sy + 23 * s, { size: 19 * s, italic: true, weight: 900, color: '#16131f' });
    text(ctx, lay.blurb, left + colW * 2 + 2 * s, sy + 23 * s, { size: 14 * s, weight: 600, color: '#16131f', font: BODY, align: 'right', maxWidth: colW * 2 - 470 * s });

    const y0 = 154 * s;
    const rowH = 25 * s;
    const drawCol = (title: string, rows: [string, string][], x: number, highlight: boolean) => {
      slant(ctx, x, y0, colW, rowH * (rows.length + 1.7), 12 * s, rgba('#000000', 0.5), highlight ? '#ffffff' : rgba('#ffffff', 0.15), highlight ? 3 : 2);
      text(ctx, title, x + 24 * s, y0 + rowH * 0.8, { size: 20 * s, italic: true, weight: 900, color: highlight ? UI.gold : '#ffffff', skew: -0.15 });
      rows.forEach(([a, b], i) => {
        const y = y0 + rowH * (i + 1.95);
        text(ctx, a, x + 26 * s, y, { size: 14 * s, weight: 700, color: UI.dim, font: BODY, maxWidth: colW * 0.33 });
        text(ctx, b, x + colW * 0.38, y, { size: 14 * s, weight: 800, color: '#ffffff', font: BODY, maxWidth: colW * 0.6 });
      });
    };
    const pad = app.dev.startsWith('pad');
    drawCol('KEYBOARD', [...lay.rows, ['Reset in Training', 'R']], left, !pad);
    drawCol('PS5 CONTROLLER', PAD, W / 2 + 14 * s, pad);

    // Under the shorter controller column: what this layout makes harder, then the tips.
    const tx = W / 2 + 14 * s;
    const ty0 = y0 + rowH * (PAD.length + 1.7) + 12 * s;
    const lines: { s: string; gold: boolean; gap: boolean }[] = [];
    ctx.font = `600 ${13 * s}px ${BODY}`;
    for (const tip of [lay.catch, ...TIPS]) {
      let line = '•  ';
      for (const w of tip.split(' ')) {
        if (ctx.measureText(line + w).width > colW - 44 * s && line.trim() !== '•') {
          lines.push({ s: line, gold: tip === lay.catch, gap: false });
          line = '    ';
        }
        line += w + ' ';
      }
      lines.push({ s: line, gold: tip === lay.catch, gap: true });
    }
    const th = lines.reduce((h, l) => h + (l.gap ? 23 : 18) * s, 0) + 18 * s;
    slant(ctx, tx, ty0, colW, th, 12 * s, rgba('#000000', 0.5), rgba('#ffffff', 0.15), 2);
    let ty = ty0 + 20 * s;
    for (const l of lines) {
      text(ctx, l.s, tx + 20 * s, ty, { size: 13 * s, weight: 600, color: l.gold ? UI.gold : UI.ink, font: BODY });
      ty += (l.gap ? 23 : 18) * s;
    }
    hints(ctx, [['move', 'Change layout'], ['back', 'Done']], app.dev, W - 24, H - 24);
  }
}
