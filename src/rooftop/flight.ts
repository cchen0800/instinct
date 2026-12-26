// Light and air around a body that moves fast, on the lifelike maps: the streak behind a fighter who was hit hard,
// the streak and the shock ring of an entrance, and the light that brings a fighter back. It only draws.
import { clamp } from '../sim/math.ts';
import type { Match } from '../sim/match.ts';
import type { SimEvent } from '../sim/types.ts';
import { rgba } from '../render/colors.ts';

type Ctx = CanvasRenderingContext2D;
interface Dot { x: number; y: number; age: number }
/** coming: an entrance. Its streak stops short of the body, so it never lies across the face. */
interface Streak { dots: Dot[]; color: string; wide: number; coming: boolean; life: number }
/** air: a hoop the body flew through. floor: a wave along the ground. */
interface Ring { kind: 'air' | 'floor'; x: number; y: number; ang: number; age: number; max: number; size: number; color: string }

/** Knockback speed where a streak starts, and where it ends. A light hit leaves none. */
const START = 2.3, STOP = 1.1;

export class Flight {
  private streaks: (Streak | null)[] = [];
  private old: Streak[] = [];
  private rings: Ring[] = [];
  private back: (Dot & { color: string })[] = [];
  private was: { x: number; y: number; state: string }[] = [];

  clear(): void {
    this.streaks.length = this.old.length = this.rings.length = this.back.length = this.was.length = 0;
  }

  consume(m: Match, events: readonly SimEvent[], colorOf: (i: number) => string): void {
    for (const e of events) {
      if (e.t !== 'enter') continue;
      const c = colorOf(e.v), heavy = m.fighters[e.v].attrs.weight > 115;
      if (e.fx === 'slam') {
        this.rings.push({ kind: 'floor', x: e.x, y: e.y, ang: 0, age: 0, max: 24, size: heavy ? 40 : 30, color: '#ffffff' });
        this.rings.push({ kind: 'floor', x: e.x, y: e.y, ang: 0, age: -4, max: 30, size: heavy ? 32 : 23, color: c });
      } else if (/^(hands|blue|lamp)$/.test(e.fx)) this.rings.push({ kind: 'floor', x: e.x, y: Math.max(e.y, m.groundYBelow(e.x, e.y + 1) ?? e.y), ang: 0, age: 0, max: 26, size: 24, color: c });
    }
  }

  tick(m: Match, colorOf: (i: number) => string): void {
    m.fighters.forEach((f, i) => {
      const w = this.was[i], y = f.centerY(), step = w ? Math.hypot(f.x - w.x, y - w.y) : 0;
      let s = this.streaks[i] ?? null;
      const sp = Math.hypot(f.kbx, f.kby);
      const thrown = f.state === 'hitstun' && sp > (s ? STOP : START);
      const coming = f.entering && step > 1.4 && step < 12;
      if (thrown || coming) {
        if (!s) {
          const by = thrown && f.lastHitBy >= 0 ? f.lastHitBy : i;
          s = this.streaks[i] = { dots: w ? [{ x: w.x, y: w.y, age: 0 }] : [], color: colorOf(by), wide: thrown ? clamp(2.2 + sp * 0.62, 3, 6) : 2.6, coming: !thrown, life: thrown ? 26 : 13 };
        }
        if (f.hitlag === 0) s.dots.push({ x: f.x, y, age: 0 });
        if (thrown && f.hitlag === 0 && sp > 3 && s.dots.length % 5 === 3) this.rings.push({ kind: 'air', x: f.x, y, ang: Math.atan2(f.kby, f.kbx), age: 0, max: 20, size: 3.5 + sp * 1.5, color: s.color });
      } else if (s) {
        this.old.push(s);
        this.streaks[i] = null;
      }
      if (w?.state === 'respawn' && f.state !== 'respawn') this.back.push({ x: w.x, y: f.state === 'dead' ? -900 : w.y - f.attrs.height * 0.5, age: 0, color: colorOf(i) });
      this.was[i] = { x: f.x, y, state: f.state };
    });
    const age = (s: Streak | null): void => {
      if (!s) return;
      for (const d of s.dots) d.age++;
      while (s.dots.length && s.dots[0].age > s.life) s.dots.shift();
    };
    this.streaks.forEach(age);
    this.old.forEach(age);
    this.old = this.old.filter((s) => s.dots.length > 1);
    for (const r of this.rings) r.age++;
    this.rings = this.rings.filter((r) => r.age < r.max);
    for (const b of this.back) b.age++;
    this.back = this.back.filter((b) => b.age < 22);
  }

