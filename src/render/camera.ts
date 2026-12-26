// Smash-style camera: frames every living fighter, zooms out as they spread apart, never leaves the stage box.
import type { Match } from '../sim/match.ts';
import { clamp, lerp } from '../sim/math.ts';

export class Camera {
  x = 0;
  y = 30;
  /** Pixels per world unit (before device pixel ratio). */
  zoom = 4;
  private shakeAmt = 0;
  private shakeT = 0;
  sx = 0;
  sy = 0;
  /** Forced focus for dramatic zooms. */
  focus: { x: number; y: number; zoom: number; t: number } | null = null;

  reset(m: Match, w: number, h: number): void {
    this.update(m, w, h, true);
  }

  /** Screen shake strength from Options (0 = off). */
  shakeScale = 1;

  shake(amount: number, frames = 12): void {
    if (this.shakeScale <= 0) return;
    this.shakeAmt = Math.max(this.shakeAmt, amount * this.shakeScale);
    this.shakeT = Math.max(this.shakeT, frames);
  }

  /** 0 = the normal framing, 1 = closer to the fighters (the neon city). It changes only the picture. */
  close = 0;
  /** Speed of the camera and its zoom, used only when `close` is set. */
  private vx = 0;
  private vy = 0;
  private vz = 0;
  /** True while the camera follows a fighter coming in. */
  portrait = false;
  /** A fixed view, `high` units tall, for the menu of the lifelike maps. */
  hold: { x: number; y: number; high: number } | null = null;

  /** On the lifelike maps nobody may leave the picture while they are still near the stage. */
  guard = false;

  update(m: Match, w: number, h: number, snap = false): void {
    if (this.hold) {
      this.x = this.hold.x;
      this.y = this.hold.y;
      this.zoom = h / this.hold.high;
      this.sx = this.sy = this.vx = this.vy = this.vz = this.shakeT = 0;
      this.focus = null;
      this.portrait = false;
      return;
    }
    const cam = m.stage.def.cam;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const f of m.fighters) {
      if (f.state === 'dead') continue;
      const cy = f.y + f.attrs.height * 0.5;
      minX = Math.min(minX, f.x);
      maxX = Math.max(maxX, f.x);
      minY = Math.min(minY, cy);
      maxY = Math.max(maxY, cy);
    }
    if (minX === Infinity) {
      minX = -40;
      maxX = 40;
      minY = 0;
      maxY = 40;
    }
    // Keep fighters inside the camera box when they fly far.
    minX = clamp(minX, cam.left + 20, cam.right - 20);
    maxX = clamp(maxX, cam.left + 20, cam.right - 20);
    minY = clamp(minY, cam.bottom + 20, cam.top - 20);
    maxY = clamp(maxY, cam.bottom + 20, cam.top - 20);

    const c = this.close;
    const padX = 48 - 20 * c;
    const padTop = 42 - 14 * c;
    const padBot = 30 - 8 * c;
    const needW = Math.max(150 - 58 * c, maxX - minX + padX * 2);
    const needH = Math.max(95 - 43 * c, maxY - minY + padTop + padBot);
    let zoom = Math.min(w / needW, h / needH);
    const minZoom = Math.min(w / (cam.right - cam.left), h / (cam.top - cam.bottom));
    zoom = Math.max(zoom, minZoom);
    let cx = (minX + maxX) / 2;
    // The picture sits a little high, for the sky. Not with one fighter far above the other: the lower one would lose its feet.
    const apart = clamp((maxY - minY - 16) / 30, 0, 1);
    let cy = (minY + maxY) / 2 + ((padTop - padBot) / 2 - 6 + 7 * c) * (1 - apart) - 4 * c * apart;

    if (this.focus && this.focus.t > 0) {
      cx = this.focus.x;
      cy = this.focus.y;
      zoom = this.focus.zoom * Math.min(w / 160, h / 90);
      this.focus.t--;
    }

    // Clamp so the view stays inside the camera box.
    const halfW = w / zoom / 2;
    const halfH = h / zoom / 2;
    cx = cam.right - cam.left <= halfW * 2 ? (cam.left + cam.right) / 2 : clamp(cx, cam.left + halfW, cam.right - halfW);
    cy = cam.top - cam.bottom <= halfH * 2 ? (cam.top + cam.bottom) / 2 : clamp(cy, cam.bottom + halfH, cam.top - halfH);

