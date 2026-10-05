// A match on screen: runs the Battle, owns the pause menu, shows training data, and goes to results.
import { audio } from '../../audio/index.ts';
import { rgba } from '../../render/colors.ts';
import { GUIDES } from '../../characters/guides.ts';
import { drawFighterGuide, keyBasics, keyCombo, splitKeys } from '../../render/guide-draw.ts';
import { BODY, UI, hints, setScreen, slant, text } from '../../render/ui.ts';
import { SHIELD_MAX } from '../../sim/constants.ts';
import type { Fighter } from '../../sim/fighter.ts';
import { STAGES, TRAINING_STAGE, type StageDef } from '../../sim/stage.ts';
import { NEUTRAL_INPUT, type InputFrame } from '../../sim/types.ts';
import type { App, Scene } from '../app.ts';
import { Battle } from '../battle.ts';
import { LAYOUTS, LAYOUT_IDS } from '../keys.ts';
import { MainMenu } from './main-menu.ts';
import { ResultsScene } from './results.ts';
import { CharacterSelect, type Lineup, resolveChar } from './select.ts';

/** What the practice partner does in Training: three fixed scripts, then CPU levels 1 to 9. */
const PARTNER = ['STANDS STILL', 'JUMPS', 'SHIELDS', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `FIGHTS, LEVEL ${n}`)];
const DAMAGES = [0, 25, 50, 75, 100, 125, 150];
const SPEEDS: [number, string][] = [[1, 'FULL'], [2, 'HALF'], [4, 'QUARTER']];
const TRAIN_STAGES = [TRAINING_STAGE, ...STAGES];

/** Training settings. They last until the game closes, so a change of fighters keeps them. */
const TRAIN = { partner: 0, damage: 0, speed: 0 };

/** The partner jumps again each time it stands on the ground. */
function jumpScript(f: Fighter): InputFrame {
  const press = (f.grounded && f.state === 'idle' && f.sf % 2 === 0) || f.state === 'jumpSquat';
  return { ...NEUTRAL_INPUT, tapJump: false, jump: press };
}

function shieldScript(): InputFrame {
  return { ...NEUTRAL_INPUT, tapJump: false, shield: true };
}

