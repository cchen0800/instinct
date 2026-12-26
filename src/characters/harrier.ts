// HARRIER: a hound and a small bird that fight as one. (A harrier is both a hunting hound and a hawk.)
// The hound stands and fights on its hind legs. The bird rides on its head, flies out to peck in most
// moves, and carries the hound up to get back to the stage. An unseen marksman helps from off the
// screen: his shots are unseen hits that leave a pale flash. There is no gun anywhere.
// Their specials: a gourd the hound kicks and the shots knock along, a clay disc that the shots break
// apart, a long flight in the bird's claws, and a ghost archer who looses one arrow after a wait.
// Speeds, jumps and the timing, damage and launch of every move copy Duck Hunt in Ultimate
// (docs/smash-reference.md, sections 2 and 3.7).
//
// What this engine does differently from Ultimate (simplified on purpose):
// - The bird has no body of its own to hit. Hitboxes that Ultimate ties to the duck sit at fixed places.
// - Jab: hold attack after the second hit for the rapid pecks; press it again for the drop kick
//   (Ultimate counts presses and releases). The rapid pecks' extra hitstun and shield stun are left out.
// - Tilts and the forward smash cannot be angled. The smash shots do not move farther with charge and
//   do not shift up and down at random.
// - Gourd (Ultimate's can): the unseen marksman can shoot it only while the duo can act or is in the
//   up special (Ultimate: also while grabbing or grabbed). Attacks and projectiles do not knock it
//   around, and it does not grow on the eighth shot. Its speeds and an unshot gourd's lifetime are
//   guesses (the sources give none).
// - Clay disc: its speeds and lifetime are guesses. A shot breaks it when it flies slowly or on the third
//   shot; a fast disc lets shots pass by. Attacks do not slow or break it. The three shards of the last
//   burst are one round burst.
// - Updraft: the flight is a guess (the sources give none). An air dodge out of it does not leave the
//   duo helpless (an aerial out of it does). The flight can grab the ledge from frame 40 (Smash 4's frame).
// - Phantom archer (Ultimate's gunmen): attacks cannot knock it down, and its arrow's speed and range are
//   guesses. It stands 9 units ahead (a guess).
// - Up and down smash: the first two shots pull the foe toward the next shot by a set push (approx).
// - Up air's second hit (Ultimate angle 363) drags the foe along instead.
// - Trip getup attack and the dash grab's and pivot grab's air-only boxes are left out.
import type { Fighter } from '../sim/fighter.ts';
import type { Match, Projectile } from '../sim/match.ts';
import { approach, clamp, sign } from '../sim/math.ts';
import type { AnimDef, AnimKey, BlastDef, CharacterDef, HitboxDef, InputFrame, MoveDef, MoveScript, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { body, crouchPose, hb, kick, reach, stancePose, standardGetupAttack, standardGrabs, standardLedgeAttack, standardThrows } from './common.ts';

// A hound on its hind legs: short strong legs, a deep chest, a big head and long front legs.
const rig: RigDef = { thigh: 3.1, shin: 3.0, torso: 5.0, neck: 0.5, headR: 2.8, upperArm: 2.7, forearm: 2.6, weapon: 0 };
const { L, hs } = body(rig);
const cr = crouchPose(rig);

type P2 = readonly [number, number];
/** Front paw target at full reach from the shoulder (0 = forward, 90 = up, 180 = back, -90 = down). */
const R = (hip: P2, torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);
/** Hind paw target at full reach from the hip (0 = forward, -90 = down, 180 = back). */
const K = (hip: P2, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => kick(rig, hip, ang, ext, side);

/** A pose with both front legs aimed by angle and reach: [angle, reach] for the near and far leg. */
function P(hip: P2, torso: number, aN: readonly [number, number], aF: readonly [number, number], more: Pose = {}): Pose {
  return { hip, torso, armN: R(hip, torso, aN[0], aN[1]), armF: R(hip, torso, aF[0], aF[1], 'F'), ...more };
}

/** Hitboxes along a line from a to b (Ultimate's capsules), about every 3.5 units. */
function line(f: readonly [number, number], a: P2, b: P2, o: Omit<HitboxDef, 'f' | 'bone' | 'x' | 'y'>): HitboxDef[] {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3.5));
  const out: HitboxDef[] = [];
  for (let i = 0; i <= n; i++) out.push(hb(f, { x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n, ...o }));
  return out;
}

const FEET: Pose = { legN: [L * 0.4, 0], legF: [-L * 0.38, 0] };
const WIDE: Pose = { legN: [L * 0.55, 0], legF: [-L * 0.48, 0] };
const LUNGE: Pose = { legN: [L * 0.7, 0], legF: [-L * 0.45, 0] };

/** Stance: up on the hind legs, leaning in, both front paws up in front of the chest. */
const GH: P2 = [0, hs * 0.86];
const st: Pose = { ...P(GH, 16, [-28, 0.66], [-8, 0.6]), head: -14, ...FEET, rot: 0, sx: 1, sy: 1 };
const GH2: P2 = [0, hs * 0.84];

/** Air pose: hind legs tucked, front paws forward. */
const AIR_HIP: P2 = [0, hs];
const air: Pose = { ...P(AIR_HIP, 10, [-15, 0.72], [-40, 0.7]), head: -8, legN: [L * 0.32, L * 0.34], legF: [-L * 0.12, L * 0.2], rot: 0, sx: 1, sy: 1 };

/** The shared helpers in common.ts end their moves in the stock stance. Swap in this stance. */
const stockStance = JSON.stringify(stancePose(rig));
function restance(mv: MoveDef): MoveDef {
  return { ...mv, anim: { ...mv.anim, keys: mv.anim.keys.map((k) => (JSON.stringify(k.p) === stockStance ? { ...k, p: st } : k)) } };
}
function restanceAll<K2 extends string>(rec: Record<K2, MoveDef>): Record<K2, MoveDef> {
  const out = {} as Record<K2, MoveDef>;
  for (const k of Object.keys(rec) as K2[]) out[k] = restance(rec[k]);
  return out;
}

/** The projectile a move just spawned this frame, or null. */
function justShot(f: Fighter, m: Match, id: string): Projectile | null {
  const p = m.projectiles[m.projectiles.length - 1];
  return p && p.owner === f && p.age === 0 && p.def.id === id ? p : null;
}
function ownOf(f: Fighter, m: Match, id: string): Projectile[] {
  return m.projectiles.filter((p) => p.owner === f && p.def.id === id && !p.dead);
}
/** Inside the blast zones: explosions that leave the screen do not go off. */
function onScreen(p: Projectile, m: Match): boolean {
  const b = m.stage.def.blast;
  return p.x > b.left && p.x < b.right && p.y > b.bottom && p.y < b.top;
}

// ---------------------------------------------------------------- the unseen marksman's shots

const SHOT_COLOR = '#d8f4ff';
const NO_HIT = { dmg: 0, ang: 0, bkb: 0, kbg: 0 };
/** The pale flash where a shot lands. It hurts nobody. */
const flashDef: ProjectileDef = { id: 'flash', r: 2.2, life: 3, speed: 0, noHit: true, look: 'spark', color: SHOT_COLOR, hit: NO_HIT };

/** Put a projectile (a shot, a flash, a marker) at a world spot, standing still. */
function placeAt(f: Fighter, m: Match, def: ProjectileDef, x: number, y: number): Projectile {
  m.spawnProjectile(f, def);
  const p = m.projectiles[m.projectiles.length - 1];
  p.x = p.px = x;
  p.y = p.py = y;
  p.vx = p.vy = 0;
  return p;
}

/** A shot's hit around a spot: it hits on the frame after it is made, then it is gone. */
const shotDef = (id: string, r: number, hit: ProjectileDef['hit']): ProjectileDef => ({ id, r, life: 2, speed: 0, look: 'spark', color: SHOT_COLOR, hit });

/** The fighter's gourd and disc, if they are out. */
function own(f: Fighter, m: Match): { gourd?: Projectile; clay?: Projectile } {
  return { gourd: ownOf(f, m, 'gourd')[0], clay: ownOf(f, m, 'clay')[0] };
}

/**
 * A special press while a disc or gourd is out is a shot, and the duo goes on at once. The disc gets
 * the shot when both are out (SmashWiki). Returns true when the press was used for a shot.
 */
function pressShoots(f: Fighter, m: Match): boolean {
  const o = own(f, m);
  if (o.clay) {
    shootClay(m, o.clay);
    return true;
  }
  if (o.gourd) {
    shootGourd(f, m, o.gourd);
    return true;
  }
  return false;
}

