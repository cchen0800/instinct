// Photographic, volumetric elemental 2D attack, projectile, and blast VFX for the three rooftop fighters:
// Flare (wraith), Cirrus (talos), and Veil (granite). Zero hard vector strokes, zero uniform round-capped sausages.
// Runs strictly in world space on the rooftop and never mutates simulation state. Blaze uses defaults untouched.
import type { Fighter } from '../sim/fighter.ts';
import type { Match, Projectile } from '../sim/match.ts';
import type { SimEvent } from '../sim/types.ts';
import { drawFlareShot } from './flare-shot.ts';
import { type LetterBurst, burst, drawBurst, drawHanging, drawLetters } from './letter-fx.ts';

type Ctx = CanvasRenderingContext2D;
type Pt = readonly [number, number];

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ---------------------------------------------------------------- volumetric primitives

/** Feathery elliptical radial-gradient plume (zero hard edges). */
function softPuff(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot: number,
  c0: string,
  c1: string,
  c2: string,
): void {
  if (rx <= 0.01 || ry <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0.0, c0);
  g.addColorStop(0.42, c1);
  g.addColorStop(1.0, c2);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Filled crescent polygon tapering smoothly to 0-width needle tips at a0 and a1 (no round caps!). */
function taperedCrescent(
  ctx: Ctx,
  r: number,
  a0: number,
  a1: number,
  maxThick: number,
  steps = 28,
): void {
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const a = a0 + (a1 - a0) * u;
    const env = Math.sin(u * Math.PI);
    const rr = r + maxThick * 0.55 * env;
    const x = Math.cos(a) * rr;
    const y = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const u = i / steps;
    const a = a0 + (a1 - a0) * u;
    const env = Math.sin(u * Math.PI) ** 1.35;
    const rr = r - maxThick * 0.45 * env;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

/** Hair-thin multi-pass branching energy / lightning filament with soft glow & incandescent core. */
function filament(
  ctx: Ctx,
  pts: readonly Pt[],
  glowRgba: string,
  midRgba: string,
  coreRgba: string,
  coreWidth: number,
): void {
  if (pts.length < 2) return;
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = glowRgba;
  ctx.lineWidth = coreWidth * 6.0;
  trace();
  ctx.strokeStyle = midRgba;
  ctx.lineWidth = coreWidth * 2.4;
  trace();
  ctx.strokeStyle = coreRgba;
  ctx.lineWidth = coreWidth;
  trace();
  ctx.restore();
}

/** Build a jagged organic lightning path from (x0,y0) to (x1,y1). */
function boltPoints(x0: number, y0: number, x1: number, y1: number, segs: number, jitter: number, seed: number): Pt[] {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const out: Pt[] = [[x0, y0]];
  for (let i = 1; i < segs; i++) {
    const u = i / segs;
    const w = Math.sin(u * Math.PI);
    const n = Math.sin(seed * 17.3 + i * 9.7) * 0.65 + Math.cos(seed * 7.1 + i * 19.3) * 0.35;
    out.push([x0 + dx * u + nx * n * jitter * w, y0 + dy * u + ny * n * jitter * w]);
  }
  out.push([x1, y1]);
  return out;
}

// ---------------------------------------------------------------- transient explosions & hit shockwaves

interface BlastItem {
  kind: 'flareBlast' | 'flareHit' | 'cirrusHit' | 'veilHit';
  x: number;
  y: number;
  r: number;
  ang: number;
  age: number;
  max: number;
}

export class RooftopAttackFx {
  private items: BlastItem[] = [];
  private letters: LetterBurst[] = [];
  private count = 0;

  clear(): void {
    this.items.length = this.letters.length = 0;
  }

  consume(m: Match, events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.t === 'hit' && m.fighters[e.a]?.char.id === 'glyph') this.letters.push(burst(m.fighters[e.a], e.x, e.y, e.dmg, e.ang, ++this.count));
      if (e.t === 'blast') {
        if (m.fighters.some((f) => f.char.id === 'wraith')) {
          this.items.push({ kind: 'flareBlast', x: e.x, y: e.y, r: Math.max(10, e.r), ang: 0, age: 0, max: 26 });
        }
      } else if (e.t === 'hit' && (e.dmg >= 7 || e.kb >= 70 || e.sweet)) {
        const atk = m.fighters[e.a]?.char.id;
        if (atk === 'wraith') this.items.push({ kind: 'flareHit', x: e.x, y: e.y, r: 4.5 + e.dmg * 0.42, ang: e.ang, age: 0, max: 14 });
        else if (atk === 'cirrus') this.items.push({ kind: 'cirrusHit', x: e.x, y: e.y, r: 5.0 + e.dmg * 0.45, ang: e.ang, age: 0, max: 16 });
        else if (atk === 'granite') this.items.push({ kind: 'veilHit', x: e.x, y: e.y, r: 5.5 + e.dmg * 0.48, ang: e.ang, age: 0, max: 17 });
      }
    }
  }

  tick(): void {
    let n = 0;
    for (const it of this.items) {
      it.age++;
      if (it.age < it.max) this.items[n++] = it;
    }
    this.items.length = n;
    for (const b of this.letters) b.age++;
    this.letters = this.letters.filter((b) => b.age < b.max);
  }

  draw(ctx: Ctx): void {
    for (const b of this.letters) drawBurst(ctx, b);
    for (const it of this.items) {
      const u = it.age / it.max;
      const ease = 1 - (1 - u) * (1 - u);
      const a = 1 - u;
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.globalCompositeOperation = 'lighter';

      if (it.kind === 'flareBlast') {
        const R = it.r * (0.42 + 0.92 * ease);
        // Atmospheric blue/magenta glow
        softPuff(ctx, 0, 0, R * 1.45, R * 1.25, 0, `rgba(60,185,255,${a * 0.55})`, `rgba(220,38,140,${a * 0.28})`, 'rgba(20,12,120,0)');
        // 10 overlapping billowing cyan / cobalt / magenta volumetric plasma puffs
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2 + 0.3 * Math.sin(i * 4.1);
          const dist = R * (0.28 + 0.42 * ease * (0.7 + 0.3 * Math.sin(i * 2.7)));
          const pr = R * (0.34 + 0.14 * Math.cos(i * 3.3));
          const mag = i % 3 === 0;
          softPuff(
            ctx,
            Math.cos(ang) * dist,
            Math.sin(ang) * dist,
            pr * 1.2,
            pr * 0.85,
            ang,
            mag ? `rgba(255,66,158,${a * 0.62})` : `rgba(88,232,255,${a * 0.65})`,
            mag ? `rgba(180,22,118,${a * 0.30})` : `rgba(28,84,255,${a * 0.32})`,
            'rgba(10,12,80,0)',
          );
        }
        // Incandescent blinding core
        softPuff(ctx, 0, 0, R * 0.58, R * 0.52, 0, `rgba(255,255,255,${a * 0.96})`, `rgba(130,245,255,${a * 0.62})`, 'rgba(40,120,255,0)');
        // One subtle gossamer shockwave halo (alpha <= 0.24)
        ctx.strokeStyle = `rgba(160,245,255,${a * 0.24})`;
        ctx.lineWidth = Math.max(0.18, a * 0.65);
        ctx.beginPath();
        ctx.arc(0, 0, R * 1.22, 0, Math.PI * 2);
        ctx.stroke();
        // Hair-thin radial plasma streak filaments
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2 + 0.4;
          const pts = boltPoints(
            Math.cos(ang) * R * 0.18, Math.sin(ang) * R * 0.18,
            Math.cos(ang) * R * 1.38, Math.sin(ang) * R * 1.38,
            4, R * 0.10, it.age * 0.2 + i * 3.1,
          );
          filament(ctx, pts, `rgba(60,180,255,${a * 0.16})`, `rgba(255,90,175,${a * 0.42})`, `rgba(255,255,255,${a * 0.88})`, 0.11);
        }
      } else if (it.kind === 'flareHit') {
        const R = it.r * (0.48 + 0.85 * ease);
        softPuff(ctx, 0, 0, R * 1.1, R * 1.1, 0, `rgba(255,255,255,${a * 0.85})`, `rgba(48,210,255,${a * 0.45})`, 'rgba(255,30,130,0)');
        ctx.rotate((it.ang * Math.PI) / 180);
        softPuff(ctx, 0, 0, R * 1.65, R * 0.22, 0, `rgba(255,255,255,${a * 0.9})`, `rgba(255,68,162,${a * 0.45})`, 'rgba(255,20,120,0)');
      } else if (it.kind === 'cirrusHit') {
        const R = it.r * (0.48 + 0.92 * ease);
        softPuff(ctx, 0, 0, R * 1.25, R * 1.0, 0, `rgba(255,250,242,${a * 0.82})`, `rgba(255,102,174,${a * 0.45})`, 'rgba(255,46,138,0)');
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2 + 0.6;
          softPuff(ctx, Math.cos(ang) * R * 0.42, Math.sin(ang) * R * 0.42, R * 0.45, R * 0.34, ang, `rgba(255,244,230,${a * 0.52})`, `rgba(255,112,178,${a * 0.25})`, 'rgba(255,46,138,0)');
        }
      } else if (it.kind === 'veilHit') {
        const R = it.r * (0.52 + 0.88 * ease);
        // Soft feathery dark ink splash + electric violet glow
        ctx.globalCompositeOperation = 'source-over';
        softPuff(ctx, 0, 0, R * 0.85, R * 0.72, 0.3, `rgba(6,2,14,${a * 0.68})`, `rgba(18,4,38,${a * 0.36})`, 'rgba(10,2,22,0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.rotate((it.ang * Math.PI) / 180 + Math.PI / 2);
        ctx.fillStyle = `rgba(164,66,255,${a * 0.75})`;
        taperedCrescent(ctx, R * 0.35, -1.05, 1.05, R * 0.28 * a, 16);
        softPuff(ctx, 0, 0, R * 1.4, R * 0.20, 0, `rgba(232,190,255,${a * 0.85})`, `rgba(128,32,255,${a * 0.42})`, 'rgba(60,8,160,0)');
      }

      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- custom projectiles

/** The fighter whose look a shot has, by the shot's name. */
export function shotStyle(id: string): string {
  if (id === 'grenade' || id === 'c4' || id === 'missile' || id === 'mortar' || id === 'rotor') return 'wraith';
  return id === 'magma' ? 'granite' : '';
}

export function drawCustomShot(ctx: Ctx, p: Projectile, t: number): boolean {
  const d = p.def;
  if (d.look === 'letter') {
    drawHanging(ctx, p);
    return true;
  }
  // Whose shot it is comes from the shot itself: a reflected one belongs to another fighter.
  const id = shotStyle(d.id);

  // Flare: missiles, mortars, grenades, C4
  if (id === 'wraith' && (d.look === 'shell' || d.look === 'bomb')) {
    drawFlareShot(ctx, p, t);
    return true;
  }

  // Flare: the rotor he let go of, a spinning disc of blue fire seen from the side.
  if (d.id === 'rotor') {
    const r = Math.max(d.r, 3);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalCompositeOperation = 'lighter';
    softPuff(ctx, 0, 0, r * 2.1, r * 0.75, 0, 'rgba(120,220,255,0.75)', 'rgba(30,110,255,0.40)', 'rgba(20,40,255,0)');
    for (let i = 0; i < 4; i++) {
      const a = t * 0.75 + (i * Math.PI) / 2;
      softPuff(ctx, Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.16, r * 0.8, r * 0.2, 0, 'rgba(225,248,255,0.85)', 'rgba(60,150,255,0.42)', 'rgba(255,44,148,0)');
    }
    softPuff(ctx, 0, -r * 0.5, r * 0.5, r * 0.9, 0, 'rgba(255,120,190,0.40)', 'rgba(80,60,255,0.22)', 'rgba(20,40,255,0)');
    ctx.restore();
    return true;
  }

  // Cirrus: cinema-grade luminous white-magenta plasma lance (ray / superRay)
  if (id === 'cirrus' && d.look === 'laser') {
    const ux = Math.sign(p.vx) || 1;
    const big = d.id === 'superRay';
    const len = big ? 15.5 : 10.5;
    const r = d.r * (big ? 1.38 : 1.08);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(ux, 1);
    ctx.globalCompositeOperation = 'lighter';

    // Wide feathery rose-pink atmospheric bloom trailing back
    softPuff(ctx, -len * 0.42, 0, len * 0.62, r * 2.5, 0, 'rgba(255,96,174,0.44)', 'rgba(255,46,138,0.20)', 'rgba(255,46,138,0)');
    // Cloud puffs boiling along the beam shaft
    for (let i = 0; i < 4; i++) {
      const bx = -len * (0.18 + i * 0.22);
      const by = Math.sin(t * 0.35 + i * 2.3) * r * 0.42;
      softPuff(ctx, bx, by, r * 1.9, r * 0.95, 0, 'rgba(255,248,240,0.34)', 'rgba(255,108,178,0.16)', 'rgba(255,46,138,0)');
    }
    // Sleek tapered incandescent white-cream lance polygon
    const lance = ctx.createLinearGradient(-len, 0, 0.8, 0);
    lance.addColorStop(0.0, 'rgba(255,46,138,0)');
    lance.addColorStop(0.32, 'rgba(255,148,202,0.78)');
    lance.addColorStop(0.75, 'rgba(255,248,244,0.96)');
    lance.addColorStop(1.0, 'rgba(255,255,255,1)');
    ctx.fillStyle = lance;
    ctx.beginPath();
    ctx.moveTo(0.8, 0);
    ctx.quadraticCurveTo(-len * 0.25, -r * 0.62, -len, -r * 0.08);
    ctx.lineTo(-len, r * 0.08);
    ctx.quadraticCurveTo(-len * 0.25, r * 0.62, 0.8, 0);
    ctx.closePath();
    ctx.fill();

    // Two whisper-thin translucent helical wind wisps
    for (const ph of [0, Math.PI]) {
      const pts: Pt[] = [];
      for (let i = 0; i <= 14; i++) {
        const k = i / 14;
        pts.push([-len * k, Math.sin(k * 9.5 - t * 0.42 + ph) * r * (1.28 - 0.55 * k)]);
      }
      filament(ctx, pts, 'rgba(255,70,158,0.10)', 'rgba(255,155,205,0.38)', 'rgba(255,250,245,0.78)', 0.11);
    }

    // Blazing leading tip flare + subtle cross-glint
    softPuff(ctx, 0, 0, r * 3.1, r * 2.8, 0, 'rgba(255,255,255,0.96)', 'rgba(255,112,182,0.48)', 'rgba(255,46,138,0)');
    softPuff(ctx, 0, 0, r * 4.4, r * 0.22, 0, 'rgba(255,255,255,0.88)', 'rgba(255,180,218,0.35)', 'rgba(255,46,138,0)');
    softPuff(ctx, 0, 0, r * 0.22, r * 2.8, 0, 'rgba(255,255,255,0.78)', 'rgba(255,180,218,0.28)', 'rgba(255,46,138,0)');
    ctx.restore();
    return true;
  }

  // Cirrus: soft billowing rose-pink & cream cumulus cyclone orb (`top`)
  if (id === 'cirrus' && d.look === 'rock') {
    const r = d.r;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalCompositeOperation = 'lighter';
    softPuff(ctx, 0, 0, r * 2.2, r * 1.6, 0, 'rgba(255,250,242,0.9)', 'rgba(255,96,170,0.48)', 'rgba(255,46,138,0)');
    for (let i = 0; i < 4; i++) {
      const a = t * 0.42 + (i * Math.PI) / 2;
      softPuff(ctx, Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.28, r * 1.15, r * 0.36, Math.sin(a) * 0.15, 'rgba(255,246,236,0.65)', 'rgba(255,108,176,0.3)', 'rgba(255,46,138,0)');
    }
    ctx.restore();
    return true;
  }

  // Veil: haunting, stretched, billowing dark shadow-ink & electric-violet flame wisps (`magma`)
  if (id === 'granite' && d.look === 'fireball') {
    const r = d.r;
    const sp = Math.hypot(p.vx, p.vy) || 1;
    const ang = Math.atan2(p.vy, p.vx);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);

    // Outer stretched violet fire glow streaming back along -x. A flame just breathed out has nothing behind it yet.
    const born = clamp((p.age * sp) / (r * 3.2), 0.12, 1);
    ctx.scale(0.45 + 0.55 * born, 1);
    ctx.translate(r * 1.4 * (1 - born), 0);
    ctx.globalCompositeOperation = 'lighter';
    softPuff(ctx, -r * 1.6, 0, r * 3.8, r * 1.45, 0, 'rgba(138,38,255,0.48)', 'rgba(84,14,210,0.22)', 'rgba(32,4,96,0)');
    for (let i = 0; i < 4; i++) {
      const ox = -r * (0.6 + i * 1.15);
      const oy = Math.sin(t * 0.36 + i * 2.1 + p.age * 0.2) * r * 0.45;
      const sx = r * (1.85 + i * 0.35);
      const sy = r * (0.95 - i * 0.12);
      softPuff(ctx, ox, oy, sx, sy, oy * 0.15, 'rgba(162,56,255,0.42)', 'rgba(88,16,220,0.18)', 'rgba(20,2,60,0)');
    }
    // Layered soft feathery obsidian shadow-ink wisps (NO opaque black circles!)
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 5; i++) {
      const ox = -r * (0.1 + i * 0.85);
      const oy = Math.cos(t * 0.32 + i * 1.9 + p.age * 0.25) * r * 0.35;
      const sx = r * (1.55 - i * 0.12);
      const sy = r * (0.82 - i * 0.08);
      softPuff(ctx, ox, oy, sx, sy, oy * 0.12, `rgba(7,2,16,${0.72 - i * 0.11})`, `rgba(22,6,48,${0.40 - i * 0.07})`, 'rgba(14,2,32,0)');
    }
    // Hair-thin electric-violet ember streaks curling inside the flame
    const pts = boltPoints(r * 0.6, 0, -r * 4.2, Math.sin(t * 0.4) * r * 0.6, 5, r * 0.45, t * 0.15 + p.x * 0.1);
    filament(ctx, pts, 'rgba(120,24,255,0.12)', 'rgba(182,92,255,0.34)', 'rgba(235,205,255,0.72)', 0.10);
    ctx.restore();
    return true;
  }

  return false;
}