/** One line of a pause menu: an action, or a setting that left and right change. */
interface MenuRow {
  label: string;
  value?: string;
  /** Change the setting by one step (d is -1 or 1). */
  step?: (d: number) => void;
  /** Run the action. Return true to stay paused. */
  act?: () => boolean | void;
}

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
  readonly lineup: Lineup;
  stage: StageDef;
  private battle!: Battle;
  /** Training: frames since the partner was last hit. */
  private sinceHit = 0;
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
  }

  private get training(): boolean {
    return this.lineup.mode === 'training';
  }

  enter(app: App): void {
    if (this.training) {
      // The level picked on the fighter screen sets what the partner does first.
      const lv = this.lineup.slots.find((x) => x.kind === 'cpu')?.level ?? 0;
      if (lv > 0) TRAIN.partner = lv + 2;
      else if (TRAIN.partner > 2) TRAIN.partner = 0;
    }
    if (this.training) app.r.showBoxes = true;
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
    if (this.training) {
      this.battle.skipIntro();
      this.applyTraining();
      this.lastMove = '';
      this.lastDmg = 0;
      this.combo = 0;
    }
    this.paused = false;
    this.ended = false;
  }

  /** The practice partner: the first fighter that no person plays. */
  private get partner(): Fighter | null {
    const i = this.battle.devices.findIndex((d) => d === null);
    return i >= 0 ? this.battle.m.fighters[i] : null;
  }

  /** Push the Training settings into the running match. */
  private applyTraining(): void {
    const b = this.battle;
    b.speed = SPEEDS[TRAIN.speed][0];
    const p = this.partner;
    if (!p) return;
    b.scripts[p.id] = TRAIN.partner === 1 ? jumpScript : TRAIN.partner === 2 ? shieldScript : null;
    b.setCpu(p.id, Math.max(0, TRAIN.partner - 2));
    p.percent = DAMAGES[TRAIN.damage];
    this.sinceHit = 0;
  }

  leave(app: App): void {
    app.r.hud.infinite = false;
    app.r.showBoxes = app.settings.showHitboxes;
  }

  private reset(app: App): void {
    this.start(app);
  }

  private quit(app: App, to: 'fighters' | 'menu'): void {
    if (this.hooks.onQuit) this.hooks.onQuit(app);
    else if (to === 'fighters') app.go(new CharacterSelect(this.lineup.mode, this.lineup.slots));
    else app.go(new MainMenu());
  }

  private menuRows(app: App): MenuRow[] {
    const fighters: MenuRow = { label: 'CHANGE FIGHTERS', act: () => this.quit(app, 'fighters') };
    const main: MenuRow = { label: 'MAIN MENU', act: () => this.quit(app, 'menu') };
    if (!this.training) {
      return [
        { label: 'CONTINUE' },
        {
          label: 'RESTART',
          act: () => {
            this.seed++;
            this.start(app);
          },
        },
        fighters,
        main,
      ];
    }
    const cycle = (n: number, i: number, d: number) => (i + d + n) % n;
    const si = Math.max(0, TRAIN_STAGES.indexOf(this.stage));
    return [
      { label: 'CONTINUE' },
      { label: 'RESET', act: () => this.reset(app) },
      {
        label: 'CPU',
        value: PARTNER[TRAIN.partner],
        step: (d) => {
          TRAIN.partner = cycle(PARTNER.length, TRAIN.partner, d);
          this.applyTraining();
        },
      },
      {
        label: 'CPU DAMAGE',
        value: `${DAMAGES[TRAIN.damage]}%`,
        step: (d) => {
          TRAIN.damage = cycle(DAMAGES.length, TRAIN.damage, d);
          this.applyTraining();
        },
      },
      {
        label: 'SPEED',
        value: SPEEDS[TRAIN.speed][1],
        step: (d) => {
          TRAIN.speed = cycle(SPEEDS.length, TRAIN.speed, d);
          this.applyTraining();
        },
      },
      { label: 'HITBOXES', value: app.r.showBoxes ? 'ON' : 'OFF', step: () => (app.r.showBoxes = !app.r.showBoxes) },
      {
        label: 'ARROW KEYS',
        value: LAYOUTS[app.settings.layout].name,
        step: (d) => {
          const boxes = app.r.showBoxes;
          app.settings.layout = LAYOUT_IDS[cycle(LAYOUT_IDS.length, LAYOUT_IDS.indexOf(app.settings.layout), d)];
          app.saveSettings();
          // Saving puts the Options hitbox setting back, and Training keeps its own.
          app.r.showBoxes = boxes;
        },
      },
      {
        label: 'STAGE',
        value: this.stage.name.toUpperCase(),
        step: (d) => {
          this.stage = TRAIN_STAGES[cycle(TRAIN_STAGES.length, si, d)];
          this.start(app);
          this.paused = true;
        },
      },
      fighters,
      main,
    ];
  }

  tick(app: App): void {
    const m = app.menu;
    const b = this.battle;
    if (this.paused) {
      const rows = this.menuRows(app);
      this.sel = Math.min(this.sel, rows.length - 1);
      if (m.up || m.down) {
        this.sel = (this.sel + (m.down ? 1 : -1) + rows.length) % rows.length;
        audio.sfx('cursor');
      }
      if (m.pause || m.back) {
        this.paused = false;
        audio.sfx('unpause');
        return;
      }
      const row = rows[this.sel];
      if (row.step && (m.left || m.right || m.ok)) {
        audio.sfx('menuMove');
        row.step(m.left ? -1 : 1);
      } else if (m.ok) {
        audio.sfx('menuSelect');
        this.paused = false;
        row.act?.();
      }
      return;
    }
    if (m.pause && b.m.phase === 'play' && !b.done) {
      this.paused = true;
      this.sel = 0;
      audio.sfx('pause');
      return;
    }
    if (this.training && app.input.resetPressed) {
      audio.sfx('menuSelect');
      this.reset(app);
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
    const p = this.partner;
    this.sinceHit++;
    for (const e of m.events) {
      if (e.t === 'hit' && e.a === 0) {
        this.lastDmg = e.dmg;
        this.combo = m.fighters[0].comboCount;
      }
      if (e.t === 'hit' && e.v === p?.id) this.sinceHit = 0;
      if (e.t === 'respawn' && e.v === p?.id) p.percent = DAMAGES[TRAIN.damage];
    }
    if (!p) return;
    if (TRAIN.partner === 2) p.shield = SHIELD_MAX;
    // A partner that does not fight goes back to its set damage two seconds after a combo ends.
    if (TRAIN.partner <= 2 && this.sinceHit > 120 && p.grounded && (p.state === 'idle' || p.state === 'shield')) p.percent = DAMAGES[TRAIN.damage];
  }

  draw(app: App): void {
    this.battle.draw(app.r);
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    const s = Math.min(W / 1280, H / 720);
    if (this.hooks.label && this.battle.m.phase === 'countdown') {
      text(ctx, this.hooks.label, W / 2, H * 0.2, { size: 30 * s, italic: true, weight: 900, color: '#ffffff', align: 'center', outline: 0.14, skew: -0.15 });
    }
    if (this.training && !this.paused) this.drawTraining(app, s);
    // During the countdown, a reminder of your four special moves.
    const me = this.battle.m.fighters[this.lineup.slots.findIndex((x) => x.kind === 'human')];
    if (me && this.battle.m.phase === 'countdown' && GUIDES[me.char.id]) this.drawSpecialsStrip(app, s, me.char.id);
    if (this.paused) {
      ctx.fillStyle = 'rgba(5,4,12,0.62)';
      ctx.fillRect(0, 0, W, H);
      // The menu sits on the left and your fighter's moves on the right.
      const mx = me ? W * 0.27 : W / 2;
      const rows = this.menuRows(app);
      // Training has more lines, so they sit closer together and start higher.
      const long = rows.length > 5;
      const gap = (long ? 42 : 54) * s;
      const rowH = (long ? 34 : 44) * s;
      const y0 = H * (long ? 0.2 : 0.36);
      const half = (long ? 240 : 200) * s;
      text(ctx, long ? 'TRAINING' : 'PAUSED', mx, H * (long ? 0.11 : 0.24), { size: (long ? 44 : 64) * s, italic: true, weight: 900, color: '#ffffff', align: 'center', outline: 0.12, skew: -0.15 });
      rows.forEach((row, i) => {
        const on = i === this.sel;
        const y = y0 + i * gap;
        const ink = on ? '#16131f' : UI.ink;
        slant(ctx, mx - half, y - rowH / 2, half * 2, rowH, 12 * s, on ? '#ffffff' : rgba('#000000', 0.5), on ? undefined : rgba('#ffffff', 0.15), 2);
        if (row.value === undefined) text(ctx, row.label, mx + 6 * s, y, { size: (long ? 18 : 22) * s, italic: true, weight: 900, color: ink, align: 'center', skew: -0.12 });
        else {
          text(ctx, row.label, mx - half + 28 * s, y, { size: 17 * s, italic: true, weight: 900, color: ink, skew: -0.12 });
          text(ctx, `◀  ${row.value}  ▶`, mx + half - 24 * s, y, { size: 16 * s, italic: true, weight: 900, color: ink, align: 'right' });
        }
      });
      // Centered under the menu, so the hints never sit on top of the damage cards.
      hints(ctx, [['move', long ? 'Choose and change' : 'Choose'], ['ok', 'Select'], ['back', 'Resume']], app.dev, mx, y0 + rows.length * gap + 4 * s, 'center');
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

  /** Training readout: the last move's timing, the settings in use, and the keys of the layout. */
  private drawTraining(app: App, s: number): void {
    const { ctx, W } = app.r;
    const pad = app.dev.startsWith('pad');
    slant(ctx, -10, 14 * s, 760 * s, 86 * s, 12 * s, rgba('#000000', 0.55));
    text(ctx, 'TRAINING', 24 * s, 34 * s, { size: 18 * s, italic: true, weight: 900, color: '#33d17a', skew: -0.15 });
    text(ctx, this.lastMove || 'Use a move to see its frame data.', 24 * s, 58 * s, { size: 13 * s, weight: 700, color: UI.ink, font: BODY, maxWidth: 720 * s });
    if (this.lastDmg) text(ctx, `last hit ${this.lastDmg.toFixed(1)}%   ·   combo ${this.combo}`, 160 * s, 34 * s, { size: 13 * s, weight: 700, color: UI.dim, font: BODY });
    const now = `CPU ${PARTNER[TRAIN.partner].toLowerCase()}   ·   ${DAMAGES[TRAIN.damage]}%   ·   ${SPEEDS[TRAIN.speed][1].toLowerCase()} speed`;
    const keys = pad ? 'L3 reset   ·   OPTIONS settings' : 'R reset   ·   Enter settings';
    text(ctx, `${now}        ${keys}`, 24 * s, 80 * s, { size: 13 * s, weight: 700, color: UI.dim, font: BODY, maxWidth: 720 * s });
    if (pad) return;
    // The keys of the layout in use, down the right edge.
    const rows = keyBasics();
    const size = 14 * s;
    const pw = 190 * s;
    const px = W - pw - 14 * s;
    slant(ctx, px, 14 * s, pw + 30 * s, (rows.length * 26 + 40) * s, 0, rgba('#000000', 0.45));
    text(ctx, LAYOUTS[app.settings.layout].name, px + 16 * s, 34 * s, { size: 12 * s, color: UI.gold });
    rows.forEach(([k, label], i) => {
      const y = (62 + i * 26) * s;
      text(ctx, label, px + 16 * s, y, { size: 13 * s, font: BODY, weight: 600, color: UI.ink });
      keyCombo(ctx, k, px + 76 * s, y, size);
    });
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
