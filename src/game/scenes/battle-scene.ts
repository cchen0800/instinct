// A match on screen: runs the Battle, owns the pause menu, shows training data, and goes to results.
import { audio, type TrackId } from '../../audio/index.ts';
import { rgba } from '../../render/colors.ts';
import { GUIDES } from '../../characters/guides.ts';
import { drawFighterGuide, keyCombo, splitKeys } from '../../render/guide-draw.ts';
import { BODY, UI, hints, setScreen, slant, text } from '../../render/ui.ts';
import type { StageDef } from '../../sim/stage.ts';
import type { App, Scene } from '../app.ts';
import { Battle } from '../battle.ts';
import { MainMenu } from './main-menu.ts';
import { ResultsScene } from './results.ts';
import { CharacterSelect, type Lineup, resolveChar } from './select.ts';

const TRACK: Record<string, TrackId> = { dusk: 'dusk', void: 'void', city: 'city', forge: 'forge' };

export interface BattleHooks {
  /** Called instead of the normal results screen (Gauntlet uses this). */
  onEnd?: (app: App, battle: Battle) => void;
  onQuit?: (app: App) => void;
  /** Stocks for each fighter (default: the Options setting). */
  stocks?: number[];
  /** Team for each fighter; turns on team play (teammates cannot hit each other). */
  teams?: number[];
  label?: string;
}

export class BattleScene implements Scene {
  music: TrackId | null;
  readonly lineup: Lineup;
  readonly stage: StageDef;
  private battle!: Battle;
  private paused = false;
  private sel = 0;
  private hooks: BattleHooks;
  private ended = false;
  private seed: number;
  /** Last move P1 used, for the training readout. */
  private lastMove = '';
  private lastDmg = 0;
  private combo = 0;

  constructor(lineup: Lineup, stage: StageDef, hooks: BattleHooks = {}, seed = Math.floor(Math.random() * 1e9)) {
    this.lineup = lineup;
    this.stage = stage;
    this.hooks = hooks;
    this.seed = seed;
    this.music = TRACK[stage.theme] ?? 'dusk';
  }

  private get training(): boolean {
    return this.lineup.mode === 'training';
  }

  enter(app: App): void {
    this.start(app);
  }

  private start(app: App): void {
    const on = this.lineup.slots.filter((s) => s.kind !== 'off');
    const stocks = this.training ? 99 : app.settings.stocks;
    this.battle = new Battle(
      {
        stage: this.stage,
        players: on.map((s, i) => ({
          char: resolveChar(s.char),
          palette: s.palette,
          team: this.hooks.teams?.[i] ?? i,
          cpu: s.kind === 'cpu' ? s.level : 0,
          name: s.kind === 'human' ? `P${i + 1}` : 'CPU',
        })),
        stocks,
        time: this.training ? 0 : app.settings.time * 3600,
        teams: !!this.hooks.teams,
        seed: this.seed,
      },
      on.map((s) => (s.kind === 'human' ? s.dev : null)),
    );
    if (this.hooks.stocks) this.battle.m.fighters.forEach((f, i) => (f.stocks = this.hooks.stocks?.[i] ?? f.stocks));
    app.r.hud.infinite = this.training;
    if (this.training) app.r.showBoxes = true;
    this.paused = false;
    this.ended = false;
  }

  leave(app: App): void {
    app.r.hud.infinite = false;
    app.r.showBoxes = app.settings.showHitboxes;
  }

  private menuItems(): string[] {
    return this.training ? ['CONTINUE', 'RESET POSITIONS', 'HITBOXES ON/OFF', 'CHANGE FIGHTERS', 'MAIN MENU'] : ['CONTINUE', 'RESTART', 'CHANGE FIGHTERS', 'MAIN MENU'];
  }

