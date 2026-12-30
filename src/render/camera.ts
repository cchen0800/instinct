// Smash-style camera: frames every living fighter, zooms out as they spread apart, never leaves the stage box.
import type { Match } from '../sim/match.ts';
import { clamp, lerp } from '../sim/math.ts';

/** The close-ups before the bell: how high the middle of the picture is, and how much height it shows. */
const FACE: Record<string, [number, number]> = { blaze: [10.9, 8.2], vesper: [12, 9.4], opal: [9.6, 8.6], tango: [8.9, 10], wraith: [14.2, 10.6], talos: [13.4, 10], granite: [13.2, 9] };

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
  /** 0 to 1: a fighter is leaving the picture, so the camera hurries, as Smash's does after a hard launch. */
  private rush = 0;
  /** True during the close-ups before the bell. */
  portrait = false;
  /** A fixed view, `high` units tall, for the menu of the lifelike maps. */
  hold: { x: number; y: number; high: number } | null = null;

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
    let cy = (minY + maxY) / 2 + (padTop - padBot) / 2 - 6 + 7 * c;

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

    this.portrait = false;
    // Before the bell the neon city shows each face in close-up, then pulls back to the fight.
    if (c && m.phase === 'countdown' && m.fighters.length === 2) {
      const f = m.fighters[m.countdown > 96 ? 0 : 1];
      if (m.countdown > 42) {
        const slow = (m.countdown > 96 ? 150 - m.countdown : 96 - m.countdown) / 54;
        this.x = f.x + f.facing * (3.5 - slow * 0.5);
        const [at, high] = FACE[f.char.id] ?? [f.attrs.height * 0.71, 8.2];
        this.y = f.y + at + slow * 0.15;
        this.portrait = true;
        this.zoom = h / (high - slow * 0.6);
        this.sx = this.sy = 0;
        return;
      }
      if (m.countdown > 41) snap = true;
    }

    const k = snap ? 1 : this.focus && this.focus.t > 0 ? 0.25 : 0.085;
    if (c && !snap && !(this.focus && this.focus.t > 0)) {
      // The lifelike maps: the camera has weight, so it sets off and stops gently.
      const ease = (at: number, v: number, to: number, w: number): [number, number] => {
        const e = at - to, b = v + w * e, q = Math.exp(-w);
        return [to + (e + b) * q, (v - w * b) * q];
      };
      const out = Math.max((maxX - this.x) * this.zoom / w, (this.x - minX) * this.zoom / w, (maxY - this.y) * this.zoom / h, (this.y - minY) * this.zoom / h);
      this.rush += (clamp((out - 0.34) / 0.12, 0, 1) - this.rush) * 0.3;
      const r = this.rush;
      [this.x, this.vx] = ease(this.x, this.vx, cx, 0.15 + 0.13 * r);
      [this.y, this.vy] = ease(this.y, this.vy, cy, 0.14 + 0.13 * r);
      const [z, vz] = ease(Math.log(this.zoom), this.vz, Math.log(zoom), 0.1 + 0.16 * r);
      this.zoom = Math.exp(z);
      this.vz = vz;
    } else {
      this.vx = this.vy = this.vz = 0;
      this.x = lerp(this.x, cx, k);
      this.y = lerp(this.y, cy, k);
      this.zoom = Math.exp(lerp(Math.log(this.zoom), Math.log(zoom), snap ? 1 : this.focus && this.focus.t > 0 ? 0.25 : 0.06));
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
