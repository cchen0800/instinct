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
  set(to: number, v = 0): void {
    this.x = this.last = to;
    this.v = v;
  }
  /** w: how quickly it follows. 0.2 settles in about 20 steps, 0.9 in about 4. fresh: a new motion has just begun. */
  step(to: number, w: number, fresh: boolean, swing = false): void {
    if (swing) {
      // Loose: it goes a little past the target and swings back, as a body does after a hard punch.
      const z = 0.5;
      const wd = w * Math.sqrt(1 - z * z);
      const e = this.x - to;
      const b = (this.v + z * w * e) / wd;
      const k = Math.exp(-z * w), c = Math.cos(wd), n = Math.sin(wd);
      this.x = to + k * (e * c + b * n);
      this.v = k * ((b * wd - z * w * e) * c - (e * wd + z * w * b) * n);
      this.last = to;
      return;
    }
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
    case 'attack': return 0.62;
    case 'hitstun': case 'tumble': case 'shieldStun': return 0.38;
    case 'knockdown': return 0.45;
    case 'spotDodge': case 'roll': case 'airDodge': case 'tech': case 'techRoll': case 'getupRoll': case 'ledgeRoll': case 'ledgeHang': case 'ledgeClimb': return 0.32;
    case 'dash': case 'run': case 'runBrake': case 'runTurn': case 'jumpSquat': case 'shield': case 'grabHold': case 'grabbed': return 0.42;
    case 'air': case 'land': case 'landLag': case 'walk': case 'crouch': case 'getup': return 0.32;
    default: return 0.19;
  }
}

export interface Foot { x: number; y: number; pitch: number }

/**
 * Walking and running. The legs are driven by the distance the body really covers: while a foot is on
 * the ground it moves back under the body exactly as fast as the body moves forward, so in the world
 * it stands still. The other foot swings through to the next place.
 */
export class Gait {
  /** 0 not travelling, 1 the legs are fully driven by the ground covered. */
  on = 0;
  /** 0 a slow walk, 1 a full run. */
  run = 0;
  /** Place in the stride, 0 to 1. The near foot lands at 0, the far foot at 0.5. */
  phase = 0;
  speed = 0;
  private x = 0;

  /** Ground covered by one full stride, and the part of it a foot spends on the ground. */
  private stride(): { len: number; ground: number } {
    const len = 8 + 17.5 * Math.min(2, Math.abs(this.speed));
    return { len, ground: Math.min(0.6 * len, 6.9) };
  }

  step(f: Fighter, snap: boolean, steps: number): void {
    const dx = (f.x - this.x) * f.facing;
    this.x = f.x;
    if (snap) {
      this.on = this.speed = this.run = 0;
      return;
    }
    if (steps === 0) return;
    const v = clamp(dx / steps, -2.2, 2.2);
    const going = f.grounded && /^(walk|dash|run|idle|land|landLag|shieldDrop)$/.test(f.state) && Math.abs(v) > 0.07;
    // From a standing start the first stride begins with the near foot pushing off and the far one stepping out.
    if (going && this.on === 0) this.phase = v > 0 ? 0.2 : 0.8;
    for (let i = 0; i < steps; i++) {
      this.on = clamp(this.on + (going ? 0.2 : -0.14), 0, 1);
      this.run += (clamp((Math.abs(v) - 0.45) / 1.0, 0, 1) - this.run) * 0.3;
    }
    if (going) this.speed = v;
    this.phase = (((this.phase + (this.on > 0 && f.grounded ? dx / this.stride().len : 0)) % 1) + 1) % 1;
  }

  foot(near: boolean): Foot {
    const { len, ground } = this.stride();
    const p = (this.phase + (near ? 0 : 0.5)) % 1;
    const duty = ground / len;
    const k = this.run;
    const mid = -0.3 * k;
    if (p < duty) {
      const u = p / duty;
      // Heel first in a walk, the whole foot in a run; then the heel rises and the toes push off.
      const land = (1 - k) * 14 * clamp(1 - u * 4, 0, 1);
      const push = -(26 + 14 * k) * clamp((u - 0.55) / 0.45, 0, 1) ** 2;
      return { x: mid + ground * (0.5 - u), y: 0, pitch: land + push };
    }
    const s = (p - duty) / (1 - duty);
    // The foot trails for a moment after it leaves the ground, and reaches a little past where it will land.
    const m = -0.24 * (len - ground);
    const s2 = s * s, s3 = s2 * s;
    const x = mid + (2 * s3 - 3 * s2 + 1) * (-ground / 2) + (s3 - 2 * s2 + s) * m + (3 * s2 - 2 * s3) * (ground / 2) + (s3 - s2) * m;
    const y = (0.9 + 2.9 * k) * Math.sin(Math.PI * s ** 0.8) ** 1.15;
    const back = -(26 + 14 * k);
    const pitch = s < 0.35 ? back - (18 + 34 * k) * Math.sin((s / 0.35) * Math.PI * 0.5) : (back - 18 - 34 * k) * (0.5 + 0.5 * Math.cos(((s - 0.35) / 0.65) * Math.PI)) + (1 - k) * 14 * ((s - 0.35) / 0.65) ** 2;
    return { x, y, pitch };
  }

