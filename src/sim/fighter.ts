// One fighter: input reading, the action state machine, physics, stage collision, ledges, and animation.
import {
  AIR_DODGE_DIR, AIR_DODGE_DIR_LANDING, AIR_DODGE_LANDING, AIR_DODGE_NEUTRAL, BUFFER_FRAMES, DI_MAX_DEG, DODGE_STALE_BACK,
  DODGE_STALE_MAX, DODGE_STALE_RESET, DODGE_STALE_STEP, DOWN_WAIT_MAX, FLICK_FRAMES, FULL_HOP_BURST, GETUP, GETUP_ROLL,
  GRAB_MASH_BUTTON, GRAB_MASH_STICK, GRAB_MIN_HOLD, GRAB_RELEASE, HARD_LAND_FALL_FRAMES, HARD_LAND_LAG, JUMPSQUAT, KNOCKDOWN_BOUNCE,
  LAUNCH_DECAY, LAUNCH_SPEED_MULT, LEDGE_ATTACK_INTAN, LEDGE_CATCH, LEDGE_CLIMB, LEDGE_GRAB_X, LEDGE_HANG_MAX,
  LEDGE_JUMP_INTAN, LEDGE_MAX_GRABS, LEDGE_REGRAB_COOLDOWN, LEDGE_ROLL, LSI_DOWN, LSI_UP, RESPAWN_INVINCIBLE,
  RESPAWN_DROP, RESPAWN_GLIDE, RESPAWN_INVINCIBLE_MIN, RESPAWN_PLATFORM_MAX, ROLL_BACK, ROLL_FWD, SDI_DIST, SDI_GAP, SHIELD_BREAK_RESET,
  SHIELD_DEPLETE, SHIELD_DROP, SHIELD_MAX, SHIELD_MIN_HOLD, SHIELD_REGEN, SHORT_HOP_GRACE, SHORT_HOP_GRACE_KEYS, SPOT_DODGE, STICK_DEAD,
  STICK_FLICK, TECH, TECH_LOCKOUT, TECH_MAX_SPEED, TECH_ROLL, TECH_WINDOW, balloonTicks, ledgeIntangibility,
  shieldBreakStun,
} from './constants.ts';
import { DEG, angleDiff, approach, clamp, ease, lerp, sign } from './math.ts';
import {
  type CompiledAnim, type Joints, type PoseN, basePose, blendPose, compileAnim, computeJoints, sampleAnim,
} from './rig.ts';
import type { Ledge } from './stage.ts';
import {
  type AnimDef, type AnimId, type Attributes, type CharacterDef, type Facing, type HitboxDef, type InputFrame,
  type MoveDef, type Palette, NEUTRAL_INPUT,
} from './types.ts';
import { defaultAnims } from './anims.ts';
import { type Entrance, entranceOf } from './entrances.ts';
import { KEY_STEP, clockOf, paced } from './tempo.ts';
import type { Match } from './match.ts';

export type StateId =
  | 'entrance' | 'idle' | 'walk' | 'dash' | 'run' | 'runBrake' | 'runTurn' | 'crouch'
  | 'jumpSquat' | 'air' | 'land' | 'landLag' | 'attack'
  | 'shield' | 'shieldStun' | 'shieldDrop' | 'shieldBreak' | 'dizzy'
  | 'spotDodge' | 'roll' | 'airDodge'
  | 'hitstun' | 'tumble' | 'knockdown' | 'downWait' | 'getup' | 'getupRoll' | 'tech' | 'techRoll'
  | 'ledgeHang' | 'ledgeClimb' | 'ledgeRoll'
  | 'grabHold' | 'grabbed' | 'grabRelease' | 'buried'
  | 'helpless' | 'dead' | 'respawn' | 'taunt' | 'victory' | 'defeat';

type Btn = 'attack' | 'special' | 'jump' | 'shield' | 'grab' | 'taunt' | 'smash';
/** Steps after an unaimed attack in which a direction key still aims it. */
const LATE_AIM = 3;
/** How far ahead of the fight a wind-up is drawn on the lifelike maps, in frames. */
const LEAD = 2.5;
const BUTTONS: readonly Btn[] = ['attack', 'special', 'jump', 'shield', 'grab', 'taunt'];

export type StickDir = 'neutral' | 'up' | 'down' | 'fwd' | 'back';

export interface ActiveHitbox {
  def: HitboxDef;
  idx: number;
  x: number;
  y: number;
  px: number;
  py: number;
}

export interface Capsule {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
}

export interface PendingLaunch {
  kb: number;
  /** World angle, degrees: 0 = +x, 90 = up. */
  ang: number;
  hitstun: number;
  tumble: boolean;
  /** Fixed velocity instead of a knockback launch (multi-hit links). */
  vel?: [number, number];
  /** Extra launch speed factor (grounded 0-degree hits fly at 0.8x). */
  speedMult?: number;
}

export interface FighterStats {
  kos: number;
  falls: number;
  sds: number;
  dmgDealt: number;
  dmgTaken: number;
  hits: number;
  bestCombo: number;
}

export interface FighterOpts {
  palette: number;
  team: number;
  stocks: number;
  cpuLevel: number;
  name: string;
}

const compiledCache = new WeakMap<CharacterDef, Map<AnimDef, CompiledAnim>>();

/** States where a grounded fighter stops at the ledge instead of walking off. */
const SLIDE_OFF = new Set<StateId>(['walk', 'dash', 'run', 'hitstun', 'grabRelease']);

export class Fighter {
  readonly id: number;
  readonly char: CharacterDef;
  readonly attrs: Attributes;
  readonly palette: Palette;
  readonly team: number;
  readonly cpuLevel: number;
  readonly name: string;

  // physics
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  kbx = 0;
  kby = 0;
  facing: Facing = 1;
  grounded = true;
  groundId = 0;

  // state
  state: StateId = 'entrance';
  sf = 0;
  move: MoveDef | null = null;
  moveId = '';
  mf = 0;
  charging = false;
  chargeDone = false;
  chargeFrames = 0;
  landLen = 0;
  stunLen = 0;
  helplessLand = 20;
  /** Direction of the current roll / tech roll in world space. */
  rollDir = 1;
  rollFrom = 0;
  rollDist = 0;
  /** Ledge climb interpolation. */
  climbFrom = { x: 0, y: 0 };
  climbTo = { x: 0, y: 0 };
  climbLen = 0;
  adDir: [number, number] | null = null;

  // combat
  percent = 0;
  stocks: number;
  hitlag = 0;
  /** Shake during hitlag (renderer only). */
  shake = 0;
  pending: PendingLaunch | null = null;
  hitstun = 0;
  tumbling = false;
  shield = SHIELD_MAX;
  intan = 0;
  invincible = 0;
  techWindow = 0;
  techLockout = 0;
  hitList = new Set<number>();
  /** The last 9 moves that connected, newest first. A shield hit counts with a lighter weight. */
  stale: { id: string; shield: boolean }[] = [];
  /** Counts move starts. Staling treats one use of a move as one attack, however many times it hits. */
  moveUse = 0;
  /** The use whose stale multiplier is cached, the multiplier, and the last use that entered the queue. */
  staleUse = -1;
  staleUseMult = 1;
  staleQueued = -1;
  lastHitBy = -1;
  lastHitFrame = -9999;
  comboCount = 0;
  comboTimer = 0;
  stats: FighterStats = { kos: 0, falls: 0, sds: 0, dmgDealt: 0, dmgTaken: 0, hits: 0, bestCombo: 0 };
  /** Short-hop aerial penalty applies to the current aerial. */
  shAerial = false;
  /** Damage multiplier for a counterattack in progress. */
  counterMult = 0;
  /** Balloon knockback: hitstun FAF and old-timeline frames left, and this frame's speed-up. */
  bFaf = 0;
  bLeft = 0;
  ticks = 1;
  /** Displacement override for this frame (balloon substeps). */
  private disp: { x: number; y: number } | null = null;
  sdiCooldown = 0;
  /** Dodge staling: extra lag fraction and frames since the last dodge. */
  dodgeStale = 0;
  dodgeIdle = 999;
  dodgeLen = 0;
  /** Frames at max fall speed (hard landing) and frames since last on the ground. */
  fallFrames = 0;
  airtime = 0;
  /** Full hop burst: frames left, burst speed, speed after the burst. */
  burst = 0;
  burstVel = 0;
  postBurstVel = 0;
  afterBurst = false;
  ledgeGrabs = 0;
  getupIntanMult = 1;
  grabImmune = 0;

  // jumps
  jumpsLeft = 1;
  airDodged = false;
  fastFalling = false;
  shortHop = false;
  jumpByTap = false;
  /** The current jump came off a ledge: it is never cut down to a short hop. */
  ledgeJumped = false;
  forceShortHop = false;
  queuedAerial = false;
  /** "Arrows hit" layout: the aerial the arrow asked for when it was pressed in the jump squat. */
  queuedDir: StickDir | null = null;
  jumpFrame = 99;
  djFrame = 99;
  usedOnce = new Set<string>();
  fhVel = 0;
  shVel = 0;
  djVel = 0;

  // stage
  ledge: Ledge | null = null;
  ledgeEligible = true;
  ledgeNeutralSeen = false;
  ledgeCooldown = new Map<number, number>();
  passThrough = 0;
  passId = -1;
  dropHold = 0;

  // grabs
  grabbing: Fighter | null = null;
  grabbedBy: Fighter | null = null;
  grabTimer = 0;
  /** Frames since the grab connected, pummels included. */
  grabAge = 0;

  /** Coming in before the bell: steps still to wait, steps done, and the part being acted out. */
  private act: { way: Entrance; wait: number; t: number; i: number; at: number; x: number; y: number } | null = null;
  /** Height the return platform still has to come down. */
  private sinkFrom = 0;

  /** Steps since the match began, and how many of them on the ground. */
  steps = 0;
  groundSteps = 0;
  /** Height of the floor a buried fighter is stuck in. */
  private floorY = 0;

  // respawn
  respawnTimer = 0;
  dizzyLen = 0;

  // input
  input: InputFrame = NEUTRAL_INPUT;
  prev: InputFrame = NEUTRAL_INPUT;
  private age: Record<Btn, number> = { attack: 99, special: 99, jump: 99, shield: 99, grab: 99, taunt: 99, smash: 99 };
  private used: Record<Btn, boolean> = { attack: true, special: true, jump: true, shield: true, grab: true, taunt: true, smash: true };
  cdx = 0;
  cdy = 0;
  /** Keyboard: frames since the up key went down, and whether a jump or an up move has used that press. */
  private tapAge = 99;
  private tapUsed = true;
  /**
   * "WASD aims" keys: an attack pressed with no direction starts at once. If W, A, S or D (or the other side
   * arrow) comes within LATE_AIM steps, the attack turns into the one aimed that way, from its first frame.
   * Two keys pressed "together" always land a step or two apart. This remembers how things stood at the press.
   */
  private late: { btn: 'attack' | 'smash' | 'special'; use: number; n: number; vx: number; vy: number; facing: Facing; grounded: boolean; arrows: number } | null = null;
  flickAgeX = 99;
  flickDirX = 0;
  flickAgeY = 99;
  flickDirY = 0;
  private xh: number[] = [0, 0, 0, 0, 0, 0];
  private yh: number[] = [0, 0, 0, 0, 0, 0];

  // animation
  pose: PoseN;
  display: PoseN;
  joints: Joints;
  animKey = '';
  animT = 0;
  idleT = 0;
  private blendFrom: PoseN | null = null;
  private blendT = 0;
  private blendLen = 0;
  /** Steps spent tumbling so far, and the step they were last counted. */
  private spinT = 0;
  private spinAt = -1;

  // hitboxes
  active: ActiveHitbox[] = [];
  private prevHb = new Map<number, { x: number; y: number }>();
  /** Trail points for the renderer (world space), newest last. */
  trail: { x: number; y: number }[] = [];

  constructor(id: number, char: CharacterDef, opts: FighterOpts) {
    this.id = id;
    this.char = char;
    this.attrs = paced(char.id, char.attrs);
    this.palette = char.palettes[opts.palette % char.palettes.length];
    this.team = opts.team;
    this.stocks = opts.stocks;
    this.cpuLevel = opts.cpuLevel;
    this.name = opts.name;
    this.jumpsLeft = this.attrs.jumps;
    this.fhVel = this.velForHeight(char.attrs.fullHop);
    this.shVel = this.velForHeight(char.attrs.shortHop);
    this.djVel = this.velForHeight(char.attrs.dJump);
    this.burstVel = (char.attrs.fullHop * FULL_HOP_BURST.share) / FULL_HOP_BURST.frames;
    this.postBurstVel = this.velForHeight(char.attrs.fullHop * (1 - FULL_HOP_BURST.share));
    this.pose = basePose(char.rig);
    this.display = this.pose;
    this.joints = computeJoints(char.rig, this.pose);
  }

  /** Upward speed that peaks at height h under this fighter's gravity (discrete steps). */
  velForHeight(h: number): number {
    const g = this.attrs.gravity;
    return (g + Math.sqrt(g * g + 8 * g * Math.max(0, h))) / 2;
  }

  // ------------------------------------------------------------ input helpers

