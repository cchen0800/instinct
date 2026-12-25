// What makes the lifelike body move like a person: joints that carry weight instead of snapping, and
// the small things a standing person never stops doing (breathing, shifting weight, watching the
// other fighter). It only reads the fighter. The fight itself still runs on the game's own skeleton.
import type { Fighter } from '../sim/fighter.ts';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** One number that follows a moving target as if it had weight: it starts gently and settles gently. */
class Follow {
  x = 0;
  private v = 0;
  private last = 0;
  set(to: number): void {
    this.x = this.last = to;
    this.v = 0;
  }
  /** w: how quickly it follows. 0.2 settles in about 20 steps, 0.9 in about 4. fresh: a new motion has just begun. */
  step(to: number, w: number, fresh: boolean): void {
    // Part of the target's own speed is passed on, so a steady motion such as a run is not left behind.
    const tv = fresh ? 0 : (to - this.last) * 0.6;
    this.last = to;
    const e = this.x - to + tv;
    const v = this.v - tv;
    const k = Math.exp(-w);
    const c = v + w * e;
    this.x = to + (e + c) * k;
    this.v = tv + (v - c * w) * k;
  }
}

/** How quickly the body follows the game's pose in each state. Hits and dodges stay sharp. */
function quickness(s: Fighter['state']): number {
  switch (s) {
    case 'attack': case 'hitstun': case 'tumble': case 'knockdown': case 'shieldStun': return 0.85;
    case 'spotDodge': case 'roll': case 'airDodge': case 'tech': case 'techRoll': case 'getupRoll': case 'ledgeRoll': case 'ledgeHang': case 'ledgeClimb': return 0.7;
    case 'dash': case 'run': case 'runBrake': case 'runTurn': case 'jumpSquat': case 'shield': case 'grabHold': case 'grabbed': return 0.5;
    case 'air': case 'land': case 'landLag': case 'walk': case 'crouch': case 'getup': return 0.38;
    default: return 0.19;
  }
}

export class Motion {
  private all = new Map<string, Follow>();
  private at = -1;
  private steps = 0;
  private snap = true;
  private fresh = false;
  private w = 0.5;
  private was = '';
  private beat: number;
  private clock: number;
  private tired = 0;
  /** 0 while busy, 1 once standing at ease. */
  calm = 0;
  /** 0 with room to spare, 1 with the other fighter close: hands come up and the knees stay springy. */
  ready = 0;
  /** Lungs: 0 empty, 1 full (deeper when tired, up to 1.7). */
  breath = 0;

  constructor(f: Fighter) {
    // Two fighters never breathe or sway together.
    this.beat = f.id * 0.43;
    this.clock = f.id * 977;
  }

  /** Call once per drawing, before anything else. t: the game's step count. */
  begin(f: Fighter, t: number, foe: Fighter | null): void {
    const gap = t - this.at;
    this.snap = this.at < 0 || gap < 0 || gap > 8;
    this.steps = this.snap ? 0 : gap;
    this.at = t;
    const key = f.state + (f.move && f.state === 'attack' ? f.move.name : '');
    this.fresh = key !== this.was;
    this.was = key;
    this.w = quickness(f.state);
    const still = f.state === 'idle' || f.state === 'entrance' || f.state === 'respawn';
    const near = foe && foe.state !== 'dead' ? 1 - clamp((Math.hypot(foe.x - f.x, foe.y - f.y) - 24) / 22, 0, 1) : 0;
    if (this.snap) {
      this.calm = still ? 1 : 0;
      this.ready = near;
    }
    for (let i = 0; i < this.steps; i++) {
      this.calm = clamp(this.calm + (still ? 1 / 26 : -1 / 7), 0, 1);
      this.ready += (near - this.ready) * 0.045;
      const work = /^(attack|run|dash|roll|jumpSquat)$/.test(f.state) ? 0.0035 : -0.0012;
      this.tired = clamp(this.tired + work, Math.min(0.5, f.percent / 260), 1);
      this.clock++;
      // About 17 breaths a minute at rest and 38 when tired.
      this.beat += (1 + 1.25 * this.tired) / 210;
    }
    const b = this.beat % 1;
    // In for two fifths of the time, out for the rest, with a short rest at the bottom.
    const lungs = b < 0.4 ? 0.5 - 0.5 * Math.cos((b / 0.4) * Math.PI) : b < 0.88 ? 0.5 + 0.5 * Math.cos(((b - 0.4) / 0.48) * Math.PI) : 0;
    this.breath = lungs * (1 + 0.7 * this.tired);
  }

  /** The value to draw for one named part of the pose, given where the game wants it. */
  to(name: string, target: number, scale = 1): number {
    let a = this.all.get(name);
    if (!a) this.all.set(name, (a = new Follow()));
    if (this.snap) a.set(target);
    for (let i = 0; i < this.steps; i++) a.step(target, this.w * scale, this.fresh && i === 0);
    return a.x;
  }

  private angle = 0;
  private late = 0;
  /**
   * The body's flip angle. When one motion hands over to another in mid-spin, the difference between
   * the two angles fades out over a few steps. A strike always uses the game's angle.
   */
  roll(rot: number, f: Fighter): number {
    if (this.steps === 0 && !this.snap) return rot + this.late;
    if (this.snap || f.state === 'attack') this.late = 0;
    else if (this.fresh) this.late = ((((this.angle * f.facing - rot) % 360) + 540) % 360) - 180;
    this.late *= 0.82 ** this.steps;
    this.angle = (rot + this.late) * f.facing;
    return rot + this.late;
  }

  /** A slow wander between about -1 and 1 that does not visibly repeat. len: its length in steps. */
  drift(len: number, seed: number): number {
    const x = (this.clock / len) * Math.PI * 2 + seed * 7.3;
    return 0.62 * Math.sin(x) + 0.38 * Math.sin(x * 1.618 + seed);
  }

  /** A light bounce on the balls of the feet. */
  get bounce(): number {
    return Math.sin((this.clock / 44) * Math.PI * 2);
  }
}
