// Gauntlet: six fights in a row against tougher CPUs, three lives, one score.
// Round 4 is two CPUs teaming up on you; round 6 is a dark copy of your own fighter.
import { audio } from '../../audio/index.ts';
import { ROSTER, charById } from '../../characters/index.ts';
import { rgba, shade } from '../../render/colors.ts';
import { BODY, Puppet, UI, backdrop, hints, outBack, outCubic, setScreen, slant, text } from '../../render/ui.ts';
import { STAGES, stageById } from '../../sim/stage.ts';
import type { App, Scene } from '../app.ts';
import type { Battle } from '../battle.ts';
import { BattleScene } from './battle-scene.ts';
import { MainMenu } from './main-menu.ts';
import type { Slot } from './select.ts';

interface Round {
  foes: { char: string; level: number; palette: number; stocks: number }[];
  stage: string;
  title: string;
}

type Phase = 'intro' | 'won' | 'lost' | 'over' | 'clear';

export class GauntletScene implements Scene {
  music = 'menu' as const;
  private t = 0;
  private readonly me: Slot;
  private rounds: Round[] = [];
  private round = 0;
  private lives = 3;
  private score = 0;
  private lastGain = 0;
  private lastBreakdown: [string, number][] = [];
  private phase: Phase = 'intro';
  private puppets: Puppet[] = [];
  private mine: Puppet;
  private built = false;

  constructor(me: Slot) {
    this.me = { ...me };
    this.mine = new Puppet(charById(me.char === 'random' ? ROSTER[0].id : me.char), me.palette, 1);
  }

  enter(app: App): void {
    this.t = 0;
    if (!this.built) {
      this.built = true;
      if (this.me.char === 'random') this.me.char = ROSTER[Math.floor(Math.random() * ROSTER.length)].id;
      this.mine = new Puppet(charById(this.me.char), this.me.palette, 1);
      this.rounds = this.plan();
    }
    this.puppets = this.rounds[Math.min(this.round, this.rounds.length - 1)].foes.map((f) => new Puppet(charById(f.char), f.palette, -1));
    if (this.phase === 'won' || this.phase === 'clear') this.mine.play('victory');
    else this.mine.play('idle');
    void app;
  }

  private plan(): Round[] {
    const others = ROSTER.filter((c) => c.id !== this.me.char);
    const pool = others.length ? others : ROSTER;
    const pick = (i: number) => pool[i % pool.length].id;
    const shuffled = [...pool].sort(() => Math.random() - 0.5).map((c) => c.id);
    const at = (i: number) => shuffled[i % shuffled.length] ?? pick(i);
    const pal = (id: string, avoid: number) => (id === this.me.char ? (avoid + 1) % charById(id).palettes.length : 0);
    const darkest = (() => {
      const c = charById(this.me.char);
      let best = 0;
      let lum = 9;
      c.palettes.forEach((p, i) => {
        const v = parseInt(p.main.slice(1, 3), 16) + parseInt(p.main.slice(3, 5), 16) + parseInt(p.main.slice(5, 7), 16);
        if (i !== this.me.palette && v / 765 < lum) {
          lum = v / 765;
          best = i;
        }
      });
      return best;
    })();
    return [
      { title: 'ROUND 1', stage: 'proving', foes: [{ char: at(0), level: 2, palette: pal(at(0), this.me.palette), stocks: 1 }] },
      { title: 'ROUND 2', stage: 'skyline', foes: [{ char: at(1), level: 3, palette: pal(at(1), this.me.palette), stocks: 1 }] },
      { title: 'ROUND 3', stage: 'forge', foes: [{ char: at(2), level: 5, palette: pal(at(2), this.me.palette), stocks: 1 }] },
      { title: 'ROUND 4 · TWO ON ONE', stage: 'proving', foes: [{ char: at(3), level: 4, palette: 1, stocks: 1 }, { char: at(4), level: 4, palette: 2, stocks: 1 }] },
      { title: 'ROUND 5', stage: 'final', foes: [{ char: at(5), level: 7, palette: pal(at(5), this.me.palette), stocks: 1 }] },
      { title: 'FINAL ROUND · YOUR SHADOW', stage: 'final', foes: [{ char: this.me.char, level: 8, palette: darkest, stocks: 2 }] },
    ];
  }

  tick(app: App): void {
    this.t++;
    this.mine.tick();
    for (const p of this.puppets) p.tick();
    if (this.t < 25) return;
    const m = app.menu;
    if (this.phase === 'over' || this.phase === 'clear') {
      if (m.ok || m.start || m.back) {
        audio.sfx('menuSelect');
        app.go(new MainMenu(1));
      }
      return;
    }
    if (m.ok || m.start) {
      if (this.phase === 'won') {
        this.round++;
        this.phase = 'intro';
        this.enter(app);
        audio.sfx('menuSelect');
        return;
      }
      audio.sfx('menuStart');
      this.fight(app);
    } else if (m.back) {
      audio.sfx('menuBack');
      this.finish(app, false);
    }
  }