  private readInput(inp: InputFrame): void {
    this.prev = this.input;
    this.input = { ...inp };
    inp = this.input;
    // Another arrow while one is held is a new press. Letting one of two arrows go is not.
    const newArrow = !!(inp.direct || inp.stick) && (inp.arrows ?? 1) >= (this.prev.arrows ?? 0) && ((inp.aim ?? 0) !== (this.prev.aim ?? 0) || (inp.aimY ?? 0) !== (this.prev.aimY ?? 0)) && !!(inp.aim || inp.aimY);
    for (const b of BUTTONS) {
      if (inp[b] && (!this.prev[b] || (b === 'attack' && newArrow))) {
        this.age[b] = 0;
        this.used[b] = false;
      } else this.age[b]++;
    }
    if (inp.tapJump && inp.y >= 0.66 && this.prev.y < 0.66) {
      this.tapAge = 0;
      this.tapUsed = false;
    } else this.tapAge++;
    const cm = Math.hypot(inp.cx, inp.cy);
    const pcm = Math.hypot(this.prev.cx, this.prev.cy);
    if ((cm >= 0.6 && pcm < 0.6) || (inp.smash && (!this.prev.smash || (newArrow && !inp.stick)))) {
      this.age.smash = 0;
      this.used.smash = false;
      if (cm >= 0.6) {
        this.cdx = inp.cx;
        this.cdy = inp.cy;
      } else if (inp.direct) {
        this.cdx = inp.aim ?? 0;
        this.cdy = inp.aimY ?? 0;
      } else {
        this.cdx = Math.abs(inp.x) >= STICK_DEAD ? inp.x : 0;
        this.cdy = Math.abs(inp.y) >= STICK_DEAD ? inp.y : 0;
      }
    } else this.age.smash++;

    this.flickAgeX = this.flickCheck(inp.x, this.prev.x, this.xh) ? 0 : this.flickAgeX + 1;
    if (this.flickAgeX === 0) this.flickDirX = sign(inp.x);
    this.flickAgeY = this.flickCheck(inp.y, this.prev.y, this.yh) ? 0 : this.flickAgeY + 1;
    if (this.flickAgeY === 0) this.flickDirY = sign(inp.y);
    this.xh.pop();
    this.xh.unshift(inp.x);
    this.yh.pop();
    this.yh.unshift(inp.y);

    // Tech: a shield press while flying sets an 11-frame window, then locks out.
    if (this.age.shield === 0 && this.techLockout === 0 && (this.state === 'hitstun' || this.state === 'tumble')) {
      this.techWindow = TECH_WINDOW;
      this.techLockout = TECH_LOCKOUT;
    }
    // Mash out of grabs and dizziness: buttons count more than stick flicks.
    if (this.state === 'grabbed' || this.state === 'dizzy' || this.state === 'buried') {
      let buttons = 0;
      for (const b of BUTTONS) if (this.age[b] === 0) buttons++;
      const sticks = this.flickAgeX === 0 || this.flickAgeY === 0 ? 1 : 0;
      if (buttons + sticks > 0) {
        if (this.state === 'grabbed' && this.grabbedBy) this.grabbedBy.grabTimer -= GRAB_MASH_BUTTON * buttons + GRAB_MASH_STICK * sticks;
        if (this.state === 'buried') this.stunLen -= 3 * buttons + 2 * sticks;
        if (this.state === 'dizzy') this.dizzyLen -= 5.4 * buttons + 3 * sticks;
      }
    }
  }

  private flickCheck(v: number, pv: number, hist: number[]): boolean {
    if (Math.abs(v) < STICK_FLICK) return false;
    const s = sign(v);
    if (pv * s >= STICK_FLICK) return false; // already at the rim last frame
    for (let k = 0; k < FLICK_FRAMES; k++) if (hist[k] * s < STICK_DEAD) return true;
    return false;
  }

  pressed(b: Btn, win = BUFFER_FRAMES): boolean {
    return this.age[b] <= win && !this.used[b];
  }

  consume(b: Btn): void {
    this.used[b] = true;
  }

  /** Clear all buffered presses (used when the fighter gets hit). */
  clearBuffer(): void {
    for (const b of BUTTONS) this.used[b] = true;
    this.used.smash = true;
    this.tapUsed = true;
  }

  /** The stick or the up key asks for a jump. A key press is remembered as long as a button press is. */
  private tapJump(): boolean {
    if (this.input.digital) return this.tapAge <= BUFFER_FRAMES && !this.tapUsed;
    return this.input.tapJump && this.input.y >= 0.66 && this.prev.y < 0.66;
  }

  /** Is there a jump press to act on? Uses it up. `byTap` records whether up or the button asked for it. */
  private takeJump(byTap = true): boolean {
    const button = this.pressed('jump');
    if (!button && !this.tapJump()) return false;
    this.consume('jump');
    this.tapUsed = true;
    if (byTap) this.jumpByTap = !button;
    return true;
  }

  /** Stick direction relative to facing. */
  stickDir(x = this.input.x, y = this.input.y, dead = 0.3): StickDir {
    const mag = Math.hypot(x, y);
    if (mag < dead) return 'neutral';
    if (y > 0 && y >= Math.abs(x) * 0.9) return 'up';
    if (y < 0 && -y >= Math.abs(x) * 0.9) return 'down';
    return sign(x) === this.facing ? 'fwd' : 'back';
  }

  // ------------------------------------------------------------ state helpers

  go(s: StateId): void {
    if (s !== 'attack') {
      this.move = null;
      this.charging = false;
    }
    this.state = s;
    this.sf = 1;
  }

  startMove(id: string, m: Match): boolean {
    const mv = this.char.moves[id];
    if (!mv) return false;
    if (mv.oncePerAir && !this.grounded) {
      if (this.usedOnce.has(id)) return false;
      this.usedOnce.add(id);
    }
    // An up key that aimed an up move must not also jump when the move ends.
    if (id[0] === 'u') this.tapUsed = true;
    this.move = mv;
    this.moveId = id;
    this.moveUse++;
    this.mf = 1;
    this.charging = false;
    this.chargeDone = false;
    this.chargeFrames = 0;
    this.hitList.clear();
    this.prevHb.clear();
    this.trail.length = 0;
    this.state = 'attack';
    this.sf = 1;
    this.counterMult = 0;
    this.shAerial = !!mv.air && this.shortHop && this.jumpsLeft === this.attrs.jumps;
    if (mv.helplessLand !== undefined) this.helplessLand = mv.helplessLand;
    this.runMoveFrame(m, mv);
    return true;
  }

  isIntangible(): boolean {
    if (this.intan > 0 || this.invincible > 0) return true;
    const f = this.sf;
    switch (this.state) {
      case 'dead':
      case 'respawn':
      case 'entrance':
      case 'victory':
      case 'defeat':
        return true;
      case 'spotDodge':
        return f >= SPOT_DODGE.intan[0] && f <= SPOT_DODGE.intan[1];
      case 'roll': {
        const w = this.rollDir === this.facing ? ROLL_FWD.intan : ROLL_BACK.intan;
        return f >= w[0] && f <= w[1];
      }
      case 'airDodge': {
        const w = this.adDir ? AIR_DODGE_DIR.intan : AIR_DODGE_NEUTRAL.intan;
        return f >= w[0] && f <= w[1];
      }
      case 'tech':
        return f <= TECH.intan[1];
      case 'techRoll':
        return f <= TECH_ROLL.intan[1];
      case 'getup':
        return f <= GETUP.intan[1];
      case 'getupRoll':
        return f <= GETUP_ROLL.intan[1];
      case 'ledgeClimb':
        return f <= LEDGE_CLIMB.intan[1] * this.getupIntanMult;
      case 'ledgeRoll':
        return f <= LEDGE_ROLL.intan[1] * this.getupIntanMult;
      case 'grabHold':
        return false;
      case 'attack': {
        const mv = this.move;
        if (!mv) return false;
        // The thrower cannot be hit until the throw lets go.
        if (mv.throw && this.grabbing && this.mf <= mv.throw.f) return true;
        if (this.moveId === 'ledgeAttack') return this.mf <= LEDGE_ATTACK_INTAN * this.getupIntanMult;
        const w = mv.intan;
        if (w) for (const [a, b] of w) if (this.mf >= a && this.mf <= b) return true;
        return false;
      }
      default:
        return false;
    }
  }

  isShielding(): boolean {
    return this.state === 'shield' || this.state === 'shieldStun';
  }

  isActionable(): boolean {
    switch (this.state) {
      case 'idle': case 'walk': case 'dash': case 'run': case 'crouch': case 'air': case 'tumble':
        return true;
      case 'attack':
        return !!this.move && this.mf >= (this.move.faf ?? this.move.len + 1);
      default:
        return false;
    }
  }

  /** Armor active right now? Returns the max damage it absorbs, or 0. */
  armorNow(): number {
    const a = this.state === 'attack' ? this.move?.armor : undefined;
    if (!a) return 0;
    return this.mf >= a.f[0] && this.mf <= a.f[1] ? a.max : 0;
  }

  isDead(): boolean {
    return this.state === 'dead';
  }

  centerY(): number {
    return this.y + this.attrs.height * 0.5;
  }

  // ------------------------------------------------------------ main update

  update(m: Match, inp: InputFrame): void {
    this.readInput(inp);
    this.steps++;
    if (this.grounded) this.groundSteps++;
    if (this.state === 'dead') return;
    if (this.comboTimer > 0 && --this.comboTimer === 0) this.comboCount = 0;
    if (this.hitlag > 0) {
      this.hitlag--;
      this.shake = this.pending ? this.hitlag : 0;
      // A frozen fighter still rides a moving platform.
      const under = this.grounded && this.groundId >= 100 ? m.stage.plats[this.groundId - 100] : undefined;
      if (under) {
        this.x += under.dx;
        this.y += under.dy;
      }
      if (this.pending) {
        this.smashDI(m);
        // The flinch comes in during the freeze, so the launch starts from it and not from the old pose.
        this.updateAnim();
      }
      if (this.hitlag === 0 && this.pending) this.applyLaunch();
      return;
    }
    this.shake = 0;
    if (this.sdiCooldown > 0) this.sdiCooldown--;
    if (this.grabImmune > 0) this.grabImmune--;
    if (++this.dodgeIdle > DODGE_STALE_RESET) this.dodgeStale = 0;
    if (this.grounded) this.airtime = 0;
    else this.airtime++;
    if (this.intan > 0) this.intan--;
    if (this.invincible > 0) this.invincible--;
    if (this.techWindow > 0) this.techWindow--;
    if (this.techLockout > 0) this.techLockout--;
    if (this.passThrough > 0) this.passThrough--;
    for (const [k, v] of this.ledgeCooldown) {
      if (v <= 1) this.ledgeCooldown.delete(k);
      else this.ledgeCooldown.set(k, v - 1);
    }
    if (!this.isShielding()) this.shield = Math.min(SHIELD_MAX, this.shield + SHIELD_REGEN);
    if (this.grabbing && (this.state === 'grabHold' || this.moveId === 'pummel')) {
      this.grabTimer--;
      this.grabAge++;
    }
    this.sf++;
    this.jumpFrame++;
    this.djFrame++;
    this.idleT++;

    if (!this.lateAim(m)) this.runState(m);
    if (this.isDead()) return;
    this.physics(m);
    this.collide(m);
    if (!this.grounded && !this.isDead()) this.tryLedge(m);
    this.updateAnim();
  }

  /** Smash DI: each fresh stick flick during hitlag nudges the fighter 2 units. */
  private smashDI(m: Match): void {
    if (this.sdiCooldown > 0) {
      this.sdiCooldown--;
      return;
    }
    if (this.flickAgeX !== 0 && this.flickAgeY !== 0) return;
    const mx = this.input.x;
    const my = this.input.y;
    const mag = Math.hypot(mx, my);
    if (mag < 0.5) return;
    const dx = (mx / mag) * SDI_DIST;
    let dy = (my / mag) * SDI_DIST;
    if (this.grounded && dy < 0) dy = 0;
    const nx = this.x + dx;
    const ny = this.y + (this.grounded ? 0 : dy);
    // Do not push into the stage body.
    for (const s of m.stage.def.solids) if (nx > s.x1 && nx < s.x2 && ny < s.top - 0.01 && ny + this.attrs.height > s.bottom) return;
    if (this.grounded) {
      const surf = m.stage.surface(this.groundId);
      if (surf && (nx < surf.x1 || nx > surf.x2)) return;
    }
    this.x = nx;
    this.y = ny;
    this.sdiCooldown = SDI_GAP;
  }

  private runState(m: Match): void {
    switch (this.state) {
      case 'entrance': return this.stEntrance(m);
      case 'victory':
      case 'defeat':
        return;
      case 'idle': return this.stIdle(m);
      case 'walk': return this.stWalk(m);
      case 'dash': return this.stDash(m);
      case 'run': return this.stRun(m);
      case 'runBrake': return this.stRunBrake(m);
      case 'runTurn': return this.stRunTurn(m);
      case 'crouch': return this.stCrouch(m);
      case 'jumpSquat': return this.stJumpSquat(m);
      case 'air': return this.stAir(m);
      case 'land':
      case 'landLag':
        if (this.sf > this.landLen) this.go('idle');
        return;
      case 'attack': return this.stAttack(m);
      case 'shield': return this.stShield(m);
      case 'shieldStun':
        this.shield -= SHIELD_DEPLETE;
        if (this.sf > this.stunLen) this.go(this.input.shield ? 'shield' : 'shieldDrop');
        return;
      case 'shieldDrop':
        if (this.sf > SHIELD_DROP) this.go('idle');
        return;
      case 'shieldBreak':
        return;
      case 'dizzy':
        this.dizzyLen--;
        if (this.dizzyLen <= 0) this.go('idle');
        return;
      case 'spotDodge':
        if (this.sf >= this.dodgeLen) this.go('idle');
        return;
      case 'roll':
      case 'techRoll':
      case 'getupRoll':
        return this.stRoll(m);
      case 'airDodge': return this.stAirDodge(m);
      case 'hitstun': return this.stHitstun(m);
      case 'tumble': return this.stTumble(m);
      case 'knockdown':
        if (this.sf >= KNOCKDOWN_BOUNCE) this.go('downWait');
        return;
      case 'downWait': return this.stDownWait(m);
      case 'getup':
        if (this.sf >= GETUP.len) this.go('idle');
        return;
      case 'tech':
        if (this.sf >= TECH.len) this.go(this.grounded ? 'idle' : 'air');
        return;
      case 'ledgeHang': return this.stLedgeHang(m);
      case 'ledgeClimb':
      case 'ledgeRoll':
        if (this.sf >= this.climbLen) this.finishClimb(m);
        return;
      case 'grabHold': return this.stGrabHold(m);
      case 'grabbed':
        return;
      case 'buried':
        if (this.sf >= this.stunLen) this.unbury();
        return;
      case 'grabRelease':
        if (this.sf >= GRAB_RELEASE) this.go(this.grounded ? 'idle' : 'air');
        return;
      case 'helpless':
        return;
      case 'respawn': return this.stRespawn(m);
      case 'taunt':
        if (this.sf >= 70) this.go('idle');
        return;
      case 'dead':
        return;
    }
  }

