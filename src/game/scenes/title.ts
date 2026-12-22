// Title screen: the logo, the fighters idling, "press start".
import { audio } from '../../audio/index.ts';
import { ROSTER } from '../../characters/index.ts';
import { foot, lab, lines, num } from '../../render/menu.ts';
import { Puppet, UI, backdrop, button, dot, label, logo, rule, setScreen, text } from '../../render/ui.ts';
import type { App, Scene } from '../app.ts';
import { MainMenu } from './main-menu.ts';

export class TitleScene implements Scene {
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
    const m = Math.round(40 * s);
    const L = lab(s);

    // The fighters are the scene: a row across the right of the screen, standing on one thin line.
    const n = Math.max(1, this.puppets.length);
    const x0 = W * 0.45;
    const span = W - m - x0;
    const gap = span / n;
    const px = Math.min(13 * s, gap / 12.5);
    const floor = Math.round(H * 0.8);
    this.puppets.forEach((p, i) => {
      p.draw(ctx, x0 + gap * (i + 0.5), floor, px, dpr, { time: this.t });
    });
    setScreen(ctx, dpr);
    // The feet reach a little under the point a fighter stands on, so the line sits under them.
    const line = Math.round(floor + px * 1.4);
    rule(ctx, x0, line, W - m, line);
    // A small number and name under each fighter.
    ROSTER.forEach((c, i) => {
      const x = x0 + gap * (i + 0.5);
      label(ctx, `${num(i + 1)}  ${c.name}`, x, line + 22 * s, L, UI.faint, 'center');
    });

    // The words: a modest block in the lower left.
    const by = H * 0.38;
    const a = (from: number) => Math.min(1, Math.max(0, (this.t - from) / 20));
    label(ctx, 'A PLATFORM FIGHTER', m, by, Math.max(12, 14 * s), UI.dim, 'left', a(0));
    logo(ctx, m - 8 * s, by + 66 * s, 92 * s, this.t, a(5), 'left');
    text(ctx, 'Knock the others off the stage.', m, by + 148 * s, { size: 36 * s, alpha: a(12) });
    const about = `${ROSTER.length} fighters. Fight the CPU in Battle, win six fights in a row in Gauntlet, or practice in Training.`;
    ctx.save();
    ctx.globalAlpha = a(18);
    const hgt = lines(ctx, about, m, by + 194 * s, 400 * s, 18 * s, UI.dim);
    ctx.restore();
    if (this.t > 30) {
      const key = app.dev.startsWith('pad') ? '✕' : 'ENTER';
      button(ctx, `PRESS ${key}`, m, by + 194 * s + hgt + 18 * s, true, L);
    }

    // The bottom line: the version, and which controllers we can see.
    foot(ctx, W, H, s);
    const pads = app.input.connectedPads();
    const devText = pads.length ? pads.map((i) => app.input.padName(i)).join(' + ') + ' connected' : 'Keyboard  ·  plug in a PS5 controller any time';
    const dw = label(ctx, devText, W - m, H - 26, L, UI.dim, 'right');
    dot(ctx, W - m - dw - 12, H - 26, pads.length ? UI.green : UI.faint);
    label(ctx, 'v0.1', m, H - 26, L, UI.faint);
  }
}
