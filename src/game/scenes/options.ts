// Options: rules, sound, rumble, tap jump, screen shake, hitboxes. Saved when you leave.
import { audio } from '../../audio/index.ts';
import { cell, foot, head, lab, lines, num, page, row } from '../../render/menu.ts';
import { MONO, UI, backdrop, hints, label, setScreen, text } from '../../render/ui.ts';
import type { App, Scene } from '../app.ts';
import type { Settings } from '../save.ts';
import { setLook } from '../../render3d/flat.ts';
import { MainMenu } from './main-menu.ts';

interface Row {
  label: string;
  help: string;
  get: (s: Settings) => string;
  step: (s: Settings, d: number) => void;
}

const pct = (v: number) => `${Math.round(v * 10)} / 10`;
const vol = (k: 'sfx' | 'voice') => (s: Settings, d: number) => {
  s[k] = Math.max(0, Math.min(1, Math.round((s[k] + d * 0.1) * 10) / 10));
};
const TIMES = [0, 3, 5, 7, 10];

const ROWS: Row[] = [
  {
    label: 'LOOK',
    help: '3D lights the match like a real scene over a photo of the sky; WRAITH alone is drawn in letters. All letters draws everything in rows of small letters. Flat draws solid bands of color.',
    get: (s) => (s.look === 'flat' ? 'FLAT' : s.look === 'real' ? '3D' : 'ALL LETTERS'),
    step: (s, d) => {
      const all = ['real', 'ascii', 'flat'] as const;
      s.look = all[(all.indexOf(s.look) + (d < 0 ? 2 : 1)) % 3];
      setLook(s.look);
    },
  },
  {
    label: 'GAME SPEED',
    help: '100% is the speed of the game this one is modeled on. Lower it if fighters feel too fast.',
    get: (s) => `${Math.round(s.speed * 100)}%`,
    step: (s, d) => {
      const all = [0.8, 0.85, 0.9, 0.95, 1];
      s.speed = all[Math.max(0, Math.min(all.length - 1, all.indexOf(s.speed) + d))];
    },
  },
  { label: 'STOCKS', help: 'Lives each fighter has in Battle.', get: (s) => `${s.stocks}`, step: (s, d) => (s.stocks = Math.max(1, Math.min(5, s.stocks + d))) },
  { label: 'TIME LIMIT', help: 'When time runs out, the most stocks (then the lowest damage) wins.', get: (s) => (s.time ? `${s.time} MIN` : 'OFF'), step: (s, d) => (s.time = TIMES[(TIMES.indexOf(s.time) + d + TIMES.length) % TIMES.length]) },
  { label: 'EFFECTS', help: 'Hits, jumps, menus.', get: (s) => pct(s.sfx), step: vol('sfx') },
  { label: 'ANNOUNCER', help: 'The voice that calls GO, GAME and the winner.', get: (s) => pct(s.voice), step: vol('voice') },
  { label: 'RUMBLE', help: 'Controller vibration on hits and KOs.', get: (s) => (s.rumble ? 'ON' : 'OFF'), step: (s) => (s.rumble = !s.rumble) },
  { label: 'TAP JUMP (CONTROLLER)', help: 'Push the stick up to jump. Off means only the jump buttons jump.', get: (s) => (s.tapJumpPad ? 'ON' : 'OFF'), step: (s) => (s.tapJumpPad = !s.tapJumpPad) },
  { label: 'W JUMPS (KEYBOARD)', help: 'W jumps. Off means only Space jumps.', get: (s) => (s.tapJumpKb ? 'ON' : 'OFF'), step: (s) => (s.tapJumpKb = !s.tapJumpKb) },
  { label: 'SCREEN SHAKE', help: 'How much the camera shakes on big hits.', get: (s) => (s.shake === 0 ? 'OFF' : s.shake < 1 ? 'LOW' : 'FULL'), step: (s, d) => (s.shake = [0, 0.5, 1][([0, 0.5, 1].indexOf(s.shake) + d + 3) % 3]) },
  { label: 'HITBOXES', help: 'Draw the hit circles in every match (H or CREATE toggles them too).', get: (s) => (s.showHitboxes ? 'ON' : 'OFF'), step: (s) => (s.showHitboxes = !s.showHitboxes) },
];

export class OptionsScene implements Scene {
  private t = 0;
  private sel = 0;
  private readonly back: number;
  constructor(back = 4) {
    this.back = back;
  }

  tick(app: App): void {
    this.t++;
    const m = app.menu;
    if (m.up || m.down) {
      this.sel = (this.sel + (m.down ? 1 : -1) + ROWS.length) % ROWS.length;
      audio.sfx('cursor');
    }
    if (m.left || m.right || m.ok) {
      ROWS[this.sel].step(app.settings, m.left ? -1 : 1);
      app.saveSettings();
      audio.sfx('menuMove');
    }
    if (m.back || m.start) {
      app.saveSettings();
      audio.sfx('menuBack');
      app.go(new MainMenu(this.back), true);
    }
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    backdrop(ctx, W, H, this.t);
    const s = Math.min(W / 1280, H / 720);
    const { m, top, w, h } = page(W, H, s);
    head(ctx, W, s, 'MAIN MENU / OPTIONS', 'Options', 'Saved when you leave');

    // The settings: one row each, name on the left and value on the right. The chosen row is white.
    const lw = Math.round(w * 0.62);
    const rowH = Math.round(Math.min(46 * s, (h - 16 * s) / ROWS.length));
    ROWS.forEach((r, i) => {
      row(ctx, r.label, m, top + i * rowH, lw, rowH, i === this.sel, s, { index: num(i + 1), value: r.get(app.settings) });
    });

    // Beside the list, in the same frame: the chosen setting's name and what it does.
    const cur = ROWS[this.sel];
    const px = m + lw;
    const pw = w - lw;
    cell(ctx, px, top, pw, ROWS.length * rowH);
    label(ctx, `${num(this.sel + 1)} / ${num(ROWS.length)}`, px + 24 * s, top + 30 * s, lab(s), UI.faint);
    text(ctx, cur.label.charAt(0) + cur.label.slice(1).toLowerCase(), px + 24 * s, top + 72 * s, { size: 28 * s, maxWidth: pw - 48 * s });
    lines(ctx, cur.help, px + 24 * s, top + 116 * s, pw - 48 * s, 16 * s, UI.dim);
    label(ctx, 'NOW', px + 24 * s, top + ROWS.length * rowH - 52 * s, lab(s), UI.faint);
    text(ctx, cur.get(app.settings), px + 24 * s, top + ROWS.length * rowH - 26 * s, { size: 20 * s, font: MONO });

    foot(ctx, W, H, s);
    hints(ctx, [['move', 'Choose and change'], ['back', 'Done']], app.dev, W - m, H - 26);
  }
}
