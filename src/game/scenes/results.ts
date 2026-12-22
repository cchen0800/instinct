// Results: who won, a victory pose, and everyone's numbers.
import { audio } from '../../audio/index.ts';
import { cell, foot, head, lab, page } from '../../render/menu.ts';
import { DISPLAY, Puppet, UI, backdrop, dot, hints, label, outCubic, portColor, setScreen, text } from '../../render/ui.ts';
import type { Match } from '../../sim/match.ts';
import type { StageDef } from '../../sim/stage.ts';
import type { App, Scene } from '../app.ts';
import { BattleScene } from './battle-scene.ts';
import { MainMenu } from './main-menu.ts';
import { CharacterSelect, type Lineup } from './select.ts';

const PLACE = ['1ST', '2ND', '3RD', '4TH'];

export class ResultsScene implements Scene {
  private t = 0;
  private winner: Puppet | null = null;
  private readonly lineup: Lineup;
  private readonly stage: StageDef;
  private readonly m: Match;
  private order: number[] = [];

  constructor(lineup: Lineup, stage: StageDef, m: Match) {
    this.lineup = lineup;
    this.stage = stage;
    this.m = m;
  }

  enter(app: App): void {
    this.t = 0;
    const m = this.m;
    this.order = m.standings();
    const w = m.winner >= 0 ? m.fighters[m.winner] : null;
    if (w) {
      this.winner = new Puppet(w.char, w.char.palettes.indexOf(w.palette), 1);
      this.winner.play('victory');
    }
    // Records: player 1 is always the first fighter.
    const r = app.records;
    const p1 = m.fighters[0];
    if (p1 && p1.cpuLevel === 0 && this.lineup.mode === 'battle') {
      r.matches++;
      r.kos += p1.stats.kos;
      if (m.winner === 0) {
        r.wins++;
        const cpus = m.fighters.filter((f) => f.cpuLevel > 0);
        if (cpus.length) r.bestLevelBeaten = Math.max(r.bestLevelBeaten, Math.min(...cpus.map((f) => f.cpuLevel)));
      } else r.losses++;
      app.saveRecords();
    }
  }

