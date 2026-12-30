// CPU opponents, from level 1 (barely fights) to level 9 (sharp).
//
// The CPU plays through the same controller a person uses: each frame it returns one InputFrame.
// - It notices the opponent's new actions a few frames late (its reaction time, set by level).
// - It knows exactly where and when every move hits (knowledge.ts).
// - To attack, it simulates its own dashes and jumps a short way ahead and checks which hitbox
//   meets the opponent's predicted path. The best option becomes a short "plan" of inputs.
// - Defense, recovery, ledge play, teching, DI and grab escapes are separate small controllers.
import {
  AIR_DODGE_DIR, AIR_DODGE_NEUTRAL, DI_MAX_DEG, FULL_HOP_BURST, GETUP, GETUP_ROLL, GRAB_RELEASE, JUMPSQUAT, PIVOT_EXTRA, PIVOT_PLANT,
  KNOCKDOWN_BOUNCE, LAUNCH_DECAY, LAUNCH_SPEED_MULT, LEDGE_ATTACK_INTAN, LEDGE_CATCH, LEDGE_CLIMB, LEDGE_HANG_MAX,
  LEDGE_ROLL, LSI_DOWN, LSI_UP, ROLL_BACK, ROLL_FWD, SHIELD_DROP, SPOT_DODGE, TECH, TECH_MAX_SPEED,
  TECH_ROLL, TOP_KO_SPEED, balloonTicks,
} from '../constants.ts';
import type { Fighter } from '../fighter.ts';
import { angleDiff, approach, clamp, sign } from '../math.ts';
import { Match } from '../match.ts';
import { Rng } from '../rng.ts';
import type { HitboxDef, InputFrame } from '../types.ts';
import { type Box, type CharKnowledge, type MoveInfo, firstHitFrame, knowledgeOf } from './knowledge.ts';

const DEG = Math.PI / 180;

// ---------------------------------------------------------------- skill by level

interface Skill {
  /** Frames before the CPU notices an opponent's new action. */
  react: number;
  /** Frames between neutral-game decisions. */
  think: number;
  /** Spacing error in units. */
  aim: number;
  defend: number;
  parry: number;
  punish: number;
  combo: number;
  di: number;
  sdi: number;
  tech: number;
  edgeguard: number;
  recover: number;
  mash: number;
  mistakes: number;
  ledge: number;
  aggro: number;
  /** Chance to take the best option instead of a random decent one. */
  pick: number;
  fastFall: number;
}

function skillFor(level: number, aggression: number): Skill {
  const L = clamp(Math.round(level), 1, 9);
  const t = (L - 1) / 8;
  return {
    react: [40, 34, 29, 24, 20, 16, 13, 10, 7][L - 1],
    think: [26, 22, 18, 14, 11, 9, 7, 5, 4][L - 1],
    aim: 0.4 + 5 * (1 - t),
    defend: 0.05 + 0.85 * t,
    parry: L >= 8 ? (L - 7) * 0.12 : 0,
    punish: 0.12 + 0.83 * t,
    combo: 0.08 + 0.87 * t,
    di: 0.1 + 0.85 * t,
    sdi: t > 0.45 ? t : 0,
    tech: 0.04 + 0.86 * t,
    edgeguard: L <= 2 ? 0 : 0.08 + 0.77 * t,
    recover: t,
    mash: 0.08 + 0.8 * t,
    mistakes: 0.3 * (1 - t) ** 1.5,
    ledge: t,
    aggro: clamp(aggression * (0.55 + 0.45 * t) + 0.1, 0.05, 1),
    pick: 0.3 + 0.7 * t,
    fastFall: 0.1 + 0.85 * t,
  };
}

// ---------------------------------------------------------------- plans

type Btn = 'attack' | 'special' | 'jump' | 'shield' | 'grab';
const BTNS: readonly Btn[] = ['attack', 'special', 'jump', 'shield', 'grab'];

/** Hold these inputs for n frames. */
interface Step {
  n: number;
  x?: number;
  y?: number;
  cx?: number;
  cy?: number;
  attack?: boolean;
  special?: boolean;
  jump?: boolean;
  shield?: boolean;
  grab?: boolean;
  /** Buttons that may stay held from the previous frame (no fresh press needed). */
  hold?: Btn[];
  started?: boolean;
}

/** The opponent's predicted path and when hits count. */
interface Track {
  n: number;
  x: number[];
  y: number[];
  g: boolean[];
  /** First frame (from now) a hit can land. */
  from: number;
  /** Last frame that still counts (a punish window or a combo's hitstun). */
  until: number;
  /** Until this frame the target blocks everything but grabs. */
  shieldUntil: number;
  half: number;
  tall: number;
}

/** My own path for a jump or a fall. */
interface Arc {
  x: number[];
  y: number[];
  /** Frame I touch the ground (cancels an aerial). */
  land: number;
}

type Mode = 'neutral' | 'punish' | 'combo' | 'edge';

interface Choice {
  value: number;
  t: number;
  name: string;
  build: () => Step[];
}

interface Threat {
  t: number;
  grab: boolean;
  key: string;
  from: Fighter | null;
}

type Intent = 'approach' | 'space' | 'retreat' | 'wait' | 'shield' | 'dance' | 'platform' | 'center' | 'ledge' | 'crouch';

const GROUND_MOVES = ['jab1', 'ftilt', 'utilt', 'dtilt', 'fsmash', 'usmash', 'dsmash', 'grab', 'nspecial', 'sspecial', 'dspecial'] as const;
const AERIALS = ['nair', 'fair', 'bair', 'uair', 'dair'] as const;
/** Moves whose input can turn the fighter around. */
const TURNS = new Set(['ftilt', 'fsmash', 'sspecial']);
const HORIZON = 48;
/** Own jump paths are simulated this far, so slow aerials can be checked to their end. */
const ARC_LEN = 96;

/** Counts of what CPUs decided, for tuning (tools/cpu-test.ts prints it). */
export const cpuLog = new Map<string, number>();
function note(k: string): void {
  cpuLog.set(k, (cpuLog.get(k) ?? 0) + 1);
}

export class Cpu {
  readonly f: Fighter;
  readonly level: number;
  private rng: Rng;
  private k: CharKnowledge;
  private sk: Skill;
  private plan: Step[] = [];
  private planName = '';
  private last: InputFrame;
  private frame = 0;
  private nextThink = 0;
  private seen = new Map<Fighter, { key: string; at: number }>();
  private rolls = new Map<string, boolean>();
  private target: Fighter | null = null;
  private intent: Intent = 'approach';
  private intentUntil = 0;
  private danceDir = 1;
  private danceAt = 0;
  private diDir: [number, number] | null = null;
  private techPlan: { press: boolean; x: number; will: boolean } | null = null;
  private ledgeChoice: { act: number; kind: 'climb' | 'jump' | 'roll' | 'attack' | 'drop' } | null = null;
  private downChoice: { act: number; kind: 'up' | 'in' | 'out' | 'attack' } | null = null;
  private respawnAt = 0;
  private holdChoice: { act: number; dir: 'fwd' | 'back' | 'up' | 'down'; pummels: number } | null = null;
  private recoverStyle = { jumpBelow: 0, upBHigh: false };
  private lastSearch = -99;

  constructor(f: Fighter, level: number, seed: number) {
    this.f = f;
    this.level = clamp(Math.round(level), 1, 9);
    this.rng = new Rng(seed);
    this.k = knowledgeOf(f.char);
    this.sk = skillFor(this.level, f.char.ai.aggression);
    this.last = this.blank();
  }

  // ================================================================ main loop

  think(m: Match): InputFrame {
    this.frame++;
    const f = this.f;
    const out = this.blank();
    if (m.phase !== 'play' || f.state === 'dead' || f.state === 'entrance' || f.state === 'victory') {
      this.plan.length = 0;
      return this.emit(out);
    }
    this.observe(m);
    const o = this.pickTarget(m);

    // Getting hit overrides everything.
    if (f.hitlag > 0 && f.pending) {
      this.plan.length = 0;
      return this.emit(this.influence(m, out));
    }
    this.diDir = null;
    if (f.hitlag > 0) return this.emit({ ...this.last });
    switch (f.state) {
      case 'respawn':
        return this.emit(this.respawn(out));
      case 'grabbed':
      case 'dizzy':
        this.plan.length = 0;
        return this.emit(this.mashOut(out));
      case 'hitstun':
        this.plan.length = 0;
        return this.emit(this.flying(m, out));
      case 'ledgeHang':
        this.plan.length = 0;
        return this.emit(this.onLedge(m, o, out));
      case 'knockdown':
      case 'downWait':
        this.plan.length = 0;
        return this.emit(this.getUp(m, o, out));
      case 'grabHold':
        this.plan.length = 0;
        return this.emit(this.holding(m, out));
      case 'shieldBreak':
      case 'grabRelease':
        this.plan.length = 0;
        return this.emit(out);
    }
    // The states handled above returned already, so their one-time choices can reset here.
    if (f.state !== 'tumble') this.techPlan = null;
    this.ledgeChoice = null;
    this.downChoice = null;
    if (!(f.state === 'attack' && f.grabbing)) this.holdChoice = null;

    if (this.plan.length) return this.emit(this.runPlan(m, out));

    if (f.state === 'tumble') {
      const t = this.flying(m, out);
      if (this.techPlan?.press) return this.emit(t);
    }
    if (!f.grounded && this.offstage(m, f)) {
      const r = this.recover(m, out);
      if (r) return this.emit(r);
    }
    if (f.state === 'helpless') return this.emit(this.driftHome(m, out));
    if (f.isShielding() || f.state === 'shieldDrop') return this.emit(this.inShield(m, o, out));
    if (f.state === 'attack' && !f.isActionable()) return this.emit(this.duringMove(m, o, out));
    if (!f.isActionable()) return this.emit(out);
    if (!o) return this.emit(this.wander(m, out));
    // Plays only this fighter knows (bombs to place and set off) come before the normal choice.
    const tac = f.char.ai.tactic?.(f, m, o, () => this.rng.next());
    if (tac) return this.emit({ ...out, ...tac });
    return this.emit(this.decide(m, o, out));
  }

  private blank(): InputFrame {
    return { x: 0, y: 0, cx: 0, cy: 0, attack: false, special: false, jump: false, shield: false, grab: false, taunt: false, smash: false, digital: false, tapJump: false };
  }

  private emit(out: InputFrame): InputFrame {
    this.last = out;
    return out;
  }

