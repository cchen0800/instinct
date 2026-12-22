// Character select. Pick your fighter, add CPUs (up to three), set their levels and colors.
// Also used to pick a fighter for Gauntlet and Training.
import { audio } from '../../audio/index.ts';
import { ROSTER, charById } from '../../characters/index.ts';
import { drawFighterGuide } from '../../render/guide-draw.ts';
import { cell, foot, head, lab, lines, num, outline, page } from '../../render/menu.ts';
import { BODY, type Glyph, MONO, Puppet, UI, backdrop, button, dot, hints, label, outCubic, panel, portColor, setScreen, text } from '../../render/ui.ts';
import { TRAINING_STAGE } from '../../sim/stage.ts';
import type { CharacterDef } from '../../sim/types.ts';
import type { App, Scene } from '../app.ts';
import type { DeviceId } from '../input.ts';
import type { SlotSave } from '../save.ts';
import { BattleScene } from './battle-scene.ts';
import { GauntletScene } from './gauntlet.ts';
import { MainMenu } from './main-menu.ts';
import { StageSelect } from './stage-select.ts';

export type SelectMode = 'battle' | 'gauntlet' | 'training';

export interface Slot {
  kind: 'human' | 'cpu' | 'off';
  dev: DeviceId | null;
  /** Character id, or 'random'. */
  char: string;
  palette: number;
  level: number;
}

/** A fully chosen lineup, ready for a stage. */
export interface Lineup {
  mode: SelectMode;
  slots: Slot[];
}

interface SlotView {
  puppet: Puppet | null;
  key: string;
  pop: number;
}

const RANDOM = 'random';

export function resolveChar(id: string): CharacterDef {
  if (id === RANDOM) return ROSTER[Math.floor(Math.random() * ROSTER.length)];
  return charById(id);
}

export class CharacterSelect implements Scene {
  readonly mode: SelectMode;
  private t = 0;
  private slots: Slot[] = [];
  private views: SlotView[] = [];
  private tiles: (Puppet | null)[] = [];
  private area: 'grid' | 'slots' = 'grid';
  private gi = 0;
  private si = 0;
  /** The slot that the next grid pick goes to. */
  private active = 0;
  private warn = 0;
  private warnText = '';
  /** The fighter whose moves are open on screen, or null. */
  private guide: CharacterDef | null = null;

  constructor(mode: SelectMode, slots?: Slot[]) {
    this.mode = mode;
    if (slots) this.slots = slots.map((s) => ({ ...s }));
  }

  enter(app: App): void {
    this.t = 0;
    this.tiles = [...ROSTER.map((c) => new Puppet(c, 0, 1)), null];
    if (!this.slots.length) this.slots = this.defaultSlots(app);
    // A lineup from a quick match or a gauntlet round can hold a different number of slots than
    // this screen shows: add empty ones or drop extras.
    const n = this.maxSlots();
    for (let i = this.slots.length; i < n; i++) this.slots.push({ kind: 'off', dev: null, char: RANDOM, palette: i, level: 5 });
    this.slots.length = n;
    this.slots[0].dev = app.dev;
    this.views = this.slots.map(() => ({ puppet: null, key: '', pop: 0 }));
    const c0 = this.slots[0].char;
    this.gi = Math.max(0, ROSTER.findIndex((c) => c.id === c0));
    this.active = 0;
  }

  private defaultSlots(app: App): Slot[] {
    const human: Slot = { kind: 'human', dev: app.dev, char: ROSTER[0].id, palette: 0, level: 5 };
    if (this.mode === 'gauntlet') return [human];
    if (this.mode === 'training') return [human, { kind: 'cpu', dev: null, char: ROSTER[0].id, palette: 1, level: 0 }];
    const saved = app.records.lastSlots;
    if (saved && saved.length === 4 && saved[0].kind === 'human') return saved.map((s: SlotSave) => ({ ...s, dev: s.kind === 'human' ? app.dev : null }));
    return [
      human,
      { kind: 'cpu', dev: null, char: RANDOM, palette: 1, level: 5 },
      { kind: 'off', dev: null, char: RANDOM, palette: 2, level: 5 },
      { kind: 'off', dev: null, char: RANDOM, palette: 3, level: 5 },
    ];
  }

