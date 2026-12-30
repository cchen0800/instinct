// What makes the lifelike body move like a person: joints that carry weight instead of snapping, and
// the small things a standing person never stops doing (breathing, shifting weight, watching the
// other fighter). It only reads the fighter. The fight itself still runs on the game's own skeleton.
import type { Fighter } from '../sim/fighter.ts';
import { type Held, keyPose } from './keys.ts';

export type Style = 'blaze' | 'flare' | 'cirrus' | 'veil';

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
  step(to: number, w: number, fresh: boolean, swing = false, steady = false): void {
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
    let v = this.v - tv;
    // Steady: speed left over from a quicker motion must not carry it past the target, or far away from it.
    if (steady) v = e > 0 ? clamp(v, -w * e, 0.5 * w * e) : clamp(v, 0.5 * w * e, -w * e);
    const k = Math.exp(-w);
    const c = v + w * e;
    this.x = to + (e + c) * k;
    this.v = tv + (v - c * w) * k;
  }
}

/**
 * How quickly the body follows the game's pose in each state. Whatever a key press starts must show on the
 * very next picture, or the game feels late, so those states begin quick (`since`: steps in this motion) and
 * then follow with more weight. tools/rooftop/response.ts measures it.
 */
function quickness(s: Fighter['state'], style: Style, since: number): number {
  const quick = PROMPT.has(s) ? 3.2 * Math.max(0, 1 - (since - 1) / 5) : 0;
  return Math.max(quick, weight(s, style));
}
const PROMPT = new Set<Fighter['state']>(['attack', 'jumpSquat', 'dash', 'shield', 'spotDodge', 'roll', 'airDodge', 'runTurn', 'runBrake', 'land', 'landLag', 'hitstun', 'crouch', 'tech', 'techRoll']);
function weight(s: Fighter['state'], style: Style): number {
  const snappiness = style === 'flare' ? 1.06 : style === 'cirrus' ? 0.90 : style === 'veil' ? 0.84 : 1.0;
  switch (s) {
    case 'attack': return Math.min(0.95, 0.62 * snappiness);
    case 'hitstun': case 'tumble': case 'shieldStun': return Math.min(0.95, 0.38 * snappiness);
    case 'knockdown': return Math.min(0.95, 0.45 * snappiness);
    case 'spotDodge': case 'roll': case 'airDodge': case 'tech': case 'techRoll': case 'getupRoll': case 'ledgeRoll': case 'ledgeHang': case 'ledgeClimb': return 0.32;
    case 'dash': case 'run': case 'runBrake': case 'runTurn': case 'jumpSquat': case 'shield': case 'grabHold': case 'grabbed': return 0.42 * snappiness;
    case 'air': case 'land': case 'landLag': case 'walk': case 'crouch': case 'getup': return 0.32;
    default: return style === 'veil' ? 0.14 : style === 'cirrus' ? 0.16 : 0.19;
  }
}