  /** Press a button this frame only if it was up last frame (presses are edges). */
  private press(out: InputFrame, b: Btn): void {
    if (!this.last[b]) out[b] = true;
  }

  /** Random whole number from a to b, both included. */
  private ri(a: number, b: number): number {
    return a + Math.floor(this.rng.next() * (b - a + 1));
  }

  private chance(p: number): boolean {
    return this.rng.next() < p;
  }

  /** Roll a chance once per situation, so a 30% skill does not become 100% by retrying every frame. */
  private once(key: string, p: number): boolean {
    let r = this.rolls.get(key);
    if (r === undefined) {
      r = this.chance(p);
      this.rolls.set(key, r);
      if (this.rolls.size > 200) this.rolls.clear();
    }
    return r;
  }

  // ================================================================ perception

  private observe(m: Match): void {
    for (const o of m.fighters) {
      if (o === this.f) continue;
      const key = o.state + ':' + (o.state === 'attack' ? o.moveId : '');
      const s = this.seen.get(o);
      if (!s || s.key !== key) this.seen.set(o, { key, at: this.frame });
    }
  }

  /** Has the CPU had time to notice what this fighter is doing now? */
  private sees(o: Fighter, extra = 0): boolean {
    const s = this.seen.get(o);
    return !s || this.frame - s.at >= this.sk.react + extra;
  }

  private foes(m: Match): Fighter[] {
    return m.fighters.filter((o) => o !== this.f && o.stocks > 0 && o.state !== 'dead' && (!m.cfg.teams || o.team !== this.f.team));
  }

  private pickTarget(m: Match): Fighter | null {
    const fs = this.foes(m).filter((o) => o.state !== 'respawn');
    if (!fs.length) return this.foes(m)[0] ?? null;
    const f = this.f;
    const score = (o: Fighter): number => Math.hypot(o.x - f.x, (o.y - f.y) * 1.5) - o.percent * 0.08 - (o === this.target ? 12 : 0);
    let best = fs[0];
    for (const o of fs) if (score(o) < score(best)) best = o;
    this.target = best;
    return best;
  }

  // ================================================================ stage helpers

  private edges(m: Match): [number, number] {
    return m.stage.mainEdges();
  }

  private top(m: Match): number {
    return m.stage.def.solids[0].top;
  }

  /** Off the main stage: beyond an edge, or below its top. */
  private offstage(m: Match, o: Fighter): boolean {
    const [x1, x2] = this.edges(m);
    if (o.x < x1 - 0.5 || o.x > x2 + 0.5) return true;
    return o.y < this.top(m) - 1;
  }

  /** Highest surface crossed when moving down from y0 to y1 at x, or null. */
  private landY(m: Match, x: number, y0: number, y1: number): number | null {
    let best: number | null = null;
    for (const s of m.stage.def.solids) if (x >= s.x1 && x <= s.x2 && y0 >= s.top - 0.01 && y1 <= s.top) best = Math.max(best ?? -1e9, s.top);
    for (const p of m.stage.plats) if (x >= p.x1 && x <= p.x2 && y0 >= p.y - 0.01 && y1 <= p.y) best = Math.max(best ?? -1e9, p.y);
    return best;
  }

  /** Is x safely on the main stage (with a margin from the edges)? */
  private onStageX(m: Match, x: number, margin = 2): boolean {
    const [x1, x2] = this.edges(m);
    return x >= x1 + margin && x <= x2 - margin;
  }

  /** Is x on the floor I am standing on now (a platform ends sooner than the stage)? */
  private onMyFloor(m: Match, x: number, margin = 2): boolean {
    const f = this.f;
    const s = f.grounded ? m.stage.surface(f.groundId) : null;
    if (!s) return this.onStageX(m, x, margin);
    return x >= s.x1 + margin && x <= s.x2 - margin;
  }

  // ================================================================ opponent timing

  /** Frames until this fighter can act again (0 = now). */
  private lagLeft(m: Match, o: Fighter): number {
    const sf = o.sf;
    switch (o.state) {
      case 'attack': {
        if (!o.move) return 0;
        const faf = o.move.faf ?? o.move.len + 1;
        let left = Math.max(0, faf - o.mf) + o.hitlag;
        if (o.charging) left += 4;
        const gy = m.groundYBelow(o.x, o.y);
        if (o.move.air && !o.grounded && gy !== null && o.y - gy < 6 && o.vy <= 0) left += o.move.landLag ?? 0;
        return left;
      }
      case 'land':
      case 'landLag':
        return Math.max(0, o.landLen - sf + 1);
      case 'shieldStun':
        return Math.max(0, o.stunLen - sf + 1) + o.hitlag;
      case 'shieldDrop':
        return Math.max(0, SHIELD_DROP - sf);
      case 'spotDodge':
      case 'roll':
        return Math.max(0, o.dodgeLen - sf);
      case 'tech':
        return Math.max(0, TECH.len - sf);
      case 'techRoll':
        return Math.max(0, TECH_ROLL.len - sf);
      case 'getup':
        return Math.max(0, GETUP.len - sf);
      case 'getupRoll':
        return Math.max(0, GETUP_ROLL.len - sf);
      case 'knockdown':
        return Math.max(0, KNOCKDOWN_BOUNCE - sf) + 6;
      case 'ledgeClimb':
      case 'ledgeRoll':
        return Math.max(0, o.climbLen - sf);
      case 'jumpSquat':
        return Math.max(0, JUMPSQUAT + 1 - sf);
      case 'dizzy':
        return Math.max(0, o.dizzyLen - sf);
      case 'shieldBreak':
        return 200;
      case 'grabRelease':
        return Math.max(0, GRAB_RELEASE - sf);
      case 'hitstun':
        return o.hitstun + o.hitlag;
      case 'helpless':
        return 30;
      case 'airDodge':
        return Math.max(0, (o.adDir ? AIR_DODGE_DIR.len : AIR_DODGE_NEUTRAL.len) - sf);
      case 'runTurn':
        return Math.max(0, 14 - sf);
      default:
        return 0;
    }
  }

  /** Frames until this fighter can be hit (0 = now). */
  private intanLeft(o: Fighter): number {
    let n = Math.max(o.intan, o.invincible);
    const sf = o.sf;
    const w = (end: number) => Math.max(0, end - sf + 1);
    switch (o.state) {
      case 'respawn':
      case 'dead':
      case 'entrance':
        return 999;
      case 'spotDodge':
        if (sf <= SPOT_DODGE.intan[1]) n = Math.max(n, w(SPOT_DODGE.intan[1]));
        break;
      case 'roll': {
        const iw = o.rollDir === o.facing ? ROLL_FWD.intan : ROLL_BACK.intan;
        n = Math.max(n, w(iw[1]));
        break;
      }
      case 'airDodge':
        n = Math.max(n, w((o.adDir ? AIR_DODGE_DIR : AIR_DODGE_NEUTRAL).intan[1]));
        break;
      case 'tech':
        n = Math.max(n, w(TECH.intan[1]));
        break;
      case 'techRoll':
        n = Math.max(n, w(TECH_ROLL.intan[1]));
        break;
      case 'getup':
        n = Math.max(n, w(GETUP.intan[1]));
        break;
      case 'getupRoll':
        n = Math.max(n, w(GETUP_ROLL.intan[1]));
        break;
      case 'ledgeClimb':
        n = Math.max(n, w(Math.floor(LEDGE_CLIMB.intan[1] * o.getupIntanMult)));
        break;
      case 'ledgeRoll':
        n = Math.max(n, w(Math.floor(LEDGE_ROLL.intan[1] * o.getupIntanMult)));
        break;
      case 'attack': {
        if (o.moveId === 'ledgeAttack') n = Math.max(n, Math.max(0, Math.floor(LEDGE_ATTACK_INTAN * o.getupIntanMult) - o.mf + 1));
        const iw = o.move?.intan;
        if (iw) for (const [a, b] of iw) if (o.mf <= b && o.mf >= a - 1) n = Math.max(n, b - o.mf + 1);
        break;
      }
    }
    return n;
  }

  // ================================================================ prediction

  /** Where the opponent will be over the next n frames if they do nothing new. */
  private predict(m: Match, o: Fighter, n: number): Track {
    const a = o.attrs;
    const xs: number[] = [o.x];
    const ys: number[] = [o.y];
    const gs: boolean[] = [o.grounded];
    let x = o.x;
    let y = o.y;
    let vx = o.vx;
    let vy = o.vy;
    let kbx = o.kbx;
    let kby = o.kby;
    let g = o.grounded;
    let hl = o.hitlag;
    let hs = o.state === 'hitstun' ? o.hitstun : 0;
    let bFaf = o.bFaf;
    let bLeft = o.bLeft;
    const p = o.pending;
    if (p) {
      if (p.vel) {
        kbx = p.vel[0];
        kby = p.vel[1];
        bFaf = 0;
      } else {
        const sp = p.kb * LAUNCH_SPEED_MULT * (p.speedMult ?? 1);
        kbx = Math.cos(p.ang * DEG) * sp;
        kby = Math.sin(p.ang * DEG) * sp;
        if (p.tumble && !vertical(p.ang)) kby += 5 * (a.gravity - 0.075);
        if (g && (kby > 0.3 || p.tumble)) g = false;
        if (g) kby = 0;
        bFaf = p.tumble ? p.hitstun + 1 : 0;
        bLeft = bFaf;
      }
      vx = vy = 0;
      hs = p.hitstun;
    }
    const frozen = o.state === 'ledgeHang' || o.state === 'grabbed' || o.state === 'respawn' || o.state === 'dead';
    const lagging = !o.isActionable();
    // Rolls end at a known spot.
    const rollTo = o.state === 'roll' || o.state === 'techRoll' || o.state === 'getupRoll' ? o.rollFrom + o.rollDir * o.rollDist : null;
    const climbTo = o.state === 'ledgeClimb' || o.state === 'ledgeRoll' ? o.climbTo : null;
    const decay = (k: number) => {
      const s = Math.hypot(kbx, kby);
      if (s > 0) {
        const ns = Math.max(0, s - LAUNCH_DECAY * k);
        kbx *= ns / s;
        kby *= ns / s;
      }
    };
    for (let t = 1; t <= n; t++) {
      if (hl > 0) hl--;
      else if (frozen) {
        // stays put
      } else if (climbTo) {
        const k = clamp(t / Math.max(1, o.climbLen - o.sf), 0, 1);
        x = x + (climbTo.x - x) * k;
        y = climbTo.y;
        g = true;
      } else if (rollTo !== null) {
        x = approach(x, rollTo, Math.max(0.6, Math.abs(rollTo - o.x) / 18));
      } else if (!g) {
        let ticks = 1;
        if (bFaf > 0 && hs > 0) {
          ticks = balloonTicks(bFaf, bLeft);
          bLeft -= ticks;
          hs = Math.max(0, Math.ceil(bLeft) - 1);
        } else if (hs > 0) hs--;
        const py = y;
        let left = ticks;
        while (left > 1e-6) {
          const k = Math.min(1, left);
          decay(k);
          vy = Math.max(vy - a.gravity * k, -a.fall);
          x += (vx + kbx) * k;
          y += (vy + kby) * k;
          left -= k;
        }
        if (vy + kby <= 0) {
          const gy = this.landY(m, x, py, y);
          if (gy !== null) {
            y = gy;
            g = true;
            vy = 0;
            kby = 0;
          }
        }
      } else {
        kbx = approach(kbx, 0, a.traction * 0.5);
        if (lagging || t > 6) vx = approach(vx, 0, a.traction);
        x += vx + kbx;
      }
      xs.push(x);
      ys.push(y);
      gs.push(g);
    }
    const lying = o.state === 'knockdown' || o.state === 'downWait';
    return {
      n,
      x: xs,
      y: ys,
      g: gs,
      from: this.intanLeft(o) + 1,
      until: n,
      shieldUntil: o.isShielding() ? (o.state === 'shieldStun' ? o.stunLen - o.sf + 2 : 10) : 0,
      half: o.attrs.width * 0.9,
      tall: lying ? 4 : o.attrs.height * 0.95,
    };
  }