  private fight(app: App): void {
    const r = this.rounds[this.round];
    const slots: Slot[] = [
      { ...this.me, kind: 'human', dev: app.dev },
      ...r.foes.map((f) => ({ kind: 'cpu' as const, dev: null, char: f.char, palette: f.palette, level: f.level })),
    ];
    const stage = stageById(r.stage) ?? STAGES[0];
    const stocks = [2, ...r.foes.map((f) => f.stocks)];
    const scene = new BattleScene({ mode: 'battle', slots }, stage, {
      stocks,
      label: r.title,
      teams: r.foes.length > 1 ? [0, ...r.foes.map(() => 1)] : undefined,
      onEnd: (a, b) => this.result(a, b),
      onQuit: (a) => this.finish(a, false),
    });
    app.go(scene);
  }

  private result(app: App, b: Battle): void {
    const m = b.m;
    const me = m.fighters[0];
    const won = m.winnerTeam === me.team;
    const secs = m.frame / 60;
    if (won) {
      const parts: [string, number][] = [
        ['Round clear', 1000 * (this.round + 1)],
        ['KOs', me.stats.kos * 500],
        ['Damage dealt', Math.round(me.stats.dmgDealt) * 5],
        ['Speed', Math.max(0, Math.round(90 - secs)) * 30],
      ];
      if (me.stats.falls === 0) parts.push(['No stock lost', 2000]);
      if (me.stats.dmgTaken < 1) parts.push(['Untouched', 5000]);
      this.lastBreakdown = parts;
      this.lastGain = parts.reduce((a, p) => a + p[1], 0);
      this.score += this.lastGain;
      if (this.round >= this.rounds.length - 1) {
        this.phase = 'clear';
        this.finish(app, true);
        return;
      }
      this.phase = 'won';
    } else {
      this.lives--;
      this.lastGain = 0;
      this.lastBreakdown = [];
      if (this.lives <= 0) {
        this.phase = 'over';
        this.finish(app, false);
        return;
      }
      this.phase = 'lost';
    }
    app.go(this);
  }

