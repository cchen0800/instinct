// Character select. Pick your fighter, add CPUs (up to three), set their levels and colors.
// Also used to pick a fighter for Gauntlet and Training.
import { audio } from '../../audio/index.ts';
import { ROSTER, charById } from '../../characters/index.ts';
import { rgba, shade } from '../../render/colors.ts';
import { drawFighterGuide } from '../../render/guide-draw.ts';
import { BODY, type Glyph, Puppet, UI, backdrop, hints, outBack, outCubic, portColor, setScreen, slant, text } from '../../render/ui.ts';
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
    const hovered = this.gi < ROSTER.length ? ROSTER[this.gi] : null;
    const accent = hovered ? hovered.palettes[0].main : '#a66bff';
    backdrop(ctx, W, H, this.t, accent, UI.cool);
    const s = Math.min(W / 1280, H / 720);

    // Header.
    const title = this.mode === 'battle' ? 'BATTLE' : this.mode === 'gauntlet' ? 'GAUNTLET' : 'TRAINING';
    slant(ctx, -20, 22 * s, 380 * s, 58 * s, 16 * s, rgba('#000000', 0.55));
    text(ctx, title, 36 * s, 51 * s, { size: 38 * s, italic: true, weight: 900, color: '#ffffff', outline: 0.12, skew: -0.15 });
    const rules = this.mode === 'battle'
      ? `${app.settings.stocks} STOCK${app.settings.stocks === 1 ? '' : 'S'}  ·  ${app.settings.time ? app.settings.time + ' MIN' : 'NO TIME LIMIT'}`
      : this.mode === 'gauntlet' ? 'SIX FIGHTS  ·  THREE LIVES' : 'ENDLESS  ·  HITBOXES ON';
    text(ctx, rules, W - 30 * s, 51 * s, { size: 18 * s, weight: 800, color: UI.dim, align: 'right', italic: true });

    this.drawGrid(app, s);
    if (this.maxSlots() > 1 || this.mode === 'gauntlet') this.drawSlots(app, s);

    // Ready banner.
    if (this.isReady() && this.area !== 'slots' || (this.isReady() && this.mode !== 'battle')) {
      const a = 0.75 + 0.25 * Math.sin(this.t * 0.12);
      const by = H * 0.505;
      ctx.save();
      ctx.globalAlpha = a;
      const g = ctx.createLinearGradient(0, by - 22 * s, 0, by + 22 * s);
      g.addColorStop(0, '#ffcf3a');
      g.addColorStop(1, '#ff7a1a');
      slant(ctx, W * 0.5 - 300 * s, by - 20 * s, 600 * s, 40 * s, 16 * s, g, '#1a0d05', 3);
      ctx.restore();
      const key = app.dev.startsWith('pad') ? 'OPTIONS' : 'ENTER';
      text(ctx, `READY TO FIGHT!   PRESS ${key}`, W / 2 + 8 * s, by, { size: 22 * s, italic: true, weight: 900, color: '#1a0d05', align: 'center', skew: -0.15 });
    }

    if (this.warn > 0) {
      text(ctx, this.warnText, W / 2, H * 0.505 + 40 * s, { size: 17 * s, weight: 700, color: '#ffb3b3', align: 'center', font: BODY, alpha: Math.min(1, this.warn / 20) });
    }

    const items: [Glyph, string][] = [];
    if (this.area === 'grid') {
      items.push(['ok', 'Pick'], ['info', 'Moves'], ['x', 'Color']);
      if (this.mode === 'battle') items.push(['y', 'Add CPU']);
      if (this.mode !== 'gauntlet') items.push(['lr', 'CPU level']);
    } else items.push(['ok', 'Change fighter'], ['x', 'Color'], ['y', 'On / off'], ['lr', 'CPU level']);
    items.push(['start', this.mode === 'gauntlet' ? 'Start' : 'Fight'], ['back', 'Back']);
    if (this.guide) {
      this.drawGuide(app, s, this.guide);
      hints(ctx, [['move', 'Other fighter'], ['info', 'Close'], ['back', 'Close']], app.dev, W - 24, H - 24);
      return;
    }
    hints(ctx, items, app.dev, W - 24, H - 24);
  }

  /** A panel over the lower half: how to play the fighter, with all four special moves. */
  private drawGuide(app: App, s: number, c: CharacterDef): void {
    const { ctx, W, H } = app.r;
    const w = Math.min(W - 64 * s, 900 * s);
    const x = (W - w) / 2;
    const y = H * 0.4;
    const h = H - y - 52;
    ctx.fillStyle = 'rgba(12,9,26,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(27,22,54,0.94)';
    ctx.fillRect(x, y, w, h);
    slant(ctx, x, y, w, h, 0, rgba('#000000', 0.6), rgba('#d9b26a', 0.5));
    text(ctx, c.name, x + 32 * s, y + 34 * s, { size: 28 * s, color: UI.ink });
    text(ctx, `weight ${c.attrs.weight}`, x + w - 32 * s, y + 34 * s, { size: 13 * s, color: UI.dim, align: 'right', font: BODY });
    drawFighterGuide(ctx, c, x + 32 * s, y + 80 * s, w - 64 * s, 17 * s);
  }

  private drawGrid(app: App, s: number): void {
    const { ctx, W, H, dpr } = app.r;
    const n = this.tiles.length;
    const tw = Math.min(196 * s, (W * 0.84) / n);
    const th = tw * 1.12;
    const gap = tw * 0.08;
    const total = n * tw + (n - 1) * gap;
    const x0 = (W - total) / 2;
    const y0 = H * 0.13;
    const lean = tw * 0.12;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (tw + gap);
      const enter = outBack(Math.min(1, (this.t - i * 2) / 16));
      const on = this.area === 'grid' && i === this.gi;
      const c = i < ROSTER.length ? ROSTER[i] : null;
      const col = c ? c.palettes[0].main : '#6d6a85';
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, enter));
      const yy = y0 + (1 - enter) * 40 - (on ? 6 * s : 0);
      const g = ctx.createLinearGradient(0, yy, 0, yy + th);
      g.addColorStop(0, shade(col, on ? 1.15 : 0.75));
      g.addColorStop(1, shade(col, on ? 0.45 : 0.25));
      slant(ctx, x, yy, tw, th, lean, g, on ? '#ffffff' : rgba('#000000', 0.6), on ? 4 : 3);
      // Portrait, clipped to the tile.
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + lean, yy);
      ctx.lineTo(x + tw + lean, yy);
      ctx.lineTo(x + tw, yy + th);
      ctx.lineTo(x, yy + th);
      ctx.closePath();
      ctx.clip();
      const p = this.tiles[i];
      if (p && c) {
        const px = (th * 1.15) / c.attrs.height;
        p.draw(ctx, x + tw * 0.5 + lean * 0.3, yy + th * 1.3, px, dpr, { time: this.t });
        setScreen(ctx, dpr);
      } else {
        text(ctx, '?', x + tw / 2 + lean / 2, yy + th * 0.45, { size: th * 0.55, weight: 900, italic: true, align: 'center', color: '#ffffff', outline: 0.08, alpha: 0.9 });
      }
      // Name strip.
      ctx.fillStyle = rgba('#000000', 0.62);
      ctx.fillRect(x - 10, yy + th - 30 * s, tw + 30, 30 * s);
      text(ctx, c ? c.name : 'RANDOM', x + tw / 2, yy + th - 15 * s, { size: 19 * s, italic: true, weight: 900, color: '#ffffff', align: 'center', skew: -0.12 });
      ctx.restore();
      ctx.restore();
      // Who is choosing.
      if (on) {
        const bob = Math.sin(this.t * 0.18) * 3;
        const a = this.slots[this.active];
        const tag = a.kind === 'human' ? `P${this.active + 1}` : `CPU`;
        const col2 = portColor(this.active);
        ctx.save();
        ctx.beginPath();
        ctx.arc(x + tw * 0.85, yy + 8 * s + bob, 17 * s, 0, Math.PI * 2);
        ctx.fillStyle = col2;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.restore();
        text(ctx, tag, x + tw * 0.85, yy + 8 * s + bob, { size: 12 * s, weight: 900, color: '#ffffff', align: 'center', font: BODY });
      }
    }
    // Hovered fighter info.
    const c = this.gi < ROSTER.length ? ROSTER[this.gi] : null;
    const iy = y0 + th + 24 * s;
    const info = c ? `${c.name}   ·   ${c.tagline}   ·   weight ${c.attrs.weight}` : 'RANDOM   ·   a surprise fighter each match';
    text(ctx, info, W / 2, iy, { size: 16 * s, weight: 700, color: UI.ink, align: 'center', font: BODY });
    if (this.maxSlots() > 1 && this.mode === 'battle') {
      const a = this.slots[this.active];
      const who = a.kind === 'human' ? `P${this.active + 1}` : `CPU ${this.active + 1}`;
      text(ctx, `Picking for ${who}`, W / 2, iy + 22 * s, { size: 13 * s, weight: 700, color: portColor(this.active), align: 'center', font: BODY });
    }
  }

  private drawSlots(app: App, s: number): void {
    const { ctx, W, H, dpr } = app.r;
    const n = this.maxSlots();
    const cw = Math.min(270 * s, (W * 0.9) / 4);
    const ch = H * 0.36;
    const gap = cw * 0.06;
    const total = n * cw + (n - 1) * gap;
    const x0 = (W - total) / 2;
    const y0 = H * 0.56;
    for (let i = 0; i < n; i++) {
      const sl = this.slots[i];
      const v = this.views[i];
      const x = x0 + i * (cw + gap);
      const enter = outCubic(Math.min(1, (this.t - 6 - i * 3) / 14));
      const y = y0 + (1 - enter) * 80;
      const focus = this.area === 'slots' && this.si === i;
      const port = portColor(i);
      ctx.save();
      ctx.globalAlpha = enter;
      if (sl.kind === 'off') {
        slant(ctx, x, y, cw, ch, 14 * s, rgba('#000000', 0.35), focus ? '#ffffff' : rgba('#ffffff', 0.15), focus ? 4 : 2);
        text(ctx, '+ CPU', x + cw / 2, y + ch / 2, { size: 26 * s, italic: true, weight: 900, color: focus ? '#ffffff' : UI.faint, align: 'center' });
        ctx.restore();
        continue;
      }
      const g = ctx.createLinearGradient(0, y, 0, y + ch);
      g.addColorStop(0, shade(port, sl.kind === 'human' ? 0.95 : 0.6));
      g.addColorStop(1, shade(port, 0.22));
      const glow = this.active === i && this.area === 'grid';
      slant(ctx, x, y, cw, ch, 14 * s, g, focus ? '#ffffff' : glow ? port : rgba('#000000', 0.7), focus || glow ? 4 : 3);
      // Fighter.
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + 14 * s, y);
      ctx.lineTo(x + cw + 14 * s, y);
      ctx.lineTo(x + cw, y + ch);
      ctx.lineTo(x, y + ch);
      ctx.closePath();
      ctx.clip();
      const pop = v.pop > 0 ? 1 + 0.08 * Math.sin((v.pop / 18) * Math.PI) : 1;
      if (v.puppet) {
        const c = charById(sl.char);
        const px = (ch * 0.62) / c.attrs.height;
        v.puppet.draw(ctx, x + cw * 0.5, y + ch * 0.78, px * pop, dpr, { time: this.t });
        setScreen(ctx, dpr);
      } else {
        text(ctx, '?', x + cw / 2, y + ch * 0.42, { size: ch * 0.4, italic: true, weight: 900, color: '#ffffff', align: 'center', alpha: 0.85, outline: 0.08 });
      }
      ctx.restore();
      // Labels.
      const tag = sl.kind === 'human' ? `P${i + 1}` : 'CPU';
      text(ctx, tag, x + 22 * s, y + 22 * s, { size: 22 * s, italic: true, weight: 900, color: '#ffffff', outline: 0.14, skew: -0.15 });
      const sub = sl.kind === 'human' ? deviceName(app, sl.dev) : this.mode === 'training' && sl.level === 0 ? '◀  STANDS STILL  ▶' : `◀  LEVEL ${sl.level}  ▶`;
      text(ctx, sub, x + cw - 14 * s, y + 22 * s, { size: 13 * s, weight: 800, color: '#ffffff', align: 'right', font: BODY });
      ctx.fillStyle = rgba('#000000', 0.6);
      ctx.fillRect(x - 4, y + ch - 46 * s, cw + 22 * s, 46 * s);
      const name = sl.char === RANDOM ? 'RANDOM' : charById(sl.char).name;
      text(ctx, name, x + cw / 2, y + ch - 28 * s, { size: 24 * s, italic: true, weight: 900, color: '#ffffff', align: 'center', skew: -0.12 });
      const pal = sl.char === RANDOM ? '' : charById(sl.char).palettes[sl.palette % charById(sl.char).palettes.length].name;
      text(ctx, pal, x + cw / 2, y + ch - 9 * s, { size: 11 * s, weight: 700, color: UI.dim, align: 'center', font: BODY });
      ctx.restore();
    }
  }
}

function deviceName(app: App, dev: DeviceId | null): string {
  if (!dev || dev === 'kb') return 'KEYBOARD';
  return app.input.padName(Number(dev.slice(3))).toUpperCase();
}