  private maxSlots(): number {
    return this.mode === 'battle' ? 4 : this.mode === 'training' ? 2 : 1;
  }

  // ---------------------------------------------------------------- input

  tick(app: App): void {
    this.t++;
    if (this.warn > 0) this.warn--;
    for (const p of this.tiles) p?.tick();
    this.syncViews();
    for (const v of this.views) {
      v.puppet?.tick();
      if (v.pop > 0) v.pop--;
      if (v.puppet && v.puppet.f.state === 'victory' && v.puppet.f.sf > 80) v.puppet.play('idle');
    }
    // With one person playing, P1 follows whichever device was used last.
    if (this.slots.filter((s) => s.kind === 'human').length === 1) this.slots[0].dev = app.dev;

    const m = app.menu;
    const nTiles = this.tiles.length;
    // The moves panel takes every input until it closes.
    if (this.guide) {
      if (m.info || m.back || m.ok) {
        this.guide = null;
        audio.sfx('menuBack');
      } else if (m.left || m.right) {
        const i = ROSTER.indexOf(this.guide);
        this.guide = ROSTER[(i + (m.right ? 1 : -1) + ROSTER.length) % ROSTER.length];
        if (this.area === 'grid') this.gi = ROSTER.indexOf(this.guide);
        audio.sfx('cursor');
      }
      return;
    }
    if (m.info) {
      const id = this.area === 'grid' ? (this.gi < ROSTER.length ? ROSTER[this.gi].id : RANDOM) : this.slots[this.si].char;
      this.guide = id === RANDOM ? ROSTER[0] : charById(id);
      audio.sfx('menuSelect');
      return;
    }
    if (this.area === 'grid') {
      if (m.left || m.right) {
        this.gi = (this.gi + (m.right ? 1 : -1) + nTiles) % nTiles;
        audio.sfx('cursor');
      }
      if (m.down && this.maxSlots() > 1) {
        this.area = 'slots';
        this.si = this.active;
        audio.sfx('cursor');
      }
      if (m.ok) this.pick(app);
      if (m.back) {
        audio.sfx('menuBack');
        app.go(new MainMenu(this.mode === 'battle' ? 0 : this.mode === 'gauntlet' ? 1 : 2));
        return;
      }
    } else {
      const n = this.maxSlots();
      if (m.left || m.right) {
        this.si = (this.si + (m.right ? 1 : -1) + n) % n;
        audio.sfx('cursor');
      }
      if (m.up) {
        this.area = 'grid';
        audio.sfx('cursor');
      }
      if (m.ok) {
        const s = this.slots[this.si];
        if (s.kind === 'off') this.toggle(app, this.si);
        this.active = this.si;
        this.area = 'grid';
        const idx = ROSTER.findIndex((c) => c.id === this.slots[this.si].char);
        this.gi = idx >= 0 ? idx : nTiles - 1;
        audio.sfx('menuSelect');
      }
      if (m.back) {
        this.area = 'grid';
        audio.sfx('menuBack');
      }
    }
    // Shared shortcuts on the focused (or active) slot.
    const target = this.area === 'slots' ? this.si : this.active;
    if (m.x) this.cycleColor(target);
    if (m.y) {
      if (this.area === 'slots') this.toggle(app, this.si);
      else this.addCpu(app);
    }
    if (m.l || m.r) this.level(target, m.r ? 1 : -1);
    if (m.start) this.ready(app);
  }

  private syncViews(): void {
    this.slots.forEach((s, i) => {
      const v = this.views[i];
      const key = s.kind === 'off' ? 'off' : `${s.char}:${s.palette}`;
      if (v.key !== key) {
        v.key = key;
        v.puppet = s.kind === 'off' || s.char === RANDOM ? null : new Puppet(charById(s.char), s.palette, 1);
      }
    });
  }