  /** My own path if I jump now (short or full hop), drifting one way, from the ground. */
  private jumpArc(m: Match, full: boolean, drift: number, n: number): Arc {
    const f = this.f;
    const a = f.attrs;
    const xs: number[] = [f.x];
    const ys: number[] = [f.y];
    let x = f.x;
    let y = f.y;
    let vx = f.vx;
    let vy = 0;
    let burst = 0;
    let after = false;
    let land = 999;
    for (let t = 1; t <= n; t++) {
      if (land < 999) {
        xs.push(x);
        ys.push(y);
        continue;
      }
      if (t <= JUMPSQUAT) {
        vx = approach(vx, 0, a.traction);
        x += vx;
      } else {
        if (t === JUMPSQUAT + 1) {
          const maxJ = Math.max(a.airSpeed, a.run * 0.72);
          let v = approach(vx, 0, a.traction);
          if (drift !== 0) {
            if (sign(drift) !== sign(v) && v !== 0) v *= 0.35;
            v += drift * a.airSpeed * 0.35;
          }
          vx = clamp(v, -maxJ, maxJ);
          if (full) {
            burst = FULL_HOP_BURST.frames;
            vy = f.burstVel;
          } else vy = f.shVel;
        }
        const py = y;
        [vx, vy, burst, after] = this.airStep(vx, vy, burst, after, drift);
        x += vx;
        y += vy;
        if (t > JUMPSQUAT + 1 && vy < 0) {
          const gy = this.landY(m, x, py, y);
          if (gy !== null) {
            y = gy;
            land = t;
          }
        }
      }
      xs.push(x);
      ys.push(y);
    }
    return { x: xs, y: ys, land };
  }

  /** My own path in the air from now, optionally starting with a double jump. */
  private airArc(m: Match, dj: boolean, drift: number, n: number): Arc {
    const f = this.f;
    const xs: number[] = [f.x];
    const ys: number[] = [f.y];
    let x = f.x;
    let y = f.y;
    let vx = f.vx + f.kbx;
    let vy = f.vy + f.kby;
    let burst = f.burst;
    let after = f.afterBurst;
    let land = 999;
    for (let t = 1; t <= n; t++) {
      if (land < 999) {
        xs.push(x);
        ys.push(y);
        continue;
      }
      if (dj && t === 1) {
        vy = f.djVel;
        vx = Math.abs(drift) > 0.3 ? drift * f.attrs.airSpeed : vx * 0.5;
        burst = 0;
        after = false;
      }
      const py = y;
      [vx, vy, burst, after] = this.airStep(vx, vy, burst, after, drift);
      x += vx;
      y += vy;
      if (vy < 0) {
        const gy = this.landY(m, x, py, y);
        if (gy !== null) {
          y = gy;
          land = t;
        }
      }
      xs.push(x);
      ys.push(y);
    }
    return { x: xs, y: ys, land };
  }

  /** One frame of airborne movement, matching the fighter's physics. */
  private airStep(vx: number, vy: number, burst: number, after: boolean, drift: number): [number, number, number, boolean] {
    const f = this.f;
    const a = f.attrs;
    if (burst > 0) {
      vy = f.burstVel;
      if (--burst === 0) after = true;
    } else {
      if (after) {
        after = false;
        vy = f.postBurstVel;
      }
      vy = Math.max(vy - a.gravity, -a.fall);
    }
    const top = a.airSpeed;
    if (drift !== 0) {
      const target = drift * top;
      const acc = 0.01 + Math.max(0, a.airAccel - 0.01) * Math.abs(drift);
      if ((target > 0 && vx < target) || (target < 0 && vx > target)) vx = approach(vx, target, acc);
      else if (Math.abs(vx) > top) vx = approach(vx, sign(vx) * top, a.airFriction);
    } else vx = approach(vx, 0, a.airFriction);
    return [vx, vy, burst, after];
  }

  // ================================================================ attack search

  private boxHits(wx: number, wy: number, r: number, tr: Track, t: number): boolean {
    const ox = tr.x[t];
    const oy = tr.y[t];
    const cx = clamp(wx, ox - tr.half, ox + tr.half);
    const cy = clamp(wy, oy, oy + tr.tall);
    const dx = wx - cx;
    const dy = wy - cy;
    return dx * dx + dy * dy <= r * r;
  }

  /**
   * First hit of a move that starts on frame s (move frame 1 happens s frames from now).
   * pos(fr, t) gives the attacker's feet at move frame fr / time t.
   */
  private scan(mi: MoveInfo, s: number, face: number, posX: (fr: number, t: number) => number, posY: (fr: number, t: number) => number, tr: Track, land = 999): { t: number; fr: number; box: Box } | null {
    for (let fr = mi.start; fr <= mi.end; fr++) {
      const t = s + fr - 1;
      if (t > tr.n || t >= land) break;
      if (t < tr.from || t > tr.until) continue;
      const boxes = mi.frames[fr];
      if (!boxes || !boxes.length) continue;
      const px = posX(fr, t);
      const py = posY(fr, t);
      for (const b of boxes) {
        if (b.h.grab ? !tr.g[t] : t <= tr.shieldUntil) continue;
        if (b.h.onlyAir && tr.g[t]) continue;
        if (b.h.onlyGround && !tr.g[t]) continue;
        if (this.boxHits(px + face * b.x, py + b.y, b.r, tr, t)) return { t, fr, box: b };
      }
    }
    return null;
  }

  /** Ground motion of a move started with some speed (dash momentum), body frame. */
  private slide(mi: MoveInfo, v0: number): number[] {
    if (Math.abs(v0) < 0.05) return mi.dx;
    const def = mi.def;
    const a = this.f.attrs;
    const dx = [0];
    let vx = v0;
    let x = 0;
    for (let fr = 1; fr <= def.len; fr++) {
      let set = false;
      if (def.vel) {
        for (const k of def.vel) {
          if (fr < k.f || fr > (k.until ?? k.f) || k.vx === undefined) continue;
          vx = k.set ? k.vx : vx + k.vx;
          set = true;
        }
      }
      x += vx;
      if (!set) vx = approach(vx, 0, a.traction * (def.traction ?? 1));
      dx[fr] = x;
    }
    return dx;
  }

  /** World launch angle of a hitbox, as the match computes it. */
  private worldAngle(h: HitboxDef, kb: number, face: number, grounded: boolean, ax: number, vx: number): number {
    let ang = h.ang;
    if (ang === 361) ang = grounded ? (kb < 60 ? 0 : Math.min(((kb - 60) / 28) * 38 + 1, 38)) : 38;
    let s = face;
    if (h.dir === 'back') s = -face;
    else if (h.dir === 'rel') s = sign(vx - ax) || face;
    return s > 0 ? ang : 180 - ang;
  }

  private value(m: Match, o: Fighter, mi: MoveInfo, hit: { t: number; fr: number; box: Box }, face: number, ax: number, tr: Track, mode: Mode, landLagAfter: number): number {
    const f = this.f;
    const h = hit.box.h;
    let v: number;
    if (h.grab) {
      v = 9 + (this.throwKills(m, o, face) ? 35 : 0) + (tr.shieldUntil > 0 ? 8 : 0);
    } else {
      const dmg = h.dmg;
      const kb = h.link ? 0 : Match.knockback(h, dmg, o.percent + dmg * 1.2, o.attrs.weight, Match.rage(f.percent));
      const ang = this.worldAngle(h, kb, face, tr.g[hit.t], ax, tr.x[hit.t]);
      const kills = kb >= 60 && m.predictKO(o, kb, ang);
      v = dmg + (kills ? 40 : 0) + Math.min(kb, 160) * 0.03;
      if (mode === 'edge' && kills) v += 15;
      if (mode === 'edge' && ang > 200 && ang < 340) v += 6;
    }
    v -= hit.t * 0.15;
    const endlag = Math.max(0, mi.faf - hit.fr) + landLagAfter;
    if (mode === 'neutral') {
      // A free opponent can see slow attacks coming and shield them.
      const p = clamp(1.2 - hit.t / 24, 0.1, 1);
      v = v * p - endlag * 0.18 * (1.35 - this.sk.aggro);
      if (mi.kind === 'smash') v -= 6 * (1.25 - this.sk.aggro);
    } else if (mode === 'edge') {
      v -= endlag * 0.05;
    } else {
      v += 6;
    }
    return v;
  }

  private throwKills(m: Match, o: Fighter, face: number): boolean {
    for (const id of ['fthrow', 'bthrow', 'uthrow', 'dthrow']) {
      const t = this.f.char.moves[id]?.throw;
      if (!t) continue;
      const kb = Match.knockback(t, t.dmg, o.percent + t.dmg, o.attrs.weight, Match.rage(this.f.percent));
      const s = t.dir === 'back' ? -face : face;
      if (m.predictKO(o, kb, s > 0 ? t.ang : 180 - t.ang)) return true;
    }
    return false;
  }

