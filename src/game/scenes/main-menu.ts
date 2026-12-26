// Main menu: Battle, Gauntlet, Training, Controls, Options.
import { audio } from '../../audio/index.ts';
import { ROSTER } from '../../characters/index.ts';
import { cell, foot, head, lab, lines, num, page, row } from '../../render/menu.ts';
import { BODY, Puppet, UI, backdrop, hints, label, outCubic, setScreen, text } from '../../render/ui.ts';
import type { App, Scene } from '../app.ts';
import { exitGame, exitLabel } from '../exit.ts';
import { keyBasics, keyCombo } from '../../render/guide-draw.ts';
import { layout } from '../keys.ts';
import { ControlsScene } from './controls.ts';
import { HowToScene } from './howto.ts';
import { OptionsScene } from './options.ts';
import { CharacterSelect } from './select.ts';
import { TitleScene } from './title.ts';

interface Item {
  id: 'battle' | 'gauntlet' | 'training' | 'howto' | 'controls' | 'options' | 'lifelike' | 'exit';
  label: string;
  blurb: string;
}

const ITEMS: Item[] = [
  { id: 'battle', label: 'BATTLE', blurb: 'Fight CPUs your way. Pick the fighters, their levels, and the stage.' },
  { id: 'gauntlet', label: 'GAUNTLET', blurb: 'Six fights in a row against tougher and tougher CPUs. Chase a high score.' },
  { id: 'training', label: 'TRAINING', blurb: 'A practice arena. Set what the CPU does, its damage and the game speed. Hitboxes and frame data on screen.' },
  { id: 'howto', label: 'HOW TO PLAY', blurb: 'A step-by-step guide: the goal, moving, attacking, defending, and every fighter\'s special moves.' },
  { id: 'controls', label: 'CONTROLS', blurb: 'Pick what the arrow keys do. Keyboard and PS5 controller layouts.' },
  { id: 'options', label: 'OPTIONS', blurb: 'Stocks, time limit, sound, rumble, tap jump, screen shake.' },
  { id: 'lifelike', label: 'LIFELIKE GAME', blurb: 'BLAZE against a CPU on the lifelike maps.' },
  { id: 'exit', label: 'EXIT GAME', blurb: 'Close the game. Settings and records are saved.' },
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
      if (id === 'lifelike') location.replace(location.pathname);
      else if (id === 'exit') exitGame();
      else if (id === 'battle') app.go(new CharacterSelect('battle'));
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
    backdrop(ctx, W, H, this.t);
    const s = Math.min(W / 1280, H / 720);
    const { m, top } = page(W, H, s);
    const item = ITEMS[this.sel];
    head(ctx, W, s, 'INSTINCT', 'Main menu');

    // The fighter on the right, with dark space around it.
    if (this.puppet) {
      const k = outCubic(Math.min(1, this.selT / 14));
      this.puppet.draw(ctx, W * 0.78, H * 0.87, 15.5 * s, dpr, { time: this.t, alpha: k });
      setScreen(ctx, dpr);
    }

    // The list: numbered rows that share their edges. The chosen row is white.
    const lw = Math.round(520 * s);
    const rowH = Math.round(Math.min(56 * s, (H - top - 250 * s) / ITEMS.length));
    ITEMS.forEach((it, i) => {
      ctx.save();
      ctx.globalAlpha = outCubic(Math.min(1, (this.t - i * 2) / 12));
      row(ctx, it.id === 'exit' ? exitLabel().toUpperCase() : it.label, m, top + i * rowH, lw, rowH, i === this.sel, s, { index: num(i + 1), size: Math.max(13, 16 * s) });
      ctx.restore();
    });

    // Under the list, in the same frame: what the chosen item does.
    const by = top + ITEMS.length * rowH;
    const bh = Math.round(104 * s);
    cell(ctx, m, by, lw, bh);
    label(ctx, `${num(this.sel + 1)}  ${item.label}`, m + 16 * s, by + 22 * s, lab(s), UI.faint);
    lines(ctx, item.blurb, m + 16 * s, by + 50 * s, lw - 32 * s, 16 * s, UI.dim);

    // Keyboard basics: the keys a new player needs, always on screen.
    this.drawBasics(app, s, W - m - Math.round(520 * s), top);

    // The bottom line: the player's record on the left, the button hints on the right.
    foot(ctx, W, H, s);
    const r = app.records;
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    const rec = r.matches ? `${n(r.wins, 'win', 'wins')} · ${n(r.losses, 'loss', 'losses')} · best CPU beaten: level ${r.bestLevelBeaten || '-'}${r.gauntletBest ? ` · gauntlet best ${r.gauntletBest.toLocaleString()}` : ''}` : 'No matches yet. Start with Battle.';
    label(ctx, rec, m, H - 26, lab(s), UI.dim);
    hints(ctx, [['move', 'Choose'], ['ok', 'Select'], ['back', 'Back']], app.dev, W - m, H - 26);
  }

  /** The keyboard basics as a panel of cells: a heading row, one cell for each key, and a note. */
  private drawBasics(app: App, s: number, x: number, y: number): void {
    const { ctx } = app.r;
    const w = Math.round(520 * s);
    const headH = Math.round(36 * s);
    const cellH = Math.round(68 * s);
    cell(ctx, x, y, w, headH);
    label(ctx, 'PLAY WITH THE KEYBOARD', x + 16 * s, y + headH / 2, lab(s), UI.dim);
    label(ctx, layout().name, x + w - 16 * s, y + headH / 2, lab(s), UI.faint, 'right');
    // Four cells in a row: the keys on top, what they do under them.
    const basics = keyBasics();
    const cols = 4;
    const cw = w / cols;
    const rows = Math.ceil(basics.length / cols);
    for (let i = 0; i < rows * cols; i++) {
      const cx = x + (i % cols) * cw;
      const cy = y + headH + Math.floor(i / cols) * cellH;
      cell(ctx, cx, cy, cw, cellH);
      const b = basics[i];
      if (!b) continue;
      keyCombo(ctx, b[0], cx + 12 * s, cy + 24 * s, 15 * s);
      label(ctx, b[1], cx + 12 * s, cy + cellH - 16 * s, lab(s), UI.dim);
    }
    const ny = y + headH + rows * cellH;
    const noteH = Math.round(36 * s);
    cell(ctx, x, ny, w, noteH);
    text(ctx, `Layout: ${layout().name}. Change it in Controls. New? Open How to Play.`, x + 16 * s, ny + noteH / 2, { size: Math.max(12, 13 * s), font: BODY, color: UI.dim, maxWidth: w - 32 * s });
  }
}
