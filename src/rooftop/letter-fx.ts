// GLYPH's effects, drawn in letters like the rest of him: the line of a cut, the letters that stay hanging in the air,
// the burst of a hit, and the cloud he becomes when he comes apart. All in world units on the 2D canvas (y goes up).
import type { Fighter } from '../sim/fighter.ts';
import type { Projectile } from '../sim/match.ts';
import { MONO } from '../render/fonts.ts';

type Ctx = CanvasRenderingContext2D;
const CUT = '=+=#=Z=N=+=S=#';
const CLOUD = 'NZ#Ss=+;';
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
/** The color of his letters. Two of him get two colors. */
const ink = (f: Fighter) => f.palette.light;

/** One letter in the world, `size` units high. A dark edge keeps it readable in front of a bright sky. */
function put(ctx: Ctx, c: string, x: number, y: number, size: number, a: number, color: string, turn = 0): void {
  if (a <= 0.02) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, -size / 100);
  if (turn) ctx.rotate(turn);
  ctx.globalAlpha = Math.min(1, a);
  ctx.font = `700 130px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 16;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(6,6,8,0.75)';
  ctx.strokeText(c, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(c, 0, 0);
  ctx.restore();
}

export interface LetterBurst { x: number; y: number; r: number; ang: number; age: number; max: number; seed: number; color: string }
export const burst = (f: Fighter, x: number, y: number, dmg: number, ang: number, seed: number): LetterBurst => ({ x, y, r: 3.5 + dmg * 0.55, ang, age: 0, max: 20, seed, color: ink(f) });
/** A hit knocks letters loose. They fly the way the opponent flies, turn over and fall. */
export function drawBurst(ctx: Ctx, b: LetterBurst): void {
  const u = b.age / b.max, go = 1 - (1 - u) ** 2.4, n = Math.round(7 + b.r);
  for (let i = 0; i < n; i++) {
    const h = hash(b.seed + i * 3.1), k = hash(b.seed * 1.7 + i * 7.7), a = b.ang + (h - 0.5) * 2.5, d = b.r * (0.5 + 1.1 * k) * go;
    put(ctx, CLOUD[Math.floor(h * 7.99)], b.x + Math.cos(a) * d, b.y + Math.sin(a) * d - 3.2 * u * u, 0.8 + 1.1 * k, (1 - u) * 1.3, b.color, (k - 0.5) * 5 * u);
  }
}

/** The path of the blade, written out. Every letter stands where the point passed, so none of them slides. */
function drawCut(ctx: Ctx, f: Fighter): void {
  const tr = f.trail;
  if (tr.length < 2) return;
  const w = f.move?.trail?.width ?? 2.4, color = ink(f), gap = 0.78;
  let left = 0, n = 0;
  for (let i = tr.length - 1; i > 0; i--) {
    const p = tr[i], q = tr[i - 1], len = Math.hypot(p.x - q.x, p.y - q.y);
    if (len > 14) break;
    const turn = -Math.atan2(p.y - q.y, p.x - q.x);
    for (let d = left; d < len; d += gap) {
      const k = d / len, age = (tr.length - i + k) / tr.length, x = p.x + (q.x - p.x) * k, y = p.y + (q.y - p.y) * k;
      put(ctx, CUT[n % CUT.length], x, y, w * (0.62 - 0.34 * age), 1.1 - age, color, turn);
      n++;
      left = d + gap - len;
    }
    if (left < 0) left = 0;
  }
}

/** The long line of a held cut, or the line that opens behind him: one row of letters that thins out to both ends. */
function row(ctx: Ctx, x0: number, x1: number, y: number, u: number, color: string, tall: number): void {
  const n = Math.round(Math.abs(x1 - x0) / 0.95), a = (1 - u) ** 0.8;
  for (let i = 0; i <= n; i++) {
    const k = i / n, env = Math.sin(Math.PI * Math.min(1, 0.08 + k * 0.92)) ** 0.6;
    const y1 = y + (hash(i * 2.3) - 0.5) * 0.8 * (1 + 5 * u);
    put(ctx, CUT[i % CUT.length], x0 + (x1 - x0) * k, y1, tall * env * (1 - 0.5 * u), a * 1.2, color);
  }
}

/** 0 when he is whole, 1 when he has come apart. */
export function goneness(f: Fighter): number {
  let a = -1, b = -1, t = 0;
  if (f.state === 'attack' && f.move?.gone) [a, b, t] = [f.move.gone[0], f.move.gone[1], f.mf];
  else if (f.gathering !== null) return 1 - f.gathering;
  if (a < 0) return 0;
  return t < a ? Math.max(0, 1 - (a - t) / 3) : t <= b ? 1 : Math.max(0, 1 - (t - b) / 5);
}

function drawCloud(ctx: Ctx, f: Fighter, g: number): void {
  const n = 70, tall = f.char.attrs.height, vx = f.vx, vy = f.vy, color = ink(f), t = f.state === 'attack' ? f.mf : (f.gathering ?? 0) * 20;
  const loose = Math.sin(Math.PI * Math.min(1, g * 0.5 + 0.0)) * 1;
  for (let i = 0; i < n; i++) {
    const h = hash(i * 5.3 + 1), k = hash(i * 9.1 + 4), l = hash(i * 3.7 + 9);
    const wide = (k - 0.5) * (4 + 2.5 * h) + (f.state === 'entrance' ? -f.facing * g * (6 + 22 * l) : 0), back = l * 3.2 * g;
    const x = f.x + wide * (1 + g * 0.8) - vx * back + Math.sin(t * 0.5 + i) * 0.5 * g, y = f.y + h * tall - vy * back + Math.cos(t * 0.6 + i * 2) * 0.5 * g;
    put(ctx, CLOUD[Math.floor(l * 7.99)], x, y, 0.6 + 0.9 * k, loose * (0.35 + 0.65 * k), color);
  }
}

export function drawLetters(ctx: Ctx, f: Fighter): void {
  const g = goneness(f);
  if (g > 0.02) drawCloud(ctx, f, g);
  if (f.state !== 'attack') return;
  drawCut(ctx, f);
  const mv = f.moveId, mf = f.mf, color = ink(f);
  if (mv === 'nspecial' && mf >= 10 && mf <= 24) row(ctx, f.x + f.facing * 9, f.x + f.facing * 27, f.y + 8.6, (mf - 10) / 14, color, 2.2);
  if (/^sspecial/.test(mv) && mf >= 25 && mf <= 42) row(ctx, f.x - f.facing * 1, f.x - f.facing * 29, f.y + 8.4, (mf - 25) / 17, color, 3.0);
}

/** A letter that stays in the air. It turns slowly and fades before it goes. */
export function drawHanging(ctx: Ctx, p: Projectile): void {
  const n = Number(p.def.id.slice(-1)) || 0, end = Math.min(1, p.life / 16), start = Math.min(1, p.age / 5);
  put(ctx, 'ZNS'[n % 3], p.x, p.y, 3.4 * (0.5 + 0.5 * start), end, ink(p.owner), Math.sin(p.age * 0.05 + n * 2) * 0.35);
}