  /** Try every reachable option and return the best few. */
  private search(m: Match, o: Fighter, tr: Track, mode: Mode): Choice | null {
    const f = this.f;
    const res: Choice[] = [];
    const st = f.state;
    const face = f.facing;
    const k = this.k;
    const toward = sign(tr.x[Math.min(tr.n, 8)] - f.x) || face;
    const freeGround = f.grounded && (st === 'idle' || st === 'walk' || st === 'crouch' || st === 'attack');
    const dashing = f.grounded && (st === 'dash' || st === 'run');
    const shielding = st === 'shield';
    const push = (c: Choice) => res.push(c);

    // ---- standing moves
    if (freeGround || shielding) {
      for (const id of GROUND_MOVES) {
        const mi = k.moves.get(id);
        if (!mi || mi.proj) continue;
        if (shielding && id !== 'grab') continue;
        const dirs = [face, -face];
        for (const d of dirs) {
          const turn = d !== face && !TURNS.has(id);
          if (turn && !freeGround) continue;
          const s = turn ? 2 : 1;
          if (mi.slides && !this.onMyFloor(m, f.x + d * (mi.dx[mi.def.len] ?? 0), 0)) continue;
          const hit = this.scan(mi, s, d, (fr) => f.x + d * (mi.dx[fr] ?? 0), () => f.y, tr);
          if (!hit) continue;
          const v = this.value(m, o, mi, hit, d, f.x, tr, mode, 0) - (turn ? 0.5 : 0);
          push({ value: v, t: hit.t, name: id, build: () => [...(turn ? [{ n: 1, x: d * 0.5 }] : []), this.moveStep(id, d)] });
        }
      }
      // Out of shield: up smash and up special also work.
      if (shielding) {
        for (const id of ['usmash', 'uspecial']) {
          const mi = k.moves.get(id);
          if (!mi) continue;
          // An up special that carries the fighter past the edge leaves it helpless over the pit.
          if (!this.onMyFloor(m, f.x + face * (mi.dx[mi.def.len] ?? 0), 2)) continue;
          const hit = this.scan(mi, 1, face, (fr) => f.x + face * (mi.dx[fr] ?? 0), (fr) => f.y + (mi.dy[fr] ?? 0), tr);
          if (!hit) continue;
          const v = this.value(m, o, mi, hit, face, f.x, tr, mode, id === 'uspecial' ? 25 : 0);
          push({ value: v, t: hit.t, name: 'oos-' + id, build: () => [{ n: 1, hold: ['shield'], shield: true, ...(id === 'usmash' ? { cy: 1 } : { special: true, y: 1 }) }] });
        }
      }
    }

    // ---- dash, then a dash attack, dash grab, or smash out of the dash
    if ((freeGround && st !== 'attack') || dashing) {
      const dir = toward;
      const a = f.attrs;
      const already = dashing && face === dir;
      const prep = !already && Math.abs(this.last.x) >= 0.25 ? 1 : 0;
      for (const kk of [2, 4, 6, 8, 11, 14, 18, 23]) {
        let x = f.x;
        let vx = already ? Math.abs(f.vx) : a.dashInit;
        const sf0 = already ? f.sf : 0;
        const pivot = already ? f.pivot : face !== dir;
        for (let i = 1; i <= kk; i++) {
          const sfi = sf0 + i;
          if (pivot && sfi <= PIVOT_PLANT) vx = 0;
          else if (sfi > a.dashFrames + (pivot ? PIVOT_EXTRA : 0)) vx = approach(vx, a.run, a.runAccel);
          else vx = a.dashInit;
          x += dir * vx;
        }
        if (!this.onMyFloor(m, x, 3)) break;
        const s = prep + kk + 1;
        for (const id of ['dashAttack', 'dashGrab', 'usmash', 'fsmash'] as const) {
          const mi = k.moves.get(id);
          if (!mi) continue;
          if (id === 'dashAttack' && sf0 + kk < 4) continue;
          const dx = this.slide(mi, vx);
          const startX = x;
          const hit = this.scan(mi, s, dir, (fr) => startX + dir * (dx[fr] ?? 0), () => f.y, tr);
          if (!hit) continue;
          if (!this.onMyFloor(m, startX + dir * (dx[Math.min(mi.end + 2, mi.def.len)] ?? 0), mi.slides ? 0 : -6)) continue;
          const v = this.value(m, o, mi, hit, dir, startX, tr, mode, 0) - kk * 0.04;
          push({
            value: v,
            t: hit.t,
            name: 'dash-' + id,
            build: () => [
              ...(prep ? [{ n: 1 }] : []),
              { n: kk, x: dir },
              id === 'dashAttack' ? { n: 1, x: dir, attack: true } : id === 'dashGrab' ? { n: 1, x: dir, grab: true } : id === 'usmash' ? { n: 1, x: dir, cy: 1 } : { n: 1, x: dir, cx: dir },
            ],
          });
        }
      }
    }

    // ---- jumps with an aerial
    if (freeGround || dashing || shielding) {
      if (st !== 'attack') {
        for (const full of [false, true]) {
          for (const drift of [-1, 0, 1]) {
            const arc = this.jumpArc(m, full, drift, ARC_LEN);
            for (const id of AERIALS) {
              const mi = k.moves.get(id);
              if (!mi) continue;
              for (const ta of [4, 6, 8, 10, 13, 16, 20, 25]) {
                if (ta + mi.start - 1 > tr.n) break;
                const hit = this.scan(mi, ta, face, (_fr, t) => arc.x[t], (_fr, t) => arc.y[t], tr, arc.land);
                if (!hit) continue;
                if (!this.safeAfter(m, arc, ta + mi.faf, mode === 'edge' ? 1 : 0)) continue;
                const landsDuring = arc.land < ta + mi.def.len;
                const ac = mi.def.autoCancel;
                const lagAfter = landsDuring ? (ac && (arc.land - ta + 1 < ac[0] || arc.land - ta + 1 > ac[1]) ? 2 : mi.landLag) : 2;
                const v = this.value(m, o, mi, hit, face, arc.x[hit.t], tr, mode, lagAfter) - (full ? 0.6 : 0);
                push({ value: v, t: hit.t, name: (full ? 'fh-' : 'sh-') + id, build: () => this.jumpSteps(full, drift, ta, id, face, mi, shielding) });
              }
            }
          }
        }
      }
    }

    // ---- already in the air: aerial now or after a double jump
    if (!f.grounded && (st === 'air' || st === 'tumble' || (st === 'attack' && f.isActionable()))) {
      for (const dj of f.jumpsLeft > 0 ? [false, true] : [false]) {
        for (const drift of [-1, 0, 1]) {
          const arc = this.airArc(m, dj, drift, ARC_LEN);
          for (const id of AERIALS) {
            const mi = k.moves.get(id);
            if (!mi) continue;
            for (const ta of dj ? [2, 4, 7, 10, 14] : [1, 3, 5, 8, 12, 16]) {
              if (ta + mi.start - 1 > tr.n) break;
              const hit = this.scan(mi, ta, face, (_fr, t) => arc.x[t], (_fr, t) => arc.y[t], tr, arc.land);
              if (!hit) continue;
              if (!this.safeAfter(m, arc, ta + mi.faf, (mode === 'edge' ? 1 : 0) + (dj ? 0 : f.jumpsLeft))) continue;
              const v = this.value(m, o, mi, hit, face, arc.x[hit.t], tr, mode, arc.land < ta + mi.def.len ? mi.landLag : 2) - (dj ? 2 : 0);
              push({ value: v, t: hit.t, name: (dj ? 'dj-' : 'air-') + id, build: () => this.airSteps(dj, drift, ta, id, face, mi) });
            }
          }
        }
      }
    }

    // ---- projectile
    const nb = k.moves.get('nspecial');
    // In the air with no jump left, only shoot over the stage: a long throw past the edge falls to the bottom.
    const airShot = !f.grounded && f.isActionable() && (f.jumpsLeft > 0 || this.onStageX(m, f.x + f.vx * 20));
    if (nb?.proj && (nb.def.ready?.(f, m) ?? true) && (freeGround || airShot)) {
      for (const d of freeGround ? [face, -face] : [face]) {
        const turn = d !== face;
        const t = this.projectileHit(m, nb, d, turn ? 2 : 1, tr);
        if (t) {
          const dmg = nb.proj.def.hit.dmg;
          let v = dmg * (mode === 'neutral' ? 0.9 : 1) - t * 0.05 + (mode === 'neutral' ? 2.5 : 0) - (nb.faf - nb.proj.frame) * 0.04;
          if (mode === 'neutral' && Math.abs(o.x - f.x) < 20) v -= 4;
          push({ value: v, t, name: 'projectile', build: () => [...(turn ? [{ n: 1, x: d * 0.5 }] : []), { n: 1, special: true }] });
        }
      }
    }

    if (!res.length) return null;
    res.sort((a, b) => b.value - a.value);
    if (this.chance(this.sk.pick) || res.length === 1) return res[0];
    const good = res.filter((c) => c.value >= res[0].value * 0.6);
    return this.rng.pick(good);
  }

  /** The projectile's path; returns the frame (from now) it hits the track, or 0. */
  private projectileHit(m: Match, mi: MoveInfo, d: number, s: number, tr: Track): number {
    const p = mi.proj;
    if (!p) return 0;
    const f = this.f;
    const def = p.def;
    let x = f.x + d * 3;
    let y = f.y + f.attrs.height * 0.5;
    const ang = (def.ang ?? 0) * DEG;
    let vx = Math.cos(ang) * def.speed * d;
    let vy = Math.sin(ang) * def.speed;
    const t0 = s + p.frame - 1;
    const top = this.top(m);
    const [x1, x2] = this.edges(m);
    for (let i = 0; i <= def.life && t0 + i <= tr.n; i++) {
      const t = t0 + i;
      if (i > 0) {
        if (def.gravity) vy = Math.max(vy - def.gravity, -(def.maxFall ?? 3));
        x += vx;
        y += vy;
        if (x >= x1 && x <= x2 && y - def.r <= top && vy <= 0) {
          if (def.bounce) {
            y = top + def.r;
            vy = def.bounce;
          } else return 0;
        }
      }
      if (t >= tr.from && t <= tr.until && t > tr.shieldUntil && this.boxHits(x, y, def.r, tr, t)) return t;
    }
    return 0;
  }