/** During the duo's own specials, a fresh special press still shoots what is out (DD). */
function shotPress(f: Fighter, m: Match): void {
  if (f.pressed('special') && pressShoots(f, m)) f.consume('special');
}

// ---------------------------------------------------------------- neutral special: the hop gourd

/** The gourd is there from frame 1, by the hound's feet; the hound kicks it on frame 16 (UFD). */
const GOURD_KICK_AT = 16;
/** Eight shots per gourd, at most one per 12 frames (UFD, DD). */
const GOURD_SHOTS = 8;
const GOURD_GAP = 12;
/** After the eighth shot it smokes, flashes and goes off 76 frames later (UFD, SCR). */
const GOURD_FUSE = 76;
// The sources give no speeds, fall or unshot lifetime (approx). Each shot pops it up and a short way on
// in the kick's direction; each shot after the first makes it fall faster and lower (SmashWiki).
const GOURD_LIFE = 480;
const GOURD_KICK = { vx: 0.95, vy: 1.3 };
const GOURD_POP = { vx: 0.7, vy: 1.1 };
const GOURD_G = 0.045;
const GOURD_PIERCE = 99;

interface Gourd {
  kicked: boolean;
  shots: number;
  /** The way it flies: the kick's direction. */
  dir: 1 | -1;
  /** Frames left before the blast after the eighth shot, or 0. */
  fuse: number;
  lastShot: number;
  lastVy: number;
}
const gourds = new WeakMap<Projectile, Gourd>();

/** The blast: 10% every time (SCR), and it hurts the duo too. */
const gourdBlast: BlastDef = { id: 'gourd', r: 13, frames: 2, self: true, hit: { dmg: 10, ang: 60, bkb: 40, kbg: 100, fx: 'fire', shieldDmg: -5 } };
/** The shot at the gourd: it hurts foes near the gourd, never the duo. */
const gourdShot = shotDef('gourdShot', 6, { dmg: 1.8, ang: 60, bkb: 30, kbg: 100, shieldDmg: -0.9 });

function gourdBoom(p: Projectile, m: Match): void {
  if (onScreen(p, m)) m.explode(p.owner, p.x, p.y, gourdBlast);
  p.dead = true;
}

const gourdTick = (p: Projectile, m: Match): void => {
  const g = gourds.get(p);
  if (!g) return;
  if (p.dead) {
    // Its time ran out (it goes off), or it left the screen.
    if (p.life <= 0) gourdBoom(p, m);
    return;
  }
  // It touched a foe last frame: it goes off now (UFD).
  if (p.hitsLeft < GOURD_PIERCE) return gourdBoom(p, m);
  if (g.fuse > 0 && --g.fuse === 0) return gourdBoom(p, m);
  const landed = p.vy === p.def.bounce;
  if (!g.kicked) {
    // Waiting by the hound's feet for the kick.
    p.vx = 0;
    if (landed) p.vy = 0;
  } else if (landed) {
    // A small hop if it came down fast, then it rolls to a stop.
    p.vx *= 0.75;
    if (g.lastVy < -0.6) p.vy = -g.lastVy * 0.3;
  }
  // Each shot makes it fall faster (SmashWiki).
  p.vy -= GOURD_G * 0.25 * g.shots;
  // Lying still, it hurts nobody (Ultimate: a 0% hit with no flinch).
  const still = landed && Math.abs(p.vx) < 0.05 && p.vy <= 0.01;
  if (still || !g.kicked) for (const v of m.fighters) p.hitIds.add(v.id);
  g.lastVy = p.vy;
};

const gourd: ProjectileDef = {
  id: 'gourd',
  r: 2.8,
  life: GOURD_LIFE,
  speed: Math.hypot(GOURD_KICK.vx, GOURD_KICK.vy),
  ang: (Math.atan2(GOURD_KICK.vy, GOURD_KICK.vx) * 180) / Math.PI,
  gravity: GOURD_G,
  maxFall: 2.2,
  bounce: 0.01,
  pierce: GOURD_PIERCE,
  look: 'rock',
  color: '#c99a4a',
  // A flying gourd that touches a foe (SCR).
  hit: { dmg: 2, ang: 80, bkb: 50, kbg: 40, shieldDmg: -1 },
  tick: gourdTick,
};

function shootGourd(f: Fighter, m: Match, p: Projectile): void {
  const g = gourds.get(p);
  if (!g || g.shots >= GOURD_SHOTS || m.frame - g.lastShot < GOURD_GAP) return;
  g.shots++;
  g.lastShot = m.frame;
  g.kicked = true;
  placeAt(f, m, gourdShot, p.x, p.y);
  // Up and a short way on, each pop a little lower than the last.
  const k = 1 - (g.shots - 1) * 0.06;
  p.vx = g.dir * GOURD_POP.vx;
  p.vy = GOURD_POP.vy * k;
  p.hitIds.clear();
  if (g.shots >= GOURD_SHOTS) g.fuse = GOURD_FUSE;
}

const gourdScript: MoveScript = (f, frame, m) => {
  if (frame === 1) {
    const fresh = justShot(f, m, 'gourd');
    if (own(f, m).clay || ownOf(f, m, 'gourd').some((p) => p !== fresh)) {
      // One gourd at a time: this press is a shot instead, and the duo goes on at once.
      if (fresh) {
        fresh.dead = true;
        m.projectiles.pop();
      }
      pressShoots(f, m);
      f.endMove();
      return;
    }
    if (!fresh) return;
    fresh.x = fresh.px = f.x + f.facing * 3.5;
    fresh.y = fresh.py = f.y + gourd.r + 0.1;
    fresh.vx = fresh.vy = 0;
    gourds.set(fresh, { kicked: false, shots: 0, dir: f.facing, fuse: 0, lastShot: -99, lastVy: 0 });
    return;
  }
  if (frame > GOURD_KICK_AT) shotPress(f, m);
  if (frame !== GOURD_KICK_AT) return;
  for (const p of ownOf(f, m, 'gourd')) {
    const g = gourds.get(p);
    if (!g || g.kicked) continue;
    g.kicked = true;
    g.dir = f.facing;
    p.vx = f.facing * GOURD_KICK.vx;
    p.vy = GOURD_KICK.vy;
    p.hitIds.clear();
  }
};

// ---------------------------------------------------------------- side special: the clay disc

/** The hound throws the disc on frame 17 (UFD). Gravity starts 10 frames after the throw (SCR). */
const CLAY_AT = 17;
const CLAY_FALL_FROM = 10;
// The sources give no speeds or lifetime (approx). Standing still throws it fast and flat; moving
// throws it slow and high (SmashWiki).
const CLAY_FLAT = { vx: 1.9, vy: 0.45 };
const CLAY_HIGH = { vx: 1.15, vy: 1.35 };
const CLAY_G = 0.05;
const CLAY_LIFE = 300;
/** A shot lands 4 frames after the press (UFD). */
const CLAY_SHOT_DELAY = 4;
/** Shots pass a disc faster than this (approx); the third shot always breaks it (DD). */
const CLAY_SLOW = 1.3;
/** The burst's three waves, counted from the press of the shot that breaks it (UFD). */
const CLAY_WAVES = [5, 14, 23];
const CLAY_PIERCE = 99;

interface Clay {
  /** Match frames on which a shot lands. */
  due: number[];
  shots: number;
}
const clays = new WeakMap<Projectile, Clay>();

const clayShot = shotDef('clayShot', 4.3, { dmg: 1.8, ang: 60, bkb: 10, kbg: 10, hitlag: 2, shieldDmg: -0.9 });
const clayWaves: BlastDef[] = [
  { id: 'clayBurst', r: 6, frames: 1, hit: { dmg: 2.5, ang: 60, bkb: 0, fkb: 20, kbg: 100, hitlag: 0.5, shieldDmg: -1.3 } },
  { id: 'clayBurst', r: 10, frames: 1, hit: { dmg: 2.5, ang: 100, bkb: 0, fkb: 20, kbg: 100, hitlag: 0.5, shieldDmg: -1.3 } },
  // Ultimate: three shards about 11 units long around the disc. Here: one round burst (approx).
  { id: 'clayBurst', r: 9, frames: 1, hit: { dmg: 3, ang: 60, bkb: 30, kbg: 100, hitlag: 0.2, shieldDmg: -1.5 } },
];