    // Before the bell the camera goes to each fighter as they come in, moves closer while they act, and then
    // draws back to the fight. It glides all the way, so nothing cuts.
    this.portrait = false;
    if (m.phase === 'countdown' && m.fighters.length === 2) {
      const [one, two] = m.fighters;
      const f = one.entering && one.entered < 0.96 && !two.entering ? one : two.entering && two.entered < 0.74 ? two : one.offstage ? one : null;
      if (f) {
        const near = f.entered ** 0.7;
        const tall = Math.max(16, f.attrs.height);
        const high = tall * (3.1 - 1.35 * near);
        cx = f.home.x + f.facing * 3 * near;
        // Follow a body that comes in from above, and settle on the place where it will stand.
        cy = f.home.y + high * (0.36 + 0.04 * near) + clamp((f.offstage ? 0 : f.y - f.home.y) * 0.12, 0, 5);
        zoom = Math.min(h / high, w / (tall * 2.2));
        this.portrait = true;
      }
    }

    // Once the fight is decided it goes to the winner.
    const best = m.phase === 'end' && m.endFrame > 12 ? m.fighters[m.winner] : null;
    if (best && best.state !== 'dead') {
      const tall = Math.max(16, best.attrs.height), high = tall * 2.5;
      cx = best.x + best.facing * 2;
      cy = best.y + high * 0.36;
      zoom = Math.min(h / high, w / (tall * 2.2));
      this.portrait = true;
    }

    const k = snap ? 1 : this.focus && this.focus.t > 0 ? 0.25 : 0.085;
    if ((c || m.phase === 'countdown') && !snap && !(this.focus && this.focus.t > 0)) {
      // The lifelike maps: the camera has weight, so it sets off and stops gently.
      const ease = (at: number, v: number, to: number, w: number): [number, number] => {
        const e = at - to, b = v + w * e, q = Math.exp(-w);
        return [to + (e + b) * q, (v - w * b) * q];
      };
      const quick = m.phase === 'countdown' ? 0.19 : 0;
      [this.x, this.vx] = ease(this.x, this.vx, cx, quick || 0.15);
      [this.y, this.vy] = ease(this.y, this.vy, cy, quick || 0.14);
      const [z, vz] = ease(Math.log(this.zoom), this.vz, Math.log(zoom), quick || 0.1);
      this.zoom = Math.exp(z);
      this.vz = vz;
    } else {
      this.vx = this.vy = this.vz = 0;
      this.x = lerp(this.x, cx, k);
      this.y = lerp(this.y, cy, k);
      this.zoom = Math.exp(lerp(Math.log(this.zoom), Math.log(zoom), snap ? 1 : this.focus && this.focus.t > 0 ? 0.25 : 0.06));
    }

    // Nobody may slip out of the picture, or behind the percent boxes at its foot, because the camera is still on its way:
    // near the edge it hurries, first by drawing back at once and then by moving over. It only ever eases back in.
    if (this.guard && !snap && !this.portrait && m.phase === 'play' && !(this.focus && this.focus.t > 0)) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const f of m.fighters) {
        if (f.state === 'dead') continue;
        const x = clamp(f.x, cam.left + 14, cam.right - 14), foot = clamp(f.y, cam.bottom + 8, cam.top - 24);
        x0 = Math.min(x0, x - 7);
        x1 = Math.max(x1, x + 7);
        y0 = Math.min(y0, foot - 1.5);
        y1 = Math.max(y1, foot + f.attrs.height + 2);
      }
      const foot = 88 * Math.min(1.25, Math.max(0.7, Math.min(w / 1280, h / 720)));
      const fit = Math.max(minZoom, Math.min(w / (x1 - x0), (h - foot) / (y1 - y0)));
      const q = 0.3;
      if (x0 < Infinity) {
        if (this.zoom > fit) this.zoom = Math.exp(lerp(Math.log(this.zoom), Math.log(fit), q));
        const hw = w / this.zoom / 2, hh = h / this.zoom / 2, low = foot / this.zoom;
        const over = (a: number, b: number): number => (a > 0 && b > 0 ? 0 : a > 0 ? a : b > 0 ? -b : 0);
        this.x -= over(this.x - hw - x0, x1 - this.x - hw) * q;
        this.y -= over(this.y - hh + low - y0, y1 - this.y - hh) * q;
      }
    }

    if (this.shakeT > 0) {
      this.shakeT--;
      const a = this.shakeAmt * (this.shakeT / 12);
      this.sx = (Math.random() * 2 - 1) * a;
      this.sy = (Math.random() * 2 - 1) * a;
      if (this.shakeT === 0) this.shakeAmt = 0;
    } else {
      this.sx = this.sy = 0;
    }
  }

  /** World to screen (CSS pixels). */
  toScreen(x: number, y: number, w: number, h: number): [number, number] {
    return [(x - this.x) * this.zoom + w / 2 + this.sx, -(y - this.y) * this.zoom + h / 2 + this.sy];
  }
}