  /**
   * When the move ends (frame t of the arc), can I still get home? Landing on a surface is safe.
   * Off the stage I must still be high enough and close enough; `spare` counts jumps I keep.
   */
  private safeAfter(m: Match, arc: Arc, t: number, spare: number): boolean {
    if (arc.land <= t) return true;
    const i = Math.min(arc.x.length - 1, t);
    const [x1, x2] = this.edges(m);
    const x = arc.x[i];
    const y = arc.y[i];
    const beyond = Math.max(x1 - x, x - x2);
    if (beyond <= 0 && y > this.top(m) - 2) return true;
    const ai = this.f.char.ai;
    const rise = ai.upBy * 0.8 + spare * this.f.attrs.dJump * 0.8;
    return beyond < ai.upBx + 10 + spare * 25 && this.top(m) - y < rise - 10;
  }

  // ---------------------------------------------------------------- turning choices into inputs

  /** The single input that starts a grounded move facing world direction d. */
  private moveStep(id: string, d: number): Step {
    switch (id) {
      case 'jab1': return { n: 1, attack: true };
      case 'ftilt': return { n: 1, attack: true, x: d * 0.6 };
      case 'utilt': return { n: 1, attack: true, y: 0.6 };
      case 'dtilt': return { n: 1, attack: true, y: -0.6 };
      case 'fsmash': return { n: 1, cx: d };
      case 'usmash': return { n: 1, cy: 1 };
      case 'dsmash': return { n: 1, cy: -1 };
      case 'grab': return { n: 1, grab: true };
      case 'nspecial': return { n: 1, special: true };
      case 'sspecial': return { n: 1, special: true, x: d };
      case 'dspecial': return { n: 1, special: true, y: -1 };
      case 'uspecial': return { n: 1, special: true, y: 1 };
      default: return { n: 1, attack: true };
    }
  }

  private aerialInput(id: string, face: number): Step {
    switch (id) {
      case 'fair': return { n: 1, cx: face };
      case 'bair': return { n: 1, cx: -face };
      case 'uair': return { n: 1, cy: 1 };
      case 'dair': return { n: 1, cy: -1 };
      default: return { n: 1, attack: true, x: 0 };
    }
  }

  private jumpSteps(full: boolean, drift: number, ta: number, id: string, face: number, mi: MoveInfo, fromShield: boolean): Step[] {
    const steps: Step[] = [];
    const hold = full ? 6 : 1;
    const end = ta + mi.end + 2;
    for (let t = 1; t <= end; t++) {
      const s: Step = { n: 1, x: drift };
      if (t <= hold) {
        s.jump = true;
        if (t > 1) s.hold = ['jump'];
      }
      if (fromShield && t === 1) {
        s.shield = true;
        s.hold = ['shield'];
      }
      if (t === ta) Object.assign(s, this.aerialInput(id, face), { n: 1 });
      if (id === 'nair' && t === ta) s.x = 0;
      steps.push(s);
    }
    return steps;
  }

  private airSteps(dj: boolean, drift: number, ta: number, id: string, face: number, mi: MoveInfo): Step[] {
    const steps: Step[] = [];
    const end = ta + mi.end + 2;
    for (let t = 1; t <= end; t++) {
      const s: Step = { n: 1, x: drift };
      if (dj && t === 1) s.jump = true;
      if (t === ta) Object.assign(s, this.aerialInput(id, face), { n: 1 });
      if (id === 'nair' && t === ta) s.x = 0;
      steps.push(s);
    }
    return steps;
  }

  private start(c: Choice, m: Match, out: InputFrame, why = ''): InputFrame {
    this.plan = c.build();
    this.planName = c.name;
    note(`${why}:${c.name}`);
    return this.runPlan(m, out);
  }

  private runPlan(m: Match, out: InputFrame): InputFrame {
    const s = this.plan[0];
    if (!s) return out;
    if (!s.started) {
      // A fresh press needs the button (or the second stick) up on the previous frame.
      const btnHeld = BTNS.some((b) => s[b] && this.last[b] && !s.hold?.includes(b));
      const cHeld = (s.cx || s.cy) && Math.hypot(this.last.cx, this.last.cy) >= 0.6;
      if (btnHeld || cHeld) {
        out.x = s.x ?? 0;
        out.y = s.y ?? 0;
        return out;
      }
      s.started = true;
    }
    out.x = s.x ?? 0;
    out.y = s.y ?? 0;
    out.cx = s.cx ?? 0;
    out.cy = s.cy ?? 0;
    for (const b of BTNS) out[b] = !!s[b];
    if (--s.n <= 0) this.plan.shift();
    void m;
    return out;
  }

  // ================================================================ threats and defense

  /** The soonest hit coming at me that I can see, if any. */
  private threat(m: Match): Threat | null {
    const f = this.f;
    let best: Threat | null = null;
    const half = f.attrs.width * 0.9;
    const tall = f.attrs.height * 0.95;
    for (const o of this.foes(m)) {
      if (o.state !== 'attack' || !o.move || !this.sees(o)) continue;
      const mi = knowledgeOf(o.char).moves.get(o.moveId);
      if (!mi) continue;
      const mf = o.charging ? Math.max(0, (o.move.charge?.f ?? o.mf) - 1) : o.mf;
      if (mf >= mi.end) continue;
      const tx = (f.x - o.x) * o.facing;
      const ty = f.y - o.y;
      const tvx = (f.vx - (o.move.air ? o.vx : 0)) * o.facing;
      const tvy = f.grounded ? -(o.move.air ? o.vy : 0) : f.vy - (o.move.air ? o.vy : 0);
      // Projectile moves threaten through their projectiles instead.
      const hf = firstHitFrame(mi, tx, ty, half, tall, mf, 24, tvx, tvy);
      if (!hf) continue;
      const t = hf - mf + o.hitlag;
      const grab = !!mi.frames[hf]?.some((b) => b.h.grab);
      if (!best || t < best.t) best = { t, grab, key: `${o.id}:${o.moveId}:${this.seen.get(o)?.at ?? 0}`, from: o };
    }
    for (const p of m.projectiles) {
      if (p.owner === f || (m.cfg.teams && p.owner.team === f.team)) continue;
      let x = p.x;
      let y = p.y;
      let vy = p.vy;
      for (let t = 1; t <= 24 && t <= p.life; t++) {
        if (p.def.gravity) vy = Math.max(vy - p.def.gravity, -(p.def.maxFall ?? 3));
        x += p.vx;
        y += vy;
        const fx = f.x + f.vx * t;
        const cx = clamp(x, fx - half, fx + half);
        const cy = clamp(y, f.y, f.y + tall);
        if ((x - cx) ** 2 + (y - cy) ** 2 <= p.def.r ** 2) {
          if (!best || t < best.t) best = { t, grab: false, key: `p${p.id}`, from: null };
          break;
        }
      }
    }
    return best;
  }

  private defend(m: Match, th: Threat, out: InputFrame): InputFrame | null {
    const f = this.f;
    if (!this.once('def:' + th.key, this.sk.defend)) return null;
    const t = th.t;
    note(`defend:t${Math.min(20, t)}`);
    if (f.grounded) {
      if (th.grab) {
        if (t >= SPOT_DODGE.intan[0] && t <= SPOT_DODGE.intan[1]) {
          this.plan = [{ n: 1, shield: true }, { n: 1, shield: true, hold: ['shield'], y: -1 }];
          return this.runPlan(m, out);
        }
        this.plan = [{ n: 1, jump: true }, { n: 5, jump: true, hold: ['jump'] }];
        return this.runPlan(m, out);
      }
      // Parry: drop the shield 4 frames before the hit.
      if (t >= 6 && this.chance(this.sk.parry)) {
        const r = Math.max(3, t - 3);
        this.plan = [{ n: r - 1, shield: true, hold: ['shield'] }, { n: 1 }];
        return this.runPlan(m, out);
      }
      const r = this.rng.next();
      if (r < 0.12 && t >= SPOT_DODGE.intan[0] + 1 && t <= SPOT_DODGE.intan[1]) {
        this.plan = [{ n: 1, shield: true }, { n: 1, shield: true, hold: ['shield'], y: -1 }];
        return this.runPlan(m, out);
      }
      if (r < 0.2 && t >= ROLL_BACK.intan[0] + 1 && th.from) {
        const away = sign(f.x - th.from.x) || -f.facing;
        if (this.onStageX(m, f.x + away * (f.attrs.rollDist + 6))) {
          this.plan = [{ n: 1, shield: true }, { n: 1, shield: true, hold: ['shield'], x: away }];
          return this.runPlan(m, out);
        }
      }
      // Shield and hold it until the hit is over.
      const hold = Math.max(t + 4, 8);
      this.plan = [{ n: hold, shield: true, hold: ['shield'] }];
      return this.runPlan(m, out);
    }
    // In the air: dodge if it is close, otherwise drift away.
    if (!f.airDodged && t >= 3 && t <= 14 && f.isActionable()) {
      this.plan = [{ n: 1, shield: true }];
      return this.runPlan(m, out);
    }
    return null;
  }

  // ================================================================ openings (punish, combo)

  private opening(m: Match, o: Fighter): { mode: Mode; tr: Track; key: string } | null {
    if (!this.sees(o, -Math.floor(this.sk.react / 2))) return null;
    const lag = this.lagLeft(m, o);
    if (o.state === 'hitstun' && !o.grounded) {
      const tr = this.predict(m, o, HORIZON);
      // Low levels think combos last a little longer than they do.
      tr.until = Math.min(HORIZON, lag + Math.round((1 - this.sk.combo) * 6));
      return { mode: 'combo', tr, key: `c${o.id}:${o.sf > 0 ? this.frame - o.sf : 0}` };
    }
    if (o.state === 'hitstun' && o.grounded && lag >= 3) {
      const tr = this.predict(m, o, HORIZON);
      tr.until = Math.min(HORIZON, lag + 1);
      return { mode: 'combo', tr, key: `g${o.id}:${this.frame - o.sf}` };
    }
    const vulnerable = o.state === 'dizzy' || o.state === 'shieldBreak' || (o.state === 'helpless' && !this.offstage(m, o));
    if (lag >= 5 || vulnerable) {
      const tr = this.predict(m, o, HORIZON);
      tr.until = Math.min(HORIZON, Math.max(lag, tr.from + 2) + 1);
      return { mode: 'punish', tr, key: `p${o.id}:${o.state}:${this.frame - o.sf}` };
    }
    return null;
  }

  // ================================================================ decisions

