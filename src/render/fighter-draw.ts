// Draws one fighter from its skeleton: chunky cartoon limbs with outlines, a face that emotes,
// and per-character parts (flame hair, ears, scarf, sword...). The context is in world space, y up.
import type { Fighter } from '../sim/fighter.ts';
import { type Joints, type Pt, computeJoints, forearmAngle } from '../sim/rig.ts';
import { DEG } from '../sim/math.ts';
import type { LookPart, Palette } from '../sim/types.ts';
import { OUTLINE, mix, rgba, shade } from './colors.ts';

const OUT = 0.42; // outline thickness in units
const tmp = {} as Joints;

export interface DrawOpts {
  time: number;
  /** Paint every fill this color (hit flash, charge flash). */
  tint?: string | null;
  alpha?: number;
  showHurt?: boolean;
}

type Ctx = CanvasRenderingContext2D;

function strokePath(ctx: Ctx, pts: Pt[], w: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  if (pts.length === 1) ctx.lineTo(pts[0].x + 0.001, pts[0].y);
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function circle(ctx: Ctx, x: number, y: number, r: number, fill: string, outline = true): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (outline) {
    ctx.lineWidth = OUT * 2;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Two-segment limb: outline the whole thing, then color upper and lower parts. */
function limb(ctx: Ctx, a: Pt, b: Pt, c: Pt, w: number, upper: string, lower: string, wLow = w * 0.9): void {
  strokePath(ctx, [a, b, c], w + OUT * 2, OUTLINE);
  strokePath(ctx, [b, c], wLow, lower);
  strokePath(ctx, [a, b], w, upper);
  // Soft highlight on top of the limb.
  ctx.globalAlpha *= 0.35;
  strokePath(ctx, [{ x: a.x, y: a.y + w * 0.18 }, { x: b.x, y: b.y + w * 0.18 }], w * 0.28, '#ffffff');
  ctx.globalAlpha /= 0.35;
}

function foot(ctx: Ctx, ft: Pt, toe: Pt, size: number, color: string): void {
  const dx = toe.x - ft.x;
  const dy = toe.y - ft.y;
  const len = Math.hypot(dx, dy) || 1;
  const tip = { x: ft.x + (dx / len) * size * 1.15, y: ft.y + (dy / len) * size * 1.15 };
  const heel = { x: ft.x - (dx / len) * size * 0.35, y: ft.y - (dy / len) * size * 0.35 };
  strokePath(ctx, [heel, tip], size * 1.25 + OUT * 2, OUTLINE);
  strokePath(ctx, [heel, tip], size * 1.25, color);
}

function torso(ctx: Ctx, j: Joints, chest: number, waist: number, color: string, hi: string): void {
  const ax = j.neck.x - j.hip.x;
  const ay = j.neck.y - j.hip.y;
  const len = Math.hypot(ax, ay) || 1;
  const px = -ay / len;
  const py = ax / len;
  const top = { x: j.neck.x - (ax / len) * 0.2, y: j.neck.y - (ay / len) * 0.2 };
  const bot = { x: j.hip.x - (ax / len) * 0.5, y: j.hip.y - (ay / len) * 0.5 };
  ctx.beginPath();
  ctx.moveTo(bot.x + px * waist, bot.y + py * waist);
  ctx.lineTo(bot.x - px * waist, bot.y - py * waist);
  ctx.lineTo(top.x - px * chest, top.y - py * chest);
  ctx.lineTo(top.x + px * chest, top.y + py * chest);
  ctx.closePath();
  ctx.lineWidth = OUT * 2 + 1.1;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  // Chest highlight toward the front.
  ctx.beginPath();
  const f = -0.35;
  ctx.moveTo(bot.x + px * waist * f, bot.y + py * waist * f);
  ctx.lineTo(bot.x - px * waist * 0.85, bot.y - py * waist * 0.85);
  ctx.lineTo(top.x - px * chest * 0.85, top.y - py * chest * 0.85);
  ctx.lineTo(top.x + px * chest * f, top.y + py * chest * f);
  ctx.closePath();
  ctx.fillStyle = hi;
  ctx.globalAlpha *= 0.28;
  ctx.fill();
  ctx.globalAlpha /= 0.28;
}

interface Colors {
  main: string;
  sleeve: string;
  accent: string;
  skin: string;
  pants: string;
  boot: string;
  glove: string;
  light: string;
  eye: string;
  glow: string;
  dark: string;
}

function colorsFor(pal: Palette, parts: LookPart[], tint: string | null | undefined): Colors {
  const has = (k: LookPart['kind']) => parts.some((p) => p.kind === k);
  const c: Colors = {
    main: pal.main,
    sleeve: shade(pal.main, 0.8),
    accent: pal.accent,
    skin: pal.skin,
    pants: mix(pal.dark, pal.main, 0.32),
    boot: has('boots') ? mix(pal.main, pal.dark, 0.25) : pal.skin,
    glove: has('gloves') ? pal.light : pal.skin,
    light: pal.light,
    eye: pal.eye,
    glow: pal.glow,
    dark: pal.dark,
  };
  if (tint) for (const k of Object.keys(c) as (keyof Colors)[]) if (k !== 'eye') c[k] = tint;
  return c;
}

export function drawFighter(ctx: Ctx, f: Fighter, o: DrawOpts): void {
  const ch = f.char;
  const L = ch.look;
  const r = ch.rig;
  const p = f.display;
  const j = computeJoints(r, p, tmp);
  const col = colorsFor(f.palette, L.parts, o.tint);
  const farK = 0.72;
  const far = (c: string) => (o.tint ? c : shade(c, farK));
  const t = o.time;

  ctx.save();
  const shakeX = f.shake > 0 ? (t % 2 === 0 ? 1 : -1) * Math.min(1.1, 0.25 + f.shake * 0.06) : 0;
  ctx.translate(f.x + shakeX, f.y);
  ctx.scale(f.facing, 1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = o.alpha ?? 1;

  const limbW = L.limb * 2;
  const moving = Math.max(-1.5, Math.min(1.5, (f.vx + f.kbx) * f.facing));

  // Behind the body: tail, scarf, ponytail. They trail behind the body, so a mirrored frame flips them too.
  // On the ground they rest on the floor instead of hanging through it.
  const back = p.sx < 0 ? -1 : 1;
  const floor = f.grounded ? 0 : -Infinity;
  for (const part of L.parts) {
    if (part.kind === 'tail') drawTail(ctx, j, part.len, col, t, moving, back, floor);
    if (part.kind === 'scarf') drawScarf(ctx, j, part.len, col, t, moving, f.vy + f.kby, back, floor);
    if (part.kind === 'ponytail') drawPonytail(ctx, j, part.len, col, t, moving, f.vy + f.kby, back, floor);
  }

  // Far arm and leg.
  limb(ctx, j.shoulderF, j.elbowF, j.handF, limbW * 0.92, far(col.sleeve), far(col.skin));
  circle(ctx, j.handF.x, j.handF.y, L.hand * (L.parts.some((q) => q.kind === 'gloves') ? 1.2 : 1), far(col.glove));
  limb(ctx, j.hipF, j.kneeF, j.footF, limbW * 1.05, far(col.pants), far(col.pants), limbW * 0.92);
  foot(ctx, j.footF, j.toeF, L.foot, far(col.boot));

  // Body.
  torso(ctx, j, L.chest, L.waist, col.main, col.light);
  if (L.parts.some((q) => q.kind === 'cracks')) drawCracks(ctx, j, col.glow, t);
  if (L.parts.some((q) => q.kind === 'belt')) drawBelt(ctx, j, L.waist, col.dark, col.accent);

  // Near leg.
  limb(ctx, j.hipN, j.kneeN, j.footN, limbW * 1.05, col.pants, col.pants, limbW * 0.92);
  foot(ctx, j.footN, j.toeN, L.foot, col.boot);

  // Head.
  drawHead(ctx, f, j, col, t, moving, o.tint);

  // Near arm (and weapon).
  const sword = L.parts.some((q) => q.kind === 'sword');
  if (sword) drawSword(ctx, j, p, col, f);
  limb(ctx, j.shoulderN, j.elbowN, j.handN, limbW * 0.92, col.sleeve, col.skin);
  circle(ctx, j.handN.x, j.handN.y, L.hand * (L.parts.some((q) => q.kind === 'gloves') ? 1.2 : 1), col.glove);
  for (const part of L.parts) if (part.kind === 'shoulders') drawPads(ctx, j, part.size, col);

  ctx.restore();
  void forearmAngle;
}

function drawHead(ctx: Ctx, f: Fighter, j: Joints, c: Colors, t: number, moving: number, tint: string | null | undefined): void {
  const L = f.char.look;
  const R = f.char.rig.headR;
  const a = j.headAng * DEG;
  const fwd = f.display.sx < 0 ? -1 : 1;
  // Head axis: up = (sin a, cos a), forward = (cos a, -sin a)
  const ux = Math.sin(a);
  const uy = Math.cos(a);
  const fx = Math.cos(a) * fwd;
  const fy = -Math.sin(a) * fwd;
  const hx = j.head.x;
  const hy = j.head.y;
  const at = (fw: number, up: number): Pt => ({ x: hx + fx * fw * R + ux * up * R, y: hy + fy * fw * R + uy * up * R });

  for (const part of L.parts) {
    if (part.kind === 'spikes') drawSpikes(ctx, at, part.n, part.len, c[part.color === 'main' ? 'main' : part.color === 'dark' ? 'dark' : part.color === 'light' ? 'light' : 'accent'], c.glow, t, R, moving);
    if (part.kind === 'ears') drawEars(ctx, at, part.len, c, R);
  }

  // Skull.
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(-a);
  const w = L.head === 'wide' ? 1.15 : L.head === 'tall' ? 0.9 : L.head === 'block' ? 1.08 : 1;
  const h = L.head === 'tall' ? 1.12 : L.head === 'block' ? 0.95 : 1;
  ctx.beginPath();
  if (L.head === 'block') {
    const rr = R * 0.45;
    roundRect(ctx, -R * w, -R * h, R * 2 * w, R * 2 * h, rr);
  } else ctx.ellipse(0, 0, R * w, R * h, 0, 0, Math.PI * 2);
  ctx.lineWidth = OUT * 2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.fillStyle = c.skin;
  ctx.fill();
  // Cheek shading on the back half.
  ctx.beginPath();
  ctx.ellipse(-R * 0.35 * fwd * w, -R * 0.1, R * 0.62 * w, R * 0.86 * h, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  ctx.fill();
  ctx.restore();

  // Hair cap for spiky heads.
  const spikes = L.parts.find((p) => p.kind === 'spikes');
  if (spikes) {
    const hc = c[spikes.color === 'main' ? 'main' : spikes.color === 'dark' ? 'dark' : spikes.color === 'light' ? 'light' : 'accent'];
    ctx.beginPath();
    const p0 = at(0.95, 0.35);
    ctx.moveTo(p0.x, p0.y);
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const ang = (-0.15 + (i / steps) * 1.35) * Math.PI; // from front-top over the back
      const q = at(Math.cos(ang) * 1.04, Math.sin(ang) * 1.04);
      ctx.lineTo(q.x, q.y);
    }
    const p1 = at(-0.3, -0.2);
    ctx.lineTo(p1.x, p1.y);
    const p2 = at(0.35, 0.45);
    ctx.lineTo(p2.x, p2.y);
    ctx.closePath();
    ctx.lineWidth = OUT * 2;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.fillStyle = hc;
    ctx.fill();
  }

  for (const part of L.parts) {
    if (part.kind === 'band') drawBand(ctx, at, c, t, moving, R);
    if (part.kind === 'visor') drawVisor(ctx, at, c);
  }

  drawFace(ctx, f, at, c, R, fwd, tint);
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawFace(ctx: Ctx, f: Fighter, at: (fw: number, up: number) => Pt, c: Colors, R: number, fwd: number, tint: string | null | undefined): void {
  const L = f.char.look;
  const face = f.display.face;
  const eye = at(0.5, 0.1);
  const eye2 = at(0.08, 0.12);
  const er = R * 0.2;
  const ink = tint ? OUTLINE : OUTLINE;
  ctx.lineWidth = R * 0.11;
  ctx.strokeStyle = ink;
  if (L.eyes === 'visor') {
    // Visor covers the eyes; a glowing slit shows mood.
    const a = at(0.15, 0.18);
    const b = at(0.92, 0.12);
    strokePath(ctx, [a, b], R * 0.22, face === 'hurt' ? '#ff4060' : c.glow);
  } else if (face === 'closed' || face === 'hurt') {
    for (const e of [eye, eye2]) {
      ctx.beginPath();
      if (face === 'hurt') {
        ctx.moveTo(e.x - er, e.y + er);
        ctx.lineTo(e.x + er, e.y - er);
        ctx.moveTo(e.x - er, e.y - er);
        ctx.lineTo(e.x + er, e.y + er);
      } else {
        ctx.moveTo(e.x - er, e.y);
        ctx.lineTo(e.x + er, e.y);
      }
      ctx.stroke();
    }
  } else if (face === 'dizzy') {
    for (const e of [eye, eye2]) {
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const ang = i * 0.9 + f.idleT * 0.3;
        const rr = (er * 1.2 * i) / 12;
        const x = e.x + Math.cos(ang) * rr;
        const y = e.y + Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else {
    const squint = face === 'focus' || L.eyes === 'fierce' ? 0.72 : 1;
    for (const [e, k] of [[eye, 1], [eye2, 0.82]] as const) {
      ctx.beginPath();
      ctx.ellipse(e.x, e.y, er * 0.9 * k, er * 1.25 * squint, 0, 0, Math.PI * 2);
      ctx.fillStyle = L.eyes === 'glow' ? c.glow : '#ffffff';
      ctx.fill();
      ctx.lineWidth = R * 0.07;
      ctx.stroke();
      if (L.eyes !== 'glow') {
        ctx.beginPath();
        ctx.ellipse(e.x + fwd * er * 0.25 * f.facing * f.facing, e.y, er * 0.45 * k, er * 0.7 * squint, 0, 0, Math.PI * 2);
        ctx.fillStyle = c.eye;
        ctx.fill();
      }
    }
    if (L.eyes === 'fierce' || face === 'focus' || face === 'shout') {
      // Angry brows.
      const b1 = at(0.25, 0.42);
      const b2 = at(0.78, 0.3);
      strokePath(ctx, [b1, b2], R * 0.13, ink);
    }
  }
  // Mouth.
  if (face === 'shout') {
    const m = at(0.62, -0.42);
    ctx.beginPath();
    ctx.ellipse(m.x, m.y, R * 0.2, R * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#5a1020';
    ctx.fill();
    ctx.lineWidth = R * 0.07;
    ctx.stroke();
  } else if (face === 'hurt') {
    const m1 = at(0.4, -0.45);
    const m2 = at(0.8, -0.38);
    strokePath(ctx, [m1, at(0.6, -0.3), m2], R * 0.08, ink);
  } else {
    const m1 = at(0.45, -0.42);
    const m2 = at(0.78, -0.36);
    strokePath(ctx, [m1, m2], R * 0.08, ink);
  }
}

function drawSpikes(ctx: Ctx, at: (fw: number, up: number) => Pt, n: number, len: number, color: string, glow: string, t: number, R: number, moving: number): void {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    const ang = (0.42 + k * 0.62) * Math.PI; // top-front to back
    const base = at(Math.cos(ang) * 0.92, Math.sin(ang) * 0.92);
    const flick = 1 + Math.sin(t * 0.35 + i * 1.7) * 0.12;
    const l = (len / R) * flick * (0.75 + 0.25 * Math.sin(k * Math.PI));
    const tipAng = ang + 0.28 + moving * 0.05;
    const tip = at(Math.cos(tipAng) * (1 + l) - moving * 0.25, Math.sin(tipAng) * (1 + l));
    const w = 0.42;
    const b1 = at(Math.cos(ang - w) * 0.9, Math.sin(ang - w) * 0.9);
    const b2 = at(Math.cos(ang + w) * 0.9, Math.sin(ang + w) * 0.9);
    ctx.moveTo(b1.x, b1.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.lineTo(base.x, base.y);
  }
  ctx.closePath();
  ctx.lineWidth = OUT * 2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha *= 0.35;
  ctx.fillStyle = glow;
  ctx.fill();
  ctx.globalAlpha /= 0.35;
}

function drawEars(ctx: Ctx, at: (fw: number, up: number) => Pt, len: number, c: Colors, R: number): void {
  for (const [fw, k] of [[0.15, 1], [-0.45, 0.85]] as const) {
    const b1 = at(fw - 0.32, 0.8);
    const b2 = at(fw + 0.32, 0.82);
    const tip = at(fw - 0.1, 1 + (len / R) * k);
    ctx.beginPath();
    ctx.moveTo(b1.x, b1.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.closePath();
    ctx.lineWidth = OUT * 2;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.fillStyle = k < 1 ? shade(c.main, 0.75) : c.main;
    ctx.fill();
    const i1 = at(fw - 0.15, 0.95);
    const i2 = at(fw + 0.15, 0.96);
    const it = at(fw - 0.08, 1 + (len / R) * k * 0.7);
    ctx.beginPath();
    ctx.moveTo(i1.x, i1.y);
    ctx.lineTo(it.x, it.y);
    ctx.lineTo(i2.x, i2.y);
    ctx.closePath();
    ctx.fillStyle = c.light;
    ctx.fill();
  }
}

function drawBand(ctx: Ctx, at: (fw: number, up: number) => Pt, c: Colors, t: number, moving: number, R: number): void {
  const a = at(0.98, 0.3);
  const b = at(-0.98, 0.42);
  strokePath(ctx, [a, b], R * 0.34 + OUT * 2, OUTLINE);
  strokePath(ctx, [a, b], R * 0.34, c.main);
  // Tails flowing behind.
  const knot = at(-0.95, 0.4);
  for (const k of [0, 1]) {
    const pts: Pt[] = [knot];
    for (let i = 1; i <= 4; i++) {
      const wave = Math.sin(t * 0.25 + i * 0.9 + k * 2) * 0.25 * i;
      pts.push({ x: knot.x - i * R * 0.42 * (1 + Math.abs(moving) * 0.3), y: knot.y - i * R * (0.12 + k * 0.1) + wave });
    }
    strokePath(ctx, pts, R * 0.22 + OUT * 2, OUTLINE);
    strokePath(ctx, pts, R * 0.22, c.main);
  }
}

function drawVisor(ctx: Ctx, at: (fw: number, up: number) => Pt, c: Colors): void {
  const a = at(0.1, 0.2);
  const b = at(1.02, 0.12);
  void c;
  strokePath(ctx, [a, b], 1.3 + OUT * 2, OUTLINE);
  strokePath(ctx, [a, b], 1.3, '#1a2233');
}

function drawBelt(ctx: Ctx, j: Joints, waist: number, dark: string, accent: string): void {
  const ax = j.neck.x - j.hip.x;
  const ay = j.neck.y - j.hip.y;
  const len = Math.hypot(ax, ay) || 1;
  const px = -ay / len;
  const py = ax / len;
  const cx = j.hip.x + (ax / len) * 0.35;
  const cy = j.hip.y + (ay / len) * 0.35;
  const a = { x: cx + px * waist * 1.05, y: cy + py * waist * 1.05 };
  const b = { x: cx - px * waist * 1.05, y: cy - py * waist * 1.05 };
  strokePath(ctx, [a, b], 0.8 + OUT * 2, OUTLINE);
  strokePath(ctx, [a, b], 0.8, dark);
  const buckle = { x: cx - px * waist * 0.6, y: cy - py * waist * 0.6 };
  circle(ctx, buckle.x, buckle.y, 0.42, accent, false);
}

function drawCracks(ctx: Ctx, j: Joints, glow: string, t: number): void {
  const pulse = 0.6 + Math.sin(t * 0.08) * 0.25;
  ctx.globalAlpha *= pulse;
  const m = (k: number, side: number): Pt => ({ x: j.hip.x + (j.neck.x - j.hip.x) * k + side, y: j.hip.y + (j.neck.y - j.hip.y) * k });
  strokePath(ctx, [m(0.2, 0.4), m(0.45, -0.3), m(0.6, 0.5), m(0.85, 0)], 0.32, glow);
  strokePath(ctx, [m(0.5, -0.9), m(0.62, -0.3)], 0.25, glow);
  ctx.globalAlpha /= pulse;
}

function drawPads(ctx: Ctx, j: Joints, size: number, c: Colors): void {
  ctx.beginPath();
  ctx.ellipse(j.shoulderN.x, j.shoulderN.y, size * 1.15, size * 0.95, 0, 0, Math.PI * 2);
  ctx.lineWidth = OUT * 2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.fillStyle = shade(c.main, 0.85);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(j.shoulderN.x + size * 0.2, j.shoulderN.y + size * 0.3, size * 0.5, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fill();
}

function drawTail(ctx: Ctx, j: Joints, len: number, c: Colors, t: number, moving: number, back: number, floor: number): void {
  const base = { x: j.hip.x - 0.8 * back, y: j.hip.y + 0.4 };
  const pts: Pt[] = [base];
  const lo = floor + 1.2 + OUT;
  for (let i = 1; i <= 5; i++) {
    const k = i / 5;
    const sway = Math.sin(t * 0.12 + k * 2.4) * 0.6 * k;
    pts.push({ x: base.x - back * k * len * (0.75 + Math.abs(moving) * 0.2), y: Math.max(lo, base.y + Math.sin(k * 2.2) * len * 0.35 + sway) });
  }
  strokePath(ctx, pts, 2.4 + OUT * 2, OUTLINE);
  strokePath(ctx, pts, 2.4, c.main);
  strokePath(ctx, pts.slice(3), 2.0, c.light);
}

function drawScarf(ctx: Ctx, j: Joints, len: number, c: Colors, t: number, moving: number, vy: number, back: number, floor: number): void {
  const base = { x: j.neck.x - 0.2 * back, y: j.neck.y - 0.3 };
  const knot = [{ x: base.x + 1.1 * back, y: base.y }, { x: base.x - 0.9 * back, y: base.y - 0.1 }];
  strokePath(ctx, knot, 1.4 + OUT * 2, OUTLINE);
  strokePath(ctx, knot, 1.4, c.accent);
  const pts: Pt[] = [base];
  const lift = Math.max(-1, Math.min(1, -vy * 0.4));
  const lo = floor + 0.6 + OUT;
  for (let i = 1; i <= 6; i++) {
    const k = i / 6;
    const wave = Math.sin(t * 0.3 - i * 0.8) * 0.7 * k;
    pts.push({ x: base.x - back * k * len * (0.6 + Math.abs(moving) * 0.35), y: Math.max(lo, base.y - k * len * 0.25 + wave + lift * k * 2) });
  }
  strokePath(ctx, pts, 1.2 + OUT * 2, OUTLINE);
  strokePath(ctx, pts, 1.2, c.accent);
}

function drawPonytail(ctx: Ctx, j: Joints, len: number, c: Colors, t: number, moving: number, vy: number, back: number, floor: number): void {
  const R = 2.3;
  const a = j.headAng * DEG;
  const base = { x: j.head.x + back * (-Math.cos(a) * R * 0.9 + Math.sin(a) * R * 0.3), y: j.head.y + Math.sin(a) * R * 0.9 + Math.cos(a) * R * 0.3 };
  const pts: Pt[] = [base];
  const lift = Math.max(-1, Math.min(1, -vy * 0.5));
  const lo = floor + 0.95 + OUT;
  for (let i = 1; i <= 5; i++) {
    const k = i / 5;
    const wave = Math.sin(t * 0.18 - i * 0.7) * 0.5 * k;
    pts.push({ x: base.x - back * k * len * (0.45 + Math.abs(moving) * 0.3), y: Math.max(lo, base.y - k * len * 0.75 + wave + lift * k * 2.5) });
  }
  strokePath(ctx, pts, 1.9 + OUT * 2, OUTLINE);
  strokePath(ctx, pts, 1.9, c.accent);
}

function drawSword(ctx: Ctx, j: Joints, p: { w: number }, c: Colors, f: Fighter): void {
  const a = j.wpn;
  const b = j.wpnTip;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  void p;
  // Glow.
  const g = f.state === 'attack' ? 0.55 : 0.25;
  ctx.globalAlpha *= g;
  strokePath(ctx, [{ x: a.x + ux * 1.2, y: a.y + uy * 1.2 }, b], 2.2, c.glow);
  ctx.globalAlpha /= g;
  // Blade.
  const w0 = 0.55;
  ctx.beginPath();
  ctx.moveTo(a.x + ux * 1.0 + px * w0, a.y + uy * 1.0 + py * w0);
  ctx.lineTo(b.x - ux * 1.2 + px * w0 * 0.7, b.y - uy * 1.2 + py * w0 * 0.7);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(b.x - ux * 1.2 - px * w0 * 0.7, b.y - uy * 1.2 - py * w0 * 0.7);
  ctx.lineTo(a.x + ux * 1.0 - px * w0, a.y + uy * 1.0 - py * w0);
  ctx.closePath();
  ctx.lineWidth = OUT * 1.6;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.fillStyle = mix('#e9f3ff', c.glow, 0.25);
  ctx.fill();
  strokePath(ctx, [{ x: a.x + ux * 1.2 + px * 0.15, y: a.y + uy * 1.2 + py * 0.15 }, { x: b.x - ux * 1.3, y: b.y - uy * 1.3 }], 0.18, '#ffffff');
  // Guard and grip.
  const gA = { x: a.x + ux * 0.9 + px * 1.3, y: a.y + uy * 0.9 + py * 1.3 };
  const gB = { x: a.x + ux * 0.9 - px * 1.3, y: a.y + uy * 0.9 - py * 1.3 };
  strokePath(ctx, [gA, gB], 0.65 + OUT * 2, OUTLINE);
  strokePath(ctx, [gA, gB], 0.65, c.accent);
  const grip = { x: a.x - ux * 0.9, y: a.y - uy * 0.9 };
  strokePath(ctx, [grip, { x: a.x + ux * 0.8, y: a.y + uy * 0.8 }], 0.55 + OUT * 2, OUTLINE);
  strokePath(ctx, [grip, { x: a.x + ux * 0.8, y: a.y + uy * 0.8 }], 0.55, c.dark);
}

/** Shield bubble. */
export function drawShield(ctx: Ctx, f: Fighter, t: number, color?: string): void {
  const hp = Math.max(0, f.shield) / 50;
  const R = f.attrs.shieldR * (0.32 + 0.68 * hp);
  const cx = f.x;
  const cy = f.y + f.attrs.height * 0.52;
  const glow = color ?? f.palette.glow;
  const stun = f.state === 'shieldStun';
  const grad = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
  grad.addColorStop(0, rgba(glow, stun ? 0.35 : 0.12));
  grad.addColorStop(0.85, rgba(glow, stun ? 0.55 : 0.32));
  grad.addColorStop(1, rgba(glow, 0.7));
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 0.45;
  ctx.strokeStyle = stun ? '#ffffff' : rgba(glow, 0.9);
  ctx.stroke();
  // Sheen.
  ctx.beginPath();
  ctx.arc(cx - R * 0.3, cy + R * 0.35, R * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255,255,255,${0.12 + 0.05 * Math.sin(t * 0.2)})`;
  ctx.fill();
}

/** Debug: hurtboxes (yellow) and hitboxes (red). */
export function drawBoxes(ctx: Ctx, f: Fighter, body = true): void {
  ctx.save();
  ctx.lineCap = 'round';
  if (body && !f.isIntangible()) {
    ctx.globalAlpha = 0.35;
    for (const c of f.hurtboxes()) {
      ctx.beginPath();
      ctx.moveTo(c.ax, c.ay);
      ctx.lineTo(c.bx + 0.001, c.by);
      ctx.lineWidth = c.r * 2;
      ctx.strokeStyle = '#ffd400';
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 0.55;
  for (const h of f.active) {
    ctx.beginPath();
    ctx.moveTo(h.px, h.py);
    ctx.lineTo(h.x + 0.001, h.y);
    ctx.lineWidth = h.def.r * 2;
    ctx.strokeStyle = h.def.grab ? '#b04dff' : h.def.sweet ? '#ff2a6a' : '#ff3b30';
    ctx.stroke();
  }
  ctx.restore();
}