/** Carries the burst's timing after the disc is gone. It is too small to see and hurts nobody. */
const burstMark: ProjectileDef = {
  id: 'clayBurstMark',
  r: 0.05,
  life: CLAY_WAVES[CLAY_WAVES.length - 1],
  speed: 0,
  noHit: true,
  look: 'spark',
  color: SHOT_COLOR,
  hit: NO_HIT,
  tick: (p, m) => {
    // Its age counts from the break, which comes CLAY_SHOT_DELAY frames after the press.
    const i = CLAY_WAVES.indexOf(p.age + CLAY_SHOT_DELAY);
    if (i >= 0 && onScreen(p, m)) m.explode(p.owner, p.x, p.y, clayWaves[i]);
  },
};

const clayTick = (p: Projectile, m: Match): void => {
  const c = clays.get(p);
  if (!c || p.dead) return;
  // No fall for the first 10 frames after the throw.
  if (p.age <= CLAY_FALL_FROM) p.vy += CLAY_G;
  if (p.vy === p.def.bounce) p.vx *= 0.7;
  if (p.hitsLeft < CLAY_PIERCE) {
    // It hit a foe: it slows down and bounces up a little, so a shot can break it (SmashWiki).
    p.hitsLeft = CLAY_PIERCE;
    p.vx *= 0.3;
    p.vy = 0.6;
  }
  if (!c.due.length || m.frame < c.due[0]) return;
  c.due.shift();
  c.shots++;
  placeAt(p.owner, m, clayShot, p.x, p.y);
  if (Math.hypot(p.vx, p.vy) > CLAY_SLOW && c.shots < 3) return;
  // It breaks. The burst comes in three waves.
  placeAt(p.owner, m, burstMark, p.x, p.y);
  p.dead = true;
};

const clay: ProjectileDef = {
  id: 'clay',
  r: 1.0,
  life: CLAY_LIFE,
  speed: Math.hypot(CLAY_FLAT.vx, CLAY_FLAT.vy),
  ang: (Math.atan2(CLAY_FLAT.vy, CLAY_FLAT.vx) * 180) / Math.PI,
  gravity: CLAY_G,
  maxFall: 1.8,
  bounce: 0.01,
  pierce: CLAY_PIERCE,
  look: 'rock',
  color: '#b8643a',
  // Touching the disc (SCR).
  hit: { dmg: 2, ang: 75, bkb: 20, kbg: 50, hitlag: 2, shieldDmg: -1 },
  tick: clayTick,
};

function shootClay(m: Match, p: Projectile): void {
  clays.get(p)?.due.push(m.frame + CLAY_SHOT_DELAY);
}

const clayThrow: MoveScript = (f, frame, m) => {
  if (frame === 1 && pressShoots(f, m)) {
    // A disc or gourd is out: this press is a shot, and the duo goes on at once.
    f.endMove();
    return;
  }
  if (frame > CLAY_AT) shotPress(f, m);
  if (frame !== CLAY_AT) return;
  const p = justShot(f, m, 'clay');
  if (!p) return;
  const moving = Math.abs(f.vx) > 0.25 || Math.abs(f.input.x) > 0.85;
  const v = moving ? CLAY_HIGH : CLAY_FLAT;
  p.x = p.px = f.x + f.facing * 3;
  p.y = p.py = f.y + 8;
  p.vx = v.vx * f.facing;
  p.vy = v.vy;
  clays.set(p, { due: [], shots: 0 });
};

// ---------------------------------------------------------------- down special: the phantom archer

/** The archer appears on frame 6 of the move (UFD). */
const ARCHER_AT = 6;
// Where it stands is not in the sources (approx): 9 units ahead.
const ARCHER_X = 9;
/** Its marker floats this high over its feet, so the floor does not wipe it out. */
const ARCHER_LIFT = 6;
// Arrow speed is not in the sources (approx). Range = speed x frames; the tall one reaches farthest and
// the wide-hat one least (SmashWiki).
const ARROW_SPEED = 6;

interface ArcherKind {
  /** Move frame of the shot, and of the archer's leaving (UFD, CALC). */
  shot: number;
  gone: number;
  /** Frames the arrow flies (approx). */
  reach: number;
  r: number;
  hit: ProjectileDef['hit'];
  /** How big the 3D body draws the ghost. */
  size: number;
}
// Five archers, as Ultimate has five gunmen.
const ARCHERS: ArcherKind[] = [
  // The leader: the fastest shot.
  { shot: 55, gone: 151, reach: 14, r: 4, size: 1, hit: { dmg: 10, ang: 65, bkb: 30, kbg: 105, hitlag: 1.5 } },
  // The dark one: a lower launch.
  { shot: 67, gone: 163, reach: 14, r: 1.2, size: 1, hit: { dmg: 9, ang: 50, bkb: 30, kbg: 105, hitlag: 1.5 } },
  // The wide-hat one: the strongest, with a burning arrow and the shortest reach.
  { shot: 73, gone: 170, reach: 9, r: 4, size: 1.05, hit: { dmg: 11, ang: 70, bkb: 30, kbg: 105, hitlag: 1.5, fx: 'fire' } },
  // The short one.
  { shot: 79, gone: 175, reach: 13, r: 1.2, size: 0.85, hit: { dmg: 8, ang: 65, bkb: 30, kbg: 105, hitlag: 1.5 } },
  // The tall one: the slowest, with the longest reach and the most launch.
  { shot: 91, gone: 187, reach: 18, r: 1.2, size: 1.2, hit: { dmg: 8, ang: 65, bkb: 30, kbg: 112, hitlag: 1.5 } },
];
const ARROWS = new Map(
  ARCHERS.map((k): [ArcherKind, ProjectileDef] => [k, { id: 'arrow', r: k.r, life: k.reach, speed: ARROW_SPEED, ang: 0, look: 'laser', color: '#bfeaff', hit: k.hit }]),
);

interface Spirit {
  kind: ArcherKind;
  face: 1 | -1;
  /** Frames since it appeared. */
  t: number;
  shot: boolean;
}
const spirits = new WeakMap<Projectile, Spirit>();
/** The archer each fighter has out right now, for the 3D body. */
const spiritByOwner = new WeakMap<Fighter, Projectile>();
/** Archers left before all five come round again, per fighter: each comes once first (SmashWiki). */
const bags = new WeakMap<Fighter, number[]>();

function nextArcher(f: Fighter, m: Match): ArcherKind {
  let bag = bags.get(f);
  if (!bag || !bag.length) {
    // Shuffle the five with the match's own seeded numbers.
    bag = [0, 1, 2, 3, 4];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = m.rng.int(i + 1);
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    bags.set(f, bag);
  }
  return ARCHERS[bag.pop() as number];
}

const archerTick = (p: Projectile, m: Match): void => {
  const s = spirits.get(p);
  if (!s) return;
  const o = p.owner;
  if (p.dead) {
    if (spiritByOwner.get(o) === p) spiritByOwner.delete(o);
    return;
  }
  s.t++;
  p.vx = p.vy = 0;
  if (s.shot || s.t < s.kind.shot - ARCHER_AT) return;
  // Loose the arrow straight ahead, the way the hound faced, at chest height.
  s.shot = true;
  const a = placeAt(o, m, ARROWS.get(s.kind) as ProjectileDef, p.x + s.face * 3 * s.kind.size, p.y - ARCHER_LIFT + 7 * s.kind.size);
  a.vx = ARROW_SPEED * s.face;
};

const archerMark: ProjectileDef = {
  id: 'archer',
  r: 0.05,
  life: 200,
  speed: 0,
  noHit: true,
  look: 'spark',
  color: SHOT_COLOR,
  hit: NO_HIT,
  tick: archerTick,
};

const archerScript: MoveScript = (f, frame, m) => {
  if (frame === 1 && ownOf(f, m, 'archer').length) {
    // One archer at a time (approx).
    f.endMove();
    return;
  }
  if (frame > 1) shotPress(f, m);
  if (frame !== ARCHER_AT) return;
  const p = placeAt(f, m, archerMark, f.x + f.facing * ARCHER_X, f.y + ARCHER_LIFT);
  const kind = nextArcher(f, m);
  p.life = kind.gone - ARCHER_AT;
  spirits.set(p, { kind, face: f.facing, t: 0, shot: false });
  spiritByOwner.set(f, p);
  m.emit({ t: 'sfx', v: f.id, x: p.x, y: f.y, name: 'whirl' });
};