  private pick(app: App): void {
    const tile = this.gi;
    const id = tile < ROSTER.length ? ROSTER[tile].id : RANDOM;
    const s = this.slots[this.active];
    if (s.kind === 'off') s.kind = 'cpu';
    s.char = id;
    this.fixPalette(this.active);
    this.syncViews();
    const v = this.views[this.active];
    v.pop = 18;
    v.puppet?.play('victory');
    audio.sfx('menuSelect');
    if (id !== RANDOM) audio.announce(charById(id).name);
    // Move on to the next slot still on random, so CPUs can be picked too.
    const next = this.slots.findIndex((x, i) => i > this.active && x.kind !== 'off' && x.char === RANDOM);
    if (next >= 0 && this.mode === 'battle') this.active = next;
    void app;
  }

  private toggle(app: App, i: number): void {
    const s = this.slots[i];
    if (i === 0) {
      this.flash('Player 1 is always you.');
      return;
    }
    if (this.mode === 'training') {
      // The training partner is always a CPU.
      return;
    }
    // off -> cpu -> human (if another device is free) -> off
    if (s.kind === 'off') s.kind = 'cpu';
    else if (s.kind === 'cpu') {
      const used = new Set(this.slots.filter((x) => x.kind === 'human').map((x) => x.dev));
      const devs: DeviceId[] = ['kb', ...app.input.connectedPads().map((p) => 'pad' + p)];
      const free = devs.find((d) => !used.has(d));
      if (free) {
        s.kind = 'human';
        s.dev = free;
      } else s.kind = 'off';
    } else {
      s.kind = 'off';
      s.dev = null;
    }
    if (s.kind === 'off' && this.active === i) this.active = 0;
    this.fixPalette(i);
    audio.sfx(s.kind === 'off' ? 'menuBack' : 'menuSelect');
  }

  private addCpu(app: App): void {
    const i = this.slots.findIndex((s) => s.kind === 'off');
    if (i < 0) {
      this.flash('Four fighters is the most.');
      return;
    }
    this.slots[i].kind = 'cpu';
    this.slots[i].char = RANDOM;
    this.fixPalette(i);
    audio.sfx('menuSelect');
    void app;
  }

  private cycleColor(i: number): void {
    const s = this.slots[i];
    if (s.kind === 'off') return;
    const n = s.char === RANDOM ? 6 : charById(s.char).palettes.length;
    s.palette = (s.palette + 1) % n;
    this.fixPalette(i, 1);
    audio.sfx('cursor');
  }

  private level(i: number, d: number): void {
    const s = this.slots[i];
    if (s.kind !== 'cpu') return;
    const min = this.mode === 'training' ? 0 : 1;
    s.level = Math.max(min, Math.min(9, s.level + d));
    audio.sfx('cursor');
  }

  /** Two fighters of the same character get different colors. */
  private fixPalette(i: number, step = 1): void {
    const s = this.slots[i];
    if (s.kind === 'off' || s.char === RANDOM) return;
    const n = charById(s.char).palettes.length;
    for (let k = 0; k < n; k++) {
      const clash = this.slots.some((o, j) => j !== i && o.kind !== 'off' && o.char === s.char && o.palette === s.palette);
      if (!clash) return;
      s.palette = (s.palette + step) % n;
    }
  }

  private flash(msg: string): void {
    this.warnText = msg;
    this.warn = 110;
    audio.sfx('menuBack');
  }

  private isReady(): boolean {
    const on = this.slots.filter((s) => s.kind !== 'off');
    if (this.mode === 'battle') return on.length >= 2;
    return on.length >= 1;
  }

  private ready(app: App): void {
    if (!this.isReady()) {
      this.flash('Add a CPU first: press ' + (app.dev.startsWith('pad') ? '△' : 'C') + '.');
      return;
    }
    audio.sfx('ready');
    const slots = this.slots.map((s) => ({ ...s }));
    if (this.mode === 'battle') {
      app.records.lastSlots = slots.map((s) => ({ kind: s.kind, char: s.char, palette: s.palette, level: s.level }));
      app.saveRecords();
    }
    if (this.mode === 'gauntlet') {
      app.go(new GauntletScene(slots[0]));
      return;
    }
    // Training always opens in its own arena. The Training menu can move it to another stage.
    if (this.mode === 'training') {
      app.go(new BattleScene({ mode: this.mode, slots }, TRAINING_STAGE));
      return;
    }
    app.go(new StageSelect({ mode: this.mode, slots }));
  }

