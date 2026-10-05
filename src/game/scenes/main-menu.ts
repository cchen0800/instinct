// Main menu: Battle, Gauntlet, Training, Controls, Options.
import { audio } from '../../audio/index.ts';
import { ROSTER } from '../../characters/index.ts';
import { BODY, Puppet, UI, backdrop, hints, outCubic, setScreen, slant, text } from '../../render/ui.ts';
import { rgba, shade } from '../../render/colors.ts';
import type { App, Scene } from '../app.ts';
import { keyBasics, keyCombo } from '../../render/guide-draw.ts';
import { layout } from '../keys.ts';
import { ControlsScene } from './controls.ts';
import { HowToScene } from './howto.ts';
import { OptionsScene } from './options.ts';
import { CharacterSelect } from './select.ts';
import { TitleScene } from './title.ts';

interface Item {
  id: 'battle' | 'gauntlet' | 'training' | 'howto' | 'controls' | 'options';
  label: string;
  blurb: string;
  color: string;
}

const ITEMS: Item[] = [
  { id: 'battle', label: 'BATTLE', blurb: 'Fight CPUs your way. Pick the fighters, their levels, and the stage.', color: '#ff3b4e' },
  { id: 'gauntlet', label: 'GAUNTLET', blurb: 'Six fights in a row against tougher and tougher CPUs. Chase a high score.', color: '#ff9a3d' },
  { id: 'training', label: 'TRAINING', blurb: 'A practice arena. Set what the CPU does, its damage and the game speed. Hitboxes and frame data on screen.', color: '#33d17a' },
  { id: 'howto', label: 'HOW TO PLAY', blurb: 'A step-by-step guide: the goal, moving, attacking, defending, and every fighter\'s special moves.', color: '#d9b26a' },
  { id: 'controls', label: 'CONTROLS', blurb: 'Pick what the arrow keys do. Keyboard and PS5 controller layouts.', color: '#3b8bff' },
  { id: 'options', label: 'OPTIONS', blurb: 'Stocks, time limit, sound, rumble, tap jump, screen shake.', color: '#a66bff' },
];

export class MainMenu implements Scene {
  private t = 0;
  private sel = 0;
  private selT = 0;
  private puppet: Puppet | null = null;
  private puppetIdx = 0;

  constructor(sel = 0) {
    this.sel = sel;
  }

  enter(): void {
    this.t = 0;
    this.puppetIdx = Math.floor(Math.random() * ROSTER.length);
    this.puppet = new Puppet(ROSTER[this.puppetIdx], 0, -1);
  }