  // ------------------------------------------------------------ coming in

  /** Not on the stage yet: it is another fighter's turn to come in. */
  get offstage(): boolean {
    return this.state === 'entrance' && !!this.act && this.act.t === 0;
  }

  /** Acting out the entrance now. */
  get entering(): boolean {
    return this.state === 'entrance' && !!this.act && this.act.t > 0;
  }

  /** The share of the entrance that is done, for the camera. */
  get entered(): number {
    if (!this.act) return 1;
    return this.act.t / this.act.way.parts.reduce((n, p) => n + p.n, 0);
  }

  /** How much of the body has come together, 0 to 1, for a fighter who gathers out of nothing. Null for everyone else. */
  get gathering(): number | null {
    const g = this.act?.way.gone;
    if (!g || this.state !== 'entrance' || !this.act) return null;
    return Math.min(1, Math.max(0, (this.act.t - g[0]) / (g[1] - g[0])));
  }

  /** Where this fighter stands when the bell goes. */
  get home(): { x: number; y: number } {
    return this.act ?? this;
  }

  /** Come in after `wait` steps instead of standing there from the start. */
  enter(wait: number): void {
    this.act = { way: entranceOf(this.char), wait, t: 0, i: 0, at: 0, x: this.x, y: this.y };
  }

  /** Stand ready at once, wherever the entrance had got to. */
  ready(): void {
    if (this.act) Object.assign(this, { x: this.act.x, y: this.act.y, act: null });
    this.grounded = true;
    this.go('idle');
  }

  private stEntrance(m: Match): void {
    const a = this.act;
    if (!a || a.wait-- > 0) return;
    const { parts, start } = a.way;
    a.t++;
    if (++a.at > parts[a.i].n) {
      a.at = 1;
      if (++a.i >= parts.length) {
        this.x = a.x;
        this.y = a.y;
        this.act = null;
        return;
      }
      if (parts[a.i].a === 'idle') this.idleT = 0;
    }
    const p = parts[a.i];
    const from = a.i ? parts[a.i - 1].to ?? [0, 0] : start;
    const to = p.to ?? [0, 0];
    const k = ease(p.e, a.at / p.n);
    const up = lerp(from[1], to[1], k);
    this.x = a.x + lerp(from[0], to[0], k) * this.facing;
    this.y = a.y + up;
    this.grounded = Math.abs(up) < 0.01;
    for (const [f, name] of p.say ?? []) if (f === a.at) m.emit({ t: 'sfx', v: this.id, x: this.x, y: this.centerY(), name });
    for (const [f, fx] of p.fx ?? []) if (f === a.at) m.emit({ t: 'enter', v: this.id, x: this.x, y: Math.max(a.y, this.y), fx });
  }

  // ------------------------------------------------------------ ground states

  /** Actions available on the ground. Returns true if the fighter changed state. */
  private groundActions(m: Match, ctx: 'idle' | 'walk' | 'dash' | 'run' | 'crouch' | 'brake'): boolean {
    const inp = this.input;
    // Jump + attack together: short hop aerial (Ultimate's macro).
    const sinceTap = this.tapAge;
    if (this.takeJump()) {
      this.forceShortHop = false;
      this.queuedAerial = false;
      // Up and special on the same frame: the special reads the stick now, while it still points up.
      if (this.jumpByTap && this.pressed('special', 1)) {
        this.consume('special');
        return this.doSpecial(m);
      }
      // Keyboard: the up key also jumps, so up and attack together mean an up tilt. That also holds
      // when both were pressed a little early and waited together.
      const upTilt = this.jumpByTap && inp.digital && !inp.direct && (!inp.aim || inp.stick) && inp.y > 0.5;
      if (upTilt && this.pressed('attack') && Math.abs(this.age.attack - sinceTap) <= 3) {
        this.consume('attack');
        return this.upTilt(m);
      }
      if (this.pressed('attack', 1)) {
        this.consume('attack');
        this.forceShortHop = true;
        this.queuedAerial = true;
        this.queuedDir = inp.direct || (inp.stick && inp.aim) ? this.aimedAir() : null;
      }
      this.go('jumpSquat');
      return true;
    }
    if (this.pressed('special') && !this.specialWaits()) {
      this.consume('special');
      return this.aimable('special', () => this.doSpecial(m));
    }
    if (this.pressed('grab') || (this.pressed('attack') && inp.shield)) {
      this.consume('grab');
      this.consume('attack');
      if (inp.aim && ctx !== 'dash' && ctx !== 'run') this.facing = sign(inp.aim) as Facing;
      return this.startMove(ctx === 'dash' || ctx === 'run' ? 'dashGrab' : 'grab', m);
    }
    if (this.pressed('attack')) {
      this.consume('attack');
      if (inp.direct) return this.doDirectAttack(m, ctx);
      if (inp.stick) return this.aimable('attack', () => this.doStickTilt(m, ctx));
      return inp.aim ? this.doAimedAttack(m, ctx) : this.doGroundAttack(m, ctx);
    }
    if (this.pressed('smash')) {
      this.consume('smash');
      if (inp.direct) return this.doDirectSmash(m);
      if (inp.stick) {
        if (ctx === 'dash' || ctx === 'run') this.vx *= 0.5;
        return this.aimable('smash', () => this.doSmash(m, this.cdx, this.cdy));
      }
      return inp.aim ? this.doAimedSmash(m) : this.doSmash(m, this.cdx, this.cdy);
    }
    if (inp.shield && (ctx !== 'brake' || inp.digital)) {
      this.go('shield');
      return true;
    }
    if (this.pressed('taunt') && (ctx === 'idle' || ctx === 'walk')) {
      this.consume('taunt');
      this.go('taunt');
      return true;
    }
    return false;
  }

  private stIdle(m: Match): void {
    if (this.groundActions(m, 'idle')) return;
    if (this.dropCheck(m)) return;
    const x = this.input.x;
    if (this.flickAgeX <= 2 && Math.abs(x) >= STICK_FLICK) return this.startDash(m, sign(x) as Facing);
    if (this.input.y <= -0.65) return this.go('crouch');
    if (Math.abs(x) >= STICK_DEAD) {
      this.facing = sign(x) as Facing;
      this.go('walk');
    }
  }

  private stWalk(m: Match): void {
    if (this.groundActions(m, 'walk')) return;
    if (this.dropCheck(m)) return;
    const x = this.input.x;
    if (this.flickAgeX <= 2 && Math.abs(x) >= STICK_FLICK) return this.startDash(m, sign(x) as Facing);
    if (this.input.y <= -0.65) return this.go('crouch');
    if (Math.abs(x) < STICK_DEAD) return this.go('idle');
    if (sign(x) !== this.facing) this.facing = sign(x) as Facing;
    // Keys: a direction still held after a landing or an attack picks up into a run.
    if (this.input.digital && this.sf > KEY_STEP.walk) return this.go('run');
    const target = this.facing * this.attrs.walk * Math.min(1, Math.abs(x) / 0.9);
    this.vx = approach(this.vx, target, this.attrs.walkAccel);
    this.animT += Math.abs(this.vx) / this.attrs.walk;
  }

  private startDash(m: Match, dir: Facing): void {
    this.facing = dir;
    this.go('dash');
    this.vx = dir * this.attrs.dashInit;
    m.emit({ t: 'dash', v: this.id, x: this.x, y: this.y, dir });
  }

  private stDash(m: Match): void {
    const inp = this.input;
    const dir = this.facing;
    // Keyboard: attack in the first frames of a dash is a forward tilt, not a dash attack.
    if (this.sf <= 4 && this.pressed('attack') && !inp.shield && !inp.direct && !inp.stick) {
      if (inp.digital) {
        this.consume('attack');
        this.vx *= 0.4;
        if (inp.aim) this.facing = sign(inp.aim) as Facing;
        this.startMove('ftilt', m);
        return;
      }
      if (this.flickAgeX <= 4) {
        this.consume('attack');
        this.vx *= 0.5;
        this.startMove('fsmash', m);
        return;
      }
    }
    if (this.groundActions(m, 'dash')) return;
    if (this.flickAgeX <= 1 && this.flickDirX === -dir && Math.abs(inp.x) >= STICK_FLICK) {
      return this.startDash(m, -dir as Facing);
    }
    // Keys: the dash ends with the key, so a tap is one short step.
    if (inp.digital && Math.abs(inp.x) < STICK_DEAD) return this.stopStep();
    this.vx = dir * this.attrs.dashInit;
    if (this.sf >= this.attrs.dashFrames) {
      if (inp.x * dir >= 0.6) this.go('run');
      else this.go('idle');
    }
  }

  private stRun(m: Match): void {
    if (this.groundActions(m, 'run')) return;
    const inp = this.input;
    const dir = this.facing;
    if (inp.y <= -0.65) return this.go('crouch');
    if (inp.x * dir < -0.5) return this.go('runTurn');
    if (inp.x * dir < 0.5) return inp.digital ? this.stopStep() : this.go('runBrake');
    this.vx = approach(this.vx, dir * this.attrs.run, this.attrs.runAccel);
    this.animT += Math.abs(this.vx) / this.attrs.run;
  }

  /** Keys: the stop after a tap. The body only sets its foot down, it does not dig in as it does after a run. */
  private lightStop = false;
  private stopStep(): void {
    this.lightStop = this.state === 'dash' && this.sf < 7;
    this.go('runBrake');
    this.vx = approach(this.vx, 0, KEY_STEP.brake(this.attrs.weight));
  }

  private stRunBrake(m: Match): void {
    if (this.groundActions(m, 'brake')) return;
    if (this.input.digital) {
      const x = this.input.x;
      if (Math.abs(x) >= STICK_FLICK) {
        if (x * this.vx < 0 && Math.abs(this.vx) > KEY_STEP.quick) return this.go('runTurn');
        return this.startDash(m, sign(x) as Facing);
      }
      if (this.input.y <= -0.65) return this.go('crouch');
      this.vx = approach(this.vx, 0, KEY_STEP.brake(this.attrs.weight));
      if (Math.abs(this.vx) < 0.05) this.go('idle');
      return;
    }
    this.vx = approach(this.vx, 0, this.attrs.traction * 2);
    if (this.input.x * this.facing < -0.5) return this.go('runTurn');
    if (this.sf >= 12 || Math.abs(this.vx) < 0.05) this.go('idle');
  }

  private stRunTurn(m: Match): void {
    if (this.takeJump()) {
      this.forceShortHop = false;
      this.queuedAerial = false;
      this.go('jumpSquat');
      return;
    }
    if (this.pressed('grab') || (this.pressed('attack') && this.input.shield)) {
      this.consume('grab');
      this.consume('attack');
      this.facing = -this.facing as Facing;
      this.startMove('grab', m);
      return;
    }
    if (this.input.digital) {
      const n = KEY_STEP.turn(this.attrs.weight);
      this.vx = approach(this.vx, 0, Math.abs(this.vx) / Math.max(1, n - this.sf + 1));
      if (this.sf < n) return;
      const x = this.input.x;
      if (x * this.facing < -0.5) return this.startDash(m, -this.facing as Facing);
      return this.go('idle');
    }
    this.vx = approach(this.vx, 0, this.attrs.traction * 2.2);
    if (this.sf === 7) this.facing = -this.facing as Facing;
    if (this.sf >= 14) this.go(this.input.x * this.facing >= 0.5 ? 'run' : 'idle');
  }

  private stCrouch(m: Match): void {
    if (this.groundActions(m, 'crouch')) return;
    if (this.dropCheck(m)) return;
    if (this.input.y > -0.5) this.go('idle');
  }

  /** Drop through a platform: flick down (analog) or hold down for 3 frames (keyboard). */
  private dropCheck(m: Match): boolean {
    if (!this.grounded || this.groundId < 100) {
      this.dropHold = 0;
      return false;
    }
    if (this.input.y > -0.7) {
      this.dropHold = 0;
      return false;
    }
    this.dropHold++;
    const flick = !this.input.digital && this.flickAgeY <= 2 && this.flickDirY < 0;
    // "WASD aims": S also aims the down tilt and the down smash, so it waits longer before it drops you.
    if (flick || (this.input.digital && this.dropHold >= (this.input.stick ? 9 : 3))) {
      this.dropThrough(m);
      return true;
    }
    return false;
  }

  private dropThrough(_m: Match): void {
    this.passId = this.groundId;
    this.passThrough = 14;
    this.grounded = false;
    this.vy = -0.6;
    this.y -= 0.2;
    this.jumpFrame = 99;
    this.go('air');
  }

