// Global rules, matched to Smash Ultimate. Frames are 1/60 s. Distances are Smash units.
// Source for every number: docs/smash-reference.md.

export const FPS = 60;

// ---------------------------------------------------------------- knockback and hitstun
export const HITSTUN_MULT = 0.4;
export const LAUNCH_SPEED_MULT = 0.03;
export const LAUNCH_DECAY = 0.051;
/** Knockback above this sends you tumbling (you can tech, DI applies). */
export const TUMBLE_KB = 80;
/** Directional influence: the most a held stick can bend a tumble launch (0.17 rad). */
export const DI_MAX_DEG = 9.74;
/** Launch speed influence: holding up or down while launched. */
export const LSI_UP = 1.095;
export const LSI_DOWN = 0.92;
/** Smash DI: nudge per stick flick during hitlag. */
export const SDI_DIST = 2;
export const SDI_GAP = 4;
/** Ultimate deals 1.2x damage when exactly two fighters are in the match (percent only, not knockback). */
export const ONE_ON_ONE_DAMAGE = 1.2;
/** Short-hop aerials deal 85% damage in Ultimate. */
export const SHORT_HOP_DAMAGE = 0.85;
export const RAGE_MAX = 1.1;
export const HITLAG_MAX = 30;

/** Hitlag: floor((d * 0.65 + 6) * multipliers), capped at 30. */
export function hitlagFrames(dmg: number, mult = 1): number {
  if (dmg <= 0) return 0;
  return Math.min(HITLAG_MAX, Math.floor((dmg * 0.65 + 6) * mult));
}

/**
 * Ultimate's "balloon" knockback: big hits play out faster. Returns how many old-timeline
 * frames to advance this frame, given the hitstun FAF and how many old frames remain.
 */
export function balloonTicks(faf: number, left: number): number {
  const m0 = 1 + 5 * Math.min(1, Math.max(0, (faf - 30) / 50));
  const m = m0 * Math.max((left - 0.3 * faf) / (0.7 * faf), 0);
  return Math.max(m, 1);
}

/** Stale-move weights for the last 9 moves that connected (newest first). */
export const STALE_WEIGHTS = [0.09, 0.08545, 0.07635, 0.0679, 0.05945, 0.05035, 0.04255, 0.03345, 0.025];
export const FRESH_BONUS = 1.05;
/** Ultimate: a move that hits a shield enters the stale queue with its slot weight x0.85. [SW Stale-move negation] */
export const SHIELD_STALE_WEIGHT = 0.85;

// ---------------------------------------------------------------- input
export const BUFFER_FRAMES = 9;
/** Stick must travel from center to the rim within this many frames to count as a flick. */
export const FLICK_FRAMES = 3;
export const STICK_DEAD = 0.25;
export const STICK_FLICK = 0.75;
export const JUMPSQUAT = 3;
/**
 * A dash the other way. The feet stay planted for 3 steps while the body turns (timed in tournament footage,
 * docs/smash-motion.md), and the dash lasts 2 steps longer (SmashWiki: Mario 10 and 12). SLIDE is the share of
 * the old speed left after each planted step: a guess, as the footage only shows a short skid.
 */
export const PIVOT_PLANT = 3;
export const PIVOT_EXTRA = 2;
export const PIVOT_SLIDE = 0.3;
/** Extra frames after takeoff where letting go of jump still turns it into a short hop. */
export const SHORT_HOP_GRACE = 2;
/** The same for a keyboard key: 3 frames after takeoff, so a tap of up to 5 frames (83 ms) is a short hop. Later than that, the full hop is already above a short hop's top. */
export const SHORT_HOP_GRACE_KEYS = 3;
/** A full hop covers 55% of its height in its first 4 frames. */
export const FULL_HOP_BURST = { frames: 4, share: 0.55 };

// ---------------------------------------------------------------- landing
export const HARD_LAND_FALL_FRAMES = 4;
export const HARD_LAND_LAG = 4;

// ---------------------------------------------------------------- shield
export const SHIELD_MAX = 50;
export const SHIELD_DEPLETE = 0.15;
export const SHIELD_REGEN = 0.08;
export const SHIELD_DMG_MULT = 1.19;
export const SHIELD_DROP = 11;
export const SHIELD_MIN_HOLD = 3;
export const PARRY_WINDOW = 5;
export const PARRY_ATTACKER_LAG = 14;
export const PARRY_DEFENDER_LAG = 11;
export const SHIELD_BREAK_RESET = 37.5;
export const SHIELD_HITLAG_MULT = 0.67;

