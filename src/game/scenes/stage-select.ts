// Stage select: live previews of each stage, plus Random.
import { audio } from '../../audio/index.ts';
import { Camera } from '../../render/camera.ts';
import { cell, foot, head, num, outline, page } from '../../render/menu.ts';
import { drawStage } from '../../render/stage-draw.ts';
import { BODY, MONO, UI, backdrop, hints, setScreen, text } from '../../render/ui.ts';
import { STAGES, Stage, type StageDef } from '../../sim/stage.ts';
import type { App, Scene } from '../app.ts';
import { BattleScene } from './battle-scene.ts';
import { CharacterSelect, type Lineup } from './select.ts';

interface Preview {
  def: StageDef | null;
  stage: Stage | null;
  canvas: HTMLCanvasElement;
  cam: Camera;
}

export class StageSelect implements Scene {
  private t = 0;
  private sel = 0;
  private previews: Preview[] = [];
  private readonly lineup: Lineup;

  constructor(lineup: Lineup) {
    this.lineup = lineup;
  }

  enter(app: App): void {
    this.t = 0;
    const defs: (StageDef | null)[] = [...STAGES, null];
    this.previews = defs.map((def) => ({ def, stage: def ? new Stage(def) : null, canvas: document.createElement('canvas'), cam: new Camera() }));
    const last = STAGES.findIndex((s) => s.id === app.records.lastStage);
    this.sel = last >= 0 ? last : 0;
  }

  tick(app: App): void {
    this.t++;
    const m = app.menu;
    const n = this.previews.length;
    const cols = 3;
    if (m.left || m.right) {
      this.sel = (this.sel + (m.right ? 1 : -1) + n) % n;
      audio.sfx('cursor');
    }
    if (m.up || m.down) {
      const next = this.sel + (m.down ? cols : -cols);
      if (next >= 0 && next < n) this.sel = next;
      audio.sfx('cursor');
    }
    if (m.ok || m.start) {
      const p = this.previews[this.sel];
      const def = p.def ?? STAGES[Math.floor(Math.random() * STAGES.length)];
      app.records.lastStage = p.def ? def.id : app.records.lastStage;
      app.saveRecords();
      audio.sfx('menuStart');
      app.go(new BattleScene(this.lineup, def));
    } else if (m.back) {
      audio.sfx('menuBack');
      app.go(new CharacterSelect(this.lineup.mode, this.lineup.slots), true);
    }
  }

  private renderPreview(p: Preview, w: number, h: number, dpr: number): void {
    const cw = Math.max(1, Math.round(w * dpr));
    const ch = Math.max(1, Math.round(h * dpr));
    if (p.canvas.width !== cw || p.canvas.height !== ch) {
      p.canvas.width = cw;
      p.canvas.height = ch;
    }
    const ctx = p.canvas.getContext('2d');
    if (!ctx || !p.def || !p.stage) return;
    p.stage.update(this.t);
    const cam = p.cam;
    const span = p.def.solids[0].x2 - p.def.solids[0].x1;
    cam.x = 0;
    cam.y = 22;
    cam.zoom = w / (span * 1.55);
    // A plain diagram of the stage: its floor and platforms in grey on black, with no painted sky.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = 'none';
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(0, 0, cw, ch);
    ctx.filter = 'grayscale(1) brightness(1.6)';
    const z = cam.zoom * dpr;
    ctx.setTransform(z, 0, 0, -z, (w / 2) * dpr - cam.x * z, (h / 2) * dpr + cam.y * z);
    drawStage(ctx, p.stage, this.t);
    ctx.filter = 'none';
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    const cur = this.previews[this.sel];
    backdrop(ctx, W, H, this.t);
    const s = Math.min(W / 1280, H / 720);
    const { m, top, bottom, w } = page(W, H, s);
    const n = this.previews.length;
    head(ctx, W, s, 'BATTLE / FIGHTERS / STAGE', 'Stage', `${num(this.sel + 1)} / ${num(n)}`);

    // A grid of cells that share their edges: the stage's picture, and its number and name under it.
    const cols = 3;
    const rows = Math.ceil(n / cols);
    const infoH = Math.round(64 * s);
    const nameH = Math.round(38 * s);
    const cw = w / cols;
    const chh = Math.min(cw * 0.5, (bottom - 16 * s - infoH - top) / rows - nameH);
    const rowH = chh + nameH;
    for (let i = 0; i < rows * cols; i++) {
      const x = m + (i % cols) * cw;
      const y = top + Math.floor(i / cols) * rowH;
      const p = this.previews[i];
      const on = i === this.sel;
      cell(ctx, x, y, cw, rowH);
      if (!p) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, (this.t - i * 2) / 12));
      if (p.def) {
        if (on || this.t % 3 === i % 3 || p.canvas.width <= 1) this.renderPreview(p, cw, chh, dpr);
        setScreen(ctx, dpr);
        ctx.drawImage(p.canvas, Math.round(x) + 1, Math.round(y) + 1, Math.round(cw) - 1, Math.round(chh) - 1);
        // The stages not chosen sit back in the dark.
        if (!on) {
          ctx.fillStyle = 'rgba(14,14,14,0.55)';
          ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, Math.round(cw) - 1, Math.round(chh) - 1);
        }
      } else {
        text(ctx, '?', x + cw / 2, y + chh / 2, { size: chh * 0.36, font: MONO, color: on ? UI.ink : UI.faint, align: 'center' });
      }
      ctx.restore();
      // The name strip: white with black words for the chosen stage.
      cell(ctx, x, y + chh, cw, nameH, on ? 'white' : 'soft');
      const name = p.def ? p.def.name : 'RANDOM';
      text(ctx, num(i + 1), x + 16 * s, y + chh + nameH / 2 + 0.5, { size: Math.max(12, 13 * s), font: MONO, color: on ? 'rgba(0,0,0,0.5)' : UI.faint });
      text(ctx, name.toUpperCase(), x + 48 * s, y + chh + nameH / 2 + 0.5, { size: Math.max(12, 13 * s), font: MONO, color: on ? '#000000' : UI.ink });
    }
    // A white outline around the chosen cell.
    outline(ctx, m + (this.sel % cols) * cw, top + Math.floor(this.sel / cols) * rowH, cw, rowH);

    // Under the grid, in the same frame: what the chosen stage is.
    const iy = top + rows * rowH;
    cell(ctx, m, iy, w, infoH);
    text(ctx, cur.def ? cur.def.name : 'Random', m + 16 * s, iy + infoH / 2, { size: 20 * s });
    text(ctx, cur.def ? cur.def.subtitle : 'Picks one of the stages for you.', m + cw + 16 * s, iy + infoH / 2, { size: 16 * s, color: UI.dim, font: BODY });

    foot(ctx, W, H, s);
    hints(ctx, [['move', 'Choose'], ['ok', 'Fight!'], ['back', 'Fighters']], app.dev, W - m, H - 26);
  }
}