  tick(app: App): void {
    this.t++;
    this.selT++;
    this.puppet?.tick();
    const m = app.menu;
    if (m.up || m.down) {
      this.sel = (this.sel + (m.down ? 1 : -1) + ITEMS.length) % ITEMS.length;
      this.selT = 0;
      audio.sfx('menuMove');
      // A new fighter shows off for each item.
      this.puppetIdx = (this.puppetIdx + 1) % ROSTER.length;
      this.puppet = new Puppet(ROSTER[this.puppetIdx], this.sel % ROSTER[this.puppetIdx].palettes.length, -1);
    }
    if (m.ok || m.start) {
      audio.sfx('menuSelect');
      const id = ITEMS[this.sel].id;
      if (id === 'battle') app.go(new CharacterSelect('battle'));
      else if (id === 'gauntlet') app.go(new CharacterSelect('gauntlet'));
      else if (id === 'training') app.go(new CharacterSelect('training'));
      else if (id === 'howto') app.go(new HowToScene(this.sel), true);
      else if (id === 'controls') app.go(new ControlsScene(this.sel), true);
      else app.go(new OptionsScene(this.sel), true);
    } else if (m.back) {
      audio.sfx('menuBack');
      app.go(new TitleScene());
    }
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    const item = ITEMS[this.sel];
    backdrop(ctx, W, H, this.t, item.color, UI.cool);
    const s = Math.min(W / 1280, H / 720);

    // The fighter on the right.
    if (this.puppet) {
      const k = outCubic(Math.min(1, this.selT / 14));
      this.puppet.draw(ctx, W * 0.74 + (1 - k) * 60, H * 0.84, 20 * s, dpr, { time: this.t, alpha: k });
      setScreen(ctx, dpr);
    }

    text(ctx, 'MAIN MENU', 48 * s, 58 * s, { size: 30 * s, italic: true, weight: 900, color: '#ffffff', outline: 0.12, skew: -0.15 });

    // The menu bars.
    const barH = Math.min(72, 64 * s);
    const gap = barH * 0.2;
    const x0 = 48 * s;
    const y0 = H * 0.15;
    ITEMS.forEach((it, i) => {
      const enter = outCubic(Math.min(1, (this.t - i * 3) / 14));
      const on = i === this.sel;
      const w = (on ? 560 : 500) * s + (on ? Math.sin(this.selT * 0.15) * 3 : 0);
      const y = y0 + i * (barH + gap);
      const x = x0 - (1 - enter) * 300;
      ctx.save();
      ctx.globalAlpha = enter;
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, on ? it.color : shade(it.color, 0.32));
      g.addColorStop(1, on ? shade(it.color, 0.55) : rgba('#000000', 0.25));
      slant(ctx, x, y, w, barH, 22 * s, g, on ? '#ffffff' : rgba('#ffffff', 0.12), on ? 4 : 2);
      text(ctx, it.label, x + 36 * s, y + barH / 2, { size: barH * 0.52, italic: true, weight: 900, color: on ? '#ffffff' : UI.dim, outline: on ? 0.12 : 0, skew: -0.15 });
      ctx.restore();
    });

    // Description of the selected item.
    const by = y0 + ITEMS.length * (barH + gap) + 18 * s;
    slant(ctx, x0, by, 560 * s, 64 * s, 14 * s, rgba('#000000', 0.45));
    text(ctx, item.blurb, x0 + 24 * s, by + 32 * s, { size: 17 * s, weight: 600, color: UI.ink, font: BODY, maxWidth: 520 * s });

    // Keyboard basics: the keys a new player needs, always on screen.
    this.drawBasics(app, s, W - 24 * s - 500 * s, 28 * s);

    // Records line.
    const r = app.records;
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    const rec = r.matches ? `${n(r.wins, 'win', 'wins')} · ${n(r.losses, 'loss', 'losses')} · best CPU beaten: level ${r.bestLevelBeaten || '-'}${r.gauntletBest ? ` · gauntlet best ${r.gauntletBest.toLocaleString()}` : ''}` : 'No matches yet. Start with Battle.';
    text(ctx, rec, x0, H - 26, { size: 13, weight: 600, color: UI.dim, font: BODY });
    hints(ctx, [['move', 'Choose'], ['ok', 'Select'], ['back', 'Back']], app.dev, W - 24, H - 26);
  }

  private drawBasics(app: App, s: number, x: number, y: number): void {
    const { ctx } = app.r;
    const size = 15 * s;
    const h = 128 * s;
    slant(ctx, x, y, 500 * s, h, 0, rgba('#000000', 0.35));
    text(ctx, 'PLAY WITH THE KEYBOARD', x + 24 * s, y + 24 * s, { size: 13 * s, color: UI.gold });
    // Two rows of keys and what they do.
    const basics = keyBasics();
    const rows = [basics.slice(0, 4), basics.slice(4)];
    rows.forEach((row, r) => {
      let cx = x + 24 * s;
      const ry = y + 56 * s + r * 32 * s;
      for (const [keys, label] of row) {
        cx += keyCombo(ctx, keys, cx, ry, size) + 6 * s;
        cx += text(ctx, label, cx, ry, { size: size * 0.95, font: BODY, color: UI.ink }) + 20 * s;
      }
    });
    text(ctx, `Layout: ${layout().name}. Change it in Controls. New? Open How to Play.`, x + 24 * s, y + h - 16 * s, { size: 13 * s, font: BODY, color: UI.dim, maxWidth: 452 * s });
  }
}