/** Shieldstun: floor(0.8 * d * t * p + 2), capped at 60. */
export function shieldstunFrames(dmg: number, kind: 'smash' | 'aerial' | 'projectile' | 'other'): number {
  const t = kind === 'smash' ? 0.725 : kind === 'aerial' ? 0.33 : 1;
  const p = kind === 'projectile' ? 0.29 : 1;
  return Math.min(60, Math.floor(0.8 * dmg * t * p + 2));
}

// ---------------------------------------------------------------- dodges (fresh values; staling adds lag)
export const SPOT_DODGE = { len: 25, intan: [3, 17] as const };
export const ROLL_FWD = { len: 29, intan: [4, 15] as const };
export const ROLL_BACK = { len: 34, intan: [5, 16] as const };
export const AIR_DODGE_NEUTRAL = { len: 51, intan: [3, 29] as const };
export const AIR_DODGE_DIR = { len: 58, intan: [3, 21] as const, speed: 3.9, decay: 0.82, glide: 16, ledgeFrom: 24 };
export const AIR_DODGE_LANDING = 10;
export const AIR_DODGE_DIR_LANDING = 14;
export const DODGE_STALE_STEP = 0.06;
export const DODGE_STALE_BACK = 0.1;
export const DODGE_STALE_MAX = 0.3;
export const DODGE_STALE_RESET = 60;

// ---------------------------------------------------------------- ledge
export const LEDGE_GRAB_X = 9;
/** Hanging animation: options open on frame 20. */
export const LEDGE_CATCH = 19;
export const LEDGE_HANG_MAX = 390;
export const LEDGE_MAX_GRABS = 6;
export const LEDGE_REGRAB_COOLDOWN = 30;
export const LEDGE_CLIMB = { len: 33, intan: [1, 31] as const };
export const LEDGE_ROLL = { len: 45, intan: [1, 33] as const };
export const LEDGE_JUMP_INTAN = 11;
export const LEDGE_ATTACK_INTAN = 26;

/** Intangibility on the first ledge grab: more airtime and less damage give more. */
export function ledgeIntangibility(airtime: number, percent: number): number {
  return Math.round((60 * Math.min(airtime, 300)) / 300 + (44 - (44 * Math.min(percent, 120)) / 120));
}

// ---------------------------------------------------------------- tech and knockdown
export const TECH_WINDOW = 11;
export const TECH_LOCKOUT = 40;
/** Too fast to tech off the floor. */
export const TECH_MAX_SPEED = 3;
export const TECH = { len: 26, intan: [1, 20] as const };
export const TECH_ROLL = { len: 40, intan: [1, 20] as const, dist: 24 };
export const KNOCKDOWN_BOUNCE = 26;
export const DOWN_WAIT_MAX = 70;
export const GETUP = { len: 30, intan: [1, 23] as const };
export const GETUP_ROLL = { len: 35, intan: [1, 22] as const, dist: 22 };

// ---------------------------------------------------------------- grabs
export function grabHoldFrames(percent: number): number {
  return Math.floor(90 + 1.7 * percent);
}
export const GRAB_MASH_STICK = 8;
export const GRAB_MASH_BUTTON = 14.4;
export const GRAB_MIN_HOLD = 19;
export const GRAB_RELEASE = 20;
export const GRAB_IMMUNITY = 60;

// ---------------------------------------------------------------- shield break
export function shieldBreakStun(percent: number): number {
  return Math.max(90, Math.floor(400 - percent));
}

// ---------------------------------------------------------------- respawn
export const RESPAWN_DELAY = 80;
export const RESPAWN_PLATFORM_MAX = 300;
export const RESPAWN_INVINCIBLE = 120;
export const RESPAWN_INVINCIBLE_MIN = 60;

// ---------------------------------------------------------------- blast zones
/** Top blast line kills only if moving up at least this fast. */
export const TOP_KO_SPEED = 2.4;
/** Fast downward motion KOs early: this far below the camera's bottom edge. */
export const METEOR_LINE_BELOW_CAM = 25;
export const METEOR_LINE_SPEED = 3;

export const MAX_PERCENT = 999;
