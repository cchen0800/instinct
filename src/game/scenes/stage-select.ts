// Stage select: live previews of each stage, plus Random.
import { audio } from '../../audio/index.ts';
import { Camera } from '../../render/camera.ts';
import { rgba, shade } from '../../render/colors.ts';
import { drawBackground, drawStage, THEMES } from '../../render/stage-draw.ts';
import { BODY, UI, backdrop, hints, outBack, setScreen, slant, text } from '../../render/ui.ts';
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
  music = 'menu' as const;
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
    drawBackground(ctx, p.def.theme, cam, w, h, dpr, this.t);
    const z = cam.zoom * dpr;
    ctx.setTransform(z, 0, 0, -z, (w / 2) * dpr - cam.x * z, (h / 2) * dpr + cam.y * z);
    drawStage(ctx, p.stage, this.t);
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    const cur = this.previews[this.sel];
    const accent = cur.def ? THEMES[cur.def.theme].accent : '#a66bff';
    backdrop(ctx, W, H, this.t, accent, UI.cool);
    const s = Math.min(W / 1280, H / 720);
    slant(ctx, -20, 22 * s, 420 * s, 58 * s, 16 * s, rgba('#000000', 0.55));
    text(ctx, 'STAGE', 36 * s, 51 * s, { size: 38 * s, italic: true, weight: 900, color: '#ffffff', outline: 0.12, skew: -0.15 });

    const cols = 3;
    const n = this.previews.length;
    const rows = Math.ceil(n / cols);
    const cw = Math.min(360 * s, (W * 0.84) / cols);
    const chh = cw * 0.56;
    const gap = cw * 0.06;
    const totalW = cols * cw + (cols - 1) * gap;
    const totalH = rows * (chh + 34 * s) + (rows - 1) * gap;
    const x0 = (W - totalW) / 2;
    const y0 = Math.max(100 * s, (H - totalH) / 2 + 10 * s);
    this.previews.forEach((p, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = x0 + col * (cw + gap);
      const enter = outBack(Math.min(1, (this.t - i * 2) / 16));
      const on = i === this.sel;
      const y = y0 + row * (chh + 34 * s + gap) + (1 - enter) * 40 - (on ? 6 * s : 0);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, enter));
      if (p.def) {
        if (on || this.t % 3 === i % 3 || p.canvas.width <= 1) this.renderPreview(p, cw, chh, dpr);
        setScreen(ctx, dpr);
        ctx.drawImage(p.canvas, x, y, cw, chh);
      } else {
        const g = ctx.createLinearGradient(x, y, x + cw, y + chh);
        g.addColorStop(0, '#2a2347');
        g.addColorStop(1, '#120f22');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, cw, chh);
        text(ctx, '?', x + cw / 2, y + chh / 2, { size: chh * 0.6, italic: true, weight: 900, color: '#ffffff', align: 'center', alpha: 0.8 });
      }
      ctx.lineWidth = on ? 5 : 2;
      ctx.strokeStyle = on ? '#ffffff' : rgba('#ffffff', 0.18);
      ctx.strokeRect(x, y, cw, chh);
      const name = p.def ? p.def.name.toUpperCase() : 'RANDOM';
      slant(ctx, x - 6, y + chh - 4, cw * 0.78, 34 * s, 10 * s, on ? shade(accent, 0.95) : rgba('#000000', 0.75));
      text(ctx, name, x + 12 * s, y + chh + 13 * s, { size: 20 * s, italic: true, weight: 900, color: '#ffffff', skew: -0.12 });
      ctx.restore();
    });

    const info = cur.def ? cur.def.subtitle : 'Let fate decide.';
    text(ctx, info, W / 2, H - 64 * s, { size: 17 * s, weight: 700, color: UI.ink, align: 'center', font: BODY });
    hints(ctx, [['move', 'Choose'], ['ok', 'Fight!'], ['back', 'Fighters']], app.dev, W - 24, H - 24);
  }
}