  tick(app: App): void {
    const m = app.menu;
    const b = this.battle;
    if (this.paused) {
      const items = this.menuItems();
      if (m.up || m.down) {
        this.sel = (this.sel + (m.down ? 1 : -1) + items.length) % items.length;
        audio.sfx('cursor');
      }
      if (m.pause || m.back) {
        this.paused = false;
        audio.sfx('unpause');
        return;
      }
      if (m.ok) {
        const it = items[this.sel];
        audio.sfx('menuSelect');
        if (it === 'CONTINUE') this.paused = false;
        else if (it === 'RESTART') {
          this.seed++;
          this.start(app);
        } else if (it === 'RESET POSITIONS') {
          this.start(app);
          this.battle.m.phase = 'play';
          this.battle.m.countdown = 0;
          for (const f of this.battle.m.fighters) f.go('idle');
        } else if (it === 'HITBOXES ON/OFF') app.r.showBoxes = !app.r.showBoxes;
        else if (it === 'CHANGE FIGHTERS') {
          if (this.hooks.onQuit) this.hooks.onQuit(app);
          else app.go(new CharacterSelect(this.lineup.mode, this.lineup.slots));
        } else if (it === 'MAIN MENU') {
          if (this.hooks.onQuit) this.hooks.onQuit(app);
          else app.go(new MainMenu());
        }
      }
      return;
    }
    if (m.pause && b.m.phase === 'play' && !b.done) {
      this.paused = true;
      this.sel = 0;
      audio.sfx('pause');
      return;
    }
    b.tick(app.input, app.r);
    if (this.training) this.trainingTick();
    if (b.done && !this.ended) {
      this.ended = true;
      if (this.hooks.onEnd) this.hooks.onEnd(app, b);
      else app.go(new ResultsScene(this.lineup, this.stage, b.m));
    }
  }

  private trainingTick(): void {
    const m = this.battle.m;
    const p1 = m.fighters[0];
    // Nobody runs out of stocks in training.
    for (const f of m.fighters) if (f.stocks < 50) f.stocks = 99;
    if (p1.state === 'attack' && p1.move && p1.mf === 1) {
      const mv = p1.move;
      const first = mv.hit.length ? Math.min(...mv.hit.map((h) => h.f[0])) : mv.shoot?.[0]?.[0] ?? 0;
      const last = mv.hit.length ? Math.max(...mv.hit.map((h) => h.f[1])) : first;
      const faf = mv.faf ?? mv.len + 1;
      this.lastMove = `${mv.name}   ·   hits on frame ${first}${last > first ? `-${last}` : ''}   ·   can act on frame ${faf}${mv.air ? `   ·   landing lag ${mv.landLag ?? 0}` : ''}`;
    }
    for (const e of m.events) {
      if (e.t === 'hit' && e.a === 0) {
        this.lastDmg = e.dmg;
        this.combo = m.fighters[0].comboCount;
      }
    }
  }