  private stJumpSquat(m: Match): void {
    // Jump-cancel: specials and up smash come out of the jump squat.
    if (this.pressed('special')) {
      this.consume('special');
      this.doSpecial(m);
      return;
    }
    if (this.pressed('smash') && this.cdy > 0.5) {
      this.consume('smash');
      if (this.input.aim && !this.input.stick) this.facing = sign(this.input.aim) as Facing;
      this.startMove('usmash', m);
      return;
    }
    if (this.pressed('attack') && !this.queuedAerial && this.input.y > 0.5 && this.flickAgeY <= 4 && !this.input.digital) {
      this.consume('attack');
      this.startMove('usmash', m);
      return;
    }
    // Keyboard: the up key started this jump, and attack came right after. That is an up tilt.
    if (this.pressed('attack', 1) && !this.queuedAerial && this.jumpByTap && this.input.digital && !this.input.direct && (!this.input.aim || this.input.stick) && this.input.y > 0.5) {
      this.consume('attack');
      this.upTilt(m);
      return;
    }
    if (this.pressed('attack', 1) && !this.queuedAerial) {
      // Attack pressed during jump squat: do it as soon as we leave the ground.
      this.consume('attack');
      this.queuedAerial = true;
      this.forceShortHop = true;
      this.queuedDir = this.input.direct || (this.input.stick && this.input.aim) ? this.aimedAir() : null;
    }
    if (this.sf >= JUMPSQUAT) this.takeoff(m);
  }

  private takeoff(m: Match): void {
    const a = this.attrs;
    const held = this.jumpByTap ? this.input.y >= 0.55 : this.input.jump;
    this.shortHop = this.forceShortHop || !held;
    if (this.shortHop) {
      this.vy = this.shVel;
      this.burst = 0;
    } else {
      // Ultimate full hop: 55% of the height in the first 4 frames, then a normal arc.
      this.vy = this.burstVel;
      this.burst = FULL_HOP_BURST.frames;
    }
    this.afterBurst = false;
    const maxJ = Math.max(a.airSpeed, a.run * 0.72);
    let vx = this.vx;
    const x = this.input.x;
    if (Math.abs(x) > 0.3) {
      if (sign(x) !== sign(vx) && vx !== 0) vx *= 0.35;
      vx += x * a.airSpeed * 0.35;
    }
    this.vx = clamp(vx, -maxJ, maxJ);
    this.grounded = false;
    this.jumpFrame = 0;
    this.fastFalling = false;
    this.ledgeJumped = false;
    this.go('air');
    m.emit({ t: 'jump', v: this.id, x: this.x, y: this.y, air: false });
    if (this.queuedAerial) {
      this.queuedAerial = false;
      this.doAerial(m, this.queuedDir ?? (this.input.aim ? this.aimedAir() : this.stickDir()));
      this.queuedDir = null;
    }
  }

  // ------------------------------------------------------------ attacks

  private doGroundAttack(m: Match, ctx: string): boolean {
    const inp = this.input;
    if (ctx === 'dash' || ctx === 'run') return this.startMove('dashAttack', m);
    const d = this.stickDir();
    if (!inp.digital) {
      if (d === 'up' && this.flickAgeY <= 3 && this.flickDirY > 0) return this.startMove('usmash', m);
      if (d === 'down' && this.flickAgeY <= 3 && this.flickDirY < 0) return this.startMove('dsmash', m);
      if ((d === 'fwd' || d === 'back') && this.flickAgeX <= 3) {
        if (d === 'back') this.facing = -this.facing as Facing;
        return this.startMove('fsmash', m);
      }
    }
    switch (d) {
      case 'up': return this.startMove('utilt', m);
      case 'down': return this.startMove('dtilt', m);
      case 'back':
        this.facing = -this.facing as Facing;
        return this.startMove('ftilt', m);
      case 'fwd': return this.startMove('ftilt', m);
      default: return this.startMove('jab1', m);
    }
  }

  /** Start an attack that may still be aimed by a key that comes a moment later. */
  private aimable(btn: 'attack' | 'smash' | 'special', start: () => boolean): boolean {
    const { input: i, vx, vy, facing, grounded } = this;
    this.late = null;
    const done = start();
    if (done && i.stick && Math.hypot(i.x, i.y) < 0.3 && this.state === 'attack') this.late = { btn, use: this.moveUse, n: 0, vx, vy, facing, grounded, arrows: i.arrows ?? 0 };
    return done;
  }

  /** A neutral special that acts on its very first frame cannot be taken back, so it waits one step for its aim. */
  private specialWaits(): boolean {
    const i = this.input;
    return !!i.stick && Math.hypot(i.x, i.y) < 0.3 && this.age.special === 0 && !!this.char.moves.nspecial?.instant;
  }

  /** The aim came just after the attack: swap it for the right one. */
  private lateAim(m: Match): boolean {
    const l = this.late;
    if (!l) return false;
    if (this.state !== 'attack' || this.moveUse !== l.use || this.grounded !== l.grounded || ++l.n > LATE_AIM) {
      this.late = null;
      return false;
    }
    const { x, y, arrows = 0, aim } = this.input;
    const both = l.btn === 'attack' && l.arrows === 1 && arrows === 2 && !aim;
    const turned =
      l.btn === 'attack' ? both || (l.grounded ? Math.abs(y) > 0.4 : y < -0.4)
      : l.btn === 'smash' && l.grounded ? Math.abs(y) > 0.2 || x * l.facing < -0.2
      : Math.hypot(x, y) >= 0.4;
    if (!turned) return false;
    this.late = null;
    const was = { vx: this.vx, vy: this.vy, facing: this.facing };
    Object.assign(this, { vx: l.vx, vy: l.vy, facing: l.facing });
    let done: boolean;
    if (l.btn === 'special') done = this.doSpecial(m);
    else if (l.btn === 'smash') done = l.grounded ? this.doSmash(m, x, y) : this.doAerial(m, this.stickDir(x, y, 0.2));
    else if (l.grounded) done = this.doStickTilt(m, 'idle');
    else done = this.doAerial(m, aim ? this.aimedAir() : this.stickDir());
    if (!done) Object.assign(this, was);
    return done;
  }

  private doSmash(m: Match, cx: number, cy: number): boolean {
    const d = this.stickDir(cx, cy, 0.2);
    if (d === 'up') return this.startMove('usmash', m);
    if (d === 'down') return this.startMove('dsmash', m);
    if (d === 'back') this.facing = -this.facing as Facing;
    return this.startMove('fsmash', m);
  }

  /**
   * Keyboard layout "arrows aim": the attack key points left or right. Turn to that side, then
   * pick the move from the held direction: up or down for those tilts, the same side for a
   * forward tilt, and nothing held for a jab.
   */
  private doAimedAttack(m: Match, ctx: string): boolean {
    const inp = this.input;
    const side = sign(inp.aim ?? 0) as Facing;
    const running = (ctx === 'dash' || ctx === 'run') && side === this.facing;
    this.facing = side;
    if (running) return this.startMove('dashAttack', m);
    if (inp.y > 0.5) return this.startMove('utilt', m);
    if (inp.y < -0.5) return this.startMove('dtilt', m);
    if (inp.x * side > 0.3) return this.startMove('ftilt', m);
    return this.startMove('jab1', m);
  }

  /** The smash for an aimed press: up or down if that was held, or else forward to the aimed side. */
  private doAimedSmash(m: Match): boolean {
    this.facing = sign(this.input.aim ?? 0) as Facing;
    if (this.cdy > 0.5) return this.startMove('usmash', m);
    if (this.cdy < -0.5) return this.startMove('dsmash', m);
    return this.startMove('fsmash', m);
  }

  /** "Arrows hit" layout: the direction the newest arrow points, relative to facing. No arrow is neutral. */
  private directDir(): StickDir {
    const ay = this.input.aimY ?? 0;
    if (ay > 0) return 'up';
    if (ay < 0) return 'down';
    const ax = this.input.aim ?? 0;
    if (ax === 0) return 'neutral';
    return ax * this.facing > 0 ? 'fwd' : 'back';
  }

  /**
   * "Arrows hit" layout on the ground. Up and down arrows are the up and down tilts. A side arrow
   * turns the fighter to that side: a jab when standing still, a forward tilt when the move key
   * for that side is held, and a dash attack out of a run.
   */
  private doDirectAttack(m: Match, ctx: string): boolean {
    const inp = this.input;
    const ay = inp.aimY ?? 0;
    if (ay > 0) return this.startMove('utilt', m);
    if (ay < 0) return this.startMove('dtilt', m);
    const ax = sign(inp.aim ?? 0);
    if (ax === 0) return this.startMove('jab1', m);
    const moving = ctx === 'dash' || ctx === 'run';
    if (ctx === 'run' && ax === this.facing) return this.startMove('dashAttack', m);
    this.facing = ax as Facing;
    if (moving) {
      this.vx *= 0.4;
      return this.startMove('ftilt', m);
    }
    return this.startMove(inp.x * ax > 0.3 ? 'ftilt' : 'jab1', m);
  }

  /** "Arrows hit" layout: the strong key with an arrow is the smash that way. The strong key alone does nothing here. */
  private doDirectSmash(m: Match): boolean {
    if (this.cdy > 0.5) return this.startMove('usmash', m);
    if (this.cdy < -0.5) return this.startMove('dsmash', m);
    if (this.cdx === 0) return false;
    this.facing = sign(this.cdx) as Facing;
    this.vx *= 0.5;
    return this.startMove('fsmash', m);
  }

  /** An up tilt from the up key and an attack key together. A side arrow also turns the fighter. */
  private upTilt(m: Match): boolean {
    if (this.input.aim) this.facing = sign(this.input.aim) as Facing;
    return this.startMove('utilt', m);
  }

  /**
   * "WASD aims" layout on the ground: a side arrow is a tilt. W or S held makes it the up or down
   * tilt, and otherwise it is the forward tilt to the arrow's side. Out of a run toward that side
   * it is the dash attack. Both side arrows together are the jab.
   */
  private doStickTilt(m: Match, ctx: string): boolean {
    const side = sign(this.input.aim ?? 0);
    if (ctx === 'run' && (!side || side === this.facing)) return this.startMove('dashAttack', m);
    if (ctx === 'dash' || ctx === 'run') this.vx *= 0.4;
    if (side) this.facing = side as Facing;
    if (this.input.y >= 0.5) return this.startMove('utilt', m);
    if (this.input.y <= -0.5) return this.startMove('dtilt', m);
    return this.startMove(side ? 'ftilt' : 'jab1', m);
  }

  /** The aerial for an aimed press: up or down if held, or else toward the aimed side. */
  private aimedAir(): StickDir {
    if (this.input.direct) return this.directDir();
    // "WASD aims": W is also the jump key, so it is often still down here. A side arrow keeps its side.
    if (this.input.stick && this.input.y > 0.5) return (this.input.aim ?? 0) * this.facing > 0 ? 'fwd' : 'back';
    if (this.input.y > 0.5) return 'up';
    if (this.input.y < -0.5) return 'down';
    return (this.input.aim ?? 0) * this.facing > 0 ? 'fwd' : 'back';
  }

  doAerial(m: Match, d: StickDir): boolean {
    const id = d === 'up' ? 'uair' : d === 'down' ? 'dair' : d === 'fwd' ? 'fair' : d === 'back' ? 'bair' : 'nair';
    return this.startMove(id, m);
  }

  doSpecial(m: Match): boolean {
    const d = this.stickDir(this.input.x, this.input.y, 0.4);
    const was = this.facing;
    let id = d === 'up' ? 'uspecial' : d === 'down' ? 'dspecial' : d === 'neutral' ? 'nspecial' : 'sspecial';
    // Side specials face the stick; neutral and down specials can be turned around (B-reverse).
    if (d === 'back') this.facing = -this.facing as Facing;
    // Up specials aim back toward the stage: up plus the other way turns the fighter around.
    if (d === 'up' && this.input.x * this.facing < -0.3) this.facing = -this.facing as Facing;
    if (!this.grounded && this.char.moves[id + 'Air']) id += 'Air';
    if (this.startMove(id, m)) return true;
    this.facing = was;
    return false;
  }

  private runMoveFrame(m: Match, mv: MoveDef): void {
    const f = this.mf;
    if (mv.vel) {
      for (const k of mv.vel) {
        if (f < k.f || f > (k.until ?? k.f)) continue;
        if (k.vx !== undefined) this.vx = k.set ? k.vx * this.facing : this.vx + k.vx * this.facing;
        if (k.vy !== undefined) {
          this.vy = k.set ? k.vy : this.vy + k.vy;
          this.fastFalling = false;
          // An upward push lifts a grounded move off the floor (grounded up specials).
          if (this.grounded && this.vy > 0) this.grounded = false;
        }
      }
    }
    if (mv.shoot) for (const [sf, def] of mv.shoot) if (sf === f) m.spawnProjectile(this, def);
    if (mv.sfx) for (const [sf, name] of mv.sfx) if (sf === f) m.emit({ t: 'sfx', v: this.id, x: this.x, y: this.centerY(), name });
    // A whoosh on the first active frame.
    if (mv.hit.length && !mv.hit[0].grab && f === mv.hit[0].f[0]) {
      const h = mv.hit[0];
      m.emit({ t: 'swing', v: this.id, x: this.x, y: this.centerY(), weight: h.dmg >= 12 ? 2 : h.dmg >= 6 ? 1 : 0, fx: h.fx ?? 'normal' });
    }
    if (mv.pummel && f === mv.pummel.f && this.grabbing) m.pummel(this, this.grabbing, mv.pummel.dmg);
    if (mv.throw && this.grabbing && f === mv.throw.f) m.throwRelease(this, this.grabbing, mv.throw);
    if (mv.script) mv.script(this, f, m);
  }