  private decide(m: Match, o: Fighter, out: InputFrame): InputFrame {
    const f = this.f;
    // 1. Defend against something I can see coming.
    const th = this.threat(m);
    if (th && th.t <= 20) {
      const d = this.defend(m, th, out);
      if (d) return d;
    }
    // 2. Punish or continue a combo.
    const op = this.opening(m, o);
    if (op && this.frame - this.lastSearch >= 2) {
      const p = op.mode === 'combo' ? this.sk.combo : this.sk.punish;
      if (this.once(op.key, p)) {
        this.lastSearch = this.frame;
        this.aimNoise(op.tr);
        const c = this.search(m, o, op.tr, op.mode);
        if (c && c.value > 0) return this.start(c, m, out, op.mode);
      }
    }
    // 3. Edgeguard someone trying to come back.
    if (this.offstage(m, o) && o.state !== 'ledgeHang' && o.state !== 'respawn') {
      const e = this.edgeguard(m, o, out);
      if (e) return e;
    }
    // 4. Neutral, on a rhythm.
    if (this.frame < this.nextThink) return this.hold(m, o, out);
    this.nextThink = this.frame + this.sk.think + this.ri(0, 3);
    return this.neutral(m, o, out);
  }

  private aimNoise(tr: Track): void {
    const e = (this.rng.next() * 2 - 1) * this.sk.aim;
    if (Math.abs(e) < 0.05) return;
    for (let i = 0; i < tr.x.length; i++) tr.x[i] += e;
  }

  private neutral(m: Match, o: Fighter, out: InputFrame): InputFrame {
    const f = this.f;
    const dx = o.x - f.x;
    const dist = Math.abs(dx);
    const dir = sign(dx) || f.facing;
    const sk = this.sk;

    // Silly moments at low levels.
    if (this.chance(sk.mistakes)) {
      const r = this.rng.next();
      if (f.grounded && r < 0.25) this.plan = [{ n: 1, jump: true }, { n: 4, jump: true, hold: ['jump'] }];
      else if (f.grounded && r < 0.4) this.plan = [this.moveStep(this.rng.pick(['jab1', 'ftilt', 'fsmash', 'dsmash', 'utilt']), dir)];
      else if (f.grounded && r < 0.5) this.plan = [{ n: 1, shield: true }, { n: 1, shield: true, hold: ['shield'], x: this.rng.pick([-1, 1]) }];
      else if (f.grounded && r < 0.53 && this.level <= 3) {
        const out2 = this.blank();
        out2.taunt = true;
        return out2;
      } else if (r < 0.75) {
        this.intent = 'wait';
        this.intentUntil = this.frame + this.ri(15, 45);
        return this.hold(m, o, out);
      }
      if (this.plan.length) return this.runPlan(m, out);
    }

    // Attack when something connects.
    if (this.sees(o)) {
      const tr = this.predict(m, o, 36);
      this.aimNoise(tr);
      const c = this.search(m, o, tr, 'neutral');
      const bar = 1.5 + (1 - sk.aggro) * 5;
      if (c && c.value > bar) return this.start(c, m, out, 'neutral');
    }

    // Choose how to move until the next decision.
    const r = this.rng.next();
    const aggro = sk.aggro;
    const range = f.char.ai.range;
    const hasProj = !!this.k.moves.get('nspecial')?.proj;
    let next: Intent;
    if (Math.abs(o.y - f.y) > 18 && o.grounded && o.y > f.y) next = 'platform';
    else if (dist > 50) next = hasProj && r < (f.char.ai.zoner ? 0.4 : 0.15) ? 'wait' : r < 0.8 ? 'approach' : 'dance';
    else if (dist > range + 10) next = r < 0.35 + aggro * 0.35 ? 'approach' : r < 0.75 ? 'dance' : r < 0.9 ? 'space' : 'wait';
    else next = r < 0.25 + aggro * 0.3 ? 'approach' : r < 0.55 ? 'space' : r < 0.7 ? 'retreat' : r < 0.85 ? 'shield' : 'wait';
    if (!f.grounded) next = 'approach';
    // Projectile at range.
    if (hasProj && f.grounded && dist > 30 && r < (f.char.ai.zoner ? 0.5 : 0.18) && this.sees(o)) {
      const turn = dir !== f.facing;
      this.plan = [...(turn ? [{ n: 1, x: dir * 0.5 }] : []), { n: 1, special: true }];
      return this.runPlan(m, out);
    }
    this.intent = next;
    this.intentUntil = this.frame + this.sk.think + this.ri(4, 14);
    this.danceAt = this.frame;
    return this.hold(m, o, out);
  }

  /** Keep doing the current movement intent. */
  private hold(m: Match, o: Fighter, out: InputFrame): InputFrame {
    const f = this.f;
    const dx = o.x - f.x;
    const dist = Math.abs(dx);
    const dir = sign(dx) || f.facing;
    const range = f.char.ai.range;
    if (!f.grounded) return this.airHold(m, o, out);
    const safe = (d: number) => this.onStageX(m, f.x + d * 8, 3);
    switch (this.intent) {
      case 'approach':
        if (dist > range * 0.8 && safe(dir)) out.x = dir;
        break;
      case 'space':
        if (dist > range + 4 && safe(dir)) out.x = dir * 0.6;
        else if (dist < range - 5 && safe(-dir)) {
          this.intent = 'retreat';
          this.danceAt = this.frame;
        } else if (f.facing !== dir) out.x = dir * 0.3;
        break;
      case 'retreat':
        if (safe(-dir) && this.frame - this.danceAt < 8) out.x = -dir;
        else if (f.facing !== dir) out.x = dir * 0.3;
        break;
      case 'dance': {
        if (this.frame - this.danceAt > this.ri(7, 13)) {
          this.danceDir = -this.danceDir;
          this.danceAt = this.frame;
        }
        const d = this.danceDir > 0 ? dir : -dir;
        // A dash needs the stick back in the middle before each flick.
        out.x = Math.abs(this.last.x) >= 0.25 && sign(this.last.x) !== d ? 0 : safe(d) ? d : 0;
        break;
      }
      case 'shield':
        if (dist < range + 14) out.shield = true;
        break;
      case 'platform': {
        // Get under the opponent, then jump up.
        if (Math.abs(dx) > 4 && safe(dir)) out.x = dir;
        else if (f.grounded && o.y > f.y + 10) {
          this.plan = [{ n: 1, jump: true }, { n: 6, jump: true, hold: ['jump'], x: sign(dx) * 0.4 }];
          return this.runPlan(m, out);
        }
        break;
      }
      case 'center': {
        const cx = m.stage.centerX();
        if (Math.abs(cx - f.x) > 8) out.x = sign(cx - f.x);
        break;
      }
      case 'crouch':
        out.y = -0.8;
        break;
      case 'wait':
      default:
        if (f.facing !== dir && dist > 3) out.x = dir * 0.3;
        break;
    }
    // Drop off a platform toward a target below.
    if (f.grounded && f.groundId >= 100 && o.y < f.y - 8 && this.chance(0.08)) {
      this.plan = [{ n: 1, y: -1 }, { n: 2 }];
      return this.runPlan(m, out);
    }
    if (this.frame >= this.intentUntil) this.nextThink = Math.min(this.nextThink, this.frame);
    return out;
  }

  private airHold(m: Match, o: Fighter, out: InputFrame): InputFrame {
    const f = this.f;
    // Try an aerial if one connects.
    if (this.frame - this.lastSearch >= 3 && this.sees(o)) {
      this.lastSearch = this.frame;
      const tr = this.predict(m, o, 30);
      this.aimNoise(tr);
      const c = this.search(m, o, tr, 'neutral');
      if (c && c.value > 1 + (1 - this.sk.aggro) * 3) return this.start(c, m, out, 'air');
    }
    const dx = o.x - f.x;
    out.x = Math.abs(dx) > 6 ? sign(dx) : 0;
    // Stay over the stage.
    if (!this.onStageX(m, f.x + f.vx * 12, 2)) out.x = sign(m.stage.centerX() - f.x);
    this.fastFall(m, out);
    return out;
  }

  private fastFall(m: Match, out: InputFrame): void {
    const f = this.f;
    if (f.fastFalling || f.vy > 0 || !this.onStageX(m, f.x, 4)) return;
    if (!this.once(`ff${this.frame >> 4}`, this.sk.fastFall)) return;
    if (this.last.y > -0.25) out.y = -1;
  }

  // ================================================================ moves in progress

  private duringMove(m: Match, o: Fighter | null, out: InputFrame): InputFrame {
    const f = this.f;
    const mv = f.move;
    if (!mv) return out;
    // Moves that steer something (a missile, a held grenade) bring their own driver.
    const steer = mv.cpuSteer?.(f, m, o);
    if (steer) return { ...out, ...steer };
    if (!f.grounded) {
      if (mv.heldFlight) {
        // A fuel flight only rises while special is held. Below the stage top, steer to just outside
        // the edge so the ledge catches the fighter. Above it, drift in and let go once over the stage.
        const [x1, x2] = this.edges(m);
        const side = f.x < (x1 + x2) / 2 ? -1 : 1;
        const edge = side < 0 ? x1 : x2;
        const beyond = (f.x - edge) * side;
        if (f.y < this.top(m) + 2) {
          const d = edge + side * (f.attrs.width + 1.5) - f.x;
          out.x = Math.abs(d) > 1.5 ? sign(d) : 0;
          out.special = this.offstage(m, f);
        } else {
          out.x = -side;
          out.special = beyond > -2;
        }
        return out;
      }
      if (this.offstage(m, f) && mv.special) {
        // Aim the stick at a point just outside and above the ledge: drift-steered recoveries
        // drift that way, and aimed ones (rockets, dashes) fly that way.
        const [x1, x2] = this.edges(m);
        const side = f.x < (x1 + x2) / 2 ? -1 : 1;
        const ax = (side < 0 ? x1 : x2) + side * (f.attrs.width + 1.5);
        const ay = this.top(m) + 6;
        const dx = ax - f.x;
        const dy = ay - (f.y + f.attrs.height * 0.3);
        const d = Math.hypot(dx, dy) || 1;
        out.x = dx / d;
        out.y = Math.max(-0.5, dy / d);
      } else if (this.offstage(m, f)) {
        out.x = this.recoveryDrift(m);
      } else if (o) {
        const dx = o.x - f.x;
        out.x = Math.abs(dx) > 4 ? sign(dx) * 0.7 : 0;
        if (!this.onStageX(m, f.x + f.vx * 10, 2)) out.x = sign(m.stage.centerX() - f.x);
      }
      if (mv.air && f.mf > (this.k.moves.get(f.moveId)?.end ?? 99)) this.fastFall(m, out);
    }
    return out;
  }

  // ================================================================ shield