  draw(app: App): void {
    this.battle.draw(app.r);
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    const s = Math.min(W / 1280, H / 720);
    if (this.hooks.label && this.battle.m.phase === 'countdown') {
      text(ctx, this.hooks.label, W / 2, H * 0.2, { size: 30 * s, italic: true, weight: 900, color: '#ffffff', align: 'center', outline: 0.14, skew: -0.15 });
    }
    if (this.training) {
      slant(ctx, -10, 14 * s, 760 * s, 64 * s, 12 * s, rgba('#000000', 0.55));
      text(ctx, 'TRAINING', 24 * s, 34 * s, { size: 18 * s, italic: true, weight: 900, color: '#33d17a', skew: -0.15 });
      text(ctx, this.lastMove || 'Use a move to see its frame data.', 24 * s, 58 * s, { size: 13 * s, weight: 700, color: UI.ink, font: BODY, maxWidth: 720 * s });
      if (this.lastDmg) text(ctx, `last hit ${this.lastDmg.toFixed(1)}%   ·   combo ${this.combo}`, 130 * s, 34 * s, { size: 13 * s, weight: 700, color: UI.dim, font: BODY });
    }
    // During the countdown, a reminder of your four special moves.
    const me = this.battle.m.fighters[this.lineup.slots.findIndex((x) => x.kind === 'human')];
    if (me && this.battle.m.phase === 'countdown' && GUIDES[me.char.id]) this.drawSpecialsStrip(app, s, me.char.id);
    if (this.paused) {
      ctx.fillStyle = 'rgba(5,4,12,0.62)';
      ctx.fillRect(0, 0, W, H);
      // The menu sits on the left and your fighter's moves on the right.
      const mx = me ? W * 0.27 : W / 2;
      text(ctx, 'PAUSED', mx, H * 0.24, { size: 64 * s, italic: true, weight: 900, color: '#ffffff', align: 'center', outline: 0.12, skew: -0.15 });
      const items = this.menuItems();
      items.forEach((it, i) => {
        const on = i === this.sel;
        const y = H * 0.36 + i * 54 * s;
        slant(ctx, mx - 200 * s, y - 22 * s, 400 * s, 44 * s, 12 * s, on ? '#ffffff' : rgba('#000000', 0.5), on ? undefined : rgba('#ffffff', 0.15), 2);
        text(ctx, it, mx + 6 * s, y, { size: 22 * s, italic: true, weight: 900, color: on ? '#16131f' : UI.ink, align: 'center', skew: -0.12 });
      });
      // Centered under the menu, so the hints never sit on top of the damage cards.
      hints(ctx, [['move', 'Choose'], ['ok', 'Select'], ['back', 'Resume']], app.dev, mx, H * 0.36 + items.length * 54 * s + 10 * s, 'center');
      if (me && GUIDES[me.char.id]) {
        const gx = W * 0.5;
        const gw = W * 0.46;
        const gy = H * 0.16;
        const size = 16 * s;
        // Measure the guide with nothing drawn, so the panel fits it.
        ctx.save();
        ctx.globalAlpha = 0;
        const gh = drawFighterGuide(ctx, me.char, 0, 0, gw - 56 * s, size) + 96 * s;
        ctx.restore();
        ctx.fillStyle = 'rgba(27,22,54,0.9)';
        ctx.fillRect(gx, gy, gw, gh);
        slant(ctx, gx, gy, gw, gh, 0, rgba('#000000', 0.3));
        text(ctx, `${me.char.name}  ·  YOUR MOVES`, gx + 28 * s, gy + 34 * s, { size: 20 * s, color: UI.ink });
        drawFighterGuide(ctx, me.char, gx + 28 * s, gy + 76 * s, gw - 56 * s, size);
      }
    }
  }

  /** One line above the countdown: each special move's keys and name. */
  private drawSpecialsStrip(app: App, s: number, id: string): void {
    const { ctx, W, H } = app.r;
    const g = GUIDES[id];
    const size = 15 * s;
    const y = H * 0.2;
    const row = (x0: number): number => {
      let x = x0;
      x += text(ctx, 'SPECIALS', x, y, { size: 12 * s, color: UI.gold }) + 18 * s;
      for (const [keys, name] of g.specials) {
        x += keyCombo(ctx, splitKeys(keys), x, y, size) + 6 * s;
        x += text(ctx, name, x, y, { size: size * 0.95, font: BODY, color: UI.ink }) + 22 * s;
      }
      return x - x0 - 22 * s;
    };
    ctx.save();
    // Measure with nothing drawn, then draw the row centered on a dark band.
    ctx.globalAlpha = 0;
    const w = row(0);
    ctx.globalAlpha = Math.min(1, this.battle.m.countdown / 30);
    const x0 = (W - w) / 2;
    slant(ctx, x0 - 20 * s, y - 20 * s, w + 40 * s, 62 * s, 0, rgba('#000000', 0.45));
    row(x0);
    text(ctx, 'Pause any time to see all your moves.', W / 2, y + 28 * s, { size: 12 * s, font: BODY, color: UI.dim, align: 'center' });
    ctx.restore();
  }
}
