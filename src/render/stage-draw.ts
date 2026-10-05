// Stage art: parallax backgrounds per theme and the fighting platforms themselves.
import type { Stage, StageTheme } from '../sim/stage.ts';
import { Rng } from '../sim/rng.ts';
import type { Camera } from './camera.ts';
import { rgba } from './colors.ts';

type Ctx = CanvasRenderingContext2D;

interface ThemeArt {
  sky: [number, string][];
  far: string;
  near: string;
  edge: string;
  top: string;
  body1: string;
  body2: string;
  plat: string;
  platTop: string;
  accent: string;
}

export const THEMES: Record<StageTheme, ThemeArt> = {
  dusk: {
    sky: [[0, '#140c33'], [0.38, '#4b2266'], [0.66, '#c2477a'], [0.82, '#ff8a5c'], [1, '#ffc27a']],
    far: '#3a1f57', near: '#22123a', edge: '#ffd9a0', top: '#f4c78f', body1: '#4a2b5c', body2: '#160c26', plat: '#5d3d7c', platTop: '#ffd9a0', accent: '#ffb36b',
  },
  void: {
    sky: [[0, '#02020a'], [0.5, '#090d2a'], [0.85, '#1c1250'], [1, '#2a1660']],
    far: '#120e33', near: '#0b0a22', edge: '#7ff6ff', top: '#bff9ff', body1: '#1d2140', body2: '#07081a', plat: '#2a3060', platTop: '#7ff6ff', accent: '#6ef3ff',
  },
  city: {
    sky: [[0, '#070b22'], [0.45, '#152154'], [0.8, '#2f3170'], [1, '#5a3f7a']],
    far: '#121a3d', near: '#0b1030', edge: '#ffd27a', top: '#c9d1ef', body1: '#3a3f58', body2: '#14172a', plat: '#4a5274', platTop: '#ffe08a', accent: '#ffd27a',
  },
  forge: {
    sky: [[0, '#080303'], [0.5, '#220806'], [0.85, '#4a1208'], [1, '#7a2208']],
    far: '#1c0806', near: '#120403', edge: '#ff8a3a', top: '#c8a08a', body1: '#3a2a26', body2: '#120a08', plat: '#4a3630', platTop: '#ff9a4a', accent: '#ff6a1a',
  },
  grid: {
    sky: [[0, '#1b2433'], [1, '#2a3648']],
    far: '#243044', near: '#1f2a3b', edge: '#8fe3c0', top: '#dfe7ee', body1: '#44546a', body2: '#1a2230', plat: '#55667e', platTop: '#8fe3c0', accent: '#33d17a',
  },
};

interface Deco {
  stars: [number, number, number][];
  far: [number, number][];
  near: [number, number][];
  buildings: { x: number; w: number; h: number; lit: number[] }[];
  buildingsNear: { x: number; w: number; h: number; lit: number[] }[];
}

const decoCache = new Map<StageTheme, Deco>();

function deco(theme: StageTheme): Deco {
  let d = decoCache.get(theme);
  if (d) return d;
  const r = new Rng(theme.length * 977 + 13);
  const stars: [number, number, number][] = [];
  for (let i = 0; i < 260; i++) stars.push([r.range(-600, 600), r.range(-100, 420), r.range(0.15, 0.6)]);
  const ridge = (n: number, base: number, amp: number, span: number): [number, number][] => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const x = -span + (i / n) * span * 2;
      pts.push([x, base + Math.sin(i * 1.7) * amp * 0.4 + r.range(0, amp)]);
    }
    return pts;
  };
  const bld = (n: number, minH: number, maxH: number, span: number) => {
    const out: { x: number; w: number; h: number; lit: number[] }[] = [];
    let x = -span;
    while (x < span && out.length < n) {
      const w = r.range(14, 34);
      const h = r.range(minH, maxH);
      const lit: number[] = [];
      for (let i = 0; i < 40; i++) lit.push(r.chance(0.42) ? r.range(0.4, 1) : 0);
      out.push({ x, w, h, lit });
      x += w + r.range(2, 8);
    }
    return out;
  };
  d = {
    stars,
    far: ridge(26, -40, 70, 520),
    near: ridge(20, -70, 60, 420),
    buildings: bld(60, 60, 170, 560),
    buildingsNear: bld(40, 40, 120, 420),
  };
  decoCache.set(theme, d);
  return d;
}

function layer(ctx: Ctx, cam: Camera, W: number, H: number, dpr: number, k: number): void {
  const z = cam.zoom * (0.32 + 0.68 * k) * dpr;
  const ox = (W / 2 + cam.sx * k) * dpr - cam.x * k * z;
  const oy = (H / 2 + cam.sy * k) * dpr + cam.y * k * z;
  ctx.setTransform(z, 0, 0, -z, ox, oy);
}