  private stAttack(m: Match): void {
    const mv = this.move;
    if (!mv) return this.go(this.grounded ? 'idle' : 'air');
    if (this.charging) {
      const inp = this.input;
      const holding = inp.attack || inp.smash || Math.hypot(inp.cx, inp.cy) > 0.5 || (!!mv.special && inp.special);
      if (holding && this.chargeFrames < (mv.charge?.max ?? 60)) {
        this.chargeFrames++;
        if (mv.keepCharge && this.grounded && this.pressed('shield')) {
          mv.keepCharge(this, this.chargeFrames / (mv.charge?.max ?? 60));
          this.go('shield');
          return;
        }
        if (this.chargeFrames % 10 === 1) m.emit({ t: 'charge', v: this.id, x: this.x, y: this.centerY() });
        return;
      }
      this.charging = false;
    }
    // A wind-up plays two frames of the move on some steps (tempo.ts).
    for (let n = clockOf(mv).next[this.mf] ?? 1; n > 0 && !this.charging; n--) {
      this.mf++;
      if (mv.charge && this.mf === mv.charge.f && !this.chargeDone) {
        this.chargeDone = true;
        this.charging = true;
        this.chargeFrames = 0;
      }
      if (mv.rehit && this.mf % mv.rehit === 0) this.hitList.clear();
      this.runMoveFrame(m, mv);
      if (this.state !== 'attack' || this.move !== mv) return;
    }

    if (mv.chain) {
      for (const c of mv.chain) {
        // Holding attack also carries a jab combo on, as in Ultimate.
        const held = c.on === 'attack' && this.input.attack && this.moveId.startsWith('jab');
        if (this.mf < c.from || this.mf > c.to || !(this.pressed(c.on) || held)) continue;
        if (c.dir && this.stickDir() !== c.dir) continue;
        this.consume(c.on);
        this.startMove(c.into, m);
        return;
      }
    }
    if (!this.grounded && (mv.air || mv.fastFall)) this.checkFastFall();
    if (this.grabbing) this.holdVictim();

    const faf = mv.faf ?? mv.len + 1;
    if (this.mf >= faf && !this.grabbing) {
      if (this.grounded) {
        if (this.groundActions(m, 'idle')) return;
        if (Math.abs(this.input.x) >= STICK_DEAD || this.input.y <= -0.65) return this.endMove();
      } else {
        if (this.airActions(m)) return;
      }
    }
    if (this.mf >= mv.len) this.endMove();
  }

  endMove(): void {
    const mv = this.move;
    this.move = null;
    this.charging = false;
    if (this.grabbing && mv && !mv.throw) return this.go('grabHold');
    if (mv?.helpless && !this.grounded) return this.go('helpless');
    this.go(this.grounded ? 'idle' : 'air');
  }

  // ------------------------------------------------------------ air states

  private airActions(m: Match): boolean {
    const aimed = this.input.aim || this.input.direct;
    if (this.pressed('attack')) {
      this.consume('attack');
      return this.aimable('attack', () => this.doAerial(m, aimed ? this.aimedAir() : this.stickDir()));
    }
    if (this.pressed('smash')) {
      this.consume('smash');
      return this.aimable('smash', () => this.doAerial(m, aimed && !this.input.stick ? this.aimedAir() : this.stickDir(this.cdx, this.cdy, 0.2)));
    }
    if (this.pressed('special') && !this.specialWaits()) {
      this.consume('special');
      return this.aimable('special', () => this.doSpecial(m));
    }
    if (this.jumpsLeft > 0 && this.takeJump(false)) {
      this.doubleJump(m);
      return true;
    }
    if (this.pressed('shield') && !this.airDodged) {
      this.consume('shield');
      // Near the ground in tumble, a shield press is a tech, not an air dodge.
      if (this.state === 'tumble' && this.groundBelow(m, 14)) return false;
      this.startAirDodge(m);
      return true;
    }
    return false;
  }

  private doubleJump(m: Match): void {
    this.jumpsLeft--;
    this.burst = 0;
    this.afterBurst = false;
    this.vy = this.djVel;
    this.kby = Math.max(this.kby, 0);
    this.fastFalling = false;
    this.djFrame = 0;
    this.tumbling = false;
    const x = this.input.x;
    this.vx = Math.abs(x) > 0.3 ? x * this.attrs.airSpeed : this.vx * 0.5;
    if (this.state !== 'air') this.go('air');
    m.emit({ t: 'jump', v: this.id, x: this.x, y: this.y, air: true });
  }

  private stAir(m: Match): void {
    // A keyboard key cannot be let go as fast as a controller button, so it gets one more frame.
    const grace = this.input.digital ? SHORT_HOP_GRACE_KEYS : SHORT_HOP_GRACE;
    const letGo = this.jumpByTap ? this.input.digital && this.input.y < 0.55 : !this.input.jump;
    // Keyboard: an attack right after takeoff is a short hop attack, the same as one in the jump squat.
    const hopAttack = this.input.digital && !this.ledgeJumped && (this.pressed('attack', 0) || this.pressed('smash', 0));
    const risen = this.burstVel * Math.max(1, this.jumpFrame);
    if (!this.shortHop && !this.ledgeJumped && this.jumpFrame <= grace && (letGo || hopAttack) && this.vy > 0 && risen < this.attrs.shortHop) {
      // Let go right after takeoff: finish as a short hop.
      this.shortHop = true;
      this.burst = 0;
      this.afterBurst = false;
      this.vy = this.velForHeight(this.attrs.shortHop - risen);
    }
    if (this.airActions(m)) return;
    this.checkFastFall();
  }

  checkFastFall(): void {
    if (this.fastFalling || this.vy + this.kby > 0) return;
    // Keyboard: a down key held through the top of the jump starts the fast fall as the fall starts.
    const heldKey = !!this.input.direct && this.input.y <= -0.65 && this.state !== 'tumble';
    if (heldKey || (this.flickAgeY <= 2 && this.flickDirY < 0 && this.input.y <= -0.65)) {
      this.fastFalling = true;
      this.vy = -this.attrs.fastFall;
    }
  }

  private startAirDodge(m: Match): void {
    const x = this.input.x;
    const y = this.input.y;
    const mag = Math.hypot(x, y);
    this.airDodged = true;
    this.fastFalling = false;
    this.burst = 0;
    this.afterBurst = false;
    if (mag < 0.35) {
      // Neutral air dodge keeps your momentum.
      this.adDir = null;
    } else {
      this.adDir = [x / mag, y / mag];
      this.vx = this.adDir[0] * AIR_DODGE_DIR.speed;
      this.vy = this.adDir[1] * AIR_DODGE_DIR.speed;
    }
    this.kbx *= 0.5;
    this.kby *= 0.5;
    this.go('airDodge');
    m.emit({ t: 'airdodge', v: this.id, x: this.x, y: this.centerY() });
  }

  private stAirDodge(_m: Match): void {
    const len = this.adDir ? AIR_DODGE_DIR.len : AIR_DODGE_NEUTRAL.len;
    if (this.sf >= len) this.go('air');
  }

  private stHitstun(m: Match): void {
    // Balloon knockback: big hits burn through hitstun (and fly) faster early on.
    if (this.bFaf > 0 && !this.grounded) {
      this.ticks = balloonTicks(this.bFaf, this.bLeft);
      this.bLeft -= this.ticks;
      this.hitstun = Math.max(0, Math.ceil(this.bLeft) - 1);
    } else {
      this.ticks = 1;
      if (this.hitstun > 0) this.hitstun--;
    }
    // Ultimate lets you cancel long tumble hitstun: air dodge after 40 frames, aerial after 45.
    if (!this.grounded && this.tumbling && this.hitstun > 0) {
      const elapsed = this.sf;
      const kbs = Math.hypot(this.kbx, this.kby);
      if (elapsed > 45 && kbs < 2.0 && (this.pressed('attack') || this.pressed('special') || this.pressed('smash'))) {
        this.go('tumble');
        this.airActions(m);
        return;
      }
      if (elapsed > 40 && kbs < 2.5 && this.pressed('shield') && !this.airDodged && !this.groundBelow(m, 14)) {
        this.consume('shield');
        this.startAirDodge(m);
        return;
      }
    }
    if (this.hitstun <= 0) {
      if (this.grounded) this.go('idle');
      else this.go(this.tumbling ? 'tumble' : 'air');
    }
  }

  private stTumble(m: Match): void {
    if (this.airActions(m)) {
      this.tumbling = false;
      return;
    }
    this.checkFastFall();
  }

  /** Is there a surface within `dist` units below the feet? */
  groundBelow(m: Match, dist: number): boolean {
    const st = m.stage;
    for (const s of st.def.solids) if (this.x >= s.x1 && this.x <= s.x2 && this.y >= s.top - 0.5 && this.y - s.top <= dist) return true;
    for (const p of st.plats) if (this.x >= p.x1 && this.x <= p.x2 && this.y >= p.y - 0.5 && this.y - p.y <= dist) return true;
    return false;
  }

  // ------------------------------------------------------------ shield and dodges

  private stShield(m: Match): void {
    this.shield -= SHIELD_DEPLETE;
    if (this.shield <= 0) return this.breakShield(m);
    if (this.takeJump()) {
      this.forceShortHop = false;
      this.queuedAerial = false;
      this.go('jumpSquat');
      return;
    }
    if (this.pressed('special') && this.stickDir(this.input.x, this.input.y, 0.4) === 'up') {
      this.consume('special');
      this.doSpecial(m);
      return;
    }
    if (this.pressed('smash') && this.cdy > 0.5) {
      this.consume('smash');
      this.startMove('usmash', m);
      return;
    }
    if (this.pressed('attack') || this.pressed('grab')) {
      this.consume('attack');
      this.consume('grab');
      if (this.input.aim) this.facing = sign(this.input.aim) as Facing;
      this.startMove('grab', m);
      return;
    }
    const inp = this.input;
    if (this.flickAgeX <= 2 && Math.abs(inp.x) >= STICK_FLICK) return this.startRoll(m, sign(inp.x));
    if (this.flickAgeY <= 2 && inp.y <= -STICK_FLICK) {
      if (this.grounded && this.groundId >= 100) return this.dropThrough(m);
      return this.startSpotDodge();
    }
    // The shield stays up at least 3 frames.
    if (!inp.shield && this.sf >= SHIELD_MIN_HOLD) this.go('shieldDrop');
  }

  breakShield(m: Match): void {
    this.shield = SHIELD_BREAK_RESET;
    this.go('shieldBreak');
    this.grounded = false;
    this.vy = this.velForHeight(44);
    this.vx = 0;
    this.dizzyLen = shieldBreakStun(this.percent);
    m.emit({ t: 'shieldBreak', v: this.id, x: this.x, y: this.centerY() });
  }

  /** Repeated dodges get slower (Ultimate dodge staling). */
  private staleDodge(back: boolean): number {
    const k = 1 + this.dodgeStale;
    this.dodgeStale = Math.min(back ? DODGE_STALE_MAX + 0.2 : DODGE_STALE_MAX, this.dodgeStale + (back ? DODGE_STALE_BACK : DODGE_STALE_STEP));
    this.dodgeIdle = 0;
    return k;
  }

  private startSpotDodge(): void {
    this.dodgeLen = Math.round(SPOT_DODGE.len * this.staleDodge(false));
    this.go('spotDodge');
  }

  private startRoll(_m: Match, dir: number): void {
    const fwd = dir === this.facing;
    this.dodgeLen = Math.round((fwd ? ROLL_FWD.len : ROLL_BACK.len) * this.staleDodge(!fwd));
    this.go('roll');
    this.rollDir = dir;
    this.rollFrom = this.x;
    this.rollDist = this.attrs.rollDist;
  }

  private stRoll(_m: Match): void {
    const len = this.state === 'roll' ? this.dodgeLen : this.state === 'techRoll' ? TECH_ROLL.len : GETUP_ROLL.len;
    // Move with an ease so the roll starts fast and settles.
    const t = clamp((this.sf - 2) / (len * 0.62), 0, 1);
    const target = this.rollFrom + this.rollDir * this.rollDist * ease('out', t);
    this.vx = target - this.x;
    if (this.sf >= len) {
      if (this.state === 'roll' && this.rollDir === this.facing) this.facing = -this.facing as Facing;
      this.vx = 0;
      this.go('idle');
    }
  }

  // ------------------------------------------------------------ knockdown

  private stDownWait(m: Match): void {
    const inp = this.input;
    if (this.pressed('attack') || this.pressed('special')) {
      this.consume('attack');
      this.consume('special');
      if (this.startMove('getupAttack', m)) return;
    }
    if (Math.abs(inp.x) >= 0.6) {
      this.go('getupRoll');
      this.rollDir = sign(inp.x);
      this.rollFrom = this.x;
      this.rollDist = GETUP_ROLL.dist;
      return;
    }
    if (inp.y >= 0.6 || this.pressed('jump') || this.pressed('shield') || this.sf >= DOWN_WAIT_MAX) {
      this.consume('jump');
      this.consume('shield');
      this.go('getup');
    }
  }

  // ------------------------------------------------------------ ledges

  private canGrabLedge(): boolean {
    if (this.vy + this.kby > 0.05 && !(this.state === 'attack' && this.move?.ledgeFrom !== undefined)) return false;
    if (this.input.y <= -0.6) return false;
    if (this.ledgeGrabs >= LEDGE_MAX_GRABS) return false;
    switch (this.state) {
      case 'air':
      case 'helpless':
      case 'tumble':
        return true;
      case 'airDodge':
        return !this.adDir || this.sf > AIR_DODGE_DIR.ledgeFrom;
      case 'attack':
        return this.move?.ledgeFrom !== undefined && this.mf >= this.move.ledgeFrom;
      default:
        return false;
    }
  }

  private tryLedge(m: Match): void {
    if (!this.canGrabLedge()) return;
    const h = this.attrs.height;
    for (const L of m.stage.ledges) {
      if (this.ledgeCooldown.has(L.id)) continue;
      const out = (this.x - L.x) * L.side; // >0 means outside the stage
      if (out < -3 || out > LEDGE_GRAB_X) continue;
      if (L.y < this.y + h * 0.3 || L.y > this.y + h + 8) continue;
      if (L.occupant === this.id) continue;
      this.grabLedge(m, L);
      return;
    }
  }