  // ---------------------------------------------------------------- drawing

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    backdrop(ctx, W, H, this.t);
    const s = Math.min(W / 1280, H / 720);
    const { m, top, w } = page(W, H, s);
    const L = lab(s);

    // The heading: the mode, and its rules on the right.
    const title = this.mode === 'battle' ? 'Battle' : this.mode === 'gauntlet' ? 'Gauntlet' : 'Training';
    const rules = this.mode === 'battle'
      ? `${app.settings.stocks} STOCK${app.settings.stocks === 1 ? '' : 'S'}  ·  ${app.settings.time ? app.settings.time + ' MIN' : 'NO TIME LIMIT'}`
      : this.mode === 'gauntlet' ? 'SIX FIGHTS  ·  THREE LIVES' : 'ENDLESS  ·  HITBOXES ON';
    head(ctx, W, s, `MAIN MENU / ${title} / FIGHTERS`, title, rules);

    const gridH = Math.round(176 * s);
    const readyH = Math.round(44 * s);
    this.drawGrid(app, s, top, gridH);

    // One row between the fighters and the players: ready or not, and the key that starts the fight.
    const ry = top + gridH;
    cell(ctx, m, ry, w, readyH);
    const ready = this.isReady();
    dot(ctx, m + 20 * s, ry + readyH / 2, ready ? UI.green : UI.faint, 3 * s);
    label(ctx, ready ? 'READY TO FIGHT' : 'NOT READY', m + 34 * s, ry + readyH / 2 + 0.5, L, ready ? UI.ink : UI.faint);
    if (this.warn > 0) {
      text(ctx, this.warnText, W - m - 16 * s, ry + readyH / 2, { size: 15 * s, color: UI.ink, align: 'right', font: BODY, alpha: Math.min(1, this.warn / 20) });
    } else if (ready) {
      const key = app.dev.startsWith('pad') ? 'OPTIONS' : 'ENTER';
      // Measure the button with nothing drawn, so it can sit against the right edge.
      ctx.save();
      ctx.globalAlpha = 0;
      const bw = button(ctx, `PRESS ${key}`, 0, 0, true, L);
      ctx.restore();
      button(ctx, `PRESS ${key}`, W - m - bw - 8 * s, ry + readyH / 2, true, L);
    }

    if (this.maxSlots() > 1 || this.mode === 'gauntlet') this.drawSlots(app, s, ry + readyH);