// ---------------------------------------------------------------- motion trails

function drawRibbon(ctx: Ctx, f: Fighter, outer: string, mid: string, core: string, scale = 1): void {
  const tr = f.trail;
  if (tr.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const pass = (color: string, mult: number, alpha: number, mode: GlobalCompositeOperation) => {
    ctx.globalCompositeOperation = mode;
    for (let i = 1; i < tr.length; i++) {
      const k = (i / tr.length) ** 1.45; // crisp feather taper toward the tail
      ctx.globalAlpha = k * alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = (f.move?.trail?.width ?? 1.8) * scale * mult * k;
      ctx.beginPath();
      ctx.moveTo(tr[i - 1].x, tr[i - 1].y);
      ctx.lineTo(tr[i].x, tr[i].y);
      ctx.stroke();
    }
  };
  if (f.char.id === 'granite') {
    pass(outer, 2.6, 0.24, 'lighter');
    pass('#0a0316', 1.45, 0.62, 'source-over');
    pass(core, 0.28, 0.82, 'lighter');
  } else {
    pass(outer, 2.6, 0.20, 'lighter');
    pass(mid, 1.25, 0.44, 'lighter');
    pass(core, 0.26, 0.88, 'lighter');
  }
  ctx.restore();
}

/** Light that leaves one point and spreads: a soft cone, a bright line down its middle, a glare at its source. */
function lightCone(ctx: Ctx, x: number, y: number, ang: number, len: number, half: number, a: number, c: [string, string, string]): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalCompositeOperation = 'lighter';
  for (const [w, k, col] of [[1, 0.5, c[2]], [0.62, 0.6, c[1]], [0.24, 0.9, c[0]]] as const) {
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, `rgba(${col},${a * k})`);
    g.addColorStop(0.55, `rgba(${col},${a * k * 0.75})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -0.35);
    ctx.quadraticCurveTo(len * 0.5, -half * w * 0.7, len, -half * w);
    ctx.quadraticCurveTo(len * 1.08, 0, len, half * w);
    ctx.quadraticCurveTo(len * 0.5, half * w * 0.7, 0, 0.35);
    ctx.fill();
  }
  softPuff(ctx, 0, 0, half * 0.9, half * 0.7, 0, `rgba(${c[0]},${a})`, `rgba(${c[1]},${a * 0.45})`, `rgba(${c[2]},0)`);
  ctx.restore();
}

// ---------------------------------------------------------------- signature move volumetric overlays

export function drawAttackOverlays(ctx: Ctx, m: Match, t: number): void {
  for (const f of m.fighters) {
    if (f.char.id === 'glyph') drawLetters(ctx, f);
    if (f.state !== 'attack') continue;
    const id = f.char.id;
    // VESPER's Hush: a pale ring that grows to the edge of what it pushes away.
    if (id === 'vesper' && f.moveId === 'dspecial' && f.mf >= 7 && f.mf <= 20) {
      const u = (f.mf - 7) / 13;
      const at = f.world(f.joints.chest.x, f.joints.chest.y);
      const r = 8.4 * (0.45 + 0.55 * Math.min(1, u * 2.2));
      const a = 1 - u * u;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(at.x, at.y, r * 0.55, at.x, at.y, r);
      g.addColorStop(0, 'rgba(255,214,140,0)');
      g.addColorStop(0.8, `rgba(255,226,170,${0.34 * a})`);
      g.addColorStop(0.95, `rgba(255,246,224,${0.8 * a})`);
      g.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // VESPER's Flare: the lamp opens straight up, a cone of light with a bright heart.
    if (id === 'vesper' && f.moveId === 'usmash' && f.mf >= 10 && f.mf <= 20) {
      const u = (f.mf - 10) / 10, a = (1 - u) ** 0.7, at = f.world(f.joints.head.x, f.joints.head.y);
      lightCone(ctx, at.x, at.y + 0.6, Math.PI / 2, 10.5 * (0.7 + 0.3 * Math.min(1, u * 3)), 5.2, a, ['255,250,232', '255,214,140', '255,170,80']);
    }
    // ROB's Eye Blast: two short red-white rays that spread from his eyes.
    if (id === 'talos' && f.moveId === 'fsmash' && f.mf >= 15 && f.mf <= 24) {
      const u = (f.mf - 15) / 9, a = (1 - u) ** 0.8, at = f.world(f.joints.head.x + 1.2, f.joints.head.y);
      const to = f.world(16, 10.2), ang = Math.atan2(to.y - at.y, to.x - at.x);
      lightCone(ctx, at.x, at.y, ang, Math.hypot(to.x - at.x, to.y - at.y) * (0.75 + 0.25 * Math.min(1, u * 4)), 3.0, a, ['255,255,255', '255,120,90', '255,40,30']);
    }
    if (id !== 'wraith' && id !== 'cirrus' && id !== 'granite') continue;
    const mv = f.moveId;
    const mf = f.mf;
    const face = f.facing;
    const j = f.joints;
    const hand = f.world(j.handN.x, j.handN.y);
    const chest = f.world(j.chest.x, j.chest.y);
    const head = f.world(j.head.x, j.head.y);

    // ------------------------------------------------------------ FLARE (wraith)
    if (id === 'wraith') {
      drawRibbon(ctx, f, '#ff2684', '#1eaaff', '#ffffff', 1.0);
      if (mv === 'fsmash' && mf >= 39 && mf <= 55) {
        const u = clamp((mf - 39) / 16, 0, 1);
        const fade = Math.sin(u * Math.PI);
        const len = 18 + 14 * u;
        ctx.save();
        ctx.translate(hand.x + face * 1.4, hand.y);
        ctx.scale(face, 1);
        ctx.globalCompositeOperation = 'lighter';

        // Roaring volumetric plasma flame jet: 14 overlapping feathery elliptical plumes
        for (let i = 0; i < 14; i++) {
          const k = i / 13;
          const px = k * len + Math.sin(t * 0.4 + i * 2.1) * 0.8;
          const spread = (k * 0.72 + 0.14) * 7.8;
          const py = Math.sin(i * 3.7 + t * 0.35) * spread * 0.55;
          const rx = (2.6 + k * 4.8) * (0.75 + 0.25 * fade);
          const ry = (1.35 + k * 2.55) * (0.7 + 0.3 * fade);
          const rot = Math.atan2(py, px + 2) * 0.5;
          const c0 = k < 0.28
            ? `rgba(255,255,255,${fade * 0.82})`
            : k < 0.65
              ? `rgba(48,205,255,${fade * 0.54})`
              : `rgba(255,44,148,${fade * 0.42})`;
          const c1 = k < 0.35
            ? `rgba(60,224,255,${fade * 0.44})`
            : k < 0.7
              ? `rgba(38,68,255,${fade * 0.28})`
              : `rgba(195,22,126,${fade * 0.18})`;
          softPuff(ctx, px, py, rx, ry, rot, c0, c1, 'rgba(15,8,80,0)');
        }
        // Bright incandescent ignition flare at the palms
        softPuff(ctx, 0.8, 0, 5.2, 3.6, 0, `rgba(255,255,255,${fade * 0.96})`, `rgba(80,235,255,${fade * 0.52})`, 'rgba(30,80,255,0)');
        // Two faint gossamer heat-distortion rings (max alpha 0.22!)
        for (let i = 0; i < 2; i++) {
          const rx = len * (0.28 + i * 0.34);
          ctx.strokeStyle = i === 0 ? `rgba(150,248,255,${fade * 0.22})` : `rgba(255,95,180,${fade * 0.16})`;
          ctx.lineWidth = 0.42;
          ctx.beginPath();
          ctx.ellipse(rx, 0, 0.9 + u * 0.6, 3.2 + i * 2.4 + u * 1.8, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        // 6 hair-thin white-cyan plasma filaments shooting outward
        for (let i = 0; i < 6; i++) {
          const ang = -0.52 + (i / 5) * 1.04;
          const fl = len * (0.68 + 0.34 * Math.abs(Math.sin(i * 4.3)));
          const pts = boltPoints(0.8, 0, Math.cos(ang) * fl, Math.sin(ang) * fl, 5, 1.35, t * 0.2 + i * 2.9);
          filament(ctx, pts, `rgba(38,180,255,${fade * 0.14})`, `rgba(255,72,168,${fade * 0.36})`, `rgba(255,255,255,${fade * 0.92})`, 0.10);
        }
        ctx.restore();
      } else if (mv === 'usmash' && mf >= 8 && mf <= 25) {
        const u = clamp((mf - 8) / 17, 0, 1);
        const fade = Math.sin(u * Math.PI);
        ctx.save();
        ctx.translate(chest.x + face * 3.0, chest.y + 3);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 9; i++) {
          const k = i / 8;
          const py = k * 24;
          const px = Math.sin(i * 2.7 + t * 0.3) * (1.2 + k * 2.4);
          softPuff(
            ctx, px, py, 2.4 + k * 2.6, 3.8 + k * 2.2, 0,
            k < 0.35 ? `rgba(255,255,255,${fade * 0.78})` : k < 0.7 ? `rgba(54,220,255,${fade * 0.5})` : `rgba(255,44,142,${fade * 0.36})`,
            `rgba(38,84,255,${fade * 0.24})`,
            'rgba(20,10,120,0)',
          );
        }
        ctx.restore();
      } else if (mv === 'uspecial') {
        for (const ox of [-2.2, 2.2]) {
          ctx.save();
          ctx.translate(chest.x + ox, f.y + 1.5);
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < 5; i++) {
            const k = i / 4;
            softPuff(ctx, Math.sin(t * 0.5 + i + ox) * k * 1.4, -k * 12, 1.8 - k * 0.5, 3.2, 0, k < 0.4 ? 'rgba(255,255,255,0.75)' : 'rgba(42,216,255,0.52)', 'rgba(255,34,132,0.22)', 'rgba(32,12,160,0)');
          }
          ctx.restore();
        }
      } else if (/^(nspecial|sspecial|dspecial|dspecialDet)$/.test(mv) && mf >= 3) {
        const pulse = 0.78 + 0.22 * Math.sin(t * 0.55);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        softPuff(ctx, hand.x, hand.y, 4.6 * pulse, 4.6 * pulse, 0, 'rgba(255,255,255,0.72)', 'rgba(48,218,255,0.38)', 'rgba(255,36,142,0)');
        softPuff(ctx, hand.x, hand.y, 6.2 * pulse, 5.4 * pulse, t * 0.1, 'rgba(255,44,148,0.24)', 'rgba(38,90,255,0.12)', 'rgba(20,10,120,0)');
        ctx.restore();
      }
    }

    // ------------------------------------------------------------ CIRRUS (talos)
    else if (id === 'cirrus') {
      drawRibbon(ctx, f, '#ff3d90', '#ffd0e6', '#fffaf2', 1.0);
      if (mv === 'fsmash' && mf >= 14 && mf <= 29) {
        const u = clamp((mf - 14) / 15, 0, 1);
        const fade = Math.sin(u * Math.PI);
        ctx.save();
        ctx.translate(hand.x + face * 1.4, hand.y);
        ctx.scale(face, 1);
        ctx.globalCompositeOperation = 'lighter';
        const R = 10 + 9.5 * u;

        // Feathery sunlit-cream & rose-pink cumulus shock-plume erupting forward
        softPuff(ctx, R * 0.28, 0, R * 1.25, R * 0.85, 0, `rgba(255,250,242,${fade * 0.45})`, `rgba(255,96,172,${fade * 0.24})`, 'rgba(255,46,138,0)');
        for (let i = 0; i < 8; i++) {
          const k = i / 7;
          const ang = -0.58 + k * 1.16;
          const d = R * (0.25 + 0.55 * Math.sin(i * 2.3 + 0.6));
          softPuff(
            ctx, Math.cos(ang) * d, Math.sin(ang) * d * 0.72, 2.8 + k * 2.2, 2.0 + Math.sin(i) * 0.6, ang,
            i % 2 === 0 ? `rgba(255,248,238,${fade * 0.52})` : `rgba(255,108,176,${fade * 0.44})`,
            `rgba(255,66,154,${fade * 0.18})`,
            'rgba(255,46,138,0)',
          );
        }
        // Blinding pearl-white flash at the open palms
        softPuff(ctx, 0.4, 0, 4.4, 3.8, 0, `rgba(255,255,255,${fade * 0.96})`, `rgba(255,168,210,${fade * 0.45})`, 'rgba(255,46,138,0)');

        // Hair-thin (0.10–0.14) branching white-hot & rose-magenta lightning filaments!
        for (let i = 0; i < 5; i++) {
          const ang = -0.68 + (i / 4) * 1.36;
          const fl = R * (0.95 + 0.35 * Math.abs(Math.sin(i * 3.1)));
          const pts = boltPoints(0.4, 0, Math.cos(ang) * fl, Math.sin(ang) * fl, 6, 1.45, t * 0.25 + i * 4.3);
          filament(ctx, pts, `rgba(255,48,142,${fade * 0.15})`, `rgba(255,136,196,${fade * 0.42})`, `rgba(255,252,246,${fade * 0.95})`, 0.11);
          // Delicate secondary fork off midpoint
          const mid = pts[3];
          const forkAng = ang + (i % 2 === 0 ? 0.42 : -0.42);
          const fpts = boltPoints(mid[0], mid[1], mid[0] + Math.cos(forkAng) * fl * 0.38, mid[1] + Math.sin(forkAng) * fl * 0.38, 3, 0.85, t * 0.3 + i * 7.1);
          filament(ctx, fpts, `rgba(255,48,142,${fade * 0.10})`, `rgba(255,148,202,${fade * 0.28})`, `rgba(255,252,246,${fade * 0.78})`, 0.08);
        }
        ctx.restore();
      } else if ((mv === 'sspecial' && mf >= 11 && mf <= 48) || (mv === 'dsmash' && mf >= 6 && mf <= 22)) {
        // Feathery orbiting cream & rose cloud mist cyclone around torso
        ctx.save();
        ctx.translate(chest.x, chest.y);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 6; i++) {
          const a = t * 0.45 + (i * Math.PI * 2) / 6;
          const ox = Math.cos(a) * 8.2;
          const oy = Math.sin(a) * 2.0 + ((i % 3) - 1) * 2.1;
          softPuff(ctx, ox, oy, 3.8, 1.3, 0, i % 2 === 0 ? 'rgba(255,248,238,0.48)' : 'rgba(255,96,170,0.42)', 'rgba(255,46,138,0.16)', 'rgba(255,46,138,0)');
        }
        ctx.restore();
      } else if (mv === 'nspecial' && mf >= 1 && mf <= 30) {
        const charge = clamp(mf / 24, 0, 1);
        const burst = mf >= 24 ? 1.38 - (mf - 24) * 0.09 : 0.4 + 0.65 * charge;
        ctx.save();
        ctx.translate(head.x + face * 1.1, head.y);
        ctx.globalCompositeOperation = 'lighter';
        softPuff(ctx, 0, 0, 6.2 * burst, 5.2 * burst, 0, 'rgba(255,254,248,0.92)', 'rgba(255,122,188,0.42)', 'rgba(255,46,138,0)');
        softPuff(ctx, 0, 0, 9.0 * burst, 0.35, 0, 'rgba(255,255,255,0.75)', 'rgba(255,180,218,0.28)', 'rgba(255,46,138,0)');
        ctx.restore();
      } else if (mv === 'uspecial' || mv === 'uspecialAir') {
        ctx.save();
        ctx.translate(f.x, f.y + 0.4);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 4; i++) {
          const drop = ((t * 0.45 + i * 1.9) % 7.6);
          const a = 1 - drop / 7.6;
          softPuff(ctx, Math.sin(t * 0.3 + i) * 0.9, -drop, 3.6 + drop * 0.55, 1.05, 0, i % 2 === 0 ? `rgba(255,248,238,${a * 0.46})` : `rgba(255,88,168,${a * 0.42})`, `rgba(255,46,138,${a * 0.16})`, 'rgba(255,46,138,0)');
        }
        ctx.restore();
      }
    }

    // ------------------------------------------------------------ VEIL (granite)
    else if (id === 'granite') {
      drawRibbon(ctx, f, '#7d1aff', '#22064d', '#e4b8ff', 1.15);
      if ((mv === 'fsmash' && mf >= 20 && mf <= 37) || (mv === 'usmash' && mf >= 14 && mf <= 32)) {
        const start = mv === 'fsmash' ? 20 : 14;
        const len = mv === 'fsmash' ? 17 : 18;
        const u = clamp((mf - start) / len, 0, 1);
        const fade = Math.sin(u * Math.PI);
        const isF = mv === 'fsmash';
        ctx.save();
        ctx.translate(chest.x + face * (isF ? 6.2 : 0), chest.y + (isF ? 2.2 : 9.0));
        if (isF) ctx.scale(face, 1);
        const R = (isF ? 11.2 : 10.2) * (0.78 + 0.44 * u);
        const a0 = isF ? -1.24 : 0.12;
        const a1 = isF ? 1.24 : Math.PI - 0.12;

        // Wide feathery electric-violet dispersion haze behind blade
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(128,32,255,${fade * 0.24})`;
        taperedCrescent(ctx, R - 0.2, a0 - 0.06, a1 + 0.06, 6.2 * fade, 28);
        ctx.fillStyle = `rgba(156,56,255,${fade * 0.36})`;
        taperedCrescent(ctx, R, a0, a1, 3.8 * fade, 28);

        // Razor-sharp calligraphic needle-tapered obsidian-black blade
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgba(7,2,16,${fade * 0.94})`;
        taperedCrescent(ctx, R + 0.1, a0 + 0.03, a1 - 0.03, 2.35 * fade, 28);

        // Razor-thin luminous lavender-white cutting edge along outer curve
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(232,190,255,${fade * 0.94})`;
        taperedCrescent(ctx, R + 0.95 * fade, a0 + 0.06, a1 - 0.06, 0.42 * fade, 28);

        // Soft dark ink-smoke puffs & hair-thin violet sparks shredding off the trailing edge
        for (let i = 0; i < 8; i++) {
          const ang = a0 + 0.2 + ((a1 - a0 - 0.4) * i) / 7;
          const ox = Math.cos(ang) * (R - 1.1);
          const oy = Math.sin(ang) * (R - 1.1);
          ctx.globalCompositeOperation = 'source-over';
          softPuff(ctx, ox - 1.1, oy, 2.6, 1.8, ang, `rgba(10,3,22,${fade * 0.52})`, `rgba(42,10,92,${fade * 0.22})`, 'rgba(10,2,22,0)');
          if (i % 2 === 0) {
            const pts = boltPoints(ox, oy, ox - Math.cos(ang) * 3.8, oy - Math.sin(ang) * 3.8, 3, 0.65, t * 0.3 + i * 5.2);
            filament(ctx, pts, `rgba(128,32,255,${fade * 0.12})`, `rgba(190,115,255,${fade * 0.38})`, `rgba(245,225,255,${fade * 0.88})`, 0.09);
          }
        }
        ctx.restore();
      } else if (mv === 'uspecial' || mv === 'uspecialAir') {
        ctx.save();
        ctx.translate(chest.x, chest.y);
        for (let i = 0; i < 6; i++) {
          const a = t * 0.52 + (i * Math.PI * 2) / 6;
          const ox = Math.cos(a) * 9.0;
          const oy = Math.sin(a) * 2.4 + ((i % 3) - 1) * 2.8;
          ctx.globalCompositeOperation = 'lighter';
          softPuff(ctx, ox, oy, 4.2, 1.5, 0, 'rgba(138,38,255,0.42)', 'rgba(84,14,210,0.18)', 'rgba(20,4,60,0)');
          ctx.globalCompositeOperation = 'source-over';
          softPuff(ctx, ox, oy, 3.0, 1.0, 0, 'rgba(8,3,18,0.62)', 'rgba(24,6,48,0.28)', 'rgba(10,2,22,0)');
        }
        ctx.restore();
      } else if ((mv === 'dspecial' || mv === 'dspecialAir') && mf >= 30) {
        ctx.save();
        ctx.translate(f.x, chest.y);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 6; i++) {
          const k = i / 5;
          softPuff(ctx, Math.sin(t * 0.4 + i) * 0.8, k * 20, 3.4 - k * 1.6, 3.8, 0, `rgba(178,96,255,${(1 - k) * 0.48})`, `rgba(102,22,235,${(1 - k) * 0.22})`, 'rgba(22,4,52,0)');
        }
        ctx.restore();
      } else if ((mv === 'dspecialLand' || mv === 'dspecialAirLand' || mv === 'sspecialSlam') && mf <= 22) {
        const u = clamp(mf / 22, 0, 1);
        const fade = 1 - u;
        for (const s of [-1, 1]) {
          const sx = f.x + s * (2.5 + 17.0 * u);
          ctx.save();
          ctx.translate(sx, f.y + 0.6);
          ctx.globalCompositeOperation = 'lighter';
          softPuff(ctx, 0, 3.2 * fade, 4.8, 6.2 * fade + 1.5, s * 0.22, `rgba(148,46,255,${fade * 0.56})`, `rgba(88,16,220,${fade * 0.22})`, 'rgba(20,4,50,0)');
          ctx.globalCompositeOperation = 'source-over';
          softPuff(ctx, 0, 2.2 * fade, 3.2, 4.6 * fade + 1.0, s * 0.22, `rgba(8,2,18,${fade * 0.72})`, `rgba(26,6,52,${fade * 0.30})`, 'rgba(10,2,20,0)');
          ctx.restore();
        }
      }
    }
  }
}