  tick(app: App): void {
    this.t++;
    this.winner?.tick();
    if (this.t === 40 && this.m.winner >= 0) audio.announce(`${this.m.fighters[this.m.winner].char.name} wins!`);
    if (this.t < 30) return;
    const mm = app.menu;
    if (mm.ok || mm.start) {
      audio.sfx('menuSelect');
      app.go(new CharacterSelect(this.lineup.mode, this.lineup.slots));
    } else if (mm.y) {
      audio.sfx('menuStart');
      app.go(new BattleScene(this.lineup, this.stage));
    } else if (mm.back) {
      audio.sfx('menuBack');
      app.go(new MainMenu());
    }
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    const m = this.m;
    const wf = m.winner >= 0 ? m.fighters[m.winner] : null;
    backdrop(ctx, W, H, this.t);
    const s = Math.min(W / 1280, H / 720);
    const { m: mx, top, bottom, w } = page(W, H, s);
    const L = lab(s);
    const mode = this.lineup.mode === 'battle' ? 'BATTLE' : this.lineup.mode === 'gauntlet' ? 'GAUNTLET' : 'TRAINING';
    head(ctx, W, s, `${mode} / RESULTS`, 'Results', this.stage.name);

    // The winner's panel: the one bright surface on this screen.
    const lw = Math.round(w * 0.36);
    const wh = Math.round(176 * s);
    const tk = outCubic(Math.min(1, this.t / 20));
    cell(ctx, mx, top, lw, wh, 'lime', null);
    // A very large, faint "1" behind the words, drawn as an outline.
    ctx.save();
    ctx.beginPath();
    ctx.rect(mx, top, lw, wh);
    ctx.clip();
    ctx.font = `400 ${wh * 1.25}px ${DISPLAY}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.strokeText(wf ? '1' : '0', mx + lw - 20 * s, top + wh * 0.6);
    ctx.restore();
    const title = wf ? `${wf.char.name} WINS!` : 'NO CONTEST';
    label(ctx, wf ? 'WINNER' : 'NO WINNER', mx + 20 * s, top + 28 * s, L, 'rgba(0,0,0,0.6)');
    text(ctx, title, mx + 20 * s, top + wh - 62 * s, { size: 36 * s, color: '#000000', alpha: tk, maxWidth: lw - 40 * s });
    if (wf) label(ctx, wf.cpuLevel > 0 ? `CPU LEVEL ${wf.cpuLevel}` : `PLAYER ${wf.id + 1}`, mx + 20 * s, top + wh - 26 * s, L, 'rgba(0,0,0,0.7)');

    // Under it, a dark cell for the winner's pose.
    const ph = bottom - Math.round(16 * s) - top - wh;
    cell(ctx, mx, top + wh, lw, ph);
    if (this.winner && wf) {
      const px = Math.min((ph * 0.66) / wf.attrs.height, 20 * s);
      this.winner.draw(ctx, mx + lw / 2, top + wh + ph * 0.86, px, dpr, { time: this.t });
      setScreen(ctx, dpr);
      label(ctx, `01  ${wf.char.name}`, mx + 20 * s, top + wh + 24 * s, L, UI.faint);
      label(ctx, wf.palette.name, mx + lw - 20 * s, top + wh + 24 * s, L, UI.faint, 'right');
    }

    // Everyone's numbers: one row for each fighter, cells that share their edges.
    const x0 = mx + lw;
    const cw = w - lw;
    const rowH = Math.round(Math.min(140 * s, (bottom - 16 * s - top) / Math.max(2, this.order.length)));
    const idW = Math.round(cw * 0.3);
    this.order.forEach((id, rank) => {
      const f = m.fighters[id];
      const y = top + rank * rowH;
      ctx.save();
      ctx.globalAlpha = outCubic(Math.min(1, (this.t - 10 - rank * 6) / 16));
      cell(ctx, x0, y, idW, rowH);
      label(ctx, PLACE[rank] ?? `${rank + 1}TH`, x0 + 20 * s, y + 26 * s, L, rank === 0 ? UI.ink : UI.dim);
      text(ctx, f.char.name, x0 + 20 * s, y + rowH / 2 + 6 * s, { size: 22 * s, maxWidth: idW - 40 * s });
      // The player's colour stays as a small dot beside their tag.
      dot(ctx, x0 + 20 * s + 4 * s, y + rowH - 24 * s, portColor(f.id), 4 * s);
      label(ctx, f.cpuLevel > 0 ? 'CPU ' + f.cpuLevel : 'P' + (f.id + 1), x0 + 36 * s, y + rowH - 24 * s, L, UI.dim);
      const st = f.stats;
      const cells: [string, string][] = [
        ['KOs', `${st.kos}`],
        ['FALLS', `${st.falls}`],
        ['SELF-KO', `${st.sds}`],
        ['DAMAGE GIVEN', `${Math.round(st.dmgDealt)}%`],
        ['DAMAGE TAKEN', `${Math.round(st.dmgTaken)}%`],
        ['BEST COMBO', `${st.bestCombo}`],
      ];
      const cwid = (cw - idW) / 3;
      const chh = rowH / 2;
      cells.forEach(([name, val], k) => {
        const cx = x0 + idW + (k % 3) * cwid;
        const cy = y + (k < 3 ? 0 : chh);
        cell(ctx, cx, cy, cwid, chh);
        text(ctx, val, cx + 16 * s, cy + chh * 0.4, { size: 22 * s });
        label(ctx, name, cx + 16 * s, cy + chh - 15 * s, L, UI.dim);
      });
      ctx.restore();
    });

    foot(ctx, W, H, s);
    hints(ctx, [['ok', 'Continue'], ['y', 'Rematch'], ['back', 'Main menu']], app.dev, W - mx, H - 26);
  }
}
