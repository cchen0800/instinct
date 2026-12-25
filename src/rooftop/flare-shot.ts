import type { Projectile } from '../sim/match.ts';

/** Keep the charge, fuse and flight direction visible in the same colours as Flare's hands. */
export function drawFlareShot(ctx: CanvasRenderingContext2D, p: Projectile, t: number): void {
  const missile = p.def.look === 'shell';
  const r = p.def.r;
  const angle = Math.atan2(p.vy, p.vx);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);
  ctx.scale(r, r);
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 2.25);
  halo.addColorStop(0, '#fff');
  halo.addColorStop(.48, '#23cbffff');
  halo.addColorStop(.69, '#3034ff88');
  halo.addColorStop(1, '#2104ff00');
  ctx.fillStyle = halo;
  ctx.fillRect(-2.25, -2.25, 4.5, 4.5);
  if (missile || Math.hypot(p.vx,p.vy) > .2) {
    const len = missile ? 5 : 2.6;
    const tail = ctx.createLinearGradient(-len,0,0,0);
    tail.addColorStop(0, '#ff197600');
    tail.addColorStop(.33, '#ff407fbb');
    tail.addColorStop(.66, '#2546ff');
    tail.addColorStop(.89, '#61fdff');
    tail.addColorStop(1, '#fff');
    ctx.fillStyle = tail;
    for (let i=-1; i<=1; i++) {
      const y = .46*i;
      ctx.beginPath();
      ctx.moveTo(0,y-.45);
      ctx.quadraticCurveTo(-1.6,y-.2,-len+Math.abs(i), y+.42*Math.sin(.37*t+3*i));
      ctx.quadraticCurveTo(-1.3,y+.25,0,y+.45);
      ctx.fill();
    }
  }
  ctx.fillStyle = missile ? '#ffffff' : '#100832';
  ctx.strokeStyle = '#c4ffff';
  ctx.lineWidth = .15;
  ctx.beginPath();
  ctx.ellipse(0,0,missile ? 1.44 : .92,missile ? .52 : .86,0,0,Math.PI*2);
  ctx.fill();
  ctx.stroke();
  if (!missile) {
    ctx.rotate(-angle);
    const blink = Math.floor(p.age/(p.life<40 ? 4 : 10))%2 === 0;
    ctx.fillStyle = blink ? '#ff325a' : '#5993ff';
    ctx.beginPath();
    ctx.arc(0,.32,.34,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
}