  private inShield(m: Match, o: Fighter | null, out: InputFrame): InputFrame {
    const f = this.f;
    if (f.state === 'shieldDrop') return out;
    const th = this.threat(m);
    if (th && th.t <= 8 && !th.grab) {
      if (f.shield < 12 && th.from) {
        const away = sign(f.x - th.from.x) || -f.facing;
        if (this.onStageX(m, f.x + away * 20)) {
          out.shield = true;
          if (Math.abs(this.last.x) < 0.25) out.x = away;
          return out;
        }
      }
      out.shield = true;
      return out;
    }
    if (o && f.state === 'shield') {
      const op = this.opening(m, o);
      const lag = this.lagLeft(m, o);
      if (lag >= 3 && this.once(`oos${o.id}:${this.frame - o.sf}:${o.state}`, this.sk.punish)) {
        const tr = op?.tr ?? this.predict(m, o, HORIZON);
        tr.until = Math.min(HORIZON, lag + 2);
        const c = this.search(m, o, tr, 'punish');
        if (c && c.value > 0) {
          out.shield = true;
          return this.start(c, m, out, 'oos');
        }
      }
    }
    if (f.state === 'shieldStun') {
      out.shield = true;
      return out;
    }
    // Nothing coming: let go (sometimes keep it up a moment longer).
    if (th && th.t <= 16) out.shield = true;
    else if (f.sf < 4 + this.ri(0, 6)) out.shield = true;
    return out;
  }

  // ================================================================ edgeguarding

  private edgeguard(m: Match, o: Fighter, out: InputFrame): InputFrame | null {
    const f = this.f;
    if (!this.once(`eg${o.id}:${o.stocks}:${Math.floor(this.frame / 240)}`, this.sk.edgeguard)) return null;
    if (!f.grounded) return null;
    const [x1, x2] = this.edges(m);
    const side = o.x < (x1 + x2) / 2 ? -1 : 1;
    const edge = side < 0 ? x1 : x2;
    // Hit them as they come in.
    if (this.frame - this.lastSearch >= 2) {
      this.lastSearch = this.frame;
      const tr = this.predict(m, o, 40);
      const c = this.search(m, o, tr, 'edge');
      if (c && c.value > 4) return this.start(c, m, out, 'edge');
    }
    // Ledge trump: grab the ledge first when they are about to.
    const L = m.stage.ledges.find((l) => l.side === side);
    const below = L ? L.y - o.y : 0;
    if (L && L.occupant < 0 && this.level >= 6 && (o.state === 'helpless' || (o.state === 'attack' && !!o.move?.helpless)) && below > 2 && below < 30 && Math.abs(o.x - edge) < 25 && Math.abs(f.x - edge) < 18 && this.once(`trump${o.id}:${o.stocks}`, 0.5)) {
      // Walk off the edge, then hold back toward the stage to catch the ledge.
      const n = Math.max(1, Math.ceil(Math.abs(edge - f.x) / f.attrs.walk) + 8);
      this.plan = [{ n, x: side * 0.7 }, { n: 20, x: -side }];
      return this.runPlan(m, out);
    }
    // Stand near the edge, facing out.
    const spot = edge - side * (6 + this.rng.next() * 4);
    if (Math.abs(f.x - spot) > 3) out.x = sign(spot - f.x) * (Math.abs(f.x - spot) > 12 ? 1 : 0.6);
    else if (f.facing !== side) out.x = side * 0.3;
    return out;
  }

  // ================================================================ recovery

  private recover(m: Match, out: InputFrame): InputFrame | null {
    const f = this.f;
    const [x1, x2] = this.edges(m);
    const top = this.top(m);
    const side = f.x < (x1 + x2) / 2 ? -1 : 1;
    const edge = side < 0 ? x1 : x2;
    const beyond = (f.x - edge) * side;
    const below = top - f.y;
    if (beyond <= 0 && below <= 1) return null;
    const toward = -side;
    const st = f.state;
    // A move already running steers itself: duringMove aims recovery specials at the ledge.
    if (st === 'attack' && !f.isActionable()) return null;
    out.x = this.recoveryDrift(m);
    if (st !== 'air' && st !== 'tumble') return out;
    const ai = f.char.ai;
    const vy = f.vy + f.kby;
    const key = `rec${f.stocks}:${f.ledgeGrabs}:${Math.floor(this.frame / 600)}`;
    if (!this.rolls.has(key)) {
      this.rolls.set(key, true);
      const s = this.sk.recover;
      this.recoverStyle = { jumpBelow: -8 + this.rng.next() * 14 * (0.3 + s), upBHigh: this.chance(0.25 + 0.4 * s) };
    }
    // Panic tumble at low levels: sometimes waste a frame or two.
    if (this.chance((1 - this.sk.recover) * 0.15)) return out;
    const upX = ai.upBx;
    const upY = ai.upBy;
    // Side special: a move that leaves the fighter helpless is only worth it when it reaches the stage or ledge.
    const sideMi = this.k.moves.get('sspecialAir') ?? this.k.moves.get('sspecial');
    const usedSide = f.usedOnce.has('sspecial') || f.usedOnce.has('sspecialAir');
    const sideX = sideMi ? Math.abs(sideMi.dx[sideMi.def.len] ?? 0) : 0;
    const sideReaches = beyond <= sideX - 2 && below > -20 && below < 8;
    const canSide = ai.sideBRecovery && !usedSide && !!sideMi && (!sideMi.def.helpless || sideReaches);
    // Too far sideways: side special or jump early to cover distance.
    if (beyond > upX + 30 && below < 25) {
      if (canSide && below > -40) {
        this.plan = [{ n: 1, special: true, x: toward }, { n: 20, x: toward }];
        return this.runPlan(m, out);
      }
      if (f.jumpsLeft > 0 && vy < 0.5) {
        this.plan = [{ n: 1, jump: true, x: toward }, { n: 3, x: toward }];
        return this.runPlan(m, out);
      }
    }
    // Double jump when falling near or below the ledge.
    if (f.jumpsLeft > 0) {
      if (vy < 0.3 && below > this.recoverStyle.jumpBelow) {
        const d = this.recoveryDrift(m);
        this.plan = [{ n: 1, jump: true, x: d }];
        return this.runPlan(m, out);
      }
      return out;
    }
    // Still rising from a jump: save the up special for the top of the arc.
    if (vy > 0.4) return out;
    // Under the stage lip the up special would hit the stage: drift out first unless out of time.
    const clear = beyond >= f.attrs.width * 0.8;
    // Up special when the ledge (or the stage) is in reach.
    const reachY = below + f.attrs.height * 0.3;
    const inReach = beyond <= upX + 6 && reachY <= upY * 0.92;
    const late = vy < -0.5 && reachY > upY * (this.recoverStyle.upBHigh ? 0.35 : 0.55);
    if (((inReach && late) || reachY > upY * 0.85) && (clear || reachY > upY * 1.1)) {
      // Straight up, or up and back toward the stage to turn around when facing away.
      this.plan = [{ n: 1, special: true, y: 1, x: f.facing === toward ? 0 : toward * 0.6 }];
      return this.runPlan(m, out);
    }
    // Side special as a last boost.
    if (beyond > upX + 6 && canSide) {
      this.plan = [{ n: 1, special: true, x: toward }, { n: 16, x: toward }];
      return this.runPlan(m, out);
    }
    return out;
  }

  /**
   * Sideways stick while coming back: below the stage top, aim just outside the edge (the stage
   * body blocks anyone underneath it, and the ledge is caught from outside); above it, head in.
   */
  private recoveryDrift(m: Match): number {
    const f = this.f;
    const [x1, x2] = this.edges(m);
    const side = f.x < (x1 + x2) / 2 ? -1 : 1;
    const edge = side < 0 ? x1 : x2;
    const below = this.top(m) - f.y;
    const aim = below > -2 ? edge + side * (f.attrs.width + 1.5) : edge - side * 8;
    const d = aim - f.x;
    return Math.abs(d) > 1 ? sign(d) : 0;
  }

  private driftHome(m: Match, out: InputFrame): InputFrame {
    const f = this.f;
    const [x1, x2] = this.edges(m);
    if (this.offstage(m, f)) out.x = this.recoveryDrift(m);
    else if (f.x < x1 + 6) out.x = 1;
    else if (f.x > x2 - 6) out.x = -1;
    return out;
  }

  // ================================================================ being hit

  /** Directional influence on the launch and smash DI during the freeze. */
  private influence(m: Match, out: InputFrame): InputFrame {
    const f = this.f;
    if (!this.diDir) this.diDir = this.chooseDI(m);
    if (f.hitlag <= 1) {
      out.x = this.diDir[0];
      out.y = this.diDir[1];
      return out;
    }
    if (this.sk.sdi > 0 && f.hitlag > 2) {
      const att = f.lastHitBy >= 0 ? m.fighters[f.lastHitBy] : null;
      const away = att ? sign(f.x - att.x) || 1 : 1;
      const linked = !!f.pending?.vel;
      if (this.chance(this.sk.sdi) && Math.abs(this.last.x) < 0.25 && Math.abs(this.last.y) < 0.25) {
        out.x = linked ? away : this.diDir[0];
        out.y = linked ? 0.5 : this.diDir[1];
      }
    }
    return out;
  }

