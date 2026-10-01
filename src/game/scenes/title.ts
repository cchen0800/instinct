// Title screen: the logo, the fighters idling, "press start".
import { audio } from '../../audio/index.ts';
import { ROSTER } from '../../characters/index.ts';
import { BODY, Puppet, UI, backdrop, logo, outBack, setScreen, text } from '../../render/ui.ts';
import type { App, Scene } from '../app.ts';
import { MainMenu } from './main-menu.ts';

export class TitleScene implements Scene {
  music = 'menu' as const;
  private t = 0;
  private puppets: Puppet[] = [];
  private taunt = 0;

  enter(): void {
    this.t = 0;
    this.puppets = ROSTER.map((c, i) => new Puppet(c, i % c.palettes.length, i < ROSTER.length / 2 ? 1 : -1));
  }

  tick(app: App): void {
    this.t++;
    for (const p of this.puppets) p.tick();
    // Now and then one of them shows off.
    if (this.t % 150 === 75 && this.puppets.length) {
      const p = this.puppets[this.taunt++ % this.puppets.length];
      p.play('taunt');
    }
    for (const p of this.puppets) if (p.f.state === 'taunt' && p.f.sf > 70) p.play('idle');
    if (this.t > 20 && (app.menu.ok || app.menu.start)) {
      audio.unlock();
      audio.sfx('menuStart');
      app.go(new MainMenu());
    }
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    backdrop(ctx, W, H, this.t);
    const s = Math.min(W / 1280, H / 720);

    // Fighters along the bottom.
    const n = this.puppets.length;
    const px = Math.min(11.5 * s, (W * 0.8) / Math.max(1, n) / 13);
    const gap = W * 0.8 / Math.max(1, n);
    this.puppets.forEach((p, i) => {
      const x = W * 0.1 + gap * (i + 0.5);
      const y = H * 0.93;
      // Floor glow.
      ctx.save();
      setScreen(ctx, dpr);
      ctx.translate(x, y);
      ctx.scale(1, 0.25);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, px * 9);
      g.addColorStop(0, 'rgba(255,255,255,0.16)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, px * 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      p.draw(ctx, x, y, px, dpr, { time: this.t });
    });
    setScreen(ctx, dpr);

    const k = outBack(Math.min(1, this.t / 40));
    logo(ctx, W / 2, H * 0.33, Math.max(48, 150 * s) * (0.6 + 0.4 * k), this.t, Math.min(1, this.t / 20));
    text(ctx, 'A   P L A T F O R M   F I G H T E R', W / 2, H * 0.33 + Math.max(48, 150 * s) * 0.62, { size: Math.max(11, 17 * s), weight: 700, align: 'center', color: UI.dim, font: BODY, alpha: Math.min(1, Math.max(0, (this.t - 25) / 20)) });

    // Press start, pulsing.
    if (this.t > 30) {
      const a = 0.55 + 0.45 * Math.sin(this.t * 0.09);
      const key = app.dev.startsWith('pad') ? '✕' : 'ENTER';
      text(ctx, `PRESS ${key}`, W / 2, H * 0.57, { size: Math.max(20, 34 * s), italic: true, weight: 900, align: 'center', color: '#ffffff', outline: 0.14, alpha: a, skew: -0.15 });
    }

    // Which controllers we can see.
    const pads = app.input.connectedPads();
    const devText = pads.length ? pads.map((i) => app.input.padName(i)).join(' + ') + ' connected' : 'Keyboard  ·  plug in a PS5 controller any time';
    text(ctx, devText, W - 18, H - 18, { size: 13, weight: 600, align: 'right', color: UI.dim, font: BODY });
    text(ctx, 'v0.1', 18, H - 18, { size: 13, weight: 600, color: UI.faint, font: BODY });
  }
}
