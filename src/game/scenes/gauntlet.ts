// Gauntlet: six fights in a row against tougher CPUs, three lives, one score.
// Round 4 is two CPUs teaming up on you; round 6 is a dark copy of your own fighter.
import { audio } from '../../audio/index.ts';
import { ROSTER, charById } from '../../characters/index.ts';
import { cell, foot, head, lab, num, page } from '../../render/menu.ts';
import { BODY, MONO, Puppet, UI, backdrop, dot, hints, label, outCubic, panel, portColor, setScreen, text } from '../../render/ui.ts';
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
    const { m, top, bottom, w } = page(W, H, s);
    const L = lab(s);
    const r = this.rounds[Math.min(this.round, this.rounds.length - 1)];
    backdrop(ctx, W, H, this.t);
    head(ctx, W, s, 'MAIN MENU / GAUNTLET', 'Gauntlet');

    // Top right: the score, and the lives as three small squares (white for a life left).
    label(ctx, 'SCORE', W - m, 30 * s, L, UI.faint, 'right');
    text(ctx, this.score.toLocaleString(), W - m, 64 * s, { size: 30 * s, align: 'right' });
    const lx = W - m - 300 * s;
    label(ctx, 'LIVES', lx, 30 * s, L, UI.faint);
    for (let i = 0; i < 3; i++) {
      const q = Math.round(12 * s);
      const qx = Math.round(lx + i * (q + 6 * s));
      const qy = Math.round(64 * s - q / 2);
      if (i < this.lives) {
        ctx.fillStyle = UI.ink;
        ctx.fillRect(qx, qy, q, q);
      } else {
        ctx.strokeStyle = UI.faint;
        ctx.lineWidth = 1;
        ctx.strokeRect(qx + 0.5, qy + 0.5, q - 1, q - 1);
      }
    }

    // The six rounds as a row of cells: a green dot for a round won, white for the round you are on.
    const ladH = Math.round(38 * s);
    const lw = w / this.rounds.length;
    this.rounds.forEach((_, i) => {
      const done = i < this.round || (i === this.round && (this.phase === 'won' || this.phase === 'clear'));
      const cur = i === this.round && !done;
      const x = m + i * lw;
      cell(ctx, x, top, lw, ladH, cur ? 'white' : 'soft');
      label(ctx, num(i + 1), x + 16 * s, top + ladH / 2 + 0.5, L, cur ? '#000000' : done ? UI.dim : UI.faint);
      if (cur) label(ctx, 'NOW', x + lw - 16 * s, top + ladH / 2 + 0.5, L, '#000000', 'right');
      if (done) {
        const tw = label(ctx, 'CLEAR', x + lw - 16 * s, top + ladH / 2 + 0.5, L, UI.dim, 'right');
        dot(ctx, x + lw - 16 * s - tw - 9 * s, top + ladH / 2, UI.green, 3 * s);
      }
    });

    // One row that says what is happening: the round, who you fight, and where.
    const iy = top + ladH;
    const ih = Math.round(108 * s);
    const end = this.phase === 'over' || this.phase === 'clear';
    const title = this.phase === 'clear' ? 'GAUNTLET CLEAR!' : this.phase === 'over' ? 'GAME OVER' : this.phase === 'won' ? `${r.title} CLEAR!` : r.title;
    cell(ctx, m, iy, w, ih);
    label(ctx, `ROUND ${num(Math.min(this.round, this.rounds.length - 1) + 1)} / ${num(this.rounds.length)}`, m + 20 * s, iy + 24 * s, L, UI.faint);
    text(ctx, title, m + 20 * s, iy + 58 * s, { size: 32 * s });
    if (!end && this.phase !== 'won') {
      const foes = r.foes.map((f) => `${charById(f.char).name} (level ${f.level})`).join('  +  ');
      text(ctx, foes, m + 20 * s, iy + 88 * s, { size: 16 * s, color: UI.dim, font: BODY });
      label(ctx, stageById(r.stage).name, W - m - 20 * s, iy + 24 * s, L, UI.dim, 'right');
      if (this.phase === 'lost') text(ctx, 'You lost a life. Try the round again.', W - m - 20 * s, iy + 58 * s, { size: 16 * s, color: UI.ink, align: 'right', font: BODY });
    }

    // Two cells side by side: your fighter on the left, and the opponents or the score on the right.
    const cy = iy + ih;
    const chh = bottom - Math.round(16 * s) - cy;
    const half = w / 2;
    cell(ctx, m, cy, half, chh);
    cell(ctx, m + half, cy, half, chh);
    const me = charById(this.me.char);
    const feet = cy + chh - 54 * s;
    const px = (chh * 0.56) / me.attrs.height;
    this.mine.draw(ctx, m + half / 2, feet, px, dpr, { time: this.t });
    setScreen(ctx, dpr);
    dot(ctx, m + 24 * s, cy + 24 * s, portColor(0), 3.5 * s);
    label(ctx, `P1  ·  ${me.name}`, m + 36 * s, cy + 24 * s + 0.5, L, UI.ink);

    if (this.phase === 'intro' || this.phase === 'lost') {
      const k = outCubic(Math.min(1, this.t / 24));
      this.puppets.forEach((p, i) => {
        const c = charById(r.foes[i].char);
        const ppx = (chh * 0.56) / c.attrs.height;
        const shadow = this.round === this.rounds.length - 1;
        p.draw(ctx, m + half * (1.5 + (i - (this.puppets.length - 1) / 2) * 0.4), feet, ppx, dpr, { time: this.t, tint: shadow ? '#1b1030' : null, alpha: k });
        setScreen(ctx, dpr);
      });
      const names = r.foes.map((f) => `${charById(f.char).name} · level ${f.level}`).join('  +  ');
      label(ctx, `CPU  ·  ${names}`, m + half + 24 * s, cy + 24 * s + 0.5, L, UI.ink);
      // A small "VS" box on the line between the two cells.
      const q = Math.round(40 * s);
      panel(ctx, m + half - q / 2, cy + chh / 2 - q / 2, q, q, { fill: 'solid' });
      label(ctx, 'VS', m + half + 0.5, cy + chh / 2 + 0.5, L, UI.ink, 'center');
      hints(ctx, [['ok', 'Fight!'], ['back', 'Give up']], app.dev, W - m, H - 26);
    } else if (this.phase === 'won') {
      this.drawBreakdown(app, s, m + half, cy, half);
      hints(ctx, [['ok', 'Next round']], app.dev, W - m, H - 26);
    } else {
      const clear = this.phase === 'clear';
      if (clear) this.drawBreakdown(app, s, m + half, cy, half);
      // The final score. A cleared gauntlet gets the one bright panel.
      const fh = Math.round(112 * s);
      const fy = cy + chh - fh;
      cell(ctx, m + half, fy, half, fh, clear ? 'lime' : 'soft', clear ? null : UI.rule);
      const ink = clear ? '#000000' : UI.ink;
      const quiet = clear ? 'rgba(0,0,0,0.6)' : UI.dim;
      label(ctx, 'FINAL SCORE', m + half + 24 * s, fy + 26 * s, L, quiet);
      text(ctx, this.score.toLocaleString(), m + half + 24 * s, fy + 70 * s, { size: 36 * s, color: ink });
      const best = app.records.gauntletBest;
      label(ctx, this.score >= best && this.score > 0 ? 'NEW BEST!' : `Best: ${best.toLocaleString()}`, m + w - 24 * s, fy + 26 * s, L, this.score >= best && this.score > 0 ? ink : quiet, 'right');
      hints(ctx, [['ok', 'Main menu']], app.dev, W - m, H - 26);
    }
    foot(ctx, W, H, s);
  }

  /** The points of the last round: one row for each, the name on the left and the points on the right in green. */
  private drawBreakdown(app: App, s: number, x: number, y0: number, w: number): void {
    const { ctx } = app.r;
    const k = outCubic(Math.min(1, this.t / 30));
    const rowH = Math.round(40 * s);
    this.lastBreakdown.forEach(([name, v], i) => {
      const y = y0 + i * rowH;
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, (this.t - i * 6) / 12));
      cell(ctx, x, y, w, rowH);
      label(ctx, num(i + 1), x + 24 * s, y + rowH / 2 + 0.5, lab(s), UI.faint);
      text(ctx, name, x + 60 * s, y + rowH / 2, { size: 16 * s, color: UI.ink, font: BODY });
      text(ctx, `+${Math.round(v * k).toLocaleString()}`, x + w - 24 * s, y + rowH / 2 + 0.5, { size: 16 * s, color: UI.green, align: 'right', font: MONO });
      ctx.restore();
    });
  }
}