  /** Arms and shoulders go against the legs: 1 = the near leg is forward, -1 = the far one is. */
  get swing(): number {
    return Math.cos((this.phase - 0.04) * Math.PI * 2);
  }
  /** Rise and fall of the hips, twice a stride: lowest on the planted leg, highest between steps. */
  get bob(): number {
    const { len, ground } = this.stride();
    return -Math.cos((this.phase - ground / len / 2) * Math.PI * 4);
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
  tired = 0;
  /** 0 to 1: coming down through the air; a long, helpless fall; thrown by a hard hit. */
  air = 0;
  drop = 0;
  limp = 0;
  /** The angle of the wheeling arms. It turns faster in a long fall. */
  wheel = 0;
  private falling = 0;
  /** 0 no strike, 1 winding up or hitting, 2 coming back from it. */
  strike = 0;
  readonly gait = new Gait();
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

  /** Game steps since the last drawing, or -1 after a cut (a new match, a return to the stage). */
  get advance(): number {
    return this.snap ? -1 : this.steps;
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
    // After the last hit of a strike the body is let go, and comes back at its own pace.
    this.strike = 0;
    let back = 0;
    if (f.state === 'attack' && f.move) {
      const end = f.move.hit.reduce((n, h) => Math.max(n, h.f[1]), 0);
      this.strike = end > 0 && f.mf > end + 2 ? 2 : 1;
      if (this.strike === 2) this.w = 0.4;
      // The game holds the pose of the blow for a while. Here the body starts back to its guard at once,
      // and arrives as the move ends.
      if (f.grounded && end > 0) back = clamp((f.mf - end - 2) / Math.max(6, f.move.len - end - 2), 0, 1);
    }
    this.gait.step(f, this.snap, this.steps);
    const still = f.state === 'idle' || f.state === 'entrance' || f.state === 'respawn';
    const near = foe && foe.state !== 'dead' ? 1 - clamp((Math.hypot(foe.x - f.x, foe.y - f.y) - 24) / 22, 0, 1) : 0;
    if (this.snap) {
      this.calm = still ? 1 : 0;
      this.ready = near;
    }
    for (let i = 0; i < this.steps; i++) {
      this.calm = clamp(this.calm + (still ? 1 / 26 : -1 / 7), 0, 1);
      if (back > 0) this.calm = Math.max(this.calm, 0.9 * back ** 0.75);
      this.ready += ((f.state === 'attack' ? 1 : near) - this.ready) * (f.state === 'attack' ? 0.2 : 0.045);
      const work = /^(attack|run|dash|roll|jumpSquat)$/.test(f.state) ? 0.0035 : -0.0012;
      this.tired = clamp(this.tired + work, Math.min(0.5, f.percent / 260), 1);
      this.clock++;
      const down = !f.grounded && (f.state === 'air' || f.state === 'helpless') && f.vy + f.kby < -0.05;
      this.falling = down ? this.falling + (f.state === 'helpless' ? 2 : 1) : Math.max(0, this.falling * 0.8 - 1);
      const busy = f.state === 'attack' || f.grounded ? 0.3 : 0.12;
      const air = down ? clamp(this.falling / 7, 0, 1) : 0;
      const drop = down ? clamp((this.falling - 12) / 20, 0, 1) : 0;
      this.air += clamp(air - this.air, -busy, 0.12);
      this.drop += clamp(drop - this.drop, -busy, 0.06);
      const thrown = !f.grounded && (f.state === 'tumble' || f.state === 'hitstun') && !(f.hitlag > 0) ? 1 : 0;
      this.limp += clamp(thrown - this.limp, -0.14, 0.12);
      this.wheel += 0.1 + 0.11 * this.drop + 0.08 * this.limp;
      // About 17 breaths a minute at rest and 38 when tired.
      this.beat += (1 + 1.25 * this.tired) / 210;
    }
    const b = this.beat % 1;
    // In for two fifths of the time, out for the rest, with a short rest at the bottom.
    const lungs = b < 0.4 ? 0.5 - 0.5 * Math.cos((b / 0.4) * Math.PI) : b < 0.88 ? 0.5 + 0.5 * Math.cos(((b - 0.4) / 0.48) * Math.PI) : 0;
    this.breath = lungs * (1 + 0.7 * this.tired);
  }

  /** Start `name` from a place it was put by something else, so taking over again shows no jump. */
  put(name: string, x: number): void {
    const a = this.all.get(name);
    if (!a) this.to(name, x);
    else if (this.steps > 0) a.set(x, clamp((x - a.x) / this.steps, -1.2, 1.2));
  }

  /** The value to draw for one named part of the pose, given where the game wants it. */
  to(name: string, target: number, scale = 1, swing = false): number {
    let a = this.all.get(name);
    if (!a) this.all.set(name, (a = new Follow()));
    if (this.snap) a.set(target);
    for (let i = 0; i < this.steps; i++) a.step(target, this.w * scale, this.fresh && i === 0, swing);
    return a.x;
  }

  private angle = 0;
  private late = 0;
  private lateV = 0;
  /**
   * The body's flip angle. When the game's angle jumps (one motion hands over to another in mid-spin, or
   * a hit turns the fighter round), the difference is kept and fades out with weight, slowly at first.
   * A strike always ends up at the game's angle. A body just knocked away (thrown) tips over gradually. The angle is
   * the body's own (forward or back), so it carries straight through the mirroring in the middle of a turn.
   */
  roll(rot: number, strike: boolean, thrown = false): number {
    if (this.steps === 0 && !this.snap) return rot + this.late;
    const turn = (a: number) => ((((a % 360) + 540) % 360) - 180);
    if (this.snap) this.late = this.lateV = 0;
    else {
      const jump = turn(this.angle - rot - this.late);
      if (Math.abs(jump) > (thrown ? 9 : 26) * this.steps || (this.fresh && Math.abs(jump) > 4)) {
        this.late = turn(this.late + jump);
        this.lateV = 0;
      }
      const w = strike ? 1.1 : 0.34;
      for (let i = 0; i < this.steps; i++) {
        const c = this.lateV + w * this.late, k = Math.exp(-w);
        this.late = (this.late + c) * k;
        this.lateV = (this.lateV - w * c) * k;
      }
    }
    this.angle = rot + this.late;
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