  private grabLedge(m: Match, L: Ledge): void {
    if (L.occupant >= 0) {
      const o = m.fighters[L.occupant];
      if (o && o.ledge === L) o.getTrumped(m, L);
    }
    this.ledge = L;
    L.occupant = this.id;
    this.grounded = false;
    this.vx = this.vy = this.kbx = this.kby = 0;
    this.fastFalling = false;
    this.tumbling = false;
    this.facing = -L.side as Facing;
    this.x = L.x + L.side * this.attrs.width * 0.9;
    this.y = L.y - this.attrs.height * 0.92;
    this.jumpsLeft = this.attrs.jumps;
    this.airDodged = false;
    this.usedOnce.clear();
    this.shortHop = false;
    this.burst = 0;
    this.afterBurst = false;
    // First grab since landing or being hit: intangible longer with more airtime and less damage.
    // Regrabs get none, and getups out of them are less safe.
    if (this.ledgeEligible) {
      this.intan = ledgeIntangibility(this.airtime, this.percent) + LEDGE_CATCH;
      this.ledgeEligible = false;
    } else this.intan = 0;
    this.getupIntanMult = this.ledgeGrabs === 0 ? 1 : this.ledgeGrabs === 1 ? 0.8 : this.ledgeGrabs === 2 ? 0.5 : 0;
    this.ledgeGrabs++;
    this.ledgeNeutralSeen = Math.hypot(this.input.x, this.input.y) < 0.3;
    this.go('ledgeHang');
    m.emit({ t: 'ledge', v: this.id, x: L.x, y: L.y });
  }

  getTrumped(_m: Match, L: Ledge): void {
    this.ledge = null;
    this.intan = 0;
    this.ledgeCooldown.set(L.id, LEDGE_REGRAB_COOLDOWN);
    this.vx = L.side * 0.9;
    this.vy = 1.2;
    this.hitstun = 26;
    this.tumbling = false;
    this.go('hitstun');
  }

  releaseLedge(cooldown = true): void {
    const L = this.ledge;
    if (L) {
      if (L.occupant === this.id) L.occupant = -1;
      if (cooldown) this.ledgeCooldown.set(L.id, LEDGE_REGRAB_COOLDOWN);
    }
    this.ledge = null;
  }

  private stLedgeHang(m: Match): void {
    const L = this.ledge;
    if (!L) return this.go('air');
    this.x = L.x + L.side * this.attrs.width * 0.9;
    this.y = L.y - this.attrs.height * 0.92;
    const inp = this.input;
    if (Math.hypot(inp.x, inp.y) < 0.3) this.ledgeNeutralSeen = true;
    if (this.sf > LEDGE_HANG_MAX) {
      this.releaseLedge();
      this.tumbling = true;
      return this.go('tumble');
    }
    if (this.sf <= LEDGE_CATCH) return;
    const toward = -L.side;
    if (this.takeJump(false)) {
      return this.ledgeJump(m, L);
    }
    if (this.pressed('attack') || this.pressed('special') || this.pressed('smash')) {
      this.consume('attack');
      this.consume('special');
      this.consume('smash');
      this.beginClimb(L, 'attack');
      this.startMove('ledgeAttack', m);
      return;
    }
    if (this.pressed('shield') || this.pressed('grab')) {
      this.consume('shield');
      this.consume('grab');
      this.beginClimb(L, 'roll');
      return this.go('ledgeRoll');
    }
    const fresh = this.ledgeNeutralSeen || this.flickAgeX <= 2 || this.flickAgeY <= 2;
    if (!fresh) return;
    if (inp.y >= 0.6 || inp.x * toward >= 0.6) {
      this.beginClimb(L, 'climb');
      return this.go('ledgeClimb');
    }
    if (inp.y <= -0.6 || inp.x * toward <= -0.6) {
      this.releaseLedge();
      this.x += L.side * 1.5;
      this.go('air');
    }
  }

  private ledgeJump(m: Match, L: Ledge): void {
    this.releaseLedge();
    this.x = L.x - L.side * 1;
    // Level with the floor: any lower is inside the stage, which would push the fighter back out.
    this.y = L.y;
    this.vy = this.djVel * 1.08;
    this.vx = -L.side * 0.5;
    this.intan = Math.round(LEDGE_JUMP_INTAN * this.getupIntanMult);
    this.jumpFrame = 0;
    this.shortHop = false;
    this.jumpByTap = true; // no short-hop conversion
    this.ledgeJumped = true;
    this.go('air');
    m.emit({ t: 'jump', v: this.id, x: this.x, y: this.y, air: false });
  }

  private beginClimb(L: Ledge, kind: 'climb' | 'roll' | 'attack'): void {
    this.climbFrom = { x: this.x, y: this.y };
    const inset = kind === 'roll' ? this.attrs.width + this.attrs.rollDist : this.attrs.width + 1.5;
    this.climbTo = { x: L.x - L.side * inset, y: L.y };
    this.climbLen = kind === 'roll' ? LEDGE_ROLL.len : kind === 'attack' ? 18 : LEDGE_CLIMB.len;
    this.ledgeCooldown.set(L.id, LEDGE_REGRAB_COOLDOWN);
    if (L.occupant === this.id) L.occupant = -1;
    this.ledge = null;
    this.grounded = true;
    this.groundId = 0;
  }

  private finishClimb(_m: Match): void {
    this.x = this.climbTo.x;
    this.y = this.climbTo.y;
    this.vx = 0;
    if (this.state === 'ledgeRoll') this.facing = (this.climbTo.x > this.climbFrom.x ? 1 : -1) as Facing;
    this.go('idle');
  }

  /** Position during a ledge climb / roll / attack: rise first, then step in. */
  private climbPos(frame: number): void {
    const len = this.climbLen;
    const rise = Math.min(len, 14);
    const a = this.climbFrom;
    const b = this.climbTo;
    if (frame <= rise) {
      const t = ease('out', frame / rise);
      this.y = lerp(a.y, b.y, t);
      this.x = lerp(a.x, a.x + (b.x - a.x) * 0.25, t);
    } else {
      const t = ease('inOut', clamp((frame - rise) / Math.max(1, len - rise), 0, 1));
      this.y = b.y;
      this.x = lerp(a.x + (b.x - a.x) * 0.25, b.x, t);
    }
  }

  // ------------------------------------------------------------ grabs

  private stGrabHold(m: Match): void {
    const v = this.grabbing;
    if (!v || v.state !== 'grabbed' || v.grabbedBy !== this) {
      this.grabbing = null;
      return this.go('idle');
    }
    this.holdVictim();
    if (this.grabTimer <= 0 && this.grabAge >= GRAB_MIN_HOLD) return m.grabRelease(this);
    if (this.sf < 5) return;
    if (this.pressed('attack')) {
      this.consume('attack');
      this.startMove('pummel', m);
      return;
    }
    let d = this.stickDir(this.input.x, this.input.y, 0.6);
    if (this.pressed('smash')) {
      this.consume('smash');
      d = this.stickDir(this.cdx, this.cdy, 0.2);
      if (d === 'neutral') d = 'fwd';
    }
    if (d !== 'neutral') {
      const id = d === 'fwd' ? 'fthrow' : d === 'back' ? 'bthrow' : d === 'up' ? 'uthrow' : 'dthrow';
      this.startMove(id, m);
    }
  }

  /** Keep the held opponent at our hand. */
  holdVictim(): void {
    const v = this.grabbing;
    if (!v) return;
    const bone = this.move?.throw?.hold ?? 'handN';
    const p = this.joints[bone];
    v.x = this.x + p.x * this.facing + this.facing * v.attrs.width * 0.4;
    v.y = this.y + p.y - v.attrs.height * 0.55;
    if (this.grounded) v.y = Math.max(v.y, this.y);
    v.grounded = false;
    v.facing = -this.facing as Facing;
    v.vx = v.vy = v.kbx = v.kby = 0;
  }

  /** Stuck in the floor up to the waist. Pressing buttons gets him out sooner. */
  bury(floor: number, steps: number): void {
    this.floorY = floor;
    this.stunLen = steps;
    this.vx = this.vy = this.kbx = this.kby = 0;
    this.grounded = false;
    this.y = floor - this.attrs.height * 0.45;
    this.go('buried');
  }

  /** Out of the floor with a small hop. */
  private unbury(): void {
    this.y = this.floorY + 0.1;
    this.vy = 1.5;
    this.intan = 8;
    this.go('air');
  }

  // ------------------------------------------------------------ respawn

  private stRespawn(m: Match): void {
    const inp = this.input;
    // The platform glides down and slows to a stop.
    const down = (sf: number) => this.sinkFrom * (1 - ease('out', clamp((sf - 1) / RESPAWN_GLIDE, 0, 1)));
    this.y += down(this.sf) - down(this.sf - 1);
    const up = inp.tapJump && inp.y >= 0.66;
    const any = Math.abs(inp.x) > 0.4 || inp.y < -0.5 || inp.attack || inp.special || inp.jump || inp.shield || up;
    if ((this.sf > 20 && any) || this.sf > RESPAWN_PLATFORM_MAX) {
      this.invincible = Math.max(RESPAWN_INVINCIBLE_MIN, Math.round(RESPAWN_INVINCIBLE * (1 - this.sf / RESPAWN_PLATFORM_MAX)));
      this.grounded = false;
      this.vy = 0;
      this.go('air');
      if (inp.jump || up) {
        this.takeJump(false);
        this.doubleJump(m);
      }
    }
  }

  // ------------------------------------------------------------ physics

  private decayKb(k: number): void {
    const kbs = Math.hypot(this.kbx, this.kby);
    if (kbs > 0) {
      const ns = Math.max(0, kbs - LAUNCH_DECAY * k);
      this.kbx *= ns / kbs;
      this.kby *= ns / kbs;
    }
    if (this.grounded) {
      this.kby = 0;
      this.kbx = approach(this.kbx, 0, this.attrs.traction * 0.5 * k);
    }
  }

  private physics(_m: Match): void {
    const a = this.attrs;
    const st = this.state;
    this.disp = null;

    if (st === 'ledgeHang' || st === 'grabbed' || st === 'buried' || st === 'respawn' || st === 'entrance' || st === 'victory' || st === 'defeat') {
      this.decayKb(1);
      return;
    }
    if (st === 'ledgeClimb' || st === 'ledgeRoll') {
      this.climbPos(this.sf);
      return;
    }
    if (st === 'attack' && this.moveId === 'ledgeAttack' && this.mf <= this.climbLen) {
      this.climbPos(this.mf);
      return;
    }

    // Launched: balloon knockback runs several old-timeline frames per real frame.
    if (st === 'hitstun' && !this.grounded && this.ticks > 1) {
      let dx = 0;
      let dy = 0;
      let left = this.ticks;
      while (left > 1e-6) {
        const k = Math.min(1, left);
        this.decayKb(k);
        this.vy = Math.max(this.vy - a.gravity * k, -a.fall);
        dx += (this.vx + this.kbx) * k;
        dy += (this.vy + this.kby) * k;
        left -= k;
      }
      this.disp = { x: dx, y: dy };
      this.fallFrames = 0;
      return;
    }
    this.decayKb(1);

    if (this.grounded) {
      this.vy = 0;
      this.fallFrames = 0;
      this.burst = 0;
      this.afterBurst = false;
      switch (st) {
        case 'walk': case 'dash': case 'run': case 'roll': case 'techRoll': case 'getupRoll':
          break;
        case 'attack': {
          const tr = this.move?.traction ?? 1;
          if (!this.move?.vel?.some((k) => k.vx !== undefined && this.mf >= k.f && this.mf <= (k.until ?? k.f))) {
            this.vx = approach(this.vx, 0, a.traction * tr);
          }
          break;
        }
        case 'runBrake': case 'runTurn':
          break;
        default:
          // Keys: with no direction held, a landing or the end of a dash does not slide on.
          this.vx = approach(this.vx, 0, this.input.digital && Math.abs(this.input.x) < STICK_DEAD && st !== 'hitstun' && st !== 'shieldStun' ? Math.max(a.traction, KEY_STEP.brake(a.weight)) : a.traction);
      }
      return;
    }

    // Airborne.
    let grav = a.gravity;
    let drift = 1;
    let canDrift = true;
    switch (st) {
      case 'hitstun':
        canDrift = false;
        break;
      case 'airDodge':
        if (this.adDir) {
          if (this.sf <= AIR_DODGE_DIR.glide) {
            this.vx *= AIR_DODGE_DIR.decay;
            this.vy *= AIR_DODGE_DIR.decay;
            grav = 0;
            canDrift = false;
          } else drift = 0.5;
        }
        break;
      case 'helpless':
        drift = 0.7;
        break;
      case 'shieldBreak':
        canDrift = false;
        break;
      case 'attack': {
        const mv = this.move;
        drift = mv?.drift ?? (mv?.air ? 1 : 0.6);
        grav *= mv?.gravity ?? 1;
        break;
      }
      case 'tech':
        grav = 0;
        canDrift = false;
        break;
    }
    if (this.burst > 0) {
      // Full hop burst: rise at a fixed speed for the first frames.
      this.vy = this.burstVel;
      if (--this.burst === 0) this.afterBurst = true;
    } else {
      if (this.afterBurst) {
        this.afterBurst = false;
        this.vy = this.postBurstVel;
      }
      const maxFall = this.fastFalling ? a.fastFall : a.fall;
      if (this.fastFalling) this.vy = -a.fastFall;
      else if (grav > 0) this.vy = Math.max(this.vy - grav, -maxFall);
    }
    this.fallFrames = this.vy <= -a.fall + 1e-6 ? this.fallFrames + 1 : 0;

    if (canDrift && drift > 0) {
      const x = Math.abs(this.input.x) >= STICK_DEAD ? this.input.x : 0;
      const top = a.airSpeed * drift;
      if (x !== 0) {
        const target = x * top;
        // Ultimate air acceleration: a small base plus more the further the stick is pushed.
        const acc = (0.01 + Math.max(0, a.airAccel - 0.01) * Math.abs(x)) * drift;
        if ((target > 0 && this.vx < target) || (target < 0 && this.vx > target)) {
          this.vx = approach(this.vx, target, acc);
        } else if (Math.abs(this.vx) > top) {
          this.vx = approach(this.vx, sign(this.vx) * top, a.airFriction);
        }
      } else {
        this.vx = approach(this.vx, 0, this.input.digital ? Math.max(a.airFriction, KEY_STEP.air) : a.airFriction);
      }
    }
  }

