// Controls: keyboard and PS5 layouts side by side, plus the inputs that matter.
import { audio } from '../../audio/index.ts';
import { rgba } from '../../render/colors.ts';
import { BODY, UI, backdrop, hints, setScreen, slant, text } from '../../render/ui.ts';
import type { App, Scene } from '../app.ts';
import { MainMenu } from './main-menu.ts';

const KEYBOARD: [string, string][] = [
  ['Move', 'W A S D'],
  ['Walk slowly', 'hold Shift'],
  ['Jump', 'Space'],
  ['Attack', 'J'],
  ['Special', 'K'],
  ['Smash attack', 'I + direction, or the arrow keys'],
  ['Shield / dodge', 'L (or ;)'],
  ['Grab', 'U'],
  ['Taunt', 'O'],
  ['Pause', 'Enter or Esc'],
  ['Show hitboxes', 'H'],
  ['Fighter moves', 'M on fighter select, or pause'],
  ['Full screen', 'F'],
];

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
];

const TIPS = [
  'Attack plus a direction is a tilt. Flick the stick (or use the smash input) for a smash attack. Hold it to charge.',
  'Jump and Attack together give a short hop aerial. Tap jump briefly for a short hop, hold for a full hop.',
  'Shield, then a direction: roll or spot dodge. Let go of shield just before a hit to parry.',
  'In the air: shield plus a direction is an air dodge. Hold toward the ledge to grab it. Up + Special recovers.',
  'Press Shield right as you hit the ground after a big hit to tech and get up safely.',
];

export class ControlsScene implements Scene {
  private t = 0;
  private readonly back: number;
  constructor(back = 3) {
    this.back = back;
  }

  tick(app: App): void {
    this.t++;
    if (app.menu.back || app.menu.ok || app.menu.start) {
      audio.sfx('menuBack');
      app.go(new MainMenu(this.back), true);
    }
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    backdrop(ctx, W, H, this.t, '#3b8bff', '#a66bff');
    const s = Math.min(W / 1280, H / 720);
    slant(ctx, -20, 22 * s, 420 * s, 58 * s, 16 * s, rgba('#000000', 0.55));
    text(ctx, 'CONTROLS', 36 * s, 51 * s, { size: 38 * s, italic: true, weight: 900, color: '#ffffff', outline: 0.12, skew: -0.15 });
    const colW = Math.min(560 * s, W * 0.44);
    const drawCol = (title: string, rows: [string, string][], x: number, highlight: boolean) => {
      const y0 = 110 * s;
      const rowH = 30 * s;
      slant(ctx, x, y0, colW, rowH * (rows.length + 1.6), 12 * s, rgba('#000000', 0.5), highlight ? '#ffffff' : rgba('#ffffff', 0.15), highlight ? 3 : 2);
      text(ctx, title, x + 24 * s, y0 + rowH * 0.75, { size: 22 * s, italic: true, weight: 900, color: highlight ? UI.gold : '#ffffff', skew: -0.15 });
      rows.forEach(([a, b], i) => {
        const y = y0 + rowH * (i + 1.85);
        text(ctx, a, x + 26 * s, y, { size: 15 * s, weight: 700, color: UI.dim, font: BODY });
        text(ctx, b, x + colW * 0.42, y, { size: 15 * s, weight: 800, color: '#ffffff', font: BODY, maxWidth: colW * 0.56 });
      });
    };
    const pad = app.dev.startsWith('pad');
    drawCol('KEYBOARD', KEYBOARD, W / 2 - colW - 14 * s, !pad);
    drawCol('PS5 CONTROLLER', PAD, W / 2 + 14 * s, pad);
    const ty = 110 * s + 30 * s * (KEYBOARD.length + 2.4);
    TIPS.forEach((tip, i) => {
      text(ctx, '•  ' + tip, W / 2 - colW - 14 * s, ty + i * 24 * s, { size: 14 * s, weight: 600, color: UI.ink, font: BODY, maxWidth: colW * 2 + 28 * s });
    });
    hints(ctx, [['back', 'Back']], app.dev, W - 24, H - 24);
  }
}