/** What the 3D body needs to draw the archer: where it stands, which way it faces, how far the bow is drawn. */
export interface SpiritView {
  x: number;
  y: number;
  face: 1 | -1;
  draw: number;
  shot: boolean;
  fade: number;
  size: number;
}
export function spiritOf(f: Fighter): SpiritView | null {
  const p = spiritByOwner.get(f);
  const s = p ? spirits.get(p) : undefined;
  if (!p || !s || p.dead) return null;
  const wait = s.kind.shot - ARCHER_AT;
  return {
    x: p.x,
    y: p.y - ARCHER_LIFT,
    face: s.face,
    draw: s.shot ? 0 : clamp((s.t - 8) / Math.max(1, wait - 14), 0, 1),
    shot: s.shot,
    fade: clamp(Math.min(s.t / 8, p.life / 14), 0, 1),
    size: s.kind.size,
  };
}

// ---------------------------------------------------------------- up special: the updraft

/** An attack or an air dodge can end the climb from frame 51 (UFD). Helpless landing lag 30 (UFD). */
const UP_CANCEL = 51;
const UP_LAND = 30;
// The flight is not in the sources (approx): a short lift, a long steady climb that eases off at the
// end, and drift the stick steers. Turning round costs speed (SmashWiki).
const UP_LEN = 104;
const UP_LIFT = 6;
const UP_EASE = 82;
const UP_RISE = 0.95;
const UP_RISE_ACCEL = 0.07;
const UP_SIDE = 1.0;
const UP_SIDE_ACCEL = 0.04;
/** Smash 4 let it grab the ledge from frame 40; Ultimate's frame is not in the sources. */
const UP_LEDGE = 40;

/** The move use number of an aerial that ends a climb: that aerial ends in a helpless fall. */
const tired = new WeakMap<Fighter, number>();

const updraftScript: MoveScript = (f, frame, m) => {
  if (frame === 1) {
    f.fastFalling = false;
    f.jumpsLeft = 0;
  }
  // The special button still shoots a gourd or disc that is out (DD).
  if (frame > 1) shotPress(f, m);
  if (frame >= UP_CANCEL) {
    // Let go: the buffered press comes out next frame. An aerial out of it ends helpless (SmashWiki).
    if (f.pressed('attack') || f.pressed('smash')) {
      tired.set(f, f.moveUse + 1);
      f.go('air');
      return;
    }
    if (f.pressed('shield')) {
      f.go('air');
      return;
    }
  }
  if (frame < UP_LIFT) {
    f.vx *= 0.85;
    f.vy = Math.max(f.vy, 0) * 0.5;
    return;
  }
  if (f.grounded) f.grounded = false;
  const k = frame < UP_EASE ? 1 : Math.max(0, 1 - (frame - UP_EASE) / (UP_LEN - UP_EASE));
  f.vy = approach(f.vy, UP_RISE * k, UP_RISE_ACCEL);
  // It keeps flying the way it faces; turning round slows it first.
  const want = Math.abs(f.input.x) > 0.3 ? clamp(f.input.x, -1, 1) : f.facing * 0.3;
  const same = sign(want) === sign(f.vx) || f.vx === 0;
  f.vx = approach(f.vx, want * UP_SIDE, same ? UP_SIDE_ACCEL : UP_SIDE_ACCEL * 0.6);
  if (f.input.x * f.facing < -0.3 && f.vx * f.facing < 0) f.facing = -f.facing as 1 | -1;
  if (frame % 12 === 0) m.emit({ t: 'sfx', v: f.id, x: f.x, y: f.y, name: 'whirl' });
};

/**
 * The CPU's stick in the climb. Below the stage top, it holds a point just outside the edge, so the
 * duo never climbs into the underside and the ledge catches it. Above the top, it drifts in.
 */
const updraftSteer = (f: Fighter, m: Match): Partial<InputFrame> | null => {
  const [x1, x2] = m.stage.mainEdges();
  const top = m.stage.def.solids[0].top;
  if (f.grounded || (f.x > x1 && f.x < x2 && f.y > top - 1)) return null;
  const side = f.x < (x1 + x2) / 2 ? -1 : 1;
  const edge = side < 0 ? x1 : x2;
  if (f.y > top + 2) return { x: -side, y: 0 };
  const d = edge + side * (f.attrs.width + 2) - f.x;
  return { x: Math.abs(d) > 1.5 ? sign(d) : 0, y: 0 };
};

/** Aerials that come out of an ended climb finish in a helpless fall. */
function tiredEnd(mv: MoveDef): MoveDef {
  const before = mv.script;
  return {
    ...mv,
    script: (f, frame, m) => {
      before?.(f, frame, m);
      if (frame < mv.len || tired.get(f) !== f.moveUse) return;
      tired.delete(f);
      if (!f.grounded && f.state === 'attack') f.go('helpless');
    },
  };
}

// ---------------------------------------------------------------- smash attacks: three unseen shots

/** A pale flash at each shot's spot on its frame: [frame, x, y] from the feet. */
function shotFlashes(spots: readonly (readonly [number, number, number])[]): MoveScript {
  return (f, frame, m) => {
    for (const [fr, x, y] of spots) {
      if (frame !== fr) continue;
      const at = f.world(x, y);
      placeAt(f, m, flashDef, at.x, at.y);
    }
  };
}

/**
 * Angle 368 in Ultimate: the shot pulls the foe for 8 frames toward a set spot (from the feet), so the
 * next shot meets them. Here: a push that carries them about that far (approx).
 * Each entry is [first frame, last frame, x, y].
 */
function pullTo(spots: readonly (readonly [number, number, number, number])[]): MoveDef['onHit'] {
  return (f, v) => {
    const s = spots.find(([a, b]) => f.mf >= a && f.mf <= b);
    if (!s) return;
    const at = f.world(s[2], s[3]);
    const dx = at.x - v.x;
    const dy = at.y - v.centerY();
    const d = Math.hypot(dx, dy) || 1;
    // Covers the distance in 8 frames against the launch slowdown and gravity.
    const sp = (d + 0.051 * 36) / 8;
    const vel: [number, number] = [(dx / d) * sp, (dy / d) * sp + v.attrs.gravity * 4.5];
    if (v.pending?.vel) v.pending.vel = vel;
    else [v.kbx, v.kby] = vel;
  };
}

/** Startled: paws thrown up, leaning away from the shot. `k` flips between two poses. */
function startled(hip: P2, k: number, lookUp = 0): Pose {
  return k
    ? { ...P(hip, -14, [70, 0.95], [110, 0.9]), head: 14 - lookUp, legN: [L * 0.3, L * 0.12], legF: [-L * 0.46, 0], face: 'hurt' }
    : { ...P(hip, -4, [110, 0.9], [60, 0.95]), head: 6 - lookUp, legN: [L * 0.48, 0], legF: [-L * 0.3, L * 0.1], face: 'shout' };
}

// ---------------------------------------------------------------- the CPU's own plays

/**
 * Shoot the gourd when the foe is just ahead of it, and the disc when the foe is next to it. Call an
 * archer when the foe stands ahead in its reach, and throw a disc now and then at mid range.
 */
const tactic = (f: Fighter, m: Match, o: Fighter, roll: () => number): Partial<InputFrame> | null => {
  if (o.state === 'respawn' || o.state === 'dead') return null;
  const { gourd: g, clay: c } = own(f, m);
  const gs = g ? gourds.get(g) : undefined;
  const mine = g ? Math.hypot(f.x - g.x, f.centerY() - g.y) : 99;
  if (g && gs && f.grounded) {
    // Step away from his own gourd when it is about to blow: the fuse is short, or the foe is about to touch it.
    const [x1, x2] = m.stage.mainEdges();
    const soon = (gs.fuse > 0 && gs.fuse < 50) || (gs.kicked && Math.hypot(o.x - g.x, o.centerY() - g.y) < 12);
    const away = sign(f.x - g.x) || -f.facing;
    if (soon && mine < gourdBlast.r + 6 && f.x + away * 12 > x1 && f.x + away * 12 < x2) return { x: away };
  }
  if (g && gs && gs.kicked && gs.shots < GOURD_SHOTS && m.frame - gs.lastShot >= GOURD_GAP && mine > gourdBlast.r + 3) {
    const ahead = (o.x - g.x) * gs.dir;
    if (ahead > -2 && ahead < 22 && Math.abs(o.centerY() - g.y) < 14 && roll() < 0.4) return { special: true, x: 0, y: 0 };
  }
  const cs = c ? clays.get(c) : undefined;
  if (c && cs && !cs.due.length && Math.hypot(o.x - c.x, o.centerY() - c.y) < 9) return { special: true, x: 0, y: 0 };
  if (!f.grounded) return null;
  const dx = o.x - f.x;
  const ahead = dx * f.facing;
  const level = Math.abs(o.y - f.y) < 8;
  if (!ownOf(f, m, 'archer').length && ahead > 20 && ahead < 70 && level && roll() < 0.03) return { special: true, x: 0, y: -1 };
  if (!c && !g && Math.abs(dx) > 30 && Math.abs(dx) < 75 && roll() < 0.015) return { special: true, x: sign(dx), y: 0 };
  return null;
};