  private chooseDI(m: Match): [number, number] {
    const f = this.f;
    const p = f.pending;
    if (!p || p.vel || p.kb <= 0) return [0, 0];
    if (!this.chance(this.sk.di)) {
      if (this.chance(0.5)) return [0, 0];
      const a = this.ri(0, 7) * 45 * DEG;
      return [Math.cos(a), Math.sin(a)];
    }
    const att = f.lastHitBy >= 0 ? m.fighters[f.lastHitBy] : null;
    const cands: [number, number][] = [[0, 0]];
    for (let i = 0; i < 8; i++) cands.push([Math.cos(i * 45 * DEG), Math.sin(i * 45 * DEG)]);
    let best: [number, number] = [0, 0];
    let bestScore = -1e9;
    for (const c of cands) {
      const r = this.flight(m, p.kb, p.ang, p.tumble, p.speedMult ?? 1, c, p.hitstun);
      // Survive first; for weak hits, get away from the attacker.
      let score = r.dies ? -1000 + r.margin : r.margin;
      if (!r.dies && p.kb < 90 && att) score = Math.abs(r.endX - att.x) + (r.endY - att.y) * 0.2 + Math.min(r.margin, 40) * 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  /** Simulate my launch with a stick direction: do I die, and how close do I get to a blast line? */
  private flight(m: Match, kb: number, ang0: number, tumble: boolean, speedMult: number, stick: [number, number], hitstun: number): { dies: boolean; margin: number; endX: number; endY: number } {
    const f = this.f;
    let ang = ang0;
    let speedK = speedMult;
    const mag = Math.hypot(stick[0], stick[1]);
    if (tumble && mag > 0.3) {
      const sAng = Math.atan2(stick[1], stick[0]) / DEG;
      ang += DI_MAX_DEG * Math.sin(angleDiff(ang, sAng) * DEG) * Math.min(1, mag);
      if (!vertical(ang) && Math.abs(stick[1]) > 0.2) speedK *= stick[1] > 0 ? 1 + (LSI_UP - 1) * Math.min(1, stick[1]) : 1 - (1 - LSI_DOWN) * Math.min(1, -stick[1]);
    }
    const sp = kb * LAUNCH_SPEED_MULT * speedK;
    let kx = Math.cos(ang * DEG) * sp;
    let ky = Math.sin(ang * DEG) * sp;
    if (tumble && !vertical(ang)) ky += 5 * (f.attrs.gravity - 0.075);
    const b = m.stage.def.blast;
    let x = f.x;
    let y = f.y + f.attrs.height * 0.5;
    let vy = 0;
    let margin = 1e9;
    const frames = Math.min(240, hitstun + 40);
    for (let i = 0; i < frames; i++) {
      const s = Math.hypot(kx, ky);
      if (s > 0) {
        const ns = Math.max(0, s - LAUNCH_DECAY);
        kx *= ns / s;
        ky *= ns / s;
      }
      vy = Math.max(vy - f.attrs.gravity, -f.attrs.fall);
      x += kx;
      y += ky + vy;
      if (x < b.left || x > b.right || y < b.bottom || (y > b.top && ky + vy >= TOP_KO_SPEED)) return { dies: true, margin: 0, endX: x, endY: y };
      margin = Math.min(margin, x - b.left, b.right - x, y - b.bottom, b.top - y + (ky + vy < TOP_KO_SPEED ? 40 : 0));
      if (s < 0.2 && i > hitstun) break;
    }
    return { dies: false, margin, endX: x, endY: y };
  }

  /** Flying after a hit: get ready to tech the landing. */
  private flying(m: Match, out: InputFrame): InputFrame {
    const f = this.f;
    if (f.grounded) return out;
    const key = `tech${f.lastHitFrame}`;
    if (!this.techPlan || !this.rolls.has(key)) {
      const will = this.once(key, this.sk.tech);
      const r = this.rng.next();
      const inward = sign(m.stage.centerX() - f.x) || 1;
      this.techPlan = { press: false, x: will ? (r < 0.4 ? 0 : r < 0.7 ? inward : -inward) : 0, will };
    }
    const will = this.techPlan.will;
    // Predict when I hit the ground.
    let x = f.x;
    let y = f.y;
    let kbx = f.kbx;
    let kby = f.kby;
    let vy = f.vy;
    let hit = 0;
    let speed = 0;
    for (let t = 1; t <= 10; t++) {
      const s = Math.hypot(kbx, kby);
      if (s > 0) {
        const ns = Math.max(0, s - LAUNCH_DECAY * (f.ticks || 1));
        kbx *= ns / s;
        kby *= ns / s;
      }
      vy = Math.max(vy - f.attrs.gravity, -f.attrs.fall);
      const py = y;
      x += f.vx + kbx;
      y += vy + kby;
      if (vy + kby <= 0 && this.landY(m, x, py, y) !== null) {
        hit = t;
        speed = Math.hypot(kbx, kby);
        break;
      }
    }
    if (will && hit > 0 && hit <= 6 && speed <= TECH_MAX_SPEED + 0.5 && !this.techPlan.press) {
      this.press(out, 'shield');
      if (out.shield) this.techPlan.press = true;
    }
    if (this.techPlan.press) out.x = this.techPlan.x;
    return out;
  }

  private mashOut(out: InputFrame): InputFrame {
    if (this.chance(this.sk.mash)) {
      const b: Btn = this.frame % 2 === 0 ? 'attack' : 'jump';
      this.press(out, b);
      if (!out[b]) this.press(out, b === 'attack' ? 'special' : 'grab');
      out.x = Math.abs(this.last.x) < 0.25 ? (this.frame % 4 < 2 ? 1 : -1) : 0;
    }
    return out;
  }

  // ================================================================ ledge, getup, respawn, throws

  private onLedge(m: Match, o: Fighter | null, out: InputFrame): InputFrame {
    const f = this.f;
    const L = f.ledge;
    if (!L) return out;
    const toward = -L.side;
    if (!this.ledgeChoice) {
      const near = o && Math.abs(o.x - L.x) < 30 && Math.abs(o.y - L.y) < 20 && o.state !== 'dead';
      const sk = this.sk;
      const wait = Math.round(LEDGE_CATCH + 1 + (near ? this.rng.next() * (10 + 40 * sk.ledge) : this.rng.next() * 12) + (1 - sk.ledge) * this.rng.next() * 50);
      let kind: 'climb' | 'jump' | 'roll' | 'attack' | 'drop';
      const r = this.rng.next();
      if (!near) kind = r < 0.6 ? 'climb' : r < 0.85 ? 'jump' : 'roll';
      else if (sk.ledge < 0.3) kind = r < 0.5 ? 'climb' : r < 0.75 ? 'jump' : 'roll';
      else kind = r < 0.22 ? 'climb' : r < 0.47 ? 'jump' : r < 0.67 ? 'roll' : r < 0.87 ? 'attack' : 'drop';
      this.ledgeChoice = { act: Math.min(wait, LEDGE_HANG_MAX - 10), kind };
    }
    if (f.sf < this.ledgeChoice.act) return out;
    switch (this.ledgeChoice.kind) {
      case 'climb':
        out.x = toward;
        break;
      case 'jump':
        this.press(out, 'jump');
        out.x = toward * 0.5;
        break;
      case 'roll':
        this.press(out, 'shield');
        break;
      case 'attack':
        this.press(out, 'attack');
        break;
      case 'drop': {
        // Let go, then jump back with an aerial.
        out.x = -toward;
        const aer = this.k.moves.has('fair') ? 'fair' : 'nair';
        this.plan = [{ n: 6 }, { n: 1, jump: true, x: toward }, { n: 4, x: toward }, { ...this.aerialInput(aer, toward), x: toward }, { n: 20, x: toward }];
        break;
      }
    }
    return out;
  }

  private getUp(m: Match, o: Fighter | null, out: InputFrame): InputFrame {
    const f = this.f;
    if (f.state === 'knockdown') return out;
    if (!this.downChoice) {
      const r = this.rng.next();
      const inward = sign(m.stage.centerX() - f.x) || 1;
      void inward;
      const near = o && Math.abs(o.x - f.x) < 20;
      const kind = r < 0.3 ? 'up' : r < 0.55 ? 'in' : r < 0.8 ? 'out' : near ? 'attack' : 'up';
      this.downChoice = { act: this.ri(1, Math.round(4 + 30 * (1 - this.sk.ledge))), kind };
    }
    if (f.sf < this.downChoice.act) return out;
    const inward = sign(m.stage.centerX() - f.x) || 1;
    switch (this.downChoice.kind) {
      case 'up':
        out.y = 1;
        break;
      case 'in':
        out.x = inward;
        break;
      case 'out':
        out.x = this.onStageX(m, f.x - inward * 26, 2) ? -inward : inward;
        break;
      case 'attack':
        this.press(out, 'attack');
        break;
    }
    return out;
  }

  private respawn(out: InputFrame): InputFrame {
    const f = this.f;
    if (f.sf <= 1) this.respawnAt = 25 + this.ri(0, Math.round(30 + 60 * (1 - this.sk.react / 40)));
    if (f.sf >= this.respawnAt) out.y = -1;
    return out;
  }

  private holding(m: Match, out: InputFrame): InputFrame {
    const f = this.f;
    const v = f.grabbing;
    if (!v) return out;
    if (!this.holdChoice) {
      const face = f.facing;
      // Pick the throw: one that kills, else toward the nearest edge, else a combo starter.
      let dir: 'fwd' | 'back' | 'up' | 'down' = 'fwd';
      let found = false;
      for (const [id, d] of [['fthrow', 'fwd'], ['bthrow', 'back'], ['uthrow', 'up'], ['dthrow', 'down']] as const) {
        const t = f.char.moves[id]?.throw;
        if (!t) continue;
        const kb = Match.knockback(t, t.dmg, v.percent + t.dmg, v.attrs.weight, Match.rage(f.percent));
        const s = t.dir === 'back' ? -face : face;
        if (m.predictKO(v, kb, s > 0 ? t.ang : 180 - t.ang)) {
          dir = d;
          found = true;
          break;
        }
      }
      if (!found) {
        const [x1, x2] = this.edges(m);
        const nearEdge = Math.min(f.x - x1, x2 - f.x) < 40;
        const edgeDir = f.x - x1 < x2 - f.x ? -1 : 1;
        const r = this.rng.next();
        if (v.percent < 70 && r < 0.55 + 0.3 * this.sk.combo) dir = this.rng.chance(0.6) ? 'down' : 'up';
        else if (nearEdge) dir = edgeDir === face ? 'fwd' : 'back';
        else dir = r < 0.5 ? 'fwd' : 'back';
      }
      const pummels = this.level >= 3 && v.percent > 20 ? this.ri(0, this.level >= 7 ? 3 : 2) : 0;
      this.holdChoice = { act: this.frame + 6 + this.ri(0, Math.round(8 * (1 - this.sk.punish))), dir, pummels };
    }
    const hc = this.holdChoice;
    if (this.frame < hc.act || f.sf < 5) return out;
    if (hc.pummels > 0 && f.grabTimer > 30) {
      if (!this.last.attack) {
        out.attack = true;
        hc.pummels--;
        hc.act = this.frame + 4;
      }
      return out;
    }
    const face = f.facing;
    if (hc.dir === 'fwd') out.x = face;
    else if (hc.dir === 'back') out.x = -face;
    else if (hc.dir === 'up') out.y = 1;
    else out.y = -1;
    return out;
  }

  private wander(m: Match, out: InputFrame): InputFrame {
    const f = this.f;
    const cx = m.stage.centerX();
    if (f.grounded && Math.abs(cx - f.x) > 20) out.x = sign(cx - f.x) * 0.6;
    return out;
  }
}

function vertical(a: number): boolean {
  const n = ((a % 360) + 360) % 360;
  return (n >= 65 && n <= 115) || (n >= 245 && n <= 295);
}
