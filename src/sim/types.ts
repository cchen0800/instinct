// Shared data types for the simulation. Units are Smash-style "units"; time is in frames at 60 fps.
import type { Entrance } from './entrances.ts';
import type { EaseName } from './math.ts';
import type { Fighter } from './fighter.ts';
import type { Match, Projectile } from './match.ts';

export type Facing = 1 | -1;

// ---------------------------------------------------------------- input

/** One frame of controller state, already mapped from keyboard or gamepad. */
export interface InputFrame {
  /** Main stick, -1..1, y is up. */
  x: number;
  y: number;
  /** Second stick (right stick / smash key): smash attacks on the ground, aerials in the air. */
  cx: number;
  cy: number;
  attack: boolean;
  special: boolean;
  jump: boolean;
  shield: boolean;
  grab: boolean;
  taunt: boolean;
  /** Keyboard smash key: smash attack (or aerial) toward the held direction, forward if none. */
  smash: boolean;
  /** True for keyboard. Digital sticks cannot flick, so attack + direction gives tilts. */
  digital: boolean;
  /** Stick up makes you jump. */
  tapJump: boolean;
  /**
   * Keyboard layout "arrows aim": the side the attack or smash press points to (-1 left, 1 right).
   * The fighter turns to that side first. 0 or missing means the stick aims, as usual.
   */
  aim?: number;
  /** Keyboard layout "arrows hit": the up or down arrow was pressed (1 up, -1 down). */
  aimY?: number;
  /**
   * Keyboard layout "arrows hit": the arrow alone picks the attack (`aim` and `aimY`), and the
   * stick only moves the fighter. A new arrow while another is held counts as a new press.
   */
  direct?: boolean;
  /**
   * Keyboard layout "WASD aims": W, A, S and D are the stick and aim every attack. `aim` is the side a
   * tilt arrow points to, and it is missing when both side arrows are down (a jab).
   */
  stick?: boolean;
  /** How many attack arrows are down, so that letting one go never counts as pressing the other. */
  arrows?: number;
}

export const NEUTRAL_INPUT: InputFrame = Object.freeze({
  x: 0, y: 0, cx: 0, cy: 0,
  attack: false, special: false, jump: false, shield: false, grab: false, taunt: false, smash: false,
  digital: false, tapJump: true,
});

// ---------------------------------------------------------------- rig and animation

/** Bone lengths of a character. All characters share one skeleton layout. */
export interface RigDef {
  thigh: number;
  shin: number;
  upperArm: number;
  forearm: number;
  /** Hip to base of neck. */
  torso: number;
  /** Base of neck to head center, minus the head radius. */
  neck: number;
  headR: number;
  /** Sword or other held weapon length (0 = none). */
  weapon: number;
}

/** A limb either aims its hand/foot at a point [x, y] (body frame, from the feet), or sets joint angles. */
export type LimbSpec = readonly [number, number] | { readonly a: readonly [number, number] };

/** A keyframe pose. Every field is optional: missing fields carry over from the previous key. */
export interface Pose {
  /** Hip position, measured from the feet origin. */
  hip?: readonly [number, number];
  /** Torso lean in degrees, positive leans forward. */
  torso?: number;
  /** Head tilt relative to the torso, positive nods forward. */
  head?: number;
  armN?: LimbSpec;
  armF?: LimbSpec;
  legN?: LimbSpec;
  legF?: LimbSpec;
  /** Whole-body rotation in degrees, positive is a forward flip. */
  rot?: number;
  sx?: number;
  sy?: number;
  /** Weapon angle relative to the near forearm. */
  wpn?: number;
  /** Elbow bend direction override (+1 elbow forward/up, -1 elbow back/down). */
  bendN?: number;
  bendF?: number;
  /** Facial expression. */
  face?: Expression;
}

export type Expression = 'normal' | 'focus' | 'hurt' | 'shout' | 'closed' | 'dizzy';

export interface AnimKey {
  /** Frame number. Moves count from 1. Key 0 is the pose just before the move starts. */
  f: number;
  p: Pose;
  /** Easing used to arrive at this key. */
  e?: EaseName;
}

export interface AnimDef {
  keys: AnimKey[];
  /** If set, the animation loops with this length in frames. */
  loop?: number;
}

// ---------------------------------------------------------------- attacks

export type BoneRef =
  | 'handN' | 'handF' | 'footN' | 'footF' | 'elbowN' | 'elbowF' | 'kneeN' | 'kneeF'
  | 'head' | 'hip' | 'chest' | 'neck' | 'wpn';