// ---------------------------------------------------------------- hip positions reused by a move's keys

const J1: P2 = [0.6, hs * 0.86];
const J2: P2 = [1.2, hs * 0.82];
const FT0: P2 = [-0.6, hs * 0.88];
const FT: P2 = [1.4, hs * 0.8];
const UT: P2 = [-0.2, hs * 1.0];
const DT: P2 = [-0.6, L * 0.5];
const DA: P2 = [1.2, L * 0.6];
const SM: P2 = [0, hs * 0.84];
const KK: P2 = [-0.4, hs * 0.9];
const DK: P2 = [-1.2, L * 0.85];

/** Hanging from the bird: both front paws straight up, hind legs dangling. */
const HANG: Pose = { ...P(AIR_HIP, -4, [80, 1.04], [100, 1.04]), head: 4, legN: [L * 0.12, 0.3], legF: [-L * 0.08, 0.6], rot: 0, sx: 1, sy: 1 };

const grabs = restanceAll(standardGrabs(rig, { grab: [6, 35], dash: [9, 43], pummelDmg: 1.3 }));
// The dog bites: the grab boxes sit in front of his face (SCR, CALC). Boxes for grounded foes only.
grabs.grab = { ...grabs.grab, hit: line([6, 7], [4, 6.6], [11.2, 6.6], { r: 3.3, dmg: 0, ang: 0, bkb: 0, kbg: 0, grab: true }) };
grabs.dashGrab = { ...grabs.dashGrab, hit: line([9, 10], [4, 6.6], [12.9, 6.6], { r: 2.6, dmg: 0, ang: 0, bkb: 0, kbg: 0, grab: true }) };
const throws = restanceAll(
  standardThrows(rig, {
    f: { f: 18, faf: 30, dmg: 8, ang: 45, bkb: 60, kbg: 65 },
    b: { f: 15, faf: 40, dmg: 9, ang: 45, bkb: 62, kbg: 50 },
    u: { f: 18, faf: 48, dmg: 6, ang: 88, bkb: 70, kbg: 80 },
    d: { f: 24, faf: 50, dmg: 5, ang: 80, bkb: 70, kbg: 50 },
  }),
);

// The dog climbs up and the bird pecks along the floor in front (SW, CALC).
const ledgeAttack: MoveDef = { ...restance(standardLedgeAttack(rig, 9)), hit: line([18, 20], [12, 5], [0, 5], { r: 5, dmg: 9, ang: 45, bkb: 90, kbg: 20 }) };
// The bird pecks behind, then in front (SW, CALC).
const getupAttack: MoveDef = {
  ...restance(standardGetupAttack(rig, 7)),
  hit: [
    ...line([16, 17], [-15.2, 5], [-5, 5], { r: 5, dmg: 7, ang: 48, bkb: 80, kbg: 48, dir: 'back' }),
    ...line([22, 23], [15.2, 5], [5, 5], { r: 5, dmg: 7, ang: 48, bkb: 80, kbg: 48, group: 1 }),
  ],
};