  private finish(app: App, cleared: boolean): void {
    const r = app.records;
    r.gauntletBest = Math.max(r.gauntletBest, this.score);
    if (cleared) r.gauntletClears[this.me.char] = (r.gauntletClears[this.me.char] ?? 0) + 1;
    app.saveRecords();
    if (this.phase !== 'over' && this.phase !== 'clear') this.phase = 'over';
    app.go(this);
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    const s = Math.min(W / 1280, H / 720);
    const r = this.rounds[Math.min(this.round, this.rounds.length - 1)];
    const foeCol = r ? charById(r.foes[0].char).palettes[r.foes[0].palette % charById(r.foes[0].char).palettes.length].main : UI.hot;
    backdrop(ctx, W, H, this.t, this.phase === 'clear' ? UI.gold : '#ff9a3d', foeCol);

    slant(ctx, -20, 22 * s, 420 * s, 58 * s, 16 * s, rgba('#000000', 0.55));
    text(ctx, 'GAUNTLET', 36 * s, 51 * s, { size: 38 * s, italic: true, weight: 900, color: '#ffffff', outline: 0.12, skew: -0.15 });
    text(ctx, `SCORE ${this.score.toLocaleString()}`, W - 30 * s, 40 * s, { size: 26 * s, italic: true, weight: 900, color: UI.gold, align: 'right', outline: 0.1 });
    text(ctx, `LIVES ${'●'.repeat(Math.max(0, this.lives))}${'○'.repeat(Math.max(0, 3 - this.lives))}`, W - 30 * s, 70 * s, { size: 16 * s, weight: 800, color: '#ffffff', align: 'right', font: BODY });

    // Progress ladder.
    const lx = W / 2 - 230 * s;
    this.rounds.forEach((_, i) => {
      const done = i < this.round || (i === this.round && (this.phase === 'won' || this.phase === 'clear'));
      const cur = i === this.round;
      const x = lx + i * 92 * s;
      ctx.beginPath();
      ctx.arc(x, H * 0.18, (cur ? 15 : 11) * s, 0, Math.PI * 2);
      ctx.fillStyle = done ? UI.gold : cur ? '#ffffff' : rgba('#ffffff', 0.15);
      ctx.fill();
      text(ctx, `${i + 1}`, x, H * 0.18, { size: 12 * s, weight: 900, color: done || cur ? '#16131f' : UI.dim, align: 'center', font: BODY });
      if (i < this.rounds.length - 1) {
        ctx.fillStyle = rgba('#ffffff', 0.2);
        ctx.fillRect(x + 16 * s, H * 0.18 - 1.5, 60 * s, 3);
      }
    });

    // My fighter and the opponents.
    const me = charById(this.me.char);
    const px = (H * 0.42) / me.attrs.height;
    this.mine.draw(ctx, W * 0.24, H * 0.82, px, dpr, { time: this.t });
    setScreen(ctx, dpr);

    if (this.phase === 'intro' || this.phase === 'lost') {
      const k = outBack(Math.min(1, this.t / 24));
      this.puppets.forEach((p, i) => {
        const c = charById(r.foes[i].char);
        const ppx = (H * 0.42) / c.attrs.height;
        const shadow = this.round === this.rounds.length - 1;
        p.draw(ctx, W * (0.74 + i * 0.12 - (this.puppets.length - 1) * 0.06), H * 0.82, ppx * k, dpr, { time: this.t, tint: shadow ? '#1b1030' : null });
        setScreen(ctx, dpr);
      });
      text(ctx, 'VS', W / 2, H * 0.52, { size: 90 * s * k, italic: true, weight: 900, color: UI.hot, align: 'center', outline: 0.1, skew: -0.15, shine: true });
      text(ctx, r.title, W / 2, H * 0.3, { size: 40 * s, italic: true, weight: 900, color: '#ffffff', align: 'center', outline: 0.12, skew: -0.15 });
      const foes = r.foes.map((f) => `${charById(f.char).name} (level ${f.level})`).join('  +  ');
      text(ctx, foes, W / 2, H * 0.37, { size: 18 * s, weight: 800, color: UI.ink, align: 'center', font: BODY });
      text(ctx, stageById(r.stage).name, W / 2, H * 0.41, { size: 14 * s, weight: 700, color: UI.dim, align: 'center', font: BODY });
      if (this.phase === 'lost') text(ctx, 'You lost a life. Try the round again.', W / 2, H * 0.66, { size: 18 * s, weight: 700, color: '#ffb3b3', align: 'center', font: BODY });
      hints(ctx, [['ok', 'Fight!'], ['back', 'Give up']], app.dev, W - 24, H - 24);
    } else if (this.phase === 'won') {
      text(ctx, `${r.title} CLEAR!`, W / 2 + 60 * s, H * 0.3, { size: 44 * s, italic: true, weight: 900, color: UI.gold, align: 'center', outline: 0.12, skew: -0.15, shine: true });
      this.drawBreakdown(app, s, W / 2 + 60 * s, H * 0.4);
      hints(ctx, [['ok', 'Next round']], app.dev, W - 24, H - 24);
    } else {
      const clear = this.phase === 'clear';
      text(ctx, clear ? 'GAUNTLET CLEAR!' : 'GAME OVER', W / 2 + 60 * s, H * 0.3, { size: 54 * s, italic: true, weight: 900, color: clear ? UI.gold : UI.hot, align: 'center', outline: 0.12, skew: -0.15, shine: true });
      if (clear) this.drawBreakdown(app, s, W / 2 + 60 * s, H * 0.4);
      text(ctx, `FINAL SCORE ${this.score.toLocaleString()}`, W / 2 + 60 * s, H * 0.72, { size: 30 * s, italic: true, weight: 900, color: '#ffffff', align: 'center', outline: 0.1 });
      const best = app.records.gauntletBest;
      text(ctx, this.score >= best && this.score > 0 ? 'NEW BEST!' : `Best: ${best.toLocaleString()}`, W / 2 + 60 * s, H * 0.77, { size: 18 * s, weight: 800, color: UI.gold, align: 'center', font: BODY });
      hints(ctx, [['ok', 'Main menu']], app.dev, W - 24, H - 24);
    }
  }

  private drawBreakdown(app: App, s: number, cx: number, y0: number): void {
    const { ctx } = app.r;
    const k = outCubic(Math.min(1, this.t / 30));
    this.lastBreakdown.forEach(([label, v], i) => {
      const y = y0 + i * 28 * s;
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, (this.t - i * 6) / 12));
      text(ctx, label, cx - 160 * s, y, { size: 17 * s, weight: 700, color: UI.ink, font: BODY });
      text(ctx, `+${Math.round(v * k).toLocaleString()}`, cx + 160 * s, y, { size: 19 * s, weight: 900, color: UI.gold, align: 'right', italic: true });
      ctx.restore();
    });
    void shade;
  }
}