export type HitEffect = 'normal' | 'fire' | 'elec' | 'slash' | 'dark' | 'ice' | 'rock' | 'wind';

/** Which way the target flies: attacker's facing, behind the attacker, or away from the attacker's center. */
export type KbDir = 'fwd' | 'back' | 'rel';

export interface HitboxDef {
  /** Active frames, inclusive, counted from 1. */
  f: readonly [number, number];
  /** Attach to a joint. Without a bone the box sits at (x, y) from the feet. */
  bone?: BoneRef;
  /** For 'wpn': distance along the blade from the hand. */
  along?: number;
  x?: number;
  y?: number;
  r: number;
  dmg: number;
  /** Launch angle in degrees, 0 = forward, 90 = up. 361 = Sakurai angle. */
  ang: number;
  bkb: number;
  kbg: number;
  /** Set knockback (ignores damage percent). */
  fkb?: number;
  /** Weight-independent: knockback ignores the target's weight. */
  wi?: boolean;
  dir?: KbDir;
  /** Hit-once group. A target can be hit once per group per move (multi-hits use several groups). */
  group?: number;
  hitlag?: number;
  shieldDmg?: number;
  fx?: HitEffect;
  /** Sound weight: 0 light, 1 medium, 2 heavy. Derived from damage when missing. */
  sound?: 0 | 1 | 2;
  grab?: boolean;
  onlyGround?: boolean;
  onlyAir?: boolean;
  /** Freeze the target in place instead of launching (multi-hit links). */
  link?: boolean;
  /** Blocks and reflects projectiles. A number is how much stronger they come back (1.4 if not given). */
  reflect?: boolean | number;
  /** A sweet spot: shows a bigger hit spark. */
  sweet?: boolean;
}

export interface VelKey {
  f: number;
  vx?: number;
  vy?: number;
  /** add (default) or set */
  set?: boolean;
  /** Apply every frame in [f, until]. */
  until?: number;
}

export interface ThrowDef {
  /** Frame the victim is launched. */
  f: number;
  dmg: number;
  ang: number;
  bkb: number;
  kbg: number;
  wi?: boolean;
  dir: 'fwd' | 'back';
  /** Leaves the victim stuck in the floor instead of launching. */
  bury?: boolean;
  /** Joint the victim is held at during the throw. */
  hold?: BoneRef;
}

export interface ProjectileDef {
  id: string;
  r: number;
  life: number;
  speed: number;
  /** Launch angle in degrees (0 = forward). */
  ang?: number;
  gravity?: number;
  maxFall?: number;
  /** Bounce off the floor with this vertical speed. */
  bounce?: number;
  hit: Omit<HitboxDef, 'f' | 'bone' | 'along' | 'x' | 'y' | 'r'>;
  /** Hits before vanishing (default 1). */
  pierce?: number;
  look: 'fireball' | 'laser' | 'rock' | 'wave' | 'spark' | 'blade' | 'bomb' | 'shell' | 'hoop' | 'gyro' | 'bullet' | 'letter' | 'radio' | 'breath';
  color: string;
  /** Leaves the end of the held weapon, not the hand. */
  from?: 'muzzle';
  /** Touching a fighter does nothing (bombs that only hurt when they explode). */
  noHit?: boolean;
  /** Runs every frame after the projectile moves, also on the frame it dies (fuses, steering, explosions). */
  tick?: (p: Projectile, m: Match) => void;
}

/** An explosion: it hits every fighter inside the circle, once, for a few frames. */
export interface BlastDef {
  id: string;
  r: number;
  /** Radius after the first frame, if it grows. */
  r2?: number;
  frames: number;
  /** The explosion also hits the fighter who set it off. */
  self?: boolean;
  hit: Omit<HitboxDef, 'f' | 'bone' | 'along' | 'x' | 'y' | 'r'>;
}

export type MoveScript = (f: Fighter, frame: number, m: Match) => void;