/** How much wider than its footprints the open stride of a run is, at each end. The last two glide. */
const OPEN: Record<Style, number> = { blaze: 2, flare: 1.8, cirrus: 1.1, veil: 0.8 };
/** How quickly the body follows in the steps around a hit. */
const SWING = 1.5;
/** A missed grab keeps its clutch until this part of the move is over. */
const GRAB_HELD = 0.78;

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
  private style: Style;

  constructor(style: Style = 'blaze') {
    this.style = style;
  }

  /** Ground covered by one full stride, and the part of it a foot spends on the ground. */
  private stride(): { len: number; ground: number } {
    if (this.style === 'flare') {
      const len = 7.4 + 17.0 * Math.min(2, Math.abs(this.speed));
      return { len, ground: Math.min(0.56 * len, 6.5) };
    }
    if (this.style === 'cirrus') {
      const len = 10 + 22 * Math.min(2, Math.abs(this.speed)); // 28 pictures for two steps, as Snake
      return { len, ground: Math.min(0.58 * len, 7.2) };
    }
    if (this.style === 'veil') {
      const len = 8.8 + 16.5 * Math.min(2, Math.abs(this.speed));
      return { len, ground: Math.min(0.68 * len, 7.6) };
    }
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
    const going = f.grounded && /^(walk|run|idle|land|landLag|shieldDrop)$/.test(f.state) && Math.abs(v) > 0.07;
    // From a standing start the first stride begins with the near foot pushing off and the far one stepping out.
    // Out of a dash the long stride comes down on the near foot, so the run begins there.
    if (going && this.on === 0) this.phase = f.state === 'run' ? 0.96 : v > 0 ? 0.2 : 0.8;
    for (let i = 0; i < steps; i++) {
      this.on = clamp(this.on + (going ? 0.2 : PROMPT.has(f.state) ? -0.5 : -0.14), 0, 1);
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
      const landScale = this.style === 'veil' ? 0.35 : this.style === 'cirrus' ? 0.2 : 1.0;
      const pushScale = this.style === 'flare' ? 1.22 : this.style === 'veil' ? 0.65 : this.style === 'cirrus' ? 0.75 : 1.0;
      const land = (1 - k) * 14 * landScale * clamp(1 - u * 4, 0, 1);
      const push = -(26 + 14 * k) * pushScale * clamp((u - 0.55) / 0.45, 0, 1) ** 2;
      return { x: mid + ground * (0.5 - u), y: 0, pitch: land + push };
    }
    const s = (p - duty) / (1 - duty);
    // The foot trails for a moment after it leaves the ground, and reaches a little past where it will land.
    const m = -0.24 * (len - ground);
    const s2 = s * s, s3 = s2 * s;
    const easy = mid + (2 * s3 - 3 * s2 + 1) * (-ground / 2) + (s3 - 2 * s2 + s) * m + (3 * s2 - 2 * s3) * (ground / 2) + (s3 - s2) * m;
    // In a run the legs snap past each other while one foot is down, then hold a wide open stride in the air:
    // about 7 of the 11 or 12 pictures of each step in Smash Ultimate (docs/smash-motion.md).
    const pass = clamp((s - 0.28) / 0.44, 0, 1);
    const open = clamp(Math.min(s, 1 - s) / 0.24, 0, 1);
    const wide = OPEN[this.style] * open * open * (3 - 2 * open);
    const x = easy + (mid + (2 * pass * pass * (3 - 2 * pass) - 1) * (ground / 2 + wide) - easy) * k;
    const liftMul = this.style === 'veil' ? (0.42 + 0.20 * k) : this.style === 'cirrus' ? 0.52 : this.style === 'flare' ? 0.78 : 1.0;
    const y = (0.9 + 2.9 * k) * liftMul * Math.sin(Math.PI * s ** 0.8) ** 1.15;
    const back = -(26 + 14 * k) * (this.style === 'flare' ? 1.18 : this.style === 'cirrus' ? 1.3 : 1.0);
    const pitch = s < 0.35 ? back - (18 + 34 * k) * Math.sin((s / 0.35) * Math.PI * 0.5) : (back - 18 - 34 * k) * (0.5 + 0.5 * Math.cos(((s - 0.35) / 0.65) * Math.PI)) + (1 - k) * 14 * ((s - 0.35) / 0.65) ** 2;
    return { x, y, pitch };
  }

  /** Arms and shoulders go against the legs: 1 = the near leg is forward, -1 = the far one is. */
  get swing(): number {
    const c = Math.cos((this.phase - 0.04) * Math.PI * 2);
    // Running arms are held at each end of the swing, as the legs are.
    return c + (c * (1.5 - 0.5 * c * c) - c) * this.run;
  }
  /** Rise and fall of the hips, twice a stride: lowest on the planted leg, highest between steps. */
  get bob(): number {
    const { len, ground } = this.stride();
    const raw = -Math.cos((this.phase - ground / len / 2) * Math.PI * 4);
    if (this.style === 'veil') return raw * (0.18 + 0.55 * this.run);
    if (this.style === 'cirrus') return raw * 0.28;
    return raw;
  }
}

