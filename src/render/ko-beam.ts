// The burst when a fighter is knocked out: light breaks in from the edge of the screen toward the fight, in that
// fighter's color. It is drawn on the screen and not in the world, because the place where a fighter is out lies far
// outside the picture. It is made of many soft tongues of light, each with its own length and timing.
import { rgba } from './colors.ts';

const LIFE = 62;
interface Beam { x: number; y: number; color: string; age: number; seed: number }

/** One tongue: wide and white at its foot, frayed along the sides, narrowing to a point. Drawn once for each color. */
const tongues = new Map<string, HTMLCanvasElement>();
function tongue(color: string): HTMLCanvasElement {
  let c = tongues.get(color);
  if (c) return c;
  const W = 256, H = 96;
  c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d') as CanvasRenderingContext2D, img = g.createImageData(W, H), v = parseInt(color.slice(1), 16);
  const rgb = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, s = (y / (H - 1)) * 2 - 1;
    const wide = 0.86 * Math.min(1, u * 14 + 0.35) * (1 - u) ** 0.75 + 0.015;
    // Threads of light along the way, finer toward the point.
    const thread = 0.78 + 0.22 * Math.sin(s * 19 + Math.sin(u * 7) * 2.4) * Math.sin(u * 23 + s * 6);
    const d = Math.abs(s) / wide, a = Math.max(0, 1 - d * d) ** 1.5 * (1 - u) ** 0.5 * (0.55 + 0.45 * thread);
    const heart = Math.max(0, 1 - d * 1.7) ** 1.3 * (1 - u * 0.75);
    const i = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) img.data[i + k] = rgb[k] + (255 - rgb[k]) * Math.min(1, heart * 1.25);
    img.data[i + 3] = 255 * Math.min(1, a);
  }
  g.putImageData(img, 0, 0);
  tongues.set(color, c);
  return c;
}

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
      const n = b.age + part - 1, cx = W / 2, cy = H * 0.46;
      const [sx, sy] = at(b.x, b.y);
      // The point on the edge of the screen between the middle and the place of the knock-out.
      const dx = sx - cx, dy = sy - cy, k = Math.min(1, (W / 2 + 6) / Math.max(1, Math.abs(dx)), (H * 0.54 + 6) / Math.max(1, Math.abs(dy)));
      const ex = cx + dx * k, ey = cy + dy * k, way = Math.atan2(cy - ey, cx - ex), u = H / 720;
      const rnd = (i: number, j: number): number => { const v = Math.sin(i * 12.9898 + j * 78.233 + b.seed * 37.7) * 43758.5453; return v - Math.floor(v); };
      const img = tongue(b.color), long = Math.min(W, H * 1.6) * 0.66;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      // The whole picture takes the light for a moment, strongest near the edge it came from.
      const wash = Math.max(0, 1 - n / 20) ** 1.5;
      if (wash > 0) {
        const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, Math.hypot(W, H) * 0.85);
        g.addColorStop(0, rgba('#ffffff', 0.7 * wash));
        g.addColorStop(0.25, rgba(b.color, 0.42 * wash));
        g.addColorStop(1, rgba(b.color, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.translate(ex, ey);
      ctx.rotate(way);
      // The tongues shoot out one after the other, flicker, and let go of the edge as they die.
      const lick = (ang: number, len: number, wide: number, late: number, stay: number, a: number, i: number): void => {
        const q = n - late;
        if (q <= 0 || q >= stay) return;
        const v = q / stay, out = Math.min(1, q / 7), grow = 1 + 1.9 * (out - 1) ** 3 + 0.9 * (out - 1) ** 2;
        const go = v < 0.4 ? 0 : ((v - 0.4) / 0.6) ** 1.6;
        const l = len * grow * (1 + 0.07 * Math.sin(n * (0.7 + rnd(i, 5)) + i)) * (1 - 0.3 * go), w = wide * (0.55 + 0.45 * grow) * (1 - 0.8 * go);
        ctx.save();
        ctx.rotate(ang + 0.025 * Math.sin(n * 0.3 + i * 2));
        ctx.globalAlpha = a * (1 - go) * Math.min(1, q / 2);
        ctx.drawImage(img, -14 * u + len * 0.42 * go, -w / 2, l, w);
        ctx.restore();
      };
      for (let i = 0; i < 26; i++) {
        const side = rnd(i, 1) * 2 - 1, ang = side * (0.35 + 0.65 * Math.abs(side)) * 1.12;
        // Longest down the middle, short and wide at the sides.
        const mid = Math.cos(Math.min(1.5, Math.abs(ang) * 1.35));
        lick(ang, long * (0.24 + 0.7 * mid) * (0.55 + 0.55 * rnd(i, 2)), H * (0.07 + 0.1 * rnd(i, 3)) * (0.7 + 0.5 * mid), rnd(i, 4) * 9, 26 + rnd(i, 6) * 26, 0.62, i);
      }
      lick(0, long * 1.12, H * 0.34, 0, 40, 0.75, 40);
      lick(0.05, long * 0.92, H * 0.18, 1, 38, 0.9, 41);
      lick(-0.06, long * 0.8, H * 0.14, 2, 44, 0.9, 42);
      // Rings run down it.
      for (const [late, size] of [[0, 1], [5, 0.75], [11, 0.55]]) {
        const v = (n - late) / 24;
        if (v <= 0 || v >= 1) continue;
        const e = 1 - (1 - v) ** 2.4;
        ctx.strokeStyle = rgba('#ffffff', 0.75 * (1 - v) ** 1.3);
        ctx.lineWidth = (7 * (1 - v) + 0.6) * u;
        ctx.beginPath();
        ctx.ellipse(long * 0.62 * e * size, 0, H * 0.07 * (0.5 + e), H * (0.1 + 0.26 * e) * size, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      // Embers fly in, slow down, and fall.
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      const place = (i: number, q: number): [number, number] => {
        const a = way + (rnd(i, 11) - 0.5) * 1.9, v = long * (0.35 + 0.95 * rnd(i, 12)) * (1 - 0.93 ** q);
        return [ex + Math.cos(a) * v, ey + Math.sin(a) * v + 0.085 * u * q * q * (0.4 + rnd(i, 13))];
      };
      for (let i = 0; i < 46; i++) {
        const q = n - rnd(i, 14) * 6, stay = 24 + rnd(i, 15) * 34;
        if (q <= 0 || q >= stay) continue;
        const [x, y] = place(i, q), [px, py] = place(i, Math.max(0, q - 2.2)), a = (1 - q / stay) ** 0.8;
        ctx.strokeStyle = rgba(i % 3 ? b.color : '#ffffff', 0.95 * a);
        ctx.lineWidth = (1.4 + 2.8 * rnd(i, 16)) * u * (0.5 + 0.5 * a);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