export interface MoveDef {
  name: string;
  /** Total length in frames. */
  len: number;
  /** First actionable frame. Defaults to len + 1. */
  faf?: number;
  /** An aerial: drifts in the air and has landing lag. */
  air?: boolean;
  landLag?: number;
  /** Landing before frame a or after frame b has no extra lag. */
  autoCancel?: readonly [number, number];
  hit: HitboxDef[];
  anim: AnimDef;
  /** Hold the attack button to charge at this frame (smash attacks). */
  charge?: { f: number; max?: number };
  /** Air drift multiplier (default 1 for aerials, 0 otherwise). */
  drift?: number;
  gravity?: number;
  /** Ground friction multiplier. */
  traction?: number;
  vel?: VelKey[];
  /** Grounded moves stop at the ledge unless this is false. */
  edgeStop?: boolean;
  /** Intangible frame windows. */
  intan?: readonly (readonly [number, number])[];
  /** Steps during which the body has come apart and cannot be seen. For drawing only. */
  gone?: readonly [number, number];
  /** Super armor: no flinch from hits up to this much damage. */
  armor?: { f: readonly [number, number]; max: number };
  /** Ends in helpless fall (up special). */
  helpless?: boolean;
  helplessLand?: number;
  /** Can grab the ledge from this frame. */
  ledgeFrom?: number;
  fastFall?: boolean;
  script?: MoveScript;
  /** Called when one of this move's hitboxes connects. */
  onHit?: (f: Fighter, target: Fighter, m: Match) => void;
  /** Clear the hit list every N frames, so the move can hit again (multi-hit). */
  rehit?: number;
  /** Sound cues: [frame, sound]. */
  sfx?: readonly (readonly [number, string])[];
  /** Motion trail drawn behind a joint while active. */
  trail?: { bone: BoneRef; f: readonly [number, number]; color?: string; width?: number };
  throw?: ThrowDef;
  /** Spawn projectiles: [frame, def]. */
  shoot?: readonly (readonly [number, ProjectileDef])[];
  /** Multiplies damage when charged (default 1.4 at full charge). */
  chargeMult?: number;
  /** Counts as a special move (for B-reversal and limits). */
  special?: boolean;
  /** A shield during the charge ends the move and keeps the charge (0 to 1). */
  keepCharge?: (f: Fighter, charge: number) => void;
  /** Damage dealt to shields multiplier. */
  shieldMult?: number;
  /** Press a button inside a frame window to cancel into another move (jab combos, multi-part specials). */
  chain?: readonly ChainDef[];
  /** Grounded version continues if the move lands (default: landing ends an aerial with landing lag). */
  landInto?: string;
  /** Damage the held opponent takes on this frame (pummels). */
  pummel?: { f: number; dmg: number };
  /** Counter stance: if hit during these frames, play this move instead and skip the hit. */
  counter?: { f: readonly [number, number]; into: string; mult: number };
  /** Command grab: a grab box that also works in the air and sends the victim into this throw. */
  commandGrab?: string;
  /** Only once per airtime (side specials that boost recovery). */
  oncePerAir?: boolean;
  /** Does something on its very first step (a grenade in the hand), so it cannot turn into another move. */
  instant?: boolean;
  /** A flight that keeps going while special is held (fuel flights). The CPU holds the button and steers. */
  heldFlight?: boolean;
  /** The CPU only fires this projectile when this returns true (moves that must recharge). */
  ready?: (f: Fighter, m: Match) => boolean;
  /** How the CPU drives this move while it runs (steering a missile, letting go of a held grenade). */
  cpuSteer?: (f: Fighter, m: Match, foe: Fighter | null) => Partial<InputFrame> | null;
}

export interface ChainDef {
  into: string;
  from: number;
  to: number;
  on: 'attack' | 'special';
  /** Required stick direction, if any. */
  dir?: 'up' | 'down' | 'fwd' | 'back' | 'neutral';
}

// ---------------------------------------------------------------- characters

export interface Attributes {
  weight: number;
  walk: number;
  walkAccel: number;
  dashInit: number;
  dashFrames: number;
  run: number;
  runAccel: number;
  traction: number;
  airSpeed: number;
  airAccel: number;
  airFriction: number;
  gravity: number;
  fall: number;
  fastFall: number;
  fullHop: number;
  shortHop: number;
  dJump: number;
  /** Number of midair jumps. */
  jumps: number;
  /** Body height for collision and the camera. */
  height: number;
  /** Half width for wall collision. */
  width: number;
  landLag: number;
  shieldR: number;
  rollDist: number;
}

export interface Palette {
  name: string;
  main: string;
  accent: string;
  skin: string;
  dark: string;
  light: string;
  eye: string;
  glow: string;
}

/** Visual style. The renderer turns this into shapes. */
export interface LookDef {
  head: 'round' | 'tall' | 'wide' | 'block';
  /** Chest and waist half-widths, limb thickness, hand and foot size. */
  chest: number;
  waist: number;
  limb: number;
  hand: number;
  foot: number;
  parts: LookPart[];
  eyes: 'normal' | 'visor' | 'glow' | 'fierce';
}

