// The light when a fighter is knocked out: a beam from the edge of the screen toward the fight, in that fighter's color.
// It is drawn on the screen and not in the world, because the place where a fighter is out lies far outside the picture.
import { rgba } from './colors.ts';

const LIFE = 52;
interface Beam { x: number; y: number; color: string; age: number; seed: number }

export class KoBeams {
  private list: Beam[] = [];

  add(x: number, y: number, color: string): void {
    this.list.push({ x, y, color, age: 0, seed: this.list.length * 1.7 + x * 0.013 });
  }
  clear(): void {
    this.list.length = 0;
  }
  tick(): void {
    for (const b of this.list) b.age++;
    this.list = this.list.filter((b) => b.age < LIFE);
  }

  /** `at` turns a place in the world into one on the screen. `part` is the share of the step that has passed. */
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number, part: number, at: (x: number, y: number) => [number, number]): void {
    for (const b of this.list) {
      const t = Math.min(1, (b.age + part) / LIFE), cx = W / 2, cy = H * 0.46;
      const [sx, sy] = at(b.x, b.y);
      // The point on the edge of the screen between the middle and the place of the knock-out.
      const dx = sx - cx, dy = sy - cy, k = Math.min(1, (W / 2 + 6) / Math.max(1, Math.abs(dx)), (H * 0.54 + 6) / Math.max(1, Math.abs(dy)));
      const ex = cx + dx * k, ey = cy + dy * k;
      const grow = 1 - (1 - Math.min(1, t * 5)) ** 3, fade = t < 0.3 ? 1 : 1 - ((t - 0.3) / 0.7) ** 1.4;
      const long = Math.min(W, H * 1.5) * 0.62 * (0.35 + 0.65 * grow), wide = H * 0.17 * (0.35 + 0.65 * grow) * (1 - 0.72 * t);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(ex, ey);
      ctx.rotate(Math.atan2(cy - ey, cx - ex));
      ctx.globalCompositeOperation = 'lighter';
      // A wash of color, the beam, and its white heart: each narrows to a point.
      const cone = (l: number, w: number, a: string, z: string): void => {
        const g = ctx.createLinearGradient(0, 0, l, 0);
        g.addColorStop(0, a);
        g.addColorStop(0.55, z);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-10, -w);
        ctx.quadraticCurveTo(l * 0.3, -w * 0.62, l, 0);
        ctx.quadraticCurveTo(l * 0.3, w * 0.62, -10, w);
        ctx.closePath();
        ctx.fill();
      };
      cone(long * 1.08, wide * 1.9, rgba(b.color, 0.34 * fade), rgba(b.color, 0.12 * fade));
      cone(long, wide, rgba(b.color, 0.95 * fade), rgba(b.color, 0.5 * fade));
      cone(long * 0.82, wide * 0.42, rgba('#ffffff', 0.98 * fade), rgba('#ffffff', 0.55 * fade));
      // Thin streaks race ahead of it.
      ctx.lineCap = 'round';
      for (let i = 0; i < 11; i++) {
        const r = Math.abs(Math.sin(i * 12.9 + b.seed * 7.1)), q = Math.abs(Math.sin(i * 4.7 + b.seed * 3.3));
        const ang = (i / 10 - 0.5) * 0.95, go = Math.min(1, t * (1.5 + r * 1.6)), from = long * (0.12 + 0.95 * go) * (0.6 + 0.6 * q), l = long * 0.2 * (1 - go);
        if (l < 1) continue;
        ctx.strokeStyle = rgba(i % 3 ? b.color : '#ffffff', 0.85 * fade);
        ctx.lineWidth = (1.2 + 2.2 * r) * (H / 720);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * from, Math.sin(ang) * from * 0.8);
        ctx.lineTo(Math.cos(ang) * (from + l), Math.sin(ang) * (from + l) * 0.8);
        ctx.stroke();
      }
      // Two rings run down the beam.
      for (const late of [0, 0.12]) {
        const u = Math.max(0, Math.min(1, (t - late) * 2.4));
        if (u <= 0 || u >= 1) continue;
        ctx.strokeStyle = rgba('#ffffff', 0.7 * (1 - u));
        ctx.lineWidth = 5 * (1 - u) * (H / 720) + 0.5;
        ctx.beginPath();
        ctx.ellipse(long * 0.7 * u, 0, wide * 0.35 * (0.5 + u), wide * (1 + 1.5 * u), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, H * 0.3 * (0.6 + 0.4 * grow));
      glow.addColorStop(0, rgba('#ffffff', 0.85 * fade));
      glow.addColorStop(0.3, rgba(b.color, 0.5 * fade));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-H * 0.32, -H * 0.32, H * 0.64, H * 0.64);
      ctx.restore();
    }
  }
}