function ridgePath(ctx: Ctx, pts: [number, number][], bottom: number): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], bottom);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(pts[pts.length - 1][0], bottom);
  ctx.closePath();
}

export function drawBackground(ctx: Ctx, theme: StageTheme, cam: Camera, W: number, H: number, dpr: number, t: number): void {
  const art = THEMES[theme];
  const d = deco(theme);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  for (const [s, c] of art.sky) g.addColorStop(s, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (theme === 'void' || theme === 'city') {
    layer(ctx, cam, W, H, dpr, 0.04);
    for (const [x, y, s] of d.stars) {
      const tw = 0.55 + 0.45 * Math.sin(t * 0.04 + x * 0.37 + y);
      ctx.globalAlpha = tw * (theme === 'city' ? 0.5 : 0.9);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, s * 1.6, s * 1.6);
    }
    ctx.globalAlpha = 1;
  }

  if (theme === 'dusk') {
    layer(ctx, cam, W, H, dpr, 0.05);
    const sun = ctx.createRadialGradient(0, 20, 4, 0, 20, 120);
    sun.addColorStop(0, 'rgba(255,240,200,1)');
    sun.addColorStop(0.25, 'rgba(255,190,120,0.75)');
    sun.addColorStop(1, 'rgba(255,120,90,0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(0, 20, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(0, 20, 26, 0, Math.PI * 2);
    ctx.fill();
    // Cloud bands.
    for (let i = 0; i < 6; i++) {
      const y = 60 + i * 26;
      const x = ((t * 0.03 * (1 + i * 0.3) + i * 140) % 900) - 450;
      ctx.fillStyle = rgba('#ffd3b0', 0.08 + i * 0.015);
      ctx.beginPath();
      ctx.ellipse(x, y, 120 + i * 20, 7 + i, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (theme === 'void') {
    layer(ctx, cam, W, H, dpr, 0.08);
    for (const [x, y, r, c] of [[-180, 120, 160, '#5b2bd0'], [220, 60, 190, '#0fb3c9'], [40, 220, 120, '#c02a9b']] as const) {
      const n = ctx.createRadialGradient(x, y, 0, x, y, r);
      n.addColorStop(0, rgba(c, 0.32));
      n.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = n;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Planet horizon.
    layer(ctx, cam, W, H, dpr, 0.12);
    const pg = ctx.createRadialGradient(0, -900, 820, 0, -900, 900);
    pg.addColorStop(0, '#1a1a4a');
    pg.addColorStop(0.9, '#3a2a8a');
    pg.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(0, -900, 900, 0, Math.PI * 2);
    ctx.fill();
  }

  if (theme === 'dusk' || theme === 'forge') {
    layer(ctx, cam, W, H, dpr, 0.16);
    ctx.fillStyle = art.far;
    ridgePath(ctx, d.far, -400);
    ctx.fill();
    layer(ctx, cam, W, H, dpr, 0.34);
    ctx.fillStyle = art.near;
    ridgePath(ctx, d.near, -400);
    ctx.fill();
  }

  if (theme === 'city') {
    layer(ctx, cam, W, H, dpr, 0.05);
    ctx.fillStyle = '#f3efe0';
    ctx.beginPath();
    ctx.arc(160, 170, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(243,239,224,0.08)';
    ctx.beginPath();
    ctx.arc(160, 170, 60, 0, Math.PI * 2);
    ctx.fill();
    drawBuildings(ctx, cam, W, H, dpr, 0.16, d.buildings, art.far, -150, 0.5);
    drawBuildings(ctx, cam, W, H, dpr, 0.36, d.buildingsNear, art.near, -160, 0.85);
  }

  if (theme === 'forge') {
    layer(ctx, cam, W, H, dpr, 0.5);
    // Rising embers.
    for (let i = 0; i < 70; i++) {
      const x = ((i * 97.3) % 600) - 300 + Math.sin(t * 0.01 + i) * 8;
      const y = -140 + ((t * (0.25 + (i % 7) * 0.05) + i * 53) % 360);
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 0.1 + i);
      ctx.fillStyle = i % 3 ? '#ff8a2a' : '#ffd060';
      ctx.fillRect(x, y, 1.2, 1.2);
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const lava = ctx.createLinearGradient(0, H * 0.7, 0, H);
    lava.addColorStop(0, 'rgba(255,90,20,0)');
    lava.addColorStop(1, `rgba(255,110,30,${0.45 + 0.08 * Math.sin(t * 0.05)})`);
    ctx.fillStyle = lava;
    ctx.fillRect(0, H * 0.7, W, H * 0.3);
  }
}

function drawBuildings(ctx: Ctx, cam: Camera, W: number, H: number, dpr: number, k: number, list: Deco['buildings'], color: string, base: number, bright: number): void {
  layer(ctx, cam, W, H, dpr, k);
  for (const b of list) {
    ctx.fillStyle = color;
    const top = b.h;
    ctx.fillRect(b.x, base, b.w, top - base);
    const cols = Math.floor(b.w / 5);
    let li = 0;
    for (let y = top - 6; y > base + 4; y -= 7) {
      for (let c = 0; c < cols; c++) {
        const v = b.lit[li++ % b.lit.length];
        if (!v) continue;
        ctx.fillStyle = `rgba(255,214,140,${v * 0.55 * bright})`;
        ctx.fillRect(b.x + 1.5 + c * 5, y, 2.2, 3);
      }
    }
  }
}

export function drawStage(ctx: Ctx, stage: Stage, t: number): void {
  const art = THEMES[stage.def.theme];
  for (const s of stage.def.solids) {
    const w = s.x2 - s.x1;
    const depth = s.top - s.bottom;
    // Body: tapered island.
    ctx.beginPath();
    ctx.moveTo(s.x1, s.top);
    ctx.lineTo(s.x2, s.top);
    ctx.lineTo(s.x2 - 2, s.top - depth * 0.35);
    ctx.lineTo(s.x2 - w * 0.16, s.bottom);
    ctx.quadraticCurveTo(s.x1 + w / 2, s.bottom - depth * 0.9, s.x1 + w * 0.16, s.bottom);
    ctx.lineTo(s.x1 + 2, s.top - depth * 0.35);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, s.top, 0, s.bottom - depth);
    g.addColorStop(0, art.body1);
    g.addColorStop(1, art.body2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.stroke();
    // Glowing seams.
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = 0.35 + 0.1 * Math.sin(t * 0.05);
    ctx.strokeStyle = art.accent;
    ctx.lineWidth = 0.35;
    for (let i = 1; i < 6; i++) {
      const y = s.top - (depth * i) / 4;
      ctx.beginPath();
      ctx.moveTo(s.x1, y);
      for (let x = s.x1; x <= s.x2; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.2 + i) * 0.8);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    // Top surface.
    ctx.fillStyle = art.top;
    ctx.fillRect(s.x1, s.top - 1.6, w, 1.6);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(s.x1, s.top - 1.6, w, 0.4);
    // Edge glow line.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(art.edge, 0.85);
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.top);
    ctx.lineTo(s.x2, s.top);
    ctx.stroke();
    const lg = ctx.createLinearGradient(0, s.top, 0, s.top + 6);
    lg.addColorStop(0, rgba(art.edge, 0.22));
    lg.addColorStop(1, rgba(art.edge, 0));
    ctx.fillStyle = lg;
    ctx.fillRect(s.x1, s.top, w, 6);
    ctx.restore();
    // Ledge markers.
    for (const x of [s.x1, s.x2]) {
      ctx.fillStyle = art.accent;
      ctx.beginPath();
      ctx.arc(x, s.top - 0.8, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const p of stage.plats) {
    const w = p.x2 - p.x1;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(p.x1 + 1, p.y - 2.6, w - 2, 1);
    ctx.fillStyle = art.plat;
    ctx.beginPath();
    ctx.moveTo(p.x1, p.y);
    ctx.lineTo(p.x2, p.y);
    ctx.lineTo(p.x2 - 1.5, p.y - 2);
    ctx.lineTo(p.x1 + 1.5, p.y - 2);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(art.platTop, 0.9);
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(p.x1, p.y);
    ctx.lineTo(p.x2, p.y);
    ctx.stroke();
    const lg = ctx.createLinearGradient(0, p.y, 0, p.y + 3);
    lg.addColorStop(0, rgba(art.platTop, 0.18));
    lg.addColorStop(1, rgba(art.platTop, 0));
    ctx.fillStyle = lg;
    ctx.fillRect(p.x1, p.y, w, 3);
    ctx.restore();
  }
}

/** Revival platform under a respawning fighter. */
export function drawRespawnPlatform(ctx: Ctx, x: number, y: number, color: string, t: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, 8);
  g.addColorStop(0, rgba(color, 0.7));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y - 0.2, 8, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba('#ffffff', 0.7 + 0.3 * Math.sin(t * 0.2));
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.ellipse(x, y, 6, 1.4, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