export type LookPart =
  | { kind: 'spikes'; n: number; len: number; color: 'main' | 'accent' | 'dark' | 'light' }
  | { kind: 'ears'; len: number }
  | { kind: 'tail'; len: number }
  | { kind: 'scarf'; len: number }
  | { kind: 'ponytail'; len: number }
  | { kind: 'shoulders'; size: number }
  | { kind: 'cracks' }
  | { kind: 'sword' }
  | { kind: 'band' }
  | { kind: 'boots' }
  | { kind: 'gloves' }
  | { kind: 'belt' }
  | { kind: 'visor' };

export interface AiProfile {
  /** 0 = patient, 1 = relentless. */
  aggression: number;
  /** Distance the CPU likes to fight at. */
  range: number;
  /** Has a projectile worth spamming at range. */
  zoner: boolean;
  /** How much horizontal ground the up special covers, and how high. */
  upBx: number;
  upBy: number;
  /** Side special helps recovery. */
  sideBRecovery: boolean;
  /**
   * Fighter-specific plays the CPU checks before its normal choice while it can act on the stage
   * (placing and setting off bombs). `roll` gives numbers from 0 to 1 from the CPU's own seeded Rng.
   */
  tactic?: (f: Fighter, m: Match, foe: Fighter, roll: () => number) => Partial<InputFrame> | null;
}

export interface CharacterDef {
  id: string;
  name: string;
  tagline: string;
  attrs: Attributes;
  rig: RigDef;
  look: LookDef;
  palettes: Palette[];
  anims: Partial<Record<AnimId, AnimDef>>;
  moves: Record<string, MoveDef>;
  ai: AiProfile;
  /** How this fighter comes in before the bell. The older fighters' entrances are in entrances.ts. */
  enter?: (c: CharacterDef) => Entrance;
}

export type AnimId =
  | 'idle' | 'walk' | 'dash' | 'run' | 'runBrake' | 'runTurn' | 'turn' | 'crouch'
  | 'jumpSquat' | 'jump' | 'doubleJump' | 'fall' | 'land' | 'shield' | 'spotDodge' | 'roll' | 'rollBack' | 'airDodge'
  | 'hurt' | 'hurtAir' | 'tumble' | 'knockdown' | 'downWait' | 'getup' | 'tech' | 'techRoll'
  | 'ledgeHang' | 'ledgeClimb' | 'ledgeRoll' | 'ledgeJump' | 'grabHold' | 'grabbed'
  | 'helpless' | 'dizzy' | 'respawn' | 'victory' | 'defeat' | 'taunt' | 'teeter' | 'entrance';

/** What lights up or flies about while a fighter comes in. */
export type EnterFx = 'slam' | 'step' | 'fire' | 'hands' | 'blue' | 'pool' | 'dark' | 'glint' | 'lamp' | 'jet' | 'smoke' | 'letters' | 'mist';

// ---------------------------------------------------------------- events from the sim to sound and effects

export type SimEvent =
  | { t: 'hit'; a: number; v: number; x: number; y: number; dmg: number; kb: number; fx: HitEffect; ang: number; sound: 0 | 1 | 2; sweet: boolean; ko: boolean }
  | { t: 'shieldHit'; a: number; v: number; x: number; y: number; dmg: number }
  | { t: 'parry'; v: number; x: number; y: number }
  | { t: 'shieldBreak'; v: number; x: number; y: number }
  | { t: 'clank'; x: number; y: number }
  | { t: 'ko'; v: number; x: number; y: number; side: 'left' | 'right' | 'top' | 'bottom'; by: number }
  | { t: 'jump'; v: number; x: number; y: number; air: boolean }
  | { t: 'land'; v: number; x: number; y: number; hard: boolean }
  | { t: 'dash'; v: number; x: number; y: number; dir: number }
  | { t: 'ledge'; v: number; x: number; y: number }
  | { t: 'tech'; v: number; x: number; y: number }
  | { t: 'grab'; a: number; v: number; x: number; y: number }
  | { t: 'throw'; a: number; v: number; x: number; y: number }
  | { t: 'swing'; v: number; x: number; y: number; weight: number; fx: HitEffect }
  | { t: 'shoot'; v: number; x: number; y: number; kind: string }
  | { t: 'reflect'; v: number; x: number; y: number }
  | { t: 'enter'; v: number; x: number; y: number; fx: EnterFx }
  | { t: 'respawn'; v: number; x: number; y: number }
  | { t: 'charge'; v: number; x: number; y: number }
  | { t: 'airdodge'; v: number; x: number; y: number }
  | { t: 'sfx'; v: number; x: number; y: number; name: string }
  | { t: 'blast'; v: number; x: number; y: number; r: number }
  | { t: 'gameEnd'; winner: number };