  // ------------------------------------------------------------ collision

  private edgeStops(): boolean {
    if (SLIDE_OFF.has(this.state)) return false;
    if (this.state === 'attack' && this.move?.edgeStop === false) return false;
    return true;
  }

  private collide(m: Match): void {
    const st = this.state;
    if (st === 'ledgeHang' || st === 'grabbed' || st === 'buried' || st === 'respawn' || st === 'ledgeClimb' || st === 'ledgeRoll' || st === 'entrance') return;
    if (st === 'attack' && this.moveId === 'ledgeAttack' && this.mf <= this.climbLen) return;
    const stage = m.stage;
    const a = this.attrs;
    const tx = this.disp ? this.disp.x : this.vx + this.kbx;
    const ty = this.disp ? this.disp.y : this.vy + this.kby;

    if (this.grounded) {
      const surf = stage.surface(this.groundId);
      if (!surf) {
        this.grounded = false;
        this.leaveGround();
        return;
      }
      if (!surf.solid) {
        const p = stage.plats[this.groundId - 100];
        this.x += p.dx;
      }
      let nx = this.x + tx;
      if (nx < surf.x1 || nx > surf.x2) {
        if (this.edgeStops()) {
          nx = clamp(nx, surf.x1, surf.x2);
          this.vx = 0;
          this.kbx = 0;
        } else {
          this.x = nx;
          this.y = surf.y;
          this.grounded = false;
          this.leaveGround();
          return;
        }
      }
      this.x = nx;
      this.y = surf.y;
      return;
    }

    // Horizontal, with walls.
    let nx = this.x + tx;
    for (const s of stage.def.solids) {
      if (this.y + a.height <= s.bottom || this.y >= s.top - 0.01) continue;
      if (this.x + a.width <= s.x1 + 0.01 && nx + a.width > s.x1) {
        nx = s.x1 - a.width;
        this.hitWall(m, -1);
      } else if (this.x - a.width >= s.x2 - 0.01 && nx - a.width < s.x2) {
        nx = s.x2 + a.width;
        this.hitWall(m, 1);
      }
    }
    this.x = nx;

    // Vertical.
    const ny = this.y + ty;
    if (ty <= 0) {
      for (const s of stage.def.solids) {
        if (this.y >= s.top - 0.01 && ny <= s.top && this.x >= s.x1 && this.x <= s.x2) {
          if (this.tryGroundBounce(m)) return;
          this.y = s.top;
          this.land(m, stage.def.solids.indexOf(s));
          return;
        }
      }
      const skipPlats = this.input.y <= -0.6 && (st === 'air' || st === 'helpless' || (st === 'attack' && !!this.move?.air));
      if (!skipPlats) {
        for (const p of stage.plats) {
          if (this.passThrough > 0 && this.passId === p.id) continue;
          const prevPlatY = p.y - p.dy;
          if (this.y >= prevPlatY - 0.01 && ny <= p.y && this.x >= p.x1 && this.x <= p.x2) {
            if (this.tryGroundBounce(m)) return;
            this.y = p.y;
            this.land(m, p.id);
            return;
          }
        }
      }
    } else {
      for (const s of stage.def.solids) {
        if (this.y + a.height <= s.bottom + 0.01 && ny + a.height > s.bottom && this.x + a.width * 0.5 > s.x1 && this.x - a.width * 0.5 < s.x2) {
          this.y = s.bottom - a.height;
          this.hitCeiling(m);
          return;
        }
      }
    }
    this.y = ny;

    // Safety: never end up inside the main stage.
    for (const s of stage.def.solids) {
      if (this.x > s.x1 && this.x < s.x2 && this.y < s.top - 0.01 && this.y + a.height > s.bottom) {
        const dl = this.x - s.x1;
        const dr = s.x2 - this.x;
        const du = s.top - this.y;
        const dd = this.y + a.height - s.bottom;
        const mn = Math.min(dl, dr, du, dd);
        if (mn === du) {
          this.y = s.top;
          this.land(m, stage.def.solids.indexOf(s));
        } else if (mn === dl) this.x = s.x1 - a.width;
        else if (mn === dr) this.x = s.x2 + a.width;
        else this.y = s.bottom - a.height;
      }
    }
  }

  /** A hard spike into the floor bounces the fighter back up instead of landing. */
  private tryGroundBounce(m: Match): boolean {
    if (this.state !== 'hitstun' || !this.tumbling || this.techWindow > 0) return false;
    if (this.kby > -1.6) return false;
    this.kby = -this.kby * 0.8;
    this.vy = 0;
    m.emit({ t: 'land', v: this.id, x: this.x, y: this.y, hard: true });
    return true;
  }

  private hitWall(m: Match, side: number): void {
    if ((this.state === 'hitstun' || this.state === 'tumble') && Math.abs(this.kbx) > 0.6) {
      if (this.techWindow > 0) {
        this.kbx = 0;
        this.kby = 0;
        this.vx = 0;
        this.vy = 1;
        this.intan = 20;
        this.tumbling = false;
        this.techWindow = 0;
        this.go('tech');
        m.emit({ t: 'tech', v: this.id, x: this.x, y: this.centerY() });
        return;
      }
      this.kbx = side * Math.abs(this.kbx) * 0.75;
      m.emit({ t: 'land', v: this.id, x: this.x, y: this.centerY(), hard: true });
    } else {
      this.vx = 0;
      this.kbx = 0;
    }
  }

  private hitCeiling(m: Match): void {
    if ((this.state === 'hitstun' || this.state === 'tumble') && this.kby > 0.6) {
      if (this.techWindow > 0) {
        this.kbx = this.kby = this.vy = 0;
        this.intan = 20;
        this.techWindow = 0;
        this.go('tech');
        m.emit({ t: 'tech', v: this.id, x: this.x, y: this.centerY() });
        return;
      }
      this.kby = -this.kby * 0.75;
    } else {
      this.vy = Math.min(this.vy, 0);
      this.kby = Math.min(this.kby, 0);
    }
  }

  private leaveGround(): void {
    this.jumpFrame = 99;
    switch (this.state) {
      case 'hitstun':
      case 'grabRelease':
        return;
      case 'attack':
        if (this.move?.air || this.move?.special) return;
        this.go('air');
        return;
      default:
        this.go('air');
    }
  }

  private land(m: Match, surfId: number): void {
    const was = this.state;
    const impact = this.vy + this.kby;
    this.grounded = true;
    this.groundId = surfId;
    this.vy = 0;
    this.kby = 0;
    this.fastFalling = false;
    this.jumpsLeft = this.attrs.jumps;
    this.airDodged = false;
    this.usedOnce.clear();
    this.ledgeEligible = true;
    this.ledgeGrabs = 0;
    this.getupIntanMult = 1;
    this.shortHop = false;
    this.burst = 0;
    this.afterBurst = false;
    const hard = this.fallFrames >= HARD_LAND_FALL_FRAMES || impact < -this.attrs.fall * 1.05;
    this.fallFrames = 0;
    switch (was) {
      case 'air':
        this.go('land');
        this.landLen = hard ? HARD_LAND_LAG : this.attrs.landLag;
        m.emit({ t: 'land', v: this.id, x: this.x, y: this.y, hard });
        return;
      case 'attack': {
        const mv = this.move;
        if (!mv) return this.go('land');
        const ac0 = mv.autoCancel;
        if (mv.landInto && !(mv.air && ac0 && (this.mf < ac0[0] || this.mf > ac0[1]))) {
          // A landing hit plays only on a laggy landing. Inside the auto-cancel frames it is a normal landing.
          this.startMove(mv.landInto, m);
          return;
        }
        if (!mv.air && !mv.helpless && mv.landLag === undefined) {
          // A grounded or special move that left the ground: keep going on the floor.
          return;
        }
        const ac = mv.autoCancel;
        if (mv.helpless) {
          this.go('landLag');
          this.landLen = this.helplessLand;
        } else if (ac && (this.mf < ac[0] || this.mf > ac[1])) {
          this.go('land');
          this.landLen = this.attrs.landLag;
        } else {
          this.go('landLag');
          this.landLen = mv.landLag ?? 10;
        }
        m.emit({ t: 'land', v: this.id, x: this.x, y: this.y, hard: true });
        return;
      }
      case 'airDodge':
        this.landLen = this.adDir ? AIR_DODGE_DIR_LANDING : AIR_DODGE_LANDING;
        this.go('landLag');
        m.emit({ t: 'land', v: this.id, x: this.x, y: this.y, hard: false });
        return;
      case 'helpless':
        this.go('landLag');
        this.landLen = this.helplessLand;
        m.emit({ t: 'land', v: this.id, x: this.x, y: this.y, hard: true });
        return;
      case 'hitstun':
      case 'tumble':
        if (this.tumbling || was === 'tumble') {
          // Only the launch counts toward the tech speed limit, not the fighter's own falling speed.
          const speed = Math.hypot(this.kbx, this.kby);
          this.kbx *= 0.3;
          this.tumbling = false;
          this.hitstun = 0;
          this.bFaf = 0;
          if (this.techWindow > 0 && speed <= TECH_MAX_SPEED) {
            this.techWindow = 0;
            const x = this.input.x;
            if (Math.abs(x) >= 0.5) {
              this.go('techRoll');
              this.rollDir = sign(x);
              this.rollFrom = this.x;
              this.rollDist = TECH_ROLL.dist;
            } else this.go('tech');
            this.vx = 0;
            this.kbx = 0;
            m.emit({ t: 'tech', v: this.id, x: this.x, y: this.y });
          } else {
            this.go('knockdown');
            this.vx = 0;
            m.emit({ t: 'land', v: this.id, x: this.x, y: this.y, hard: true });
          }
        }
        return;
      case 'shieldBreak':
        this.go('dizzy');
        return;
      default:
        this.go('land');
        this.landLen = this.attrs.landLag;
        m.emit({ t: 'land', v: this.id, x: this.x, y: this.y, hard: false });
    }
  }

  // ------------------------------------------------------------ getting hit

  /** Called when hitlag ends: apply directional influence and launch. */
  private applyLaunch(): void {
    const p = this.pending;
    this.pending = null;
    if (!p) return;
    this.burst = 0;
    this.afterBurst = false;
    this.ticks = 1;
    if (p.vel) {
      this.kbx = p.vel[0];
      this.kby = p.vel[1];
      if (this.grounded && this.kby > 0.3) this.grounded = false;
      if (this.grounded) this.kby = 0;
      this.vx = 0;
      this.vy = 0;
      this.fastFalling = false;
      this.hitstun = p.hitstun;
      this.bFaf = 0;
      this.tumbling = false;
      this.go('hitstun');
      return;
    }
    let ang = p.ang;
    let speedK = p.speedMult ?? 1;
    const sx = this.input.x;
    const sy = this.input.y;
    const mag = Math.hypot(sx, sy);
    const vertical = (a: number): boolean => {
      const n = ((a % 360) + 360) % 360;
      return (n >= 65 && n <= 115) || (n >= 245 && n <= 295);
    };
    if (p.tumble && mag > 0.3) {
      // DI: the stick bends the launch up to ~9.7 degrees, by how sideways it points.
      const sAng = Math.atan2(sy, sx) / DEG;
      const diff = angleDiff(ang, sAng);
      ang += DI_MAX_DEG * Math.sin(diff * DEG) * Math.min(1, mag);
      // LSI: holding up or down changes launch speed a little on non-vertical launches.
      if (!vertical(ang) && Math.abs(sy) > 0.2) speedK *= sy > 0 ? 1 + (LSI_UP - 1) * Math.min(1, sy) : 1 - (1 - LSI_DOWN) * Math.min(1, -sy);
    }
    const speed = p.kb * LAUNCH_SPEED_MULT * speedK;
    const kx = Math.cos(ang * DEG) * speed;
    let ky = Math.sin(ang * DEG) * speed;
    // Tumble launches get a boost from the fighter's own gravity (fast fallers fly a bit higher).
    if (p.tumble && !vertical(ang)) ky += 5 * (this.attrs.gravity - 0.075);
    if (this.grounded) {
      if (ky < 0) ky = p.tumble ? -ky * 0.8 : 0;
      if (ky > 0.3 || p.tumble) {
        this.grounded = false;
        this.y += 0.1;
      } else ky = 0;
    }
    this.kbx = kx;
    this.kby = ky;
    this.vx = 0;
    this.vy = 0;
    this.fastFalling = false;
    this.hitstun = p.hitstun;
    // Balloon timeline only for real launches.
    this.bFaf = p.tumble ? p.hitstun + 1 : 0;
    this.bLeft = this.bFaf;
    this.tumbling = p.tumble;
    this.go('hitstun');
  }

  /** Called by combat when this fighter takes a launching hit. */
  takeLaunch(launch: PendingLaunch, hitlag: number): void {
    if (this.state === 'buried') this.y = this.floorY + 0.1;
    if (this.ledge) this.releaseLedge();
    if (this.grabbing) {
      const v = this.grabbing;
      this.grabbing = null;
      v.grabbedBy = null;
      v.go(v.grounded ? 'idle' : 'air');
    }
    if (this.grabbedBy) {
      this.grabbedBy.grabbing = null;
      this.grabbedBy = null;
    }
    this.move = null;
    this.charging = false;
    this.hitlag = hitlag;
    this.pending = launch;
    this.state = 'hitstun';
    this.sf = 0;
    this.hitstun = launch.hitstun;
    this.tumbling = launch.tumble;
    this.fastFalling = false;
    this.ledgeEligible = true;
    this.airDodged = false;
    // Being hit gives the specials that work once per airtime back.
    this.usedOnce.clear();
    this.shortHop = false;
    this.queuedAerial = false;
    this.queuedDir = null;
    this.clearBuffer();
    if (hitlag === 0) this.applyLaunch();
  }