export class Motion {
  private all = new Map<string, Follow>();
  private at = -1;
  private steps = 0;
  private snap = true;
  private fresh = false;
  private w = 0.5;
  /** Steps since this motion began. */
  private since = 0;
  private was = '';
  private beat: number;
  private clock: number;
  readonly style: Style;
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
  /** Combat phase signals for martial-arts kinetic chains (windup coil, active snap, recovery follow-through). */
  windup = 0;
  active = 0;
  recover = 0;
  heavy = 0;
  moveId = '';
  readonly gait: Gait;
  /** No part may overshoot (OPAL's sleeves, which have no elbow to stop them). */
  steady = false;
  /** The bold pose of this step, if there is one (keys.ts), and how much of the body follows it. */
  held: Held | null = null;
  /** Steps since the feet touched down, and how fast the fall was, 0 to 1. */
  private landed = 99;
  private hard = 0;
  private fell = 0;
  private up = false;
  /** 0 while busy, 1 once standing at ease. */
  calm = 0;
  /** 0 with room to spare, 1 with the other fighter close: hands come up and the knees stay springy. */
  ready = 0;
  /** Lungs: 0 empty, 1 full (deeper when tired, up to 1.7). */
  breath = 0;

  constructor(f: Fighter, style: Style = 'blaze') {
    this.style = style;
    this.gait = new Gait(style);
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
    this.since = this.fresh ? 1 : this.since + this.steps;
    this.w = quickness(f.state, this.style, this.since);
    // The first steps off the ground are part of the jump: the stretch must show at once.
    if (f.state === 'air' && f.jumpFrame <= 9) this.w = Math.max(this.w, f.jumpFrame <= 3 ? 2 : 0.7);
    if (this.snap) this.landed = 99;
    else if (this.steps > 0) {
      this.landed = this.up && f.grounded ? 1 : this.landed + this.steps;
      if (this.landed === 1) this.hard = clamp((this.fell - 0.5) / 1.3, 0, 1);
      if (f.state === 'attack' || f.state === 'jumpSquat' || f.state === 'dash') this.landed = 99;
    }
    this.up = !f.grounded;
    if (this.up) this.fell = -f.vy;
    // After the last hit of a strike the body is let go, and comes back at its own pace.
    this.strike = 0;
    this.windup = 0;
    this.active = 0;
    this.recover = 0;
    this.heavy = 0;
    this.moveId = f.state === 'attack' ? f.moveId : '';
    let back = 0;
    if (f.state === 'attack' && f.move) {
      let start = 999;
      let end = 0;
      let maxDmg = 0;
      for (const h of f.move.hit) {
        if (h.f[0] < start) start = h.f[0];
        if (h.f[1] > end) end = h.f[1];
        if (h.dmg > maxDmg) maxDmg = h.dmg;
      }
      this.heavy = clamp((maxDmg - 6) / 14, 0, 1);
      if (f.charging) {
        this.windup = 1;
        this.heavy = Math.max(this.heavy, 0.8);
      } else if (end > 0) {
        if (f.mf < start) {
          this.windup = clamp(f.mf / Math.max(1, start), 0, 1);
        } else if (f.mf <= end) {
          this.active = 1;
        } else {
          this.recover = 1 - clamp((f.mf - end) / Math.max(6, f.move.len - end), 0, 1);
        }
      }
      this.strike = end > 0 && f.mf > end + 2 ? 2 : 1;
      if (this.strike === 2) this.w = 0.4;
      // The swing itself takes about three steps, and the whole body is there on the step that hits.
      if (!f.charging && f.move.hit.some((h) => f.mf >= h.f[0] - 3 && f.mf <= h.f[0] + 2)) this.w = Math.max(this.w, SWING);
      // The finished blow is held, then the body comes back to its guard and arrives as the move ends.
      if (f.grounded && end > 0) {
        const len = f.move.len;
        const grab = /[gG]rab$/.test(f.moveId);
        // The hands snap shut within three steps, whether they caught anything or not.
        if (grab && f.mf > end && f.mf < end + 8) this.w = 1.1;
        const from = grab ? len * GRAB_HELD : end + 2;
        back = clamp(((grab ? f.mf : f.heldFrame()) - from) / Math.max(4, len - from), 0, 1);
      }
    }
    this.gait.step(f, this.snap, this.steps);
    this.held = keyPose(f, this.style, this.landed, this.hard, this.gait.on);
    const still = f.state === 'idle' || f.state === 'entrance' || f.state === 'respawn';
    // In a fight nobody stands at ease. With the other fighter far off the guard only drops a little.
    const near = foe && foe.state !== 'dead' && !/^(entrance|respawn|victory)$/.test(f.state) ? 1 - 0.2 * clamp((Math.hypot(foe.x - f.x, foe.y - f.y) - 24) / 40, 0, 1) : 0;
    if (this.snap) {
      this.calm = still ? 1 : 0;
      this.ready = near;
    }
    for (let i = 0; i < this.steps; i++) {
      this.calm = clamp(this.calm + (still ? 1 / 16 : PROMPT.has(f.state) ? -1 / 2 : -1 / 7), 0, 1);
      if (back > 0) this.calm = Math.max(this.calm, 0.9 * back ** 0.75);
      this.ready += ((f.state === 'attack' ? 1 : near) - this.ready) * (f.state === 'attack' ? 0.2 : 0.045);
      const work = /^(attack|run|dash|roll|jumpSquat)$/.test(f.state) ? 0.0035 : -0.0012;
      this.tired = clamp(this.tired + work, Math.min(0.5, f.percent / 260), 1);
      this.clock++;
      const down = !f.grounded && (f.state === 'air' || f.state === 'helpless') && f.vy + f.kby < -0.05;
      this.falling = down ? this.falling + (f.state === 'helpless' ? 2 : 1) : Math.max(0, this.falling * 0.8 - 1);
      const busy = f.state === 'attack' || f.grounded ? 0.3 : 0.12;
      const air = down ? clamp(this.falling / 7, 0, 1) : 0;
      const drop = down ? clamp((this.falling - 32) / 22, 0, 1) : 0;
      this.air += clamp(air - this.air, -busy, 0.12);
      this.drop += clamp(drop - this.drop, -busy, 0.06);
      const thrown = !f.grounded && (f.state === 'tumble' || f.state === 'hitstun') && !(f.hitlag > 0) ? 1 : 0;
      this.limp += clamp(thrown - this.limp, -0.14, 0.12);
      this.wheel += 0.1 + 0.11 * this.drop + 0.08 * this.limp;
      // Breathing pace tailored slightly per fighting style
      const pace = this.style === 'veil' ? 280 : this.style === 'cirrus' ? 245 : 210;
      this.beat += (1 + 1.25 * this.tired) / pace;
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
    for (let i = 0; i < this.steps; i++) a.step(target, this.w * scale, this.fresh && i === 0, swing, this.steady);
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
  roll(rot: number, strike: boolean, thrown = false, quick = 0): number {
    if (this.steps === 0 && !this.snap) return rot + this.late;
    const turn = (a: number) => ((((a % 360) + 540) % 360) - 180);
    if (this.snap) this.late = this.lateV = 0;
    else {
      const jump = turn(this.angle - rot - this.late);
      if (Math.abs(jump) > (thrown ? 9 : 26) * this.steps || (this.fresh && Math.abs(jump) > 4)) {
        this.late = turn(this.late + jump);
        this.lateV = 0;
      }
      const w = quick || (strike ? 1.1 : 0.34);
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
    const period = this.style === 'flare' ? 32 : this.style === 'cirrus' ? 68 : this.style === 'veil' ? 86 : 44;
    return Math.sin((this.clock / period) * Math.PI * 2);
  }
}
