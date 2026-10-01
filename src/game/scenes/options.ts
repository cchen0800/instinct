// Options: rules, sound, rumble, tap jump, screen shake, hitboxes. Saved when you leave.
import { audio } from '../../audio/index.ts';
import { rgba } from '../../render/colors.ts';
import { BODY, UI, backdrop, hints, setScreen, slant, text } from '../../render/ui.ts';
import type { App, Scene } from '../app.ts';
import type { Settings } from '../save.ts';
import { MainMenu } from './main-menu.ts';

interface Row {
  label: string;
  help: string;
  get: (s: Settings) => string;
  step: (s: Settings, d: number) => void;
}

const pct = (v: number) => `${Math.round(v * 10)} / 10`;
const vol = (k: 'music' | 'sfx' | 'voice') => (s: Settings, d: number) => {
  s[k] = Math.max(0, Math.min(1, Math.round((s[k] + d * 0.1) * 10) / 10));
};
const TIMES = [0, 3, 5, 7, 10];

const ROWS: Row[] = [
  { label: 'STOCKS', help: 'Lives each fighter has in Battle.', get: (s) => `${s.stocks}`, step: (s, d) => (s.stocks = Math.max(1, Math.min(5, s.stocks + d))) },
  { label: 'TIME LIMIT', help: 'When time runs out, the most stocks (then the lowest damage) wins.', get: (s) => (s.time ? `${s.time} MIN` : 'OFF'), step: (s, d) => (s.time = TIMES[(TIMES.indexOf(s.time) + d + TIMES.length) % TIMES.length]) },
  { label: 'MUSIC', help: 'Music volume.', get: (s) => pct(s.music), step: vol('music') },
  { label: 'EFFECTS', help: 'Hits, jumps, menus.', get: (s) => pct(s.sfx), step: vol('sfx') },
  { label: 'ANNOUNCER', help: 'The voice that calls GO, GAME and the winner.', get: (s) => pct(s.voice), step: vol('voice') },
  { label: 'RUMBLE', help: 'Controller vibration on hits and KOs.', get: (s) => (s.rumble ? 'ON' : 'OFF'), step: (s) => (s.rumble = !s.rumble) },
  { label: 'TAP JUMP (CONTROLLER)', help: 'Push the stick up to jump. Off means only the jump buttons jump.', get: (s) => (s.tapJumpPad ? 'ON' : 'OFF'), step: (s) => (s.tapJumpPad = !s.tapJumpPad) },
  { label: 'TAP JUMP (KEYBOARD)', help: 'Press W to jump as well as Space.', get: (s) => (s.tapJumpKb ? 'ON' : 'OFF'), step: (s) => (s.tapJumpKb = !s.tapJumpKb) },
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
    backdrop(ctx, W, H, this.t, '#a66bff', '#3b8bff');
    const s = Math.min(W / 1280, H / 720);
    slant(ctx, -20, 22 * s, 420 * s, 58 * s, 16 * s, rgba('#000000', 0.55));
    text(ctx, 'OPTIONS', 36 * s, 51 * s, { size: 38 * s, italic: true, weight: 900, color: '#ffffff', outline: 0.12, skew: -0.15 });
    const w = Math.min(820 * s, W * 0.8);
    const x = (W - w) / 2;
    const rowH = Math.min(48 * s, (H * 0.68) / ROWS.length);
    ROWS.forEach((r, i) => {
      const y = 110 * s + i * (rowH + 6 * s);
      const on = i === this.sel;
      slant(ctx, x, y, w, rowH, 10 * s, on ? rgba('#ffffff', 0.95) : rgba('#000000', 0.45), on ? undefined : rgba('#ffffff', 0.1), 2);
      text(ctx, r.label, x + 26 * s, y + rowH / 2, { size: 19 * s, italic: true, weight: 900, color: on ? '#16131f' : UI.ink, skew: -0.12 });
      text(ctx, `◀  ${r.get(app.settings)}  ▶`, x + w - 26 * s, y + rowH / 2, { size: 18 * s, weight: 900, color: on ? '#16131f' : '#ffffff', align: 'right', italic: true });
    });
    text(ctx, ROWS[this.sel].help, W / 2, 110 * s + ROWS.length * (rowH + 6 * s) + 24 * s, { size: 15 * s, weight: 600, color: UI.ink, align: 'center', font: BODY });
    hints(ctx, [['move', 'Choose and change'], ['back', 'Done']], app.dev, W - 24, H - 24);
  }
}
