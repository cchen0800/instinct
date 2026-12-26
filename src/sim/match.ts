// A match: fighters, stage, projectiles, hit detection, knockback, KOs, and the win condition.
import {
  FRESH_BONUS, GRAB_IMMUNITY, HITSTUN_MULT, LAUNCH_DECAY, LAUNCH_SPEED_MULT, MAX_PERCENT, METEOR_LINE_BELOW_CAM,
  METEOR_LINE_SPEED, ONE_ON_ONE_DAMAGE, PARRY_ATTACKER_LAG, PARRY_DEFENDER_LAG, PARRY_WINDOW, RAGE_MAX, RESPAWN_DELAY,
  SHIELD_DMG_MULT, SHIELD_HITLAG_MULT, SHORT_HOP_DAMAGE, STALE_WEIGHTS, TOP_KO_SPEED, TUMBLE_KB, grabHoldFrames,
  hitlagFrames, shieldstunFrames, SHIELD_STALE_WEIGHT } from './constants.ts';
import { type ActiveHitbox, type Capsule, Fighter, type PendingLaunch } from './fighter.ts';
import { clamp, pointSegDist2, segSegDist2, sign } from './math.ts';
import { Rng } from './rng.ts';
import { entranceWait } from './entrances.ts';
import { POWER, freezeSteps } from './tempo.ts';
import { Stage, type StageDef } from './stage.ts';
import {
  type BlastDef, type CharacterDef, type Facing, type HitboxDef, type InputFrame, NEUTRAL_INPUT, type ProjectileDef, type SimEvent,
  type MoveDef, type ThrowDef,
} from './types.ts';

export interface PlayerConfig {
  char: CharacterDef;
  palette: number;
  team: number;
  /** 0 = human, 1..9 = CPU level. */
  cpu: number;
  name: string;
}

export interface MatchConfig {
  stage: StageDef;
  players: PlayerConfig[];
  stocks: number;
  /** Frames; 0 = no time limit. */
  time: number;
  teams: boolean;
  seed: number;
}

export class Projectile {
  readonly id: number;
  owner: Fighter;
  readonly def: ProjectileDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  age = 0;
  hitsLeft: number;
  dmgMult = 1;
  hitIds = new Set<number>();
  /** Stale multiplier taken at this projectile's first hit, and whether it entered the queue yet. */
  stale: number | null = null;
  staleQueued = false;
  dead = false;
  /** The platform it lies on, or -1. */
  on = -1;
  /** Explosions launch each fighter away from their center instead of along the flight path. */
  radial = false;
  px: number;
  py: number;

  constructor(id: number, owner: Fighter, def: ProjectileDef, x: number, y: number) {
    this.id = id;
    this.owner = owner;
    this.def = def;
    this.x = this.px = x;
    this.y = this.py = y;
    const ang = ((def.ang ?? 0) * Math.PI) / 180;
    this.vx = Math.cos(ang) * def.speed * owner.facing;
    this.vy = Math.sin(ang) * def.speed;
    this.life = def.life;
    this.hitsLeft = def.pierce ?? 1;
  }
}

/** An explosion in progress. */
interface Blast {
  owner: Fighter;
  x: number;
  y: number;
  def: BlastDef;
  age: number;
  hit: Set<number>;
  proj: Projectile;
}

interface PendingHit {
  a: Fighter;
  v: Fighter;
  h: HitboxDef;
  x: number;
  y: number;
  proj: Projectile | null;
  key: number;
  /** The move that hit, taken when it touched: a trade can end the move before its hit is worked out. */
  mv: MoveDef | null;
}

export class Match {
  readonly cfg: MatchConfig;
  readonly stage: Stage;
  readonly fighters: Fighter[];
  readonly rng: Rng;
  projectiles: Projectile[] = [];
  blasts: Blast[] = [];
  events: SimEvent[] = [];
  frame = 0;
  phase: 'countdown' | 'play' | 'end' = 'countdown';
  countdown = 150;
  timeLeft: number;
  winner = -1;
  winnerTeam = -1;
  /** Fighters in the order they were eliminated. */
  eliminated: number[] = [];
  private dmgMult: number;
  private projSeq = 0;
  /** Frames since the game ended. */
  endFrame = 0;

  constructor(cfg: MatchConfig) {
    this.cfg = cfg;
    this.stage = new Stage(cfg.stage);
    this.rng = new Rng(cfg.seed);
    this.fighters = cfg.players.map(
      (p, i) => new Fighter(i, p.char, { palette: p.palette, team: cfg.teams ? p.team : i, stocks: cfg.stocks, cpuLevel: p.cpu, name: p.name }),
    );
    this.dmgMult = cfg.players.length === 2 ? ONE_ON_ONE_DAMAGE : 1;
    this.timeLeft = cfg.time;
    this.fighters.forEach((f, i) => {
      const [x, y] = cfg.stage.spawns[i % cfg.stage.spawns.length];
      f.spawn(x, y, (x <= 0 ? 1 : -1) as Facing);
      f.enter(entranceWait(cfg.players.map((p) => p.char), i, this.countdown));
    });
  }

