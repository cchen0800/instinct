import type { Projectile } from '../sim/match.ts';

/** Render Flare's projectiles with volumetric blue-cyan-white plasma core, magenta trailing licks, and sparks. */
export function drawFlareShot(ctx: CanvasRenderingContext2D, p: Projectile, t: number): void {
  const missile = p.def.look === 'shell';
  const r = p.def.r;
  const speed = Math.hypot(p.vx, p.vy);
  const angle = Math.atan2(p.vy, p.vx);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);
  ctx.scale(r, r);

  // Outer volumetric royal-blue to cyan radial bloom
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 2.75);
  halo.addColorStop(0.0, '#ffffff');
  halo.addColorStop(0.28, '#8bf3ffff');
  halo.addColorStop(0.52, '#1f98ffcc');
  halo.addColorStop(0.75, '#4622ff66');
  halo.addColorStop(1.0, '#2104ff00');
  ctx.fillStyle = halo;
  ctx.fillRect(-2.75, -2.75, 5.5, 5.5);

  if (missile || speed > 0.2) {
    const len = missile ? 6.2 : 3.2;
    const tail = ctx.createLinearGradient(-len, 0, 0.2, 0);
    tail.addColorStop(0.0, '#ff197600');
    tail.addColorStop(0.24, '#e61c72bb');
    tail.addColorStop(0.52, '#3a34ffdd');
    tail.addColorStop(0.76, '#28d8ff');
    tail.addColorStop(0.92, '#d8ffff');
    tail.addColorStop(1.0, '#ffffff');
    ctx.fillStyle = tail;
    // Five layered turbulent flame tongues trailing behind the projectile
    for (let i = -2; i <= 2; i++) {
      const spread = 0.34 * i;
      const sway = (0.36 + 0.14 * Math.abs(i)) * Math.sin(0.42 * t + 2.3 * i);
      const tLen = len - Math.abs(i) * (missile ? 0.72 : 0.38);
      const half = missile ? 0.42 - Math.abs(i) * 0.05 : 0.34 - Math.abs(i) * 0.04;
      ctx.beginPath();
      ctx.moveTo(0.15, spread - half);
      ctx.quadraticCurveTo(-tLen * 0.38, spread - half * 0.55 + sway * 0.4, -tLen, spread + sway);
      ctx.quadraticCurveTo(-tLen * 0.38, spread + half * 0.55 + sway * 0.4, 0.15, spread + half);
      ctx.closePath();
      ctx.fill();
    }

    // Bright incandescent inner core streak
    const coreGrad = ctx.createLinearGradient(-len * 0.48, 0, 0.5, 0);
    coreGrad.addColorStop(0, '#5ef2ff00');
    coreGrad.addColorStop(0.5, '#a8ffffcc');
    coreGrad.addColorStop(1, '#ffffff');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.ellipse(-len * 0.16, 0, len * 0.28, missile ? 0.26 : 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Small glowing trailing sparks
    for (let s = 0; s < 5; s++) {
      const u = ((t * 0.11 + s * 0.21) % 1);
      const sx = -0.6 - u * len * 0.9;
      const sy = Math.sin(s * 5.7 + u * 6.0) * (0.55 + 0.45 * u);
      ctx.fillStyle = u > 0.55 ? `rgba(255,64,148,${(1 - u) * 0.9})` : `rgba(128,238,255,${(1 - u) * 0.95})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 0.12 * (1 - u * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Projectile body
  ctx.fillStyle = missile ? '#ffffff' : '#0b0624';
  ctx.strokeStyle = '#c8ffff';
  ctx.lineWidth = 0.15;
  ctx.beginPath();
  ctx.ellipse(0, 0, missile ? 1.52 : 0.94, missile ? 0.50 : 0.88, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!missile) {
    ctx.rotate(-angle);
    const blink = Math.floor(p.age / (p.life < 40 ? 4 : 10)) % 2 === 0;
    ctx.fillStyle = blink ? '#ff2d60' : '#409cff';
    ctx.beginPath();
    ctx.arc(0, 0.30, 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-0.08, 0.22, 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