  // ------------------------------------------------------------ animation

  private compiled(def: AnimDef): CompiledAnim {
    let map = compiledCache.get(this.char);
    if (!map) {
      map = new Map();
      compiledCache.set(this.char, map);
    }
    let c = map.get(def);
    if (!c) {
      c = compileAnim(this.char.rig, def, basePose(this.char.rig));
      map.set(def, c);
    }
    return c;
  }

  private anim(id: AnimId): AnimDef {
    return this.char.anims[id] ?? defaultAnims(this.char)[id];
  }

  private animSelect(): { key: string; def: AnimDef; frame: number; blend: number } {
    const s = this.state;
    switch (s) {
      case 'attack':
        if (this.move) return { key: 'm:' + this.moveId, def: this.move.anim, frame: this.mf, blend: 2 };
        return { key: 'idle', def: this.anim('idle'), frame: this.idleT, blend: 4 };
      case 'entrance': {
        const p = this.entering && this.act ? this.act.way.parts[this.act.i] : null;
        if (p && p.a !== 'idle') return { key: `in${this.act?.i}`, def: typeof p.a === 'string' ? this.anim(p.a) : p.a, frame: (p.from ?? 0) + (this.act?.at ?? 0) * (p.rate ?? 1), blend: p.blend ?? 3 };
        return { key: 'idle', def: this.anim('idle'), frame: this.idleT, blend: p?.blend ?? 5 };
      }
      case 'idle':
        return { key: 'idle', def: this.anim('idle'), frame: this.idleT, blend: 5 };
      case 'walk':
        return { key: 'walk', def: this.anim('walk'), frame: this.animT, blend: 5 };
      case 'run':
        return { key: 'run', def: this.anim('run'), frame: this.animT, blend: 4 };
      case 'dash':
        return { key: 'dash' + this.facing, def: this.anim('dash'), frame: this.sf, blend: 3 };
      case 'runBrake':
        if (this.lightStop && this.input.digital) return { key: 'idle', def: this.anim('idle'), frame: this.idleT, blend: 6 };
        return { key: 'runBrake', def: this.anim('runBrake'), frame: this.sf, blend: 3 };
      case 'runTurn':
        return { key: 'runTurn', def: this.anim('runTurn'), frame: this.input.digital ? (this.sf * 7) / KEY_STEP.turn(this.attrs.weight) : this.sf, blend: 2 };
      case 'crouch':
        return { key: 'crouch', def: this.anim('crouch'), frame: this.sf, blend: 3 };
      case 'jumpSquat':
        return { key: 'jumpSquat', def: this.anim('jumpSquat'), frame: this.sf, blend: 2 };
      case 'air':
      case 'tumble':
        if (s === 'tumble') return { key: 'tumble', def: this.anim('tumble'), frame: this.spinT, blend: 3 };
        if (this.djFrame < 24) return { key: 'dj', def: this.anim('doubleJump'), frame: this.djFrame, blend: 2 };
        if (this.vy + this.kby > 0.25) return { key: 'jump', def: this.anim('jump'), frame: this.jumpFrame, blend: 5 };
        return { key: 'fall', def: this.anim('fall'), frame: this.idleT, blend: 8 };
      case 'land':
      case 'landLag':
        return { key: 'land', def: this.anim('land'), frame: this.sf * (8 / Math.max(4, this.landLen)), blend: 4 };
      case 'shield':
      case 'shieldStun':
      case 'shieldDrop':
        return { key: 'shield', def: this.anim('shield'), frame: s === 'shieldDrop' ? 30 + this.sf : this.sf, blend: 2 };
      case 'spotDodge':
        return { key: 'spotDodge', def: this.anim('spotDodge'), frame: this.sf * (26 / Math.max(1, this.dodgeLen)), blend: 3 };
      case 'roll':
      case 'techRoll':
      case 'getupRoll':
        if (this.rollDir !== this.facing) return { key: 'rollBack', def: this.anim('rollBack'), frame: this.sf * (31 / (s === 'roll' ? this.dodgeLen : s === 'techRoll' ? TECH_ROLL.len : GETUP_ROLL.len)), blend: 3 };
        return { key: 'roll', def: this.anim('roll'), frame: this.sf * (31 / (s === 'roll' ? this.dodgeLen : s === 'techRoll' ? TECH_ROLL.len : GETUP_ROLL.len)), blend: 3 };
      case 'airDodge':
        return { key: 'airDodge', def: this.anim('airDodge'), frame: this.sf * (49 / (this.adDir ? AIR_DODGE_DIR.len : AIR_DODGE_NEUTRAL.len)), blend: 3 };
      case 'hitstun':
        if (this.tumbling && !this.pending) return { key: 'tumble', def: this.anim('tumble'), frame: this.spinT, blend: 3 };
        return { key: this.grounded ? 'hurt' : 'hurtAir', def: this.anim(this.grounded ? 'hurt' : 'hurtAir'), frame: this.sf, blend: 2 };
      case 'knockdown':
        return { key: 'knockdown', def: this.anim('knockdown'), frame: this.sf, blend: 6 };
      case 'downWait':
        return { key: 'downWait', def: this.anim('downWait'), frame: this.sf, blend: 3 };
      case 'getup':
        return { key: 'getup', def: this.anim('getup'), frame: this.sf, blend: 2 };
      case 'tech':
        return { key: 'tech', def: this.anim('tech'), frame: this.sf, blend: 3 };
      case 'ledgeHang':
        return { key: 'ledgeHang', def: this.anim('ledgeHang'), frame: this.sf, blend: 4 };
      case 'ledgeClimb':
        return { key: 'ledgeClimb', def: this.anim('ledgeClimb'), frame: this.sf * (33 / this.climbLen), blend: 3 };
      case 'ledgeRoll':
        return { key: 'ledgeRoll', def: this.anim('ledgeRoll'), frame: this.sf * (47 / this.climbLen), blend: 3 };
      case 'grabHold':
        return { key: 'grabHold', def: this.anim('grabHold'), frame: this.sf, blend: 3 };
      case 'grabbed':
        return { key: 'grabbed', def: this.anim('grabbed'), frame: this.sf, blend: 2 };
      case 'buried':
        return { key: 'buried', def: this.anim('dizzy'), frame: this.sf * 1.6, blend: 3 };
      case 'grabRelease':
        return { key: 'hurt', def: this.anim('hurt'), frame: this.sf, blend: 2 };
      case 'helpless':
        return { key: 'helpless', def: this.anim('helpless'), frame: this.sf, blend: 4 };
      case 'shieldBreak':
        return { key: 'tumble', def: this.anim('tumble'), frame: this.spinT, blend: 3 };
      case 'dizzy':
        return { key: 'dizzy', def: this.anim('dizzy'), frame: this.sf, blend: 4 };
      case 'respawn':
        return { key: 'respawn', def: this.anim('respawn'), frame: this.idleT, blend: 1 };
      case 'taunt':
        return { key: 'taunt', def: this.anim('taunt'), frame: this.sf, blend: 3 };
      case 'victory':
        return { key: 'victory', def: this.anim('victory'), frame: this.sf, blend: 14 };
      case 'defeat':
        return { key: 'defeat', def: this.anim('defeat'), frame: this.sf, blend: 14 };
      default:
        return { key: 'idle', def: this.anim('idle'), frame: this.idleT, blend: 4 };
    }
  }

  updateAnim(): void {
    // One clock for the whole tumble, so the spin does not jump when the stun ends and the free fall begins.
    if (this.animKey !== 'tumble') this.spinT = 0;
    else if (this.steps !== this.spinAt) this.spinT++;
    this.spinAt = this.steps;
    const sel = this.animSelect();
    const pose = sampleAnim(this.compiled(sel.def), sel.frame);
    if (sel.key !== this.animKey) {
      this.blendFrom = this.display;
      this.blendT = 0;
      this.blendLen = sel.blend;
      this.animKey = sel.key;
    }
    this.pose = pose;
    if (this.blendFrom && this.blendT < this.blendLen) {
      this.blendT++;
      this.display = blendPose(this.blendFrom, pose, ease('out', this.blendT / this.blendLen), false);
    } else {
      this.display = pose;
      this.blendFrom = null;
    }
    computeJoints(this.char.rig, pose, this.joints);
  }

  /**
   * For drawing only: the pose to show while a move winds up, up to LEAD frames ahead, so that a key press shows
   * at once. The lead shrinks to nothing by the first hit or the charge, so hits still land where they are drawn.
   */
  ahead(): PoseN {
    const mv = this.move;
    if (this.state !== 'attack' || !mv || this.charging || this.hitlag > 0) return this.display;
    const end = Math.min(8, mv.charge?.f ?? 8, ...mv.hit.map((h) => h.f[0]));
    if (this.mf >= end) return this.display;
    const pose = sampleAnim(this.compiled(mv.anim), this.mf + LEAD * (1 - this.mf / end));
    return this.blendFrom && this.blendT < this.blendLen ? blendPose(this.blendFrom, pose, ease('out', this.blendT / this.blendLen), false) : pose;
  }

  // ------------------------------------------------------------ hitboxes and hurtboxes

  /** World position of a body-frame point. */
  world(px: number, py: number): { x: number; y: number } {
    return { x: this.x + px * this.facing, y: this.y + py };
  }

  hitboxPos(h: HitboxDef): { x: number; y: number } {
    let bx = 0;
    let by = 0;
    if (h.bone) {
      if (h.bone === 'wpn') {
        const j = this.joints;
        const len = this.char.rig.weapon || 1;
        const t = (h.along ?? len) / len;
        bx = j.wpn.x + (j.wpnTip.x - j.wpn.x) * t;
        by = j.wpn.y + (j.wpnTip.y - j.wpn.y) * t;
      } else {
        const p = this.joints[h.bone];
        bx = p.x;
        by = p.y;
      }
    }
    bx += h.x ?? 0;
    by += h.y ?? 0;
    return this.world(bx, by);
  }

  computeHitboxes(): void {
    this.active.length = 0;
    const mv = this.move;
    if (this.state !== 'attack' || !mv || this.charging) {
      this.prevHb.clear();
      if (this.trail.length) this.trail.shift();
      return;
    }
    for (let i = 0; i < mv.hit.length; i++) {
      const h = mv.hit[i];
      if (this.mf < h.f[0] || this.mf > h.f[1]) {
        this.prevHb.delete(i);
        continue;
      }
      const p = this.hitboxPos(h);
      const prev = this.prevHb.get(i);
      this.active.push({ def: h, idx: i, x: p.x, y: p.y, px: prev ? prev.x : p.x, py: prev ? prev.y : p.y });
      this.prevHb.set(i, p);
    }
    // Motion trail for the renderer.
    const tr = mv.trail;
    if (tr && this.mf >= tr.f[0] && this.mf <= tr.f[1]) {
      const p = tr.bone === 'wpn' ? this.world(this.joints.wpnTip.x, this.joints.wpnTip.y) : this.world(this.joints[tr.bone].x, this.joints[tr.bone].y);
      this.trail.push(p);
      if (this.trail.length > 8) this.trail.shift();
    } else if (this.trail.length) this.trail.shift();
  }

  hurtboxes(): Capsule[] {
    const j = this.joints;
    const L = this.char.look;
    const w = (p: { x: number; y: number }) => this.world(p.x, p.y);
    const cap = (a: { x: number; y: number }, b: { x: number; y: number }, r: number): Capsule => {
      const A = w(a);
      const B = w(b);
      return { ax: A.x, ay: A.y, bx: B.x, by: B.y, r };
    };
    return [
      cap(j.hip, j.neck, L.chest * 0.95),
      cap(j.head, j.head, this.char.rig.headR * 1.05),
      cap(j.shoulderN, j.elbowN, L.limb * 0.7),
      cap(j.elbowN, j.handN, L.limb * 0.6),
      cap(j.shoulderF, j.elbowF, L.limb * 0.7),
      cap(j.elbowF, j.handF, L.limb * 0.6),
      cap(j.hipN, j.kneeN, L.limb * 0.85),
      cap(j.kneeN, j.footN, L.limb * 0.7),
      cap(j.hipF, j.kneeF, L.limb * 0.85),
      cap(j.kneeF, j.footF, L.limb * 0.7),
    ];
  }

  /** Reset for a fresh stock: put the fighter on the respawn platform. */
  respawnAt(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.vx = this.vy = this.kbx = this.kby = 0;
    this.percent = 0;
    this.grounded = false;
    this.facing = (x <= 0 ? 1 : -1) as Facing;
    this.jumpsLeft = this.attrs.jumps;
    this.airDodged = false;
    this.usedOnce.clear();
    this.tumbling = false;
    this.hitstun = 0;
    this.hitlag = 0;
    this.pending = null;
    this.shield = SHIELD_MAX;
    this.stale.length = 0;
    this.ledge = null;
    this.ledgeEligible = true;
    this.grabbing = null;
    this.grabbedBy = null;
    this.invincible = 0;
    this.comboCount = 0;
    this.fastFalling = false;
    this.shortHop = false;
    this.burst = 0;
    this.afterBurst = false;
    this.ledgeGrabs = 0;
    this.sinkFrom = RESPAWN_DROP;
    this.y = y + RESPAWN_DROP;
    this.go('respawn');
  }

  /** Place for the start of a match. */
  spawn(x: number, y: number, facing: Facing): void {
    this.x = x;
    this.y = y;
    this.facing = facing;
    this.grounded = true;
    this.groundId = 0;
    this.go('entrance');
    this.updateAnim();
  }
}