const moves: Record<string, MoveDef> = {
  // ---------------------------------------------------------------- ground
  jab1: {
    name: 'Paw Swipe',
    len: 25,
    chain: [{ into: 'jab2', from: 7, to: 25, on: 'attack' }],
    hit: [
      // The paw sweeps low; the tip sends foes back toward the duo (angle 180).
      hb([4, 4], { x: 11.5, y: 4, r: 2.0, dmg: 1.5, ang: 180, bkb: 20, kbg: 20, hitlag: 1.6 }),
      hb([4, 4], { x: 8.5, y: 4, r: 1.8, dmg: 1.5, ang: 361, bkb: 20, kbg: 30, hitlag: 1.6 }),
      hb([4, 4], { x: 6, y: 4, r: 1.8, dmg: 1.5, ang: 361, bkb: 20, kbg: 30, hitlag: 1.6 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 2, p: { ...P(J1, 20, [50, 0.7], [-20, 0.6]), head: -12, ...FEET, face: 'focus' }, e: 'out' },
        { f: 4, p: { ...P(J2, 44, [-30, 1.04], [-40, 0.6]), head: -30, legN: [L * 0.55, 0], face: 'shout' }, e: 'out' },
        { f: 9, p: { face: 'focus' } },
        { f: 25, p: st, e: 'inOut' },
      ],
    },
  },
  jab2: {
    name: 'Headbutt',
    len: 27,
    // Hold attack for the rapid pecks; press it again for the drop kick.
    chain: [{ into: 'jab3', from: 8, to: 27, on: 'attack' }],
    script: (f, frame, m) => {
      if (frame === 7 && f.input.attack) f.startMove('jabRapid', m);
    },
    hit: [
      hb([5, 6], { x: 5.5, y: 7.5, r: 5, dmg: 1.5, ang: 361, bkb: 25, kbg: 25, hitlag: 1.2 }),
      hb([5, 6], { x: 2, y: 3.5, r: 3, dmg: 1.5, ang: 361, bkb: 30, kbg: 30, hitlag: 1.2 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { ...P(J2, 44, [-30, 1.0], [-40, 0.6]), legN: [L * 0.55, 0], legF: [-L * 0.38, 0] } },
        { f: 3, p: { ...P(J1, 4, [-40, 0.6], [-30, 0.6]), head: 14, ...FEET, face: 'focus' }, e: 'out' },
        { f: 5, p: { ...P(J2, 52, [-80, 0.7], [-70, 0.7]), head: -36, ...LUNGE, face: 'shout' }, e: 'out' },
        { f: 10, p: { face: 'shout' } },
        { f: 27, p: st, e: 'inOut' },
      ],
    },
  },
  jab3: {
    name: 'Drop Kick',
    len: 33,
    // The hound leans back on its front paws and kicks out with both hind paws.
    hit: line([6, 7], [1.5, 4.5], [8.5, 5.5], { r: 5, dmg: 5, ang: 60, bkb: 50, kbg: 125, hitlag: 2 }),
    trail: { bone: 'footN', f: [5, 8], width: 2.6 },
    anim: {
      keys: [
        { f: 0, p: { ...P(J2, 52, [-80, 0.7], [-70, 0.7]), ...LUNGE } },
        { f: 3, p: { ...P([-0.6, L * 0.62], 10, [-120, 0.9], [-130, 0.9]), head: -10, legN: K([-0.6, L * 0.62], -50, 0.6), legF: K([-0.6, L * 0.62], -60, 0.62, 'F'), face: 'focus' }, e: 'out' },
        { f: 6, p: { ...P(DK, -55, [-135, 1.04], [-145, 1.04]), head: 34, legN: K(DK, -4, 1.05), legF: K(DK, 4, 1.04, 'F'), face: 'shout' }, e: 'out' },
        { f: 13, p: { face: 'shout' } },
        { f: 22, p: { ...P([0, L * 0.6], 20, [-70, 0.7], [-60, 0.7]), head: -12, legN: [L * 0.35, 0], legF: [-L * 0.35, 0] }, e: 'inOut' },
        { f: 33, p: st, e: 'inOut' },
      ],
    },
  },
  jabRapid: {
    name: 'Peck Flurry',
    len: 20,
    // Every hit can land again two frames later.
    rehit: 2,
    // Keep pecking while attack is held or mashed. Otherwise finish.
    script: (f, frame, m) => {
      if (frame !== 20) return;
      if (f.input.attack || f.pressed('attack', 8)) {
        f.consume('attack');
        f.mf = 4;
      } else f.startMove('jabFinish', m);
    },
    hit: [5, 7, 9, 11, 13, 15, 17, 19].flatMap((k) => [
      hb([k, k], { x: 4.5, y: 7.5, r: 4.5, dmg: 0.4, ang: 361, bkb: 16, kbg: 15, hitlag: 0.5 }),
      ...line([k, k], [14, 7.5], [6.5, 7.5], { r: 6.5, dmg: 0.4, ang: 361, bkb: 12, kbg: 10, hitlag: 0.5 }),
    ]),
    anim: {
      keys: [
        { f: 0, p: { ...P(J2, 40, [-80, 0.7], [-70, 0.7]), ...WIDE } },
        { f: 3, p: { ...P(J1, 30, [-120, 0.75], [-130, 0.7]), head: -22, ...WIDE, face: 'focus' }, e: 'out' },
        ...[5, 7, 9, 11, 13, 15, 17, 19].map((f, i): AnimKey => ({ f, p: { ...P(J1, i % 2 ? 28 : 32, [-120, 0.75], [-130, 0.7]), head: i % 2 ? -18 : -24, face: 'shout' } })),
        { f: 20, p: { ...P(J1, 30, [-120, 0.75], [-130, 0.7]), head: -22, face: 'focus' } },
      ],
    },
  },
  jabFinish: {
    name: 'Wing Thrust',
    len: 45,
    hit: [17, 12, 7].map((x, i) => hb([5, 5], { x, y: 6.5, r: 5.5, dmg: 3, ang: 74, bkb: 70, kbg: 140, hitlag: 2, sweet: i === 0 })),
    anim: {
      keys: [
        { f: 0, p: { ...P(J1, 30, [-120, 0.75], [-130, 0.7]), ...WIDE } },
        { f: 3, p: { ...P(FT0, 6, [-60, 0.7], [-70, 0.7]), head: -6, ...FEET, face: 'focus' }, e: 'out' },
        { f: 5, p: { ...P(FT, 40, [-150, 0.85], [-160, 0.8]), head: -28, ...LUNGE, face: 'shout' }, e: 'out' },
        { f: 14, p: { face: 'shout' } },
        { f: 45, p: st, e: 'inOut' },
      ],
    },
  },
  ftilt: {
    name: 'Peck Lunge',
    len: 31,
    // Ultimate ties this hit to the duck's head; its path is not in the sources (approx).
    hit: [
      hb([8, 11], { x: 12, y: 7.5, r: 3.5, dmg: 8, ang: 361, bkb: 35, kbg: 100, sweet: true }),
      hb([8, 11], { x: 8.5, y: 7.5, r: 3.5, dmg: 8, ang: 361, bkb: 35, kbg: 100 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 5, p: { ...P(FT0, 2, [30, 0.8], [20, 0.8]), head: -4, ...FEET, face: 'focus' }, e: 'out' },
        // Chest down on the front paws, rear pushed forward to fling the bird out.
        { f: 8, p: { ...P(FT, 50, [-100, 1.0], [-110, 0.95]), head: -32, ...LUNGE, face: 'shout' }, e: 'out' },
        { f: 15, p: { face: 'shout' } },
        { f: 31, p: st, e: 'inOut' },
      ],
    },
  },
  utilt: {
    name: 'Rising Peck',
    len: 27,
    // Straight above the hound; the launch follows the side the foe is on.
    hit: line([7, 11], [0, 15], [0, 11], { r: 5, dmg: 7, ang: 93, bkb: 95, kbg: 40, dir: 'rel' }),
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 4, p: { ...P([0, L * 0.62], 24, [-70, 0.7], [-60, 0.7]), head: -10, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 7, p: { ...P(UT, -6, [80, 1.0], [100, 1.0]), head: -20, legN: [L * 0.25, 0], legF: [-L * 0.22, 0], sy: 1.03, face: 'shout' }, e: 'out' },
        { f: 14, p: { sy: 1, face: 'shout' } },
        { f: 27, p: st, e: 'inOut' },
      ],
    },
  },
  dtilt: {
    name: 'Low Peck',
    len: 27,
    hit: line([6, 7], [13, 2], [7, 2], { r: 3.5, dmg: 8, ang: 25, bkb: 50, kbg: 60 }),
    anim: {
      keys: [
        { f: 0, p: cr },
        { f: 4, p: { ...P(DT, 38, [-100, 0.8], [-110, 0.75]), head: -18, legN: [L * 0.4, 0], legF: [-L * 0.45, 0.2], face: 'focus' }, e: 'out' },
        // The hound swings its rear round and the bird spins out low.
        { f: 6, p: { ...P(DT, 52, [-140, 0.85], [-150, 0.8]), head: -24, legN: [L * 0.5, 0], legF: K(DT, -165, 0.95, 'F'), face: 'shout' }, e: 'out' },
        { f: 12, p: { face: 'focus' } },
        { f: 27, p: cr, e: 'inOut' },
      ],
    },
  },
  dashAttack: {
    name: 'Slide Peck',
    len: 43,
    traction: 0.6,
    vel: [{ f: 1, vx: 1.6, set: true }],
    hit: [
      ...line([10, 13], [9, 7], [2, 7], { r: 4, dmg: 10, ang: 60, bkb: 100, kbg: 40, sweet: true }),
      // Late: up and over behind the duo.
      ...line([14, 19], [8, 7], [2, 7], { r: 3, dmg: 7, ang: 110, bkb: 100, kbg: 40, group: 1 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { ...st, torso: 24 } },
        { f: 6, p: { ...P(DA, 30, [-140, 0.8], [-150, 0.8]), head: -16, ...LUNGE, face: 'focus' }, e: 'out' },
        { f: 10, p: { ...P(DA, 40, [-160, 0.85], [-165, 0.85]), head: -26, legN: [L * 0.85, 0.2], legF: [-L * 0.4, 0], face: 'shout' }, e: 'out' },
        { f: 19, p: { face: 'shout' } },
        { f: 32, p: { ...P(J1, 20, [-60, 0.7], [-40, 0.7]), head: -14, ...WIDE }, e: 'inOut' },
        { f: 43, p: st, e: 'inOut' },
      ],
    },
  },
  fsmash: {
    name: 'Three Shots',
    len: 66,
    charge: { f: 5 },
    hit: [
      // Three shots marching out in front: two set pushes, then the launch.
      hb([17, 18], { x: 10, y: 6, r: 4.7, dmg: 4, ang: 45, bkb: 0, fkb: 66, kbg: 100, hitlag: 0.75 }),
      hb([23, 24], { x: 18, y: 6, r: 6.9, dmg: 4, ang: 30, bkb: 0, fkb: 60, kbg: 100, hitlag: 0.5, group: 1 }),
      hb([29, 30], { x: 26, y: 6, r: 7.8, dmg: 9, ang: 361, bkb: 50, kbg: 125, group: 2, sweet: true }),
    ],
    script: shotFlashes([[17, 10, 6], [23, 18, 6], [29, 26, 6]]),
    anim: {
      keys: [
        { f: 0, p: st },
        // Both look ahead, ears up.
        { f: 5, p: { ...P(SM, 20, [-20, 0.7], [-10, 0.65]), head: -22, ...WIDE, face: 'focus' }, e: 'out' },
        // He points out each shot: one arm straight ahead, a little further each time, and he rocks back as it lands.
        ...[17, 20, 23, 26, 29, 33].map((f, i): AnimKey => ({ f, p: { ...P(SM, i % 2 ? 4 : 22 + i * 2, [i % 2 ? 6 : -2, i % 2 ? 0.86 : 1.04], [-150, 0.7]), head: i % 2 ? 4 : -18, ...LUNGE, face: i % 2 ? 'hurt' : 'shout' }, e: 'out' })),
        { f: 46, p: { ...P(SM, 12, [-4, 0.9], [-120, 0.65]), head: -10, ...LUNGE, face: 'focus' } },
        { f: 66, p: st, e: 'inOut' },
      ],
    },
  },
  usmash: {
    name: 'Sky Shots',
    len: 57,
    charge: { f: 5 },
    hit: [
      hb([12, 13], { x: 9, y: 11, r: 5.3, dmg: 2.5, ang: 90, bkb: 0, kbg: 100, link: true }),
      hb([20, 21], { x: -8, y: 15, r: 6.3, dmg: 2.5, ang: 90, bkb: 0, kbg: 100, link: true, group: 1 }),
      hb([28, 29], { x: 0, y: 21, r: 7.8, dmg: 10, ang: 85, bkb: 45, kbg: 120, group: 2, sweet: true }),
    ],
    onHit: pullTo([[12, 13, -7, 10], [20, 21, 0, 17]]),
    script: shotFlashes([[12, 9, 11], [20, -8, 15], [28, 0, 21]]),
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 5, p: { ...P(SM, -4, [-30, 0.7], [-20, 0.65]), head: -30, ...WIDE, face: 'focus' }, e: 'out' },
        // Both paws up to the sky, nose after them, up on his toes at every shot.
        ...[12, 16, 20, 24, 28, 32].map((f, i): AnimKey => ({ f, p: { ...P([0, hs * (i % 2 ? 0.9 : 1.02)], -14, [i % 2 ? 78 : 88, i % 2 ? 0.8 : 1.04], [i % 2 ? 104 : 96, i % 2 ? 0.8 : 1.04]), head: -34, legN: [L * 0.26, 0], legF: [-L * 0.26, 0], face: i % 2 ? 'focus' : 'shout' }, e: 'out' })),
        { f: 42, p: { ...P(SM, -6, [70, 0.8], [110, 0.75]), head: -24, ...WIDE, face: 'focus' } },
        { f: 57, p: st, e: 'inOut' },
      ],
    },
  },
  dsmash: {
    name: 'Ground Shots',
    len: 57,
    charge: { f: 2 },
    hit: [
      // In front, behind, then in front again; the last one launches behind the duo.
      hb([12, 13], { x: 10, y: 4, r: 4.5, dmg: 5, ang: 90, bkb: 0, kbg: 100, link: true }),
      hb([20, 21], { x: -10, y: 5, r: 6.1, dmg: 5, ang: 90, bkb: 0, kbg: 100, link: true, group: 1 }),
      hb([28, 29], { x: 14, y: 7, r: 7.8, dmg: 6, ang: 150, bkb: 37, kbg: 155, group: 2, sweet: true }),
      // Close in, so the last shot also hits a wide foe the pull could not bring all the way out.
      hb([28, 29], { x: 4, y: 7, r: 5, dmg: 6, ang: 150, bkb: 37, kbg: 155, group: 2 }),
    ],
    onHit: pullTo([[12, 13, -9, 2], [20, 21, 12, 3]]),
    script: shotFlashes([[12, 10, 4], [20, -10, 5], [28, 14, 7]]),
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 2, p: { ...P(SM, 34, [-60, 0.7], [-50, 0.65]), head: -10, ...WIDE, face: 'focus' }, e: 'out' },
        // Down flat, paws over his head, and a flinch at each shot around his feet.
        ...[12, 16, 20, 24, 28, 32].map((f, i): AnimKey => ({ f, p: { ...P([0, hs * (i % 2 ? 0.5 : 0.42)], i % 2 ? 44 : 56, [i % 2 ? 62 : 48, 0.62], [i % 2 ? 78 : 64, 0.62]), head: i % 2 ? 4 : 16, legN: [L * 0.42, 0], legF: [-L * 0.42, 0], face: 'hurt' }, e: 'out' })),
        { f: 42, p: { ...P([0, hs * 0.55], 40, [50, 0.62], [64, 0.62]), head: 0, legN: [L * 0.42, 0], legF: [-L * 0.42, 0], face: 'hurt' } },
        { f: 57, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- air
  nair: {
    name: 'Cartwheel',
    air: true,
    len: 55,
    landLag: 10,
    autoCancel: [4, 43],
    hit: [
      // Clean: one big circle over the whole body. Late: the knees and paws.
      hb([6, 8], { x: 1, y: 10, r: 7, dmg: 11, ang: 361, bkb: 30, kbg: 86, sweet: true }),
      ...(['kneeN', 'kneeF', 'handN', 'handF'] as const).map((bone) => hb([9, 37], { bone, r: 2.5, dmg: 5, ang: 361, bkb: 22, kbg: 90, group: 1 })),
    ],
    trail: { bone: 'footN', f: [6, 20], width: 2.6 },
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 5, p: { ...P(AIR_HIP, 0, [70, 1.0], [110, 1.0]), head: 0, legN: K(AIR_HIP, -60, 1.0), legF: K(AIR_HIP, -120, 1.0, 'F'), rot: 0, face: 'shout' }, e: 'out' },
        { f: 12, p: { rot: 150, face: 'shout' }, e: 'lin' },
        { f: 20, p: { rot: 300, face: 'shout' }, e: 'lin' },
        { f: 24, p: { rot: 360, face: 'focus' }, e: 'out' },
        { f: 37, p: { ...P(AIR_HIP, 0, [60, 0.9], [120, 0.9]), legN: K(AIR_HIP, -70, 0.9), legF: K(AIR_HIP, -110, 0.9, 'F'), rot: 360 } },
        { f: 44, p: { ...air, rot: 360 }, e: 'inOut' },
        { f: 45, p: { ...air, rot: 0 }, e: 'step' },
        { f: 55, p: air },
      ],
    },
  },
  fair: {
    name: 'Corkscrew Peck',
    air: true,
    len: 44,
    landLag: 9,
    autoCancel: [6, 45],
    hit: [
      // The beak far out in front is the strong part; the bird's body is weaker.
      ...line([8, 9], [16, 8], [19, 8], { r: 3.9, dmg: 10, ang: 48, bkb: 30, kbg: 80, hitlag: 1.2, sweet: true }),
      hb([7, 9], { x: 9, y: 8, r: 4, dmg: 6.5, ang: 48, bkb: 40, kbg: 80 }),
      ...line([10, 11], [16, 8], [19, 8], { r: 3.9, dmg: 7.5, ang: 48, bkb: 30, kbg: 80, hitlag: 1.2 }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 4, p: { ...P(AIR_HIP, -20, [60, 0.8], [40, 0.8]), head: 10, legN: [L * 0.1, L * 0.2], legF: [-L * 0.2, L * 0.15], face: 'focus' }, e: 'out' },
        // Rear thrust forward under the body to fling the bird ahead.
        { f: 7, p: { ...P(AIR_HIP, 30, [-150, 0.85], [-160, 0.85]), head: -26, legN: K(AIR_HIP, -30, 1.0), legF: K(AIR_HIP, -50, 0.95, 'F'), face: 'shout' }, e: 'out' },
        { f: 14, p: { face: 'shout' } },
        { f: 44, p: air, e: 'inOut' },
      ],
    },
  },
  bair: {
    name: 'Turnabout Peck',
    air: true,
    len: 41,
    landLag: 14,
    autoCancel: [4, 34],
    hit: [
      ...line([7, 10], [-13, 6], [-10, 6], { r: 3.9, dmg: 12.5, ang: 361, bkb: 30, kbg: 90, dir: 'back', hitlag: 1.2, sweet: true }),
      hb([7, 8], { x: -4, y: 6, r: 4, dmg: 10, ang: 361, bkb: 40, kbg: 90, dir: 'back' }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 4, p: { ...P(AIR_HIP, 10, [-40, 0.8], [-50, 0.8]), head: -6, legN: [L * 0.4, L * 0.3], legF: [L * 0.3, L * 0.3], face: 'focus' }, e: 'out' },
        { f: 7, p: { ...P(AIR_HIP, -24, [-30, 0.8], [-20, 0.8]), head: 18, legN: K(AIR_HIP, -150, 1.0), legF: K(AIR_HIP, -160, 1.0, 'F'), face: 'shout' }, e: 'out' },
        { f: 14, p: { face: 'shout' } },
        { f: 41, p: air, e: 'inOut' },
      ],
    },
  },
  uair: {
    name: 'Sky Pecks',
    air: true,
    len: 39,
    landLag: 11,
    autoCancel: [2, 31],
    hit: [
      ...line([6, 7], [5, 18.5], [-2, 18.5], { r: 6, dmg: 3, ang: 95, bkb: 0, fkb: 50, kbg: 100, hitlag: 0.5 }),
      // Ultimate's 363 carries the foe the way the duo moves: here the foe is dragged along.
      ...line([12, 13], [4, 21.5], [-5, 21.5], { r: 6, dmg: 3, ang: 90, bkb: 0, kbg: 100, hitlag: 0.5, link: true, group: 1 }),
      ...line([20, 21], [-3, 22.5], [3, 22.5], { r: 8.5, dmg: 6, ang: 91, bkb: 50, kbg: 120, group: 2, sweet: true }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 4, p: { ...HANG, face: 'focus' }, e: 'out' },
        ...[6, 12, 20].flatMap((f): AnimKey[] => [
          { f, p: { ...HANG, hip: [0, hs + 0.4], face: 'shout' }, e: 'out' },
          { f: f + 3, p: { ...HANG, face: 'focus' }, e: 'inOut' },
        ]),
        { f: 39, p: air, e: 'inOut' },
      ],
    },
  },
  dair: {
    name: 'Somersault',
    air: true,
    len: 49,
    landLag: 15,
    autoCancel: [4, 44],
    hit: [
      // The hound's headbutt as it flips, then the bird's peck straight down: a meteor on foes in the air.
      hb([14, 15], { x: 0, y: -4, r: 4, dmg: 5, ang: 130, bkb: 20, kbg: 20 }),
      hb([14, 15], { x: 0, y: -2, r: 5.5, dmg: 5, ang: 255, bkb: 20, kbg: 20 }),
      ...line([20, 21], [0, -8], [0, -5], { r: 6.5, dmg: 10, ang: 270, bkb: 10, kbg: 80, onlyAir: true, group: 1, sweet: true }),
      ...line([20, 21], [0, -8], [0, -5], { r: 6.5, dmg: 10, ang: 70, bkb: 10, kbg: 90, onlyGround: true, group: 1 }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 10, p: { ...P(AIR_HIP, 30, [-60, 0.8], [-70, 0.8]), head: -20, legN: [L * 0.4, L * 0.5], legF: [L * 0.2, L * 0.45], rot: 70, face: 'focus' }, e: 'out' },
        { f: 14, p: { rot: 160, face: 'shout' }, e: 'out' },
        { f: 20, p: { rot: 250, face: 'shout' }, e: 'lin' },
        { f: 27, p: { rot: 360, face: 'focus' }, e: 'out' },
        { f: 28, p: { ...air, rot: 0 }, e: 'step' },
        { f: 49, p: air, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- specials
  nspecial: {
    name: 'Hop Gourd',
    special: true,
    len: 41,
    drift: 0.6,
    ledgeFrom: 40,
    hit: [],
    shoot: [[1, gourd]],
    instant: true,
    script: gourdScript,
    anim: {
      keys: [
        { f: 0, p: st },
        // The gourd sits by the hind paw; the hound winds a hind leg back and punts it up and away.
        { f: 8, p: { ...P(KK, 28, [-80, 0.9], [-90, 0.85]), head: -20, ...FEET, face: 'focus' }, e: 'out' },
        { f: 13, p: { ...P(KK, -6, [-40, 0.7], [-60, 0.7]), head: 4, legN: K(KK, -150, 0.7), legF: [-L * 0.2, 0], face: 'focus' }, e: 'out' },
        { f: GOURD_KICK_AT, p: { ...P(KK, -18, [-20, 0.7], [-50, 0.7]), head: 12, legN: K(KK, 20, 1.05), face: 'shout' }, e: 'out' },
        { f: 24, p: { face: 'shout' } },
        { f: 41, p: st, e: 'inOut' },
      ],
    },
  },
  sspecial: {
    name: 'Clay Disc',
    special: true,
    len: 64,
    drift: 0.6,
    ledgeFrom: 40,
    hit: [],
    shoot: [[CLAY_AT, clay]],
    script: clayThrow,
    anim: {
      keys: [
        { f: 0, p: st },
        // Swing the disc back low, then fling it up and out.
        { f: 12, p: { ...P(J1, 20, [-160, 0.95], [-40, 0.6]), head: -10, ...WIDE, face: 'focus' }, e: 'out' },
        { f: CLAY_AT, p: { ...P(J2, 6, [30, 1.04], [-60, 0.6]), head: -18, ...LUNGE, face: 'shout' }, e: 'out' },
        { f: 26, p: { ...P(J2, 10, [10, 0.95], [-60, 0.6]), face: 'focus' } },
        { f: 64, p: st, e: 'inOut' },
      ],
    },
  },
  uspecial: updraftMove(),
  dspecial: {
    name: 'Phantom Archer',
    special: true,
    len: 41,
    drift: 0.6,
    hit: [],
    script: archerScript,
    // The CPU waits while an archer is out.
    ready: (f, m) => !ownOf(f, m, 'archer').length,
    anim: {
      keys: [
        { f: 0, p: st },
        // The hound throws its head back and howls; the archer fades in ahead.
        { f: 4, p: { ...P(GH, -8, [-40, 0.65], [-30, 0.6]), head: -34, ...FEET, face: 'shout' }, e: 'out' },
        { f: 16, p: { face: 'shout' } },
        { f: 41, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- grabs, throws, ledge, getup
  ...grabs,
  ...throws,
  ledgeAttack,
  getupAttack,
};

function updraftMove(): MoveDef {
  const keys: AnimKey[] = [];
  for (let f = 12, i = 0; f <= UP_LEN; f += 8, i++) keys.push({ f, p: { ...HANG, hip: [0, hs + (i % 2 ? -0.2 : 0.2)], face: 'focus' }, e: 'inOut' });
  return {
    name: 'Updraft',
    special: true,
    len: UP_LEN,
    helpless: true,
    helplessLand: UP_LAND,
    oncePerAir: true,
    ledgeFrom: UP_LEDGE,
    gravity: 0,
    drift: 0,
    edgeStop: false,
    script: updraftScript,
    cpuSteer: updraftSteer,
    hit: [],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 4, p: { ...P(GH, 4, [70, 0.85], [90, 0.85]), head: -4, ...FEET, face: 'focus' }, e: 'out' },
        { f: 8, p: { ...HANG, face: 'focus' }, e: 'out' },
        ...keys,
      ],
    },
  };
}

// The aerials that can come out of an ended climb.
for (const id of ['nair', 'fair', 'bair', 'uair', 'dair']) moves[id] = tiredEnd(moves[id]);

/** Moves where the bird flies out to the hit (the 3D body moves it there). */
export const BIRD_LEADS: ReadonlySet<string> = new Set(['jabRapid', 'jabFinish', 'ftilt', 'utilt', 'dtilt', 'dashAttack', 'fair', 'bair', 'uair', 'dair', 'ledgeAttack', 'getupAttack']);

/** Idle: a slow pant, weight shifting from paw to paw. */
const idle: AnimDef = {
  loop: 90,
  keys: [
    { f: 0, p: st, e: 'inOut' },
    { f: 45, p: { ...st, ...P(GH2, 18, [-30, 0.66], [-10, 0.6]), head: -12 }, e: 'inOut' },
    { f: 90, p: st, e: 'inOut' },
  ],
};

export const HARRIER: CharacterDef = {
  id: 'harrier',
  name: 'HARRIER',
  tagline: 'Hound and bird. Tricks from afar, a long way home.',
  rig,
  attrs: {
    weight: 86,
    walk: 1.213,
    // Walk acceleration: the engine uses one number; the same value as the other fighters (approx).
    walkAccel: 0.16,
    dashInit: 1.76,
    dashFrames: 10,
    run: 1.793,
    // 0.044 base + 0.10978 more.
    runAccel: 0.15378,
    traction: 0.09,
    airSpeed: 1.155,
    airAccel: 0.08,
    airFriction: 0.015,
    gravity: 0.076,
    fall: 1.65,
    fastFall: 2.64,
    fullHop: 34.0,
    shortHop: 16.48,
    dJump: 33.8,
    jumps: 1,
    height: 16,
    width: 3.6,
    landLag: 2,
    shieldR: 9.7,
    // Roll distance is not in the sources I read (approx).
    rollDist: 24,
  },
  look: {
    head: 'wide',
    chest: 3.0,
    waist: 2.5,
    limb: 1.6,
    hand: 1.4,
    foot: 1.8,
    parts: [{ kind: 'ears', len: 3 }, { kind: 'tail', len: 4 }],
    eyes: 'normal',
  },
  palettes: [
    { name: 'Fawn', main: '#d39a52', accent: '#d8473a', skin: '#f2b134', dark: '#7a4824', light: '#fff1dc', eye: '#1c1410', glow: '#bfeaff' },
    { name: 'Slate', main: '#6f7682', accent: '#f0c23a', skin: '#e8742a', dark: '#2f343c', light: '#e6e9ee', eye: '#101216', glow: '#d2c4ff' },
    { name: 'Chestnut', main: '#8c4a2a', accent: '#2f9fae', skin: '#f5b13a', dark: '#3a1e10', light: '#f0d6b4', eye: '#140c08', glow: '#a8f0e0' },
    { name: 'Snow', main: '#efeae0', accent: '#3a5fc8', skin: '#f0a030', dark: '#9a8f80', light: '#ffffff', eye: '#1a1a22', glow: '#9fe8ff' },
    { name: 'Midnight', main: '#2e3140', accent: '#e86aa0', skin: '#f6c54a', dark: '#15161d', light: '#cac4d8', eye: '#08080c', glow: '#ffb0dc' },
    { name: 'Sand', main: '#c9b18a', accent: '#7a5ad0', skin: '#f2b134', dark: '#6b5236', light: '#f7efe0', eye: '#18120c', glow: '#dcc8ff' },
  ],
  anims: { idle },
  moves,
  ai: { aggression: 0.45, range: 12, zoner: true, upBx: 70, upBy: 60, sideBRecovery: false, tactic },
};
