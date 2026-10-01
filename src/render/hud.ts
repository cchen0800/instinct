// Damage meters, stock icons, portraits, countdown and GAME! text. Drawn in screen space.
import { Fighter } from '../sim/fighter.ts';
import type { Match } from '../sim/match.ts';
import { OUTLINE, fighterColor, percentColor, rgba, shade } from './colors.ts';
import { drawFighterAny, drawPortrait3D } from '../render3d/snapshot.ts';

export const FONT = `'Avenir Next', 'Futura', 'Helvetica Neue', Arial, sans-serif`;

type Ctx = CanvasRenderingContext2D;

export class Hud {
  /** Training: stocks never run out, so show an infinity sign. */
  infinite = false;
  private shown: number[] = [];
  private shake: number[] = [];
  private flash: number[] = [];
  private portraits: Fighter[] = [];
  private matchRef: Match | null = null;

  private setup(m: Match): void {
    this.matchRef = m;
    this.shown = m.fighters.map((f) => f.percent);
    this.shake = m.fighters.map(() => 0);
    this.flash = m.fighters.map(() => 0);
    this.portraits = m.fighters.map((f) => {
      const p = new Fighter(f.id, f.char, { palette: f.char.palettes.indexOf(f.palette), team: 0, stocks: 1, cpuLevel: 0, name: '' });
      p.spawn(0, 0, 1);
      p.go('idle');
      return p;
    });
  }

  update(m: Match): void {
    if (this.matchRef !== m) this.setup(m);
    m.fighters.forEach((f, i) => {
      const d = f.percent - this.shown[i];
      if (d > 0.05) {
        this.shake[i] = Math.min(18, 4 + d * 0.9);
        this.flash[i] = 8;
      }
      this.shown[i] = f.percent;
      if (this.shake[i] > 0) this.shake[i] *= 0.82;
      if (this.shake[i] < 0.3) this.shake[i] = 0;
      if (this.flash[i] > 0) this.flash[i]--;
    });
  }

  draw(ctx: Ctx, m: Match, W: number, H: number, dpr: number, t: number): void {
    if (this.matchRef !== m) this.setup(m);
    const n = m.fighters.length;
    const scale = Math.min(1.25, Math.max(0.7, Math.min(W / 1280, H / 720)));
    const pw = Math.min(250 * scale, (W * 0.92) / n);
    const startX = (W - pw * n) / 2;
    const baseY = H - 22 * scale;
    m.fighters.forEach((f, i) => {
      const x = startX + pw * i + pw * 0.08;
      this.drawPanel(ctx, m, f, i, x, baseY, scale, dpr, t);
    });
  }

  private drawPanel(ctx: Ctx, m: Match, f: Fighter, i: number, x: number, baseY: number, s: number, dpr: number, t: number): void {
    const port = fighterColor(m, f);
    const R = 30 * s;
    const cx = x + R;
    const cy = baseY - R - 6 * s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Plate behind portrait and percent.
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#05040a';
    ctx.beginPath();
    ctx.ellipse(cx + R * 2.1, cy + R * 0.25, R * 2.9, R * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Portrait.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    const bg = ctx.createRadialGradient(cx, cy - R * 0.3, R * 0.1, cx, cy, R);
    bg.addColorStop(0, shade(port, 1.35));
    bg.addColorStop(1, shade(port, 0.55));
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.clip();
    const p = this.portraits[i];
    if (p && f.state !== 'dead') {
      p.idleT = t;
      p.updateAnim();
      if (!drawPortrait3D(ctx, p, cx, cy, R, dpr, t)) {
        const k = R / 7.2;
        ctx.setTransform(k * dpr, 0, 0, -k * dpr, (cx - 0.5 * k) * dpr, (cy + f.attrs.height * 0.78 * k) * dpr);
        drawFighterAny(ctx, p, { time: t });
      }
    }
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.lineWidth = 3 * s;
    ctx.strokeStyle = port;
    ctx.stroke();

    // Stocks.
    const sx = cx + R + 8 * s;
    const sy = cy - R * 0.95;
    if (this.infinite) {
      ctx.font = `800 ${16 * s}px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.fillText('∞', sx, sy);
    } else if (f.stocks <= 6) {
      for (let k = 0; k < f.stocks; k++) {
        ctx.beginPath();
        ctx.arc(sx + k * 13 * s + 5 * s, sy, 5 * s, 0, Math.PI * 2);
        ctx.fillStyle = f.palette.main;
        ctx.fill();
        ctx.lineWidth = 1.5 * s;
        ctx.strokeStyle = OUTLINE;
        ctx.stroke();
      }
    } else {
      ctx.font = `800 ${14 * s}px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.fillText(`● × ${f.stocks}`, sx, sy);
    }

    // Percent.
    const pct = f.state === 'dead' ? null : f.percent;
    const shake = this.shake[i];
    const ox = shake ? (Math.random() * 2 - 1) * shake * s * 0.5 : 0;
    const oy = shake ? (Math.random() * 2 - 1) * shake * s * 0.5 : 0;
    const px = cx + R + 8 * s + ox;
    const py = cy + R * 0.42 + oy;
    ctx.textBaseline = 'alphabetic';
    if (pct !== null) {
      const whole = Math.floor(pct);
      const dec = Math.floor((pct - whole) * 10);
      const col = this.flash[i] > 4 ? '#ffffff' : percentColor(pct);
      ctx.font = `italic 900 ${46 * s}px ${FONT}`;
      const str = `${whole}`;
      ctx.lineWidth = 7 * s;
      ctx.strokeStyle = OUTLINE;
      ctx.lineJoin = 'round';
      ctx.strokeText(str, px, py);
      ctx.fillStyle = col;
      ctx.fillText(str, px, py);
      const wNum = ctx.measureText(str).width;
      ctx.font = `italic 900 ${22 * s}px ${FONT}`;
      const small = `.${dec}%`;
      ctx.lineWidth = 5 * s;
      ctx.strokeText(small, px + wNum + 2 * s, py);
      ctx.fillStyle = col;
      ctx.fillText(small, px + wNum + 2 * s, py);
    }

    // Name and tag.
    ctx.font = `800 ${12.5 * s}px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 3 * s;
    ctx.strokeStyle = OUTLINE;
    const tag = f.cpuLevel > 0 ? `CPU ${f.cpuLevel}` : `P${f.id + 1}`;
    const label = `${tag}  ${f.char.name}`;
    ctx.strokeText(label, px - ox, py + 16 * s);
    ctx.fillStyle = f.cpuLevel > 0 ? '#c9c9d6' : port;
    ctx.fillText(label, px - ox, py + 16 * s);
  }
}

/** Big centered text with a thick outline. */
export function bigText(ctx: Ctx, text: string, x: number, y: number, size: number, fill: string, dpr: number, alpha = 1, skew = -0.12): void {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(x, y);
  ctx.transform(1, 0, skew, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.font = `italic 900 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.16;
  ctx.strokeStyle = OUTLINE;
  ctx.strokeText(text, 0, 0);
  const g = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.55, fill);
  g.addColorStop(1, shade(fill, 0.6));
  ctx.fillStyle = g;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

export function vignette(ctx: Ctx, W: number, H: number, dpr: number, color: string, a: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
  g.addColorStop(0, rgba(color, 0));
  g.addColorStop(1, rgba(color, a));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}
