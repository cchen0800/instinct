// Results: who won, a victory pose, and everyone's numbers.
import { audio } from '../../audio/index.ts';
import { rgba, shade } from '../../render/colors.ts';
import { BODY, Puppet, UI, backdrop, hints, outBack, outCubic, portColor, setScreen, slant, text } from '../../render/ui.ts';
import type { Match } from '../../sim/match.ts';
import type { StageDef } from '../../sim/stage.ts';
import type { App, Scene } from '../app.ts';
import { BattleScene } from './battle-scene.ts';
import { MainMenu } from './main-menu.ts';
import { CharacterSelect, type Lineup } from './select.ts';

const PLACE = ['1ST', '2ND', '3RD', '4TH'];

export class ResultsScene implements Scene {
  music = 'results' as const;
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
    const port = wf ? portColor(wf.id) : UI.gold;
    backdrop(ctx, W, H, this.t, port, wf ? wf.palette.main : UI.cool);
    const s = Math.min(W / 1280, H / 720);

    // Big light rays behind the winner.
    ctx.save();
    ctx.translate(W * 0.26, H * 0.62);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6 + this.t * 0.0004);
      ctx.fillStyle = rgba(port, 0.06);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, -60);
      ctx.lineTo(W, 60);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (this.winner && wf) {
      const k = outBack(Math.min(1, this.t / 30));
      const px = (H * 0.46) / wf.attrs.height;
      this.winner.draw(ctx, W * 0.26, H * 0.88, px * k, dpr, { time: this.t });
      setScreen(ctx, dpr);
    }
    const title = wf ? `${wf.char.name} WINS!` : 'NO CONTEST';
    const tk = outCubic(Math.min(1, this.t / 20));
    text(ctx, title, W * 0.26, H * 0.14, { size: Math.min(86 * s, W * 0.07), italic: true, weight: 900, color: UI.gold, align: 'center', outline: 0.12, skew: -0.15, shine: true, alpha: tk });
    if (wf) text(ctx, wf.cpuLevel > 0 ? `CPU LEVEL ${wf.cpuLevel}` : `PLAYER ${wf.id + 1}`, W * 0.26, H * 0.14 + 52 * s, { size: 18 * s, weight: 800, color: '#ffffff', align: 'center', font: BODY, alpha: tk });

    // Placings with numbers.
    const x0 = W * 0.52;
    const cw = W * 0.44;
    const rowH = Math.min(118 * s, (H * 0.74) / Math.max(2, this.order.length));
    this.order.forEach((id, rank) => {
      const f = m.fighters[id];
      const enter = outCubic(Math.min(1, (this.t - 10 - rank * 6) / 16));
      const y = H * 0.12 + rank * (rowH + 10 * s);
      const x = x0 + (1 - enter) * 200;
      ctx.save();
      ctx.globalAlpha = enter;
      const col = portColor(f.id);
      const g = ctx.createLinearGradient(x, 0, x + cw, 0);
      g.addColorStop(0, shade(col, rank === 0 ? 0.9 : 0.5));
      g.addColorStop(1, rgba('#000000', 0.5));
      slant(ctx, x, y, cw, rowH, 14 * s, g, rank === 0 ? '#ffffff' : rgba('#000000', 0.6), rank === 0 ? 3 : 2);
      text(ctx, PLACE[rank] ?? `${rank + 1}TH`, x + 26 * s, y + rowH * 0.36, { size: rowH * 0.34, italic: true, weight: 900, color: rank === 0 ? UI.gold : '#ffffff', outline: 0.1, skew: -0.15 });
      text(ctx, `${f.char.name}  ·  ${f.cpuLevel > 0 ? 'CPU ' + f.cpuLevel : 'P' + (f.id + 1)}`, x + 26 * s, y + rowH * 0.74, { size: 15 * s, weight: 800, color: '#ffffff', font: BODY });
      const st = f.stats;
      const cells: [string, string][] = [
        ['KOs', `${st.kos}`],
        ['FALLS', `${st.falls}`],
        ['SELF-KO', `${st.sds}`],
        ['DAMAGE GIVEN', `${Math.round(st.dmgDealt)}%`],
        ['DAMAGE TAKEN', `${Math.round(st.dmgTaken)}%`],
        ['BEST COMBO', `${st.bestCombo}`],
      ];
      const cx0 = x + cw * 0.3;
      const cwid = (cw * 0.68) / 3;
      cells.forEach(([label, val], k) => {
        const cx = cx0 + (k % 3) * cwid;
        const cy = y + (k < 3 ? rowH * 0.3 : rowH * 0.7);
        text(ctx, val, cx, cy - 6 * s, { size: 22 * s, italic: true, weight: 900, color: '#ffffff', skew: -0.1 });
        text(ctx, label, cx, cy + 13 * s, { size: 10 * s, weight: 700, color: UI.dim, font: BODY });
      });
      ctx.restore();
    });

    hints(ctx, [['ok', 'Continue'], ['y', 'Rematch'], ['back', 'Main menu']], app.dev, W - 24, H - 24);
  }
}