  emit(e: SimEvent): void {
    this.events.push(e);
  }

  // ------------------------------------------------------------ main step

  step(inputs: readonly InputFrame[]): void {
    this.events.length = 0;
    this.frame++;
    this.stage.update(this.frame);

    if (this.phase === 'countdown') {
      this.countdown--;
      if (this.countdown <= 0) {
        this.phase = 'play';
        for (const f of this.fighters) if (f.state === 'entrance') f.ready();
      }
    } else if (this.phase === 'play' && this.cfg.time > 0) {
      this.timeLeft--;
      if (this.timeLeft <= 0) this.endByTime();
    } else if (this.phase === 'end') {
      this.endFrame++;
      // The winner gets a moment of their own: once they stand still, they take their win pose.
      const best = this.fighters[this.winner];
      if (best && this.endFrame >= 26 && best.state === 'idle' && best.grounded) best.go('victory');
    }

    const live = this.phase === 'play';
    this.fighters.forEach((f, i) => f.update(this, live ? inputs[i] ?? NEUTRAL_INPUT : NEUTRAL_INPUT));
    this.updateProjectiles();
    for (const f of this.fighters) f.computeHitboxes();
    if (this.phase !== 'countdown') {
      this.resolveHits();
      this.resolveGrabs();
    }
    this.pushApart();
    this.checkBlastZones();
    this.handleRespawns();
    if (this.phase === 'play') this.checkEnd();
  }

  // ------------------------------------------------------------ projectiles

  spawnProjectile(f: Fighter, def: ProjectileDef): void {
    const j = def.from === 'muzzle' ? f.joints.wpnTip : f.joints.handN;
    const hand = f.world(j.x, j.y);
    if (def.from === 'muzzle') hand.y += 0.9; // the barrel lies above the hand
    const x = hand.x + f.facing * def.r * 0.5;
    const y = Math.max(f.y + def.r + 0.5, hand.y);
    this.projectiles.push(new Projectile(++this.projSeq, f, def, x, y));
    this.emit({ t: 'shoot', v: f.id, x, y, kind: def.look });
  }

  /** Set off an explosion at (x, y). It hits on this frame's hit check and the next frames of def.frames. */
  explode(owner: Fighter, x: number, y: number, def: BlastDef, dmgMult = 1): void {
    const proj = new Projectile(++this.projSeq, owner, { id: def.id, r: def.r, life: 1, speed: 0, hit: def.hit, look: 'spark', color: '#ff8a2a' }, x, y);
    proj.radial = true;
    proj.dmgMult = dmgMult;
    proj.dead = true;
    this.blasts.push({ owner, x, y, def, age: 0, hit: new Set(), proj });
    this.emit({ t: 'blast', v: owner.id, x, y, r: def.r2 ?? def.r });
    this.emit({ t: 'sfx', v: owner.id, x, y, name: 'boom' });
  }

  /** Is a fighter that `owner` can hit touching the circle at (x, y)? */
  touching(owner: Fighter, x: number, y: number, r: number): Fighter | null {
    for (const v of this.fighters) {
      if (!this.canBeHit(owner, v)) continue;
      if (this.overlaps(x, y, x, y, r, v.hurtboxes())) return v;
    }
    return null;
  }