    foot(ctx, W, H, s);
    const items: [Glyph, string][] = [];
    if (this.area === 'grid') {
      items.push(['ok', 'Pick'], ['info', 'Moves'], ['x', 'Color']);
      if (this.mode === 'battle') items.push(['y', 'Add CPU']);
      if (this.mode !== 'gauntlet') items.push(['lr', 'CPU level']);
    } else items.push(['ok', 'Change fighter'], ['x', 'Color'], ['y', 'On / off'], ['lr', 'CPU level']);
    items.push(['start', this.mode === 'gauntlet' ? 'Start' : 'Fight'], ['back', 'Back']);
    if (this.guide) {
      this.drawGuide(app, s, this.guide);
      hints(ctx, [['move', 'Other fighter'], ['info', 'Close'], ['back', 'Close']], app.dev, W - m, H - 26);
      return;
    }
    hints(ctx, items, app.dev, W - m, H - 26);
  }

  /** A panel over the screen: how to play the fighter, with all four special moves. */
  private drawGuide(app: App, s: number, c: CharacterDef): void {
    const { ctx, W, H } = app.r;
    const { top, bottom } = page(W, H, s);
    const w = Math.min(W - 80 * s, 920 * s);
    const x = (W - w) / 2;
    const size = 16 * s;
    // Measure the guide with nothing drawn, so the panel fits it.
    ctx.save();
    ctx.globalAlpha = 0;
    const gh = drawFighterGuide(ctx, c, 0, 0, w - 64 * s, size) + 116 * s;
    ctx.restore();
    const y = Math.max(top - 40 * s, bottom - 12 * s - gh);
    // Everything behind the panel goes dark.
    ctx.fillStyle = 'rgba(14,14,14,0.78)';
    ctx.fillRect(0, 0, W, H - 52);
    panel(ctx, x, y, w, gh, { fill: 'solid', stroke: 'rgba(255,255,255,0.22)' });
    label(ctx, `${num(ROSTER.indexOf(c) + 1)}  FIGHTER MOVES`, x + 32 * s, y + 28 * s, lab(s), UI.faint);
    label(ctx, `weight ${c.attrs.weight}`, x + w - 32 * s, y + 28 * s, lab(s), UI.dim, 'right');
    text(ctx, c.name, x + 32 * s, y + 62 * s, { size: 28 * s, color: UI.ink });
    drawFighterGuide(ctx, c, x + 32 * s, y + 104 * s, w - 64 * s, size);
  }

  /** The fighters to pick from: a row of cells that share their edges, and one wider cell that describes the fighter under the cursor. */
  private drawGrid(app: App, s: number, y0: number, th: number): void {
    const { ctx, W, H, dpr } = app.r;
    const { m, w } = page(W, H, s);
    const L = lab(s);
    const n = this.tiles.length;
    const tw = Math.min(200 * s, (w - 260 * s) / n);
    const nameH = Math.round(30 * s);
    for (let i = 0; i < n; i++) {
      const x = m + i * tw;
      const on = this.area === 'grid' && i === this.gi;
      const c = i < ROSTER.length ? ROSTER[i] : null;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, (this.t - i * 2) / 12));
      cell(ctx, x, y0, tw, th);
      // The fighter, kept inside the cell.
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 1, y0 + 1, tw - 1, th - nameH - 1);
      ctx.clip();
      const p = this.tiles[i];
      if (p && c) {
        const px = (th - nameH - 40 * s) / (c.attrs.height * 1.12);
        p.draw(ctx, x + tw * 0.5, y0 + th - nameH - 10 * s, px, dpr, { time: this.t, alpha: on ? 1 : 0.7 });
        setScreen(ctx, dpr);
      } else {
        text(ctx, '?', x + tw / 2, y0 + (th - nameH) / 2 + 6 * s, { size: 44 * s, font: MONO, align: 'center', color: on ? UI.ink : UI.faint });
      }
      ctx.restore();
      label(ctx, num(i + 1), x + 12 * s, y0 + 18 * s, L, UI.faint);
      // The name strip: white with black words under the cursor.
      cell(ctx, x, y0 + th - nameH, tw, nameH, on ? 'white' : 'soft');
      label(ctx, c ? c.name : 'RANDOM', x + 12 * s, y0 + th - nameH / 2 + 0.5, L, on ? '#000000' : UI.ink);
      ctx.restore();
      // Who is choosing: their tag, with their colour as a small dot.
      if (on) {
        const a = this.slots[this.active];
        const tag = a.kind === 'human' ? `P${this.active + 1}` : `CPU`;
        const lw = label(ctx, tag, x + tw - 12 * s, y0 + 18 * s, L, UI.ink, 'right');
        dot(ctx, x + tw - 12 * s - lw - 9 * s, y0 + 18 * s, portColor(this.active), 3.5 * s);
      }
    }
    if (this.area === 'grid') outline(ctx, m + this.gi * tw, y0, tw, th);

    // The fighter under the cursor: name, one line about them, weight.
    const c = this.gi < ROSTER.length ? ROSTER[this.gi] : null;
    const ix = m + n * tw;
    const iw = w - n * tw;
    cell(ctx, ix, y0, iw, th);
    label(ctx, c ? `${num(this.gi + 1)}  FIGHTER` : `${num(this.gi + 1)}  ANY FIGHTER`, ix + 16 * s, y0 + 18 * s, L, UI.faint);
    text(ctx, c ? c.name : 'RANDOM', ix + 16 * s, y0 + 50 * s, { size: 24 * s, maxWidth: iw - 32 * s });
    lines(ctx, c ? c.tagline : 'A surprise fighter each match.', ix + 16 * s, y0 + 82 * s, iw - 32 * s, Math.max(12, 14 * s), UI.dim);
    if (c) label(ctx, `weight ${c.attrs.weight}`, ix + iw - 16 * s, y0 + 18 * s, L, UI.dim, 'right');
    if (this.maxSlots() > 1 && this.mode === 'battle') {
      const a = this.slots[this.active];
      const who = a.kind === 'human' ? `P${this.active + 1}` : `CPU ${this.active + 1}`;
      dot(ctx, ix + 20 * s, y0 + th - 18 * s, portColor(this.active), 3.5 * s);
      label(ctx, `Picking for ${who}`, ix + 32 * s, y0 + th - 18 * s + 0.5, L, UI.dim);
    }
  }

  /** The players: one cell each, side by side. An empty cell adds a CPU. */
  private drawSlots(app: App, s: number, y0: number): void {
    const { ctx, W, H, dpr } = app.r;
    const { m, bottom, w } = page(W, H, s);
    const L = lab(s);
    const n = this.maxSlots();
    const cw = w / 4;
    const ch = bottom - Math.round(16 * s) - y0;
    for (let i = 0; i < n; i++) {
      const sl = this.slots[i];
      const v = this.views[i];
      const x = m + i * cw;
      const focus = this.area === 'slots' && this.si === i;
      ctx.save();
      ctx.globalAlpha = outCubic(Math.min(1, (this.t - 6 - i * 3) / 14));
      cell(ctx, x, y0, cw, ch);
      if (sl.kind === 'off') {
        label(ctx, num(i + 1), x + 16 * s, y0 + 22 * s, L, UI.faint);
        label(ctx, '+ CPU', x + cw / 2, y0 + ch / 2, Math.max(12, 14 * s), focus ? UI.ink : UI.faint, 'center');
        ctx.restore();
        continue;
      }
      // The fighter, kept inside the cell.
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 1, y0 + 1, cw - 1, ch - 1);
      ctx.clip();
      const pop = v.pop > 0 ? 1 + 0.08 * Math.sin((v.pop / 18) * Math.PI) : 1;
      if (v.puppet) {
        const c = charById(sl.char);
        const px = (ch - 128 * s) / (c.attrs.height * 1.08);
        v.puppet.draw(ctx, x + cw * 0.5, y0 + ch - 70 * s, px * pop, dpr, { time: this.t });
        setScreen(ctx, dpr);
      } else {
        text(ctx, '?', x + cw / 2, y0 + ch * 0.45, { size: 56 * s, font: MONO, color: UI.faint, align: 'center' });
      }
      ctx.restore();
      // Top line: who plays this fighter (with their colour as a dot), and their device or CPU level.
      const tag = sl.kind === 'human' ? `P${i + 1}` : 'CPU';
      dot(ctx, x + 20 * s, y0 + 22 * s, portColor(i), 3.5 * s);
      label(ctx, tag, x + 32 * s, y0 + 22 * s + 0.5, L, UI.ink);
      const sub = sl.kind === 'human' ? deviceName(app, sl.dev) : this.mode === 'training' && sl.level === 0 ? '‹  STANDS STILL  ›' : `‹  LEVEL ${sl.level}  ›`;
      label(ctx, sub, x + cw - 16 * s, y0 + 22 * s + 0.5, L, UI.dim, 'right');
      // Bottom lines: the fighter's name and the name of their colour.
      const name = sl.char === RANDOM ? 'RANDOM' : charById(sl.char).name;
      text(ctx, name, x + 16 * s, y0 + ch - 42 * s, { size: 20 * s, maxWidth: cw - 32 * s });
      const pal = sl.char === RANDOM ? '' : charById(sl.char).palettes[sl.palette % charById(sl.char).palettes.length].name;
      label(ctx, pal, x + 16 * s, y0 + ch - 18 * s, L, UI.dim);
      ctx.restore();
    }
    // Outlines go on last, over the shared edges: the player's colour for the slot the next pick
    // goes to, white for the slot under the cursor.
    for (let i = 0; i < n; i++) {
      const focus = this.area === 'slots' && this.si === i;
      const picking = this.active === i && this.area === 'grid' && this.slots[i].kind !== 'off';
      if (focus || picking) outline(ctx, m + i * cw, y0, cw, ch, focus ? UI.ink : portColor(i));
    }
  }
}

function deviceName(app: App, dev: DeviceId | null): string {
  if (!dev || dev === 'kb') return 'KEYBOARD';
  return app.input.padName(Number(dev.slice(3))).toUpperCase();
}