  /** part: the share of the step that has passed. */
  draw(ctx: Ctx, m: Match, part: number, colorOf: (i: number) => string, t: number): void {
    ctx.save();
    for (const s of this.old) this.streak(ctx, s, null, part);
    this.streaks.forEach((s, i) => { if (s) this.streak(ctx, s, m.fighters[i], part); });
    for (const r of this.rings) this.ring(ctx, r, part);
    for (const f of m.fighters) if (f.state === 'respawn') this.lift(ctx, f.x, f.y, f.sf + part - 1, colorOf(f.id), t + part);
    for (const b of this.back) {
      const u = (b.age + part - 1) / 22, r = 6.5 + 13 * (1 - (1 - u) ** 2);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 0.7 * (1 - u);
      ctx.strokeStyle = rgba('#ffffff', 0.9 * (1 - u));
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, r, r * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = rgba(b.color, 0.35 * (1 - u) ** 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** A comet's tail: a wide veil, the color, and a white heart. Each narrows to nothing at the far end. */
  private streak(ctx: Ctx, s: Streak, f: { x: number; y: number; centerY(): number } | null, part: number): void {
    // The newest dot is this step's end. The body is drawn a little before it, so the tail must end at the body.
    const d: Dot[] = f ? [...s.dots.slice(0, -1), { x: f.x, y: f.centerY(), age: 1 }] : s.dots;
    if (d.length < 2) return;
    const a = d[0], z = d[d.length - 1];
    if (Math.hypot(z.x - a.x, z.y - a.y) < 1) return;
    const left: [number, number][] = [], right: [number, number][] = [];
    const lay = (w: number): void => {
      left.length = right.length = 0;
      for (let i = 0; i < d.length; i++) {
        const p = d[Math.max(0, i - 1)], q = d[Math.min(d.length - 1, i + 1)];
        const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
        const old = clamp((d[i].age + part - 1) / s.life, 0, 1), k = w * (1 - old) ** 0.8 * Math.min(1, i / 2);
        left.push([d[i].x - (dy / l) * k, d[i].y + (dx / l) * k]);
        right.push([d[i].x + (dy / l) * k, d[i].y - (dx / l) * k]);
      }
      ctx.beginPath();
      ctx.moveTo(...left[0]);
      for (const p of left) ctx.lineTo(...p);
      // A round nose around the body.
      ctx.arc(z.x, z.y, w * (1 - clamp(z.age / s.life, 0, 1)) ** 0.8, Math.atan2(left[left.length - 1][1] - z.y, left[left.length - 1][0] - z.x), Math.atan2(right[right.length - 1][1] - z.y, right[right.length - 1][0] - z.x), true);
      for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(...right[i]);
      ctx.closePath();
    };
    const paint = (w: number, c: string, k: number, mode: GlobalCompositeOperation): void => {
      const g = ctx.createLinearGradient(a.x, a.y, z.x, z.y);
      g.addColorStop(0, rgba(c, 0));
      g.addColorStop(0.55, rgba(c, k * 0.6));
      g.addColorStop(s.coming ? 0.68 : 0.9, rgba(c, k));
      g.addColorStop(1, rgba(c, s.coming ? 0 : k * 0.35));
      ctx.globalCompositeOperation = mode;
      ctx.fillStyle = g;
      lay(w);
      ctx.fill();
    };
    // Soft air outside, the color inside, and a thin white heart. Two loose threads wind round it.
    paint(s.wide * 1.5, '#ffffff', 0.13, 'source-over');
    paint(s.wide * 1.1, '#ffffff', 0.14, 'source-over');
    paint(s.wide * 0.8, s.color, 0.32, 'source-over');
    paint(s.wide * 0.45, s.color, 0.36, 'lighter');
    paint(s.wide * 0.13, '#ffffff', 0.55, 'lighter');
    ctx.lineCap = 'round';
    for (const turn of [0, Math.PI]) for (let i = 2; i < d.length; i++) {
      const at = (j: number): [number, number] => {
        const p = d[Math.max(0, j - 1)], q = d[Math.min(d.length - 1, j + 1)], l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const w = s.wide * 0.95 * Math.sin((d.length - j) * 0.8 + turn);
        return [d[j].x - ((q.y - p.y) / l) * w, d[j].y + ((q.x - p.x) / l) * w];
      };
      const k = (1 - clamp((d[i].age + part - 1) / s.life, 0, 1)) * (s.coming ? clamp((d.length - 4 - i) / 4, 0, 1) * 0.7 : 1);
      ctx.strokeStyle = rgba(turn ? s.color : '#ffffff', 0.5 * k);
      ctx.lineWidth = 0.45 * k + 0.05;
      ctx.beginPath();
      ctx.moveTo(...at(i - 1));
      ctx.lineTo(...at(i));
      ctx.stroke();
    }
  }

  private ring(ctx: Ctx, r: Ring, part: number): void {
    const u = (r.age + part - 1) / r.max;
    if (u <= 0) return;
    const go = 1 - (1 - u) ** 3, fade = (1 - u) ** 1.4;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.globalCompositeOperation = 'lighter';
    if (r.kind === 'air') {
      ctx.rotate(r.ang);
      const h = r.size * (0.45 + 0.75 * go);
      for (const [w, c, k] of [[1.1, r.color, 0.4], [0.34, '#ffffff', 0.8]] as const) {
        ctx.lineWidth = w * (1 - 0.6 * u);
        ctx.strokeStyle = rgba(c, k * fade);
        ctx.beginPath();
        ctx.ellipse(0, 0, h * 0.3, h, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      const w = r.size * go;
      const g = ctx.createRadialGradient(0, 0, w * 0.55, 0, 0, Math.max(0.1, w));
      g.addColorStop(0, rgba(r.color, 0));
      g.addColorStop(0.82, rgba(r.color, 0.5 * fade));
      g.addColorStop(0.93, rgba('#ffffff', 0.75 * fade));
      g.addColorStop(1, rgba(r.color, 0));
      ctx.scale(1, 0.17);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, w, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** The way back in: a shaft of light from above, and a plate of light to stand on. n: steps since the fighter returned. */
  private lift(ctx: Ctx, x: number, y: number, n: number, color: string, t: number): void {
    const come = clamp(n / 8, 0, 1), shaft = come * (1 - clamp((n - 34) / 26, 0, 1));
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';
    if (shaft > 0) {
      for (const [w, c, k] of [[9, color, 0.34], [5.5, color, 0.34], [2.6, '#ffffff', 0.32]] as const) {
        const g = ctx.createLinearGradient(-w, 0, w, 0);
        g.addColorStop(0, rgba(c, 0));
        g.addColorStop(0.5, rgba(c, k * shaft));
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(-w, 0, w * 2, 150);
      }
    }
    // The light under the plate, which fades downward.
    const under = ctx.createLinearGradient(0, 0, 0, -13);
    under.addColorStop(0, rgba(color, 0.42 * come));
    under.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = under;
    ctx.beginPath();
    ctx.moveTo(-7, -0.4);
    ctx.lineTo(7, -0.4);
    ctx.lineTo(3.4, -13);
    ctx.lineTo(-3.4, -13);
    ctx.fill();
    // The plate has a thickness: a darker rim under a bright top.
    ctx.globalCompositeOperation = 'source-over';
    ctx.scale(1, 0.24);
    const disc = (r: number, dy: number, fill: string | CanvasGradient): void => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(0, dy, r, 0, Math.PI * 2);
      ctx.fill();
    };
    disc(7.6, -4.2, rgba('#0b0e16', 0.6 * come));
    disc(7.6, -3.2, rgba(color, 0.75 * come));
    const top = ctx.createRadialGradient(0, 0, 0, 0, 0, 7.6);
    top.addColorStop(0, rgba('#ffffff', 0.9 * come));
    top.addColorStop(0.5, rgba(color, 0.8 * come));
    top.addColorStop(1, rgba('#ffffff', 0.92 * come));
    disc(7.6, 0, top);
    // Marks run round it.
    ctx.strokeStyle = rgba('#0b0e16', 0.45 * come);
    ctx.lineWidth = 0.7;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + t * 0.03;
      ctx.beginPath();
      ctx.arc(0, 0, 5.9, a, a + 0.3);
      ctx.stroke();
    }
    ctx.restore();
  }
}