  private updateProjectiles(): void {
    const b = this.stage.def.blast;
    for (const p of [...this.projectiles]) {
      p.px = p.x;
      p.py = p.y;
      p.age++;
      if (--p.life <= 0) p.dead = true;
      if (p.def.gravity) p.vy = Math.max(p.vy - p.def.gravity, -(p.def.maxFall ?? 3));
      p.x += p.vx;
      p.y += p.vy;
      // Floor: bounce or vanish.
      for (const s of this.stage.def.solids) {
        if (p.x >= s.x1 && p.x <= s.x2 && p.y - p.def.r <= s.top && p.py - p.def.r >= s.top - 0.01 && p.vy <= 0) {
          if (p.def.bounce) {
            p.y = s.top + p.def.r;
            p.vy = p.def.bounce;
          } else p.dead = true;
        }
        if (p.x > s.x1 && p.x < s.x2 && p.y < s.top - p.def.r && p.y > s.bottom) p.dead = true;
      }
      // Platforms stop what falls on them from above, and carry what lies there.
      if (p.vy < 0) for (const s of this.stage.plats) {
        if (p.x < s.x1 || p.x > s.x2 || p.y - p.def.r > s.y || p.py - p.def.r < s.y - s.dy - 0.01) continue;
        if (p.def.bounce) {
          p.y = s.y + p.def.r;
          p.vy = p.def.bounce;
          p.on = s.id;
        } else p.dead = true;
      }
      if (p.on >= 100) {
        const s = this.stage.plats[p.on - 100];
        if (p.x < s.x1 || p.x > s.x2 || p.y - p.def.r > s.y + 1.5) p.on = -1;
        else p.x += s.dx;
      }
      if (p.x < b.left || p.x > b.right || p.y < b.bottom || p.y > b.top) p.dead = true;
      p.def.tick?.(p, this);
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  // ------------------------------------------------------------ hit detection

  private overlaps(hx: number, hy: number, px: number, py: number, r: number, caps: Capsule[]): boolean {
    for (const c of caps) {
      const rr = r + c.r;
      if (segSegDist2(px, py, hx, hy, c.ax, c.ay, c.bx, c.by) <= rr * rr) return true;
    }
    return false;
  }

  private canBeHit(a: Fighter, v: Fighter): boolean {
    if (v === a || v.state === 'dead' || v.state === 'respawn' || v.state === 'entrance') return false;
    if (this.cfg.teams && v.team === a.team) return false;
    if (v.isIntangible()) return false;
    if (a.grabbing === v) return false;
    return true;
  }

  private resolveHits(): void {
    const hits: PendingHit[] = [];
    const hurt = new Map<Fighter, Capsule[]>();
    const capsOf = (f: Fighter): Capsule[] => {
      let c = hurt.get(f);
      if (!c) {
        c = f.hurtboxes();
        hurt.set(f, c);
      }
      return c;
    };

    for (const a of this.fighters) {
      if (a.hitlag > 0 || a.active.length === 0) continue;
      for (const v of this.fighters) {
        if (!this.canBeHit(a, v)) continue;
        const caps = capsOf(v);
        for (const hb of a.active) {
          const d = hb.def;
          if (d.grab || d.reflect && !d.dmg) continue;
          const key = (d.group ?? 0) * 16 + v.id;
          if (a.hitList.has(key)) continue;
          if (d.onlyGround && !v.grounded) continue;
          if (d.onlyAir && v.grounded) continue;
          if (!this.overlaps(hb.x, hb.y, hb.px, hb.py, d.r, caps)) continue;
          const cx = v.x;
          const cy = v.centerY();
          hits.push({ a, v, h: d, x: hb.x * 0.6 + cx * 0.4, y: hb.y * 0.6 + cy * 0.4, proj: null, key, mv: a.move });
          break;
        }
      }
    }

    // Projectiles: reflect first, then hit.
    for (const p of this.projectiles) {
      if (p.dead || p.def.noHit) continue;
      for (const v of this.fighters) {
        if (p.dead) break;
        if (p.hitIds.has(v.id)) continue;
        if (!this.canBeHit(p.owner, v)) continue;
        const refl = v.active.find((hb) => hb.def.reflect && Math.hypot(hb.x - p.x, hb.y - p.y) <= hb.def.r + p.def.r);
        if (refl) {
          p.owner = v;
          p.vx = -p.vx * 1.15;
          p.vy = -p.vy * 0.5;
          p.dmgMult *= typeof refl.def.reflect === 'number' ? refl.def.reflect : 1.4;
          p.life = Math.max(p.life, 60);
          p.hitIds.clear();
          this.emit({ t: 'reflect', v: v.id, x: p.x, y: p.y });
          continue;
        }
        if (!this.overlaps(p.x, p.y, p.px, p.py, p.def.r, capsOf(v))) continue;
        const h: HitboxDef = { ...p.def.hit, f: [0, 0], r: p.def.r, dmg: p.def.hit.dmg * p.dmgMult, dir: 'fwd' };
        hits.push({ a: p.owner, v, h, x: p.x, y: p.y, proj: p, key: -1, mv: null });
        p.hitIds.add(v.id);
        if (--p.hitsLeft <= 0) p.dead = true;
      }
    }

    // Explosions: everyone inside, once each. Some also catch the fighter who set them off.
    for (const bl of this.blasts) {
      const r = bl.age === 0 ? bl.def.r : bl.def.r2 ?? bl.def.r;
      for (const v of this.fighters) {
        if (bl.hit.has(v.id)) continue;
        if (v === bl.owner) {
          if (!bl.def.self || v.isIntangible() || v.state === 'dead' || v.state === 'respawn') continue;
        } else if (!this.canBeHit(bl.owner, v)) continue;
        if (!this.overlaps(bl.x, bl.y, bl.x, bl.y, r, capsOf(v))) continue;
        bl.hit.add(v.id);
        const h: HitboxDef = { ...bl.def.hit, f: [0, 0], r, dmg: bl.def.hit.dmg * bl.proj.dmgMult, dir: 'rel' };
        hits.push({ a: bl.owner, v, h, x: v.x * 0.5 + bl.x * 0.5, y: v.centerY() * 0.5 + bl.y * 0.5, proj: bl.proj, key: -1, mv: null });
      }
      bl.age++;
    }
    this.blasts = this.blasts.filter((bl) => bl.age < bl.def.frames);

    for (const hit of hits) this.applyHit(hit);
  }

  private staleMult(a: Fighter, moveId: string): number {
    let m = 1;
    let fresh = true;
    a.stale.forEach((e, i) => {
      if (e.id === moveId) {
        m -= STALE_WEIGHTS[i] * (e.shield ? SHIELD_STALE_WEIGHT : 1);
        fresh = false;
      }
    });
    return fresh ? FRESH_BONUS : m;
  }

  /** Staling applies to the whole attack: every hit of one use (or one projectile) gets the multiplier from before its first hit. */
  private useStale(a: Fighter, moveId: string, proj: Projectile | null): number {
    if (proj) return (proj.stale ??= this.staleMult(a, moveId));
    if (a.staleUse !== a.moveUse) {
      a.staleUse = a.moveUse;
      a.staleUseMult = this.staleMult(a, moveId);
    }
    return a.staleUseMult;
  }

  /** One use of a move enters the queue once, however many times it hits. */
  private pushStale(a: Fighter, moveId: string, proj: Projectile | null, shield: boolean): void {
    if (proj) {
      if (proj.staleQueued) return;
      proj.staleQueued = true;
    } else {
      if (a.staleQueued === a.moveUse) return;
      a.staleQueued = a.moveUse;
    }
    a.stale.unshift({ id: moveId, shield });
    if (a.stale.length > STALE_WEIGHTS.length) a.stale.pop();
  }

  /** Smash knockback formula. p is the target's percent after the hit; d the (lightly staled) damage. */
  static knockback(h: { bkb: number; kbg: number; fkb?: number; wi?: boolean }, d: number, p: number, weight: number, rage = 1): number {
    const w = h.wi ? 100 : weight;
    if (h.fkb) return (((1 + h.fkb / 2) * 1.4 * (200 / (w + 100)) + 18) * h.kbg) / 100 + h.bkb;
    return ((((p / 10 + (p * d) / 20) * 1.4 * (200 / (w + 100)) + 18) * h.kbg) / 100 + h.bkb) * rage;
  }

  static rage(percent: number): number {
    return 1 + (RAGE_MAX - 1) * clamp((percent - 35) / 115, 0, 1);
  }

  /** Hitstun frames for a knockback value (Ultimate: 0.4 x KB - 1, at least 4). */
  static hitstun(kb: number): number {
    return Math.max(4, Math.floor(kb * HITSTUN_MULT) - 1);
  }

  /** World launch angle in degrees, and a launch speed factor. */
  private launchAngle(h: HitboxDef, a: Fighter, v: Fighter, kb: number, proj: Projectile | null): { ang: number; speed: number } {
    let ang = h.ang;
    let speed = 1;
    if (ang === 361) {
      if (!v.grounded) ang = 38;
      else ang = kb < 60 ? 0 : Math.min(((kb - 60) / 28) * 38 + 1, 38);
    }
    if (v.grounded && (ang === 0 || ang === 180)) {
      // Flat hits on grounded targets: slower, unless strong enough to pop them up at 32 degrees.
      if (kb >= 120) ang = ang === 0 ? 32 : 148;
      else speed = 0.8;
    }
    let s: number;
    if (proj?.radial) s = sign(v.x - proj.x) || a.facing;
    else if (proj) s = sign(proj.vx) || a.facing;
    else if (h.dir === 'back') s = -a.facing;
    else if (h.dir === 'rel') s = sign(v.x - a.x) || a.facing;
    else s = a.facing;
    return { ang: s > 0 ? ang : 180 - ang, speed };
  }

  private applyHit(hit: PendingHit): void {
    const { a, v, h, proj } = hit;
    if (hit.key >= 0) a.hitList.add(hit.key);
    if (v.state === 'dead') return;
    const mv = hit.mv;
    const moveId = proj ? 'proj:' + proj.def.id : a.moveId;

    // Damage: base (with charge / counter), staled, short-hop penalty, then 1v1 boost for the meter.
    let base = h.dmg * (POWER[a.char.id] ?? 1);
    if (mv?.charge && a.chargeFrames > 0) base *= 1 + ((mv.chargeMult ?? 1.4) - 1) * Math.min(1, a.chargeFrames / (mv.charge.max ?? 60));
    if (!proj && a.counterMult) base *= a.counterMult;
    const stale = this.useStale(a, moveId, proj);
    let staled = base * stale;
    if (!proj && a.shAerial) staled *= SHORT_HOP_DAMAGE;
    const dealt = Math.round(staled * this.dmgMult * 10) / 10;
    const elec = h.fx === 'elec' ? 1.5 : 1;
    const hl = freezeSteps(hitlagFrames(staled / (POWER[a.char.id] ?? 1), (h.hitlag ?? 1) * elec));

    // Counters.
    const ctr = v.state === 'attack' ? v.move?.counter : undefined;
    if (ctr && v.mf >= ctr.f[0] && v.mf <= ctr.f[1]) {
      v.startMove(ctr.into, this);
      v.counterMult = Math.max(1, (staled * ctr.mult) / 10);
      v.facing = (sign(a.x - v.x) || v.facing) as Facing;
      v.intan = 20;
      if (!proj) a.hitlag = freezeSteps(18);
      this.emit({ t: 'sfx', v: v.id, x: v.x, y: v.centerY(), name: 'counter' });
      return;
    }

    // Parry: shield dropped within the last 5 frames. No shield damage, big freeze for the attacker.
    if (v.state === 'shieldDrop' && v.sf <= PARRY_WINDOW) {
      if (!proj) a.hitlag = Math.min(60, Math.floor(hl * SHIELD_HITLAG_MULT) + PARRY_ATTACKER_LAG);
      v.go('idle');
      v.hitlag = PARRY_DEFENDER_LAG;
      this.emit({ t: 'parry', v: v.id, x: hit.x, y: hit.y });
      return;
    }

    // Shield.
    if (v.isShielding()) {
      const sd = base * stale * SHIELD_DMG_MULT * (mv?.shieldMult ?? 1) + (h.shieldDmg ?? 0);
      v.shield -= sd;
      const shl = Math.floor(hl * SHIELD_HITLAG_MULT);
      if (!proj) a.hitlag = shl;
      this.pushStale(a, moveId, proj, true);
      if (v.shield <= 0) {
        v.breakShield(this);
        return;
      }
      const kind = proj ? 'projectile' : moveId === 'fsmash' || moveId === 'usmash' || moveId === 'dsmash' ? 'smash' : mv?.air ? 'aerial' : 'other';
      const stun = shieldstunFrames(staled, kind);
      v.go('shieldStun');
      v.stunLen = stun;
      v.hitlag = shl;
      const dir = proj?.radial ? sign(v.x - proj.x) || a.facing : proj ? sign(proj.vx) : sign(v.x - a.x) || a.facing;
      v.vx = dir * Math.min(1.3, (stun + 1) * 0.09);
      if (!proj && a.grounded && Math.abs(a.x - v.x) < 16) a.vx -= dir * (staled * 0.04 + 0.025);
      this.emit({ t: 'shieldHit', a: a.id, v: v.id, x: hit.x, y: hit.y, dmg: dealt });
      return;
    }

    // Normal hit.
    const pAfter = Math.min(MAX_PERCENT, v.percent + staled);
    v.percent = Math.min(MAX_PERCENT, v.percent + dealt);
    v.stats.dmgTaken += dealt;
    if (a !== v) {
      // A fighter caught in their own explosion keeps the credit with whoever hit them last.
      a.stats.dmgDealt += dealt;
      a.stats.hits++;
      if (v.state === 'hitstun' || v.hitlag > 0) a.comboCount++;
      else a.comboCount = 1;
      a.comboTimer = 50;
      a.stats.bestCombo = Math.max(a.stats.bestCombo, a.comboCount);
      v.lastHitBy = a.id;
      v.lastHitFrame = this.frame;
      this.pushStale(a, moveId, proj, false);
    }

    // Armor: take the damage, keep going.
    const armor = v.armorNow();
    if (armor > 0 && dealt <= armor) {
      v.hitlag = Math.floor(hl * 0.6);
      if (!proj) a.hitlag = Math.floor(hl * 0.6);
      this.emit({ t: 'hit', a: a.id, v: v.id, x: hit.x, y: hit.y, dmg: dealt, kb: 0, fx: h.fx ?? 'normal', ang: 0, sound: 0, sweet: false, ko: false });
      return;
    }

    let launch: PendingLaunch;
    let kb: number;
    if (h.link) {
      // Multi-hit link: drag the target along with the attacker.
      kb = 0;
      const tx = (proj ? proj.x : hit.x) - v.x;
      const ty = (proj ? proj.y : hit.y) - v.centerY();
      launch = { kb: 0, ang: 0, hitstun: 12, tumble: false, vel: [tx * 0.18 + (proj ? 0 : a.vx + a.kbx), ty * 0.18 + (proj ? 0 : a.vy)] };
    } else {
      // Only 30% of staling reaches knockback. Charge and counter power count in full.
      const dKb = base * (1 - 0.3 * (1 - stale));
      kb = Match.knockback(h, dKb, pAfter, v.attrs.weight, Match.rage(a.percent));
      const la = this.launchAngle(h, a, v, kb, proj);
      launch = { kb, ang: la.ang, hitstun: Match.hitstun(kb), tumble: kb > TUMBLE_KB, speedMult: la.speed };
    }
    v.takeLaunch(launch, hl);
    if (!proj) a.hitlag = hl;
    const ko = !h.link && this.predictKO(v, kb * (launch.speedMult ?? 1), launch.ang);
    const sound = h.sound ?? (dealt >= 13 ? 2 : dealt >= 6 ? 1 : 0);
    this.emit({ t: 'hit', a: a.id, v: v.id, x: hit.x, y: hit.y, dmg: dealt, kb, fx: h.fx ?? 'normal', ang: launch.ang, sound, sweet: !!h.sweet, ko });
    if (mv?.onHit) mv.onHit(a, v, this);
  }

  /** Would this launch carry the fighter past a blast zone (ignoring DI)? */
  predictKO(v: Fighter, kb: number, ang: number): boolean {
    if (kb < 60) return false;
    const b = this.stage.def.blast;
    const sp = kb * LAUNCH_SPEED_MULT;
    let kx = Math.cos((ang * Math.PI) / 180) * sp;
    let ky = Math.sin((ang * Math.PI) / 180) * sp;
    let x = v.x;
    let y = v.centerY();
    let vy = 0;
    const g = v.attrs.gravity;
    const fall = v.attrs.fall;
    const frames = Math.floor(kb * HITSTUN_MULT) + 20;
    for (let i = 0; i < frames; i++) {
      const s = Math.hypot(kx, ky);
      if (s > 0) {
        const ns = Math.max(0, s - LAUNCH_DECAY);
        kx *= ns / s;
        ky *= ns / s;
      }
      vy = Math.max(vy - g, -fall);
      x += kx;
      y += ky + vy;
      if (x < b.left || x > b.right || y > b.top || y < b.bottom) return true;
    }
    return false;
  }

  // ------------------------------------------------------------ grabs and throws

  private resolveGrabs(): void {
    for (const a of this.fighters) {
      if (a.hitlag > 0 || a.grabbing) continue;
      const boxes = a.active.filter((hb) => hb.def.grab);
      if (!boxes.length) continue;
      for (const v of this.fighters) {
        if (!this.canBeHit(a, v) || v.grabbedBy || v.grabbing || v.grabImmune > 0 || v.state === 'buried') continue;
        if (!v.grounded && !a.move?.commandGrab) continue;
        const caps = v.hurtboxes();
        if (boxes.some((hb: ActiveHitbox) => this.overlaps(hb.x, hb.y, hb.px, hb.py, hb.def.r, caps))) {
          this.startGrab(a, v);
          break;
        }
      }
    }
  }

  startGrab(a: Fighter, v: Fighter): void {
    const cmd = a.move?.commandGrab;
    a.grabbing = v;
    v.grabbedBy = a;
    if (v.ledge) v.releaseLedge();
    v.move = null;
    v.pending = null;
    v.hitlag = 0;
    v.go('grabbed');
    v.grounded = false;
    a.vx = 0;
    a.grabTimer = grabHoldFrames(v.percent);
    a.grabAge = 0;
    if (cmd) a.startMove(cmd, this);
    else a.go('grabHold');
    a.holdVictim();
    this.emit({ t: 'grab', a: a.id, v: v.id, x: v.x, y: v.centerY() });
  }

  pummel(a: Fighter, v: Fighter, dmg: number): void {
    const d = Math.round(dmg * this.dmgMult * 10) / 10;
    v.percent = Math.min(MAX_PERCENT, v.percent + d);
    v.stats.dmgTaken += d;
    a.stats.dmgDealt += d;
    a.hitlag = v.hitlag = freezeSteps(hitlagFrames(d) * 0.5);
    v.lastHitBy = a.id;
    v.lastHitFrame = this.frame;
    this.emit({ t: 'hit', a: a.id, v: v.id, x: v.x, y: v.centerY(), dmg: d, kb: 0, fx: 'normal', ang: 0, sound: 0, sweet: false, ko: false });
  }

  throwRelease(a: Fighter, v: Fighter, t: ThrowDef): void {
    a.grabbing = null;
    v.grabbedBy = null;
    v.grabImmune = GRAB_IMMUNITY;
    const moveId = a.moveId;
    const stale = this.useStale(a, moveId, null);
    const staled = t.dmg * stale;
    const dmg = Math.round(staled * this.dmgMult * 10) / 10;
    this.pushStale(a, moveId, null, false);
    const stuck = Math.round(30 + 0.4 * v.percent);
    const pAfter = v.percent + staled;
    v.percent = Math.min(MAX_PERCENT, v.percent + dmg);
    v.stats.dmgTaken += dmg;
    a.stats.dmgDealt += dmg;
    a.stats.hits++;
    v.lastHitBy = a.id;
    v.lastHitFrame = this.frame;
    const kb = Match.knockback(t, t.dmg * (1 - 0.3 * (1 - stale)), pAfter, v.attrs.weight, Match.rage(a.percent));
    const s = t.dir === 'back' ? -a.facing : a.facing;
    const ang = s > 0 ? t.ang : 180 - t.ang;
    v.grounded = false;
    if (t.bury && a.grounded) {
      v.bury(a.y, stuck);
      this.emit({ t: 'land', v: v.id, x: v.x, y: a.y, hard: true });
      this.emit({ t: 'hit', a: a.id, v: v.id, x: v.x, y: a.y + 3, dmg, kb: 0, fx: 'rock', ang: 90, sound: 2, sweet: false, ko: false });
      return;
    }
    v.takeLaunch({ kb, ang, hitstun: Match.hitstun(kb), tumble: kb > TUMBLE_KB }, 0);
    const ko = this.predictKO(v, kb, ang);
    this.emit({ t: 'throw', a: a.id, v: v.id, x: v.x, y: v.centerY() });
    this.emit({ t: 'hit', a: a.id, v: v.id, x: v.x, y: v.centerY(), dmg, kb, fx: 'normal', ang, sound: dmg >= 9 ? 2 : 1, sweet: false, ko });
  }

  grabRelease(a: Fighter): void {
    const v = a.grabbing;
    a.grabbing = null;
    a.go('grabRelease');
    a.vx = -a.facing * 0.9;
    if (v) {
      v.grabbedBy = null;
      v.grabImmune = GRAB_IMMUNITY;
      v.go('grabRelease');
      v.vx = a.facing * 1.2;
      v.vy = 0;
      if (a.grounded) {
        v.grounded = true;
        v.groundId = a.groundId;
        v.y = a.y;
      }
    }
  }

  // ------------------------------------------------------------ bodies, KOs, respawn, end

  private pushApart(): void {
    const fs = this.fighters;
    for (let i = 0; i < fs.length; i++) {
      for (let j = i + 1; j < fs.length; j++) {
        const a = fs[i];
        const b = fs[j];
        if (!a.grounded || !b.grounded || a.groundId !== b.groundId) continue;
        if (a.grabbing === b || b.grabbing === a || a.state === 'dead' || b.state === 'dead') continue;
        const min = (a.attrs.width + b.attrs.width) * 0.75;
        const dx = b.x - a.x;
        if (Math.abs(dx) >= min) continue;
        const s = dx === 0 ? (a.id < b.id ? 1 : -1) : sign(dx);
        const push = Math.min(0.5, (min - Math.abs(dx)) * 0.25);
        const surf = this.stage.surface(a.groundId);
        if (!surf) continue;
        a.x = clamp(a.x - s * push, surf.x1, surf.x2);
        b.x = clamp(b.x + s * push, surf.x1, surf.x2);
      }
    }
  }

  private checkBlastZones(): void {
    const b = this.stage.def.blast;
    for (const f of this.fighters) {
      if (f.state === 'dead' || f.state === 'respawn') continue;
      let side: 'left' | 'right' | 'top' | 'bottom' | null = null;
      const meteorLine = this.stage.def.cam.bottom - METEOR_LINE_BELOW_CAM;
      if (f.x < b.left) side = 'left';
      else if (f.x > b.right) side = 'right';
      else if (f.y < b.bottom) side = 'bottom';
      else if (f.y < meteorLine && f.vy + f.kby <= -METEOR_LINE_SPEED && f.state === 'hitstun') side = 'bottom';
      else if (f.centerY() > b.top) {
        // The top line only kills fighters launched upward fast enough (or far past it).
        if (f.kby >= TOP_KO_SPEED || f.centerY() > b.top + 30) side = 'top';
      }
      if (side) this.ko(f, side);
    }
  }

  private ko(f: Fighter, side: 'left' | 'right' | 'top' | 'bottom'): void {
    if (this.phase === 'end') {
      // The match is decided: whoever still falls out is only taken off the screen.
      if (f.ledge) f.releaseLedge();
      f.go('dead');
      f.move = null;
      f.active.length = 0;
      f.kbx = f.kby = f.vx = f.vy = 0;
      return;
    }
    const credited = f.lastHitBy >= 0 && this.frame - f.lastHitFrame < 600 ? f.lastHitBy : -1;
    if (credited >= 0 && credited !== f.id) this.fighters[credited].stats.kos++;
    else f.stats.sds++;
    f.stats.falls++;
    f.stocks--;
    if (f.ledge) f.releaseLedge();
    if (f.grabbing) {
      f.grabbing.grabbedBy = null;
      f.grabbing.go('air');
      f.grabbing = null;
    }
    if (f.grabbedBy) {
      f.grabbedBy.grabbing = null;
      f.grabbedBy = null;
    }
    const b = this.stage.def.blast;
    const x = clamp(f.x, b.left, b.right);
    const y = clamp(f.centerY(), b.bottom, b.top);
    this.emit({ t: 'ko', v: f.id, x, y, side, by: credited });
    f.go('dead');
    f.move = null;
    f.active.length = 0;
    f.respawnTimer = RESPAWN_DELAY;
    f.kbx = f.kby = f.vx = f.vy = 0;
    f.lastHitBy = -1;
    if (f.stocks <= 0) this.eliminated.push(f.id);
  }

  private handleRespawns(): void {
    for (const f of this.fighters) {
      if (f.state !== 'dead' || f.stocks <= 0 || this.phase === 'end') continue;
      if (--f.respawnTimer > 0) continue;
      const spots = this.stage.def.respawn;
      const [x, y] = spots[f.id % spots.length];
      f.respawnAt(x, y);
      this.emit({ t: 'respawn', v: f.id, x, y });
    }
  }

  private teamsAlive(): number[] {
    const alive = new Set<number>();
    for (const f of this.fighters) if (f.stocks > 0) alive.add(f.team);
    return [...alive];
  }

  private checkEnd(): void {
    const alive = this.teamsAlive();
    if (alive.length > 1) return;
    this.phase = 'end';
    this.winnerTeam = alive[0] ?? -1;
    const w = this.fighters.find((f) => f.team === this.winnerTeam && f.stocks > 0) ?? this.fighters.find((f) => f.team === this.winnerTeam);
    this.winner = w ? w.id : -1;
    this.emit({ t: 'gameEnd', winner: this.winner });
  }

  private endByTime(): void {
    // Most stocks left, then lowest damage. A fighter who waits to come back has none. A full tie is a draw.
    const hurt = (f: Fighter) => (f.state === 'dead' ? 0 : f.percent);
    const ranked = [...this.fighters].sort((a, b) => b.stocks - a.stocks || hurt(a) - hurt(b));
    const [first, second] = ranked;
    const draw = !!second && second.team !== first.team && second.stocks === first.stocks && hurt(second) === hurt(first);
    this.phase = 'end';
    this.winner = draw ? -1 : first.id;
    this.winnerTeam = draw ? -1 : first.team;
    this.emit({ t: 'gameEnd', winner: this.winner });
  }

  /** Placings: winner first, then the reverse order of elimination. */
  standings(): number[] {
    const out: number[] = [];
    if (this.winner >= 0) out.push(this.winner);
    const rest = this.fighters.filter((f) => f.id !== this.winner && !this.eliminated.includes(f.id)).sort((a, b) => b.stocks - a.stocks || a.percent - b.percent);
    for (const f of rest) out.push(f.id);
    for (let i = this.eliminated.length - 1; i >= 0; i--) if (!out.includes(this.eliminated[i])) out.push(this.eliminated[i]);
    return out;
  }

  fighterCount(): number {
    return this.fighters.length;
  }

  /** Point a CPU or effect can use to test ground: distance from a point down to the nearest surface. */
  groundYBelow(x: number, y: number): number | null {
    let best: number | null = null;
    for (const s of this.stage.def.solids) if (x >= s.x1 && x <= s.x2 && s.top <= y + 0.01 && (best === null || s.top > best)) best = s.top;
    for (const p of this.stage.plats) if (x >= p.x1 && x <= p.x2 && p.y <= y + 0.01 && (best === null || p.y > best)) best = p.y;
    return best;
  }

  /** Distance helper for hit tests outside the match (training tools). */
  static pointCapsule2(x: number, y: number, c: Capsule): number {
    return pointSegDist2(x, y, c.ax, c.ay, c.bx, c.by);
  }
}
