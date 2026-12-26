// WRAITH: the ghost soldier. A lean scout in matte gunmetal plate and dark leather, a visored hood,
// and a long scarf. Close-quarters punches and kicks, and a pack of explosives: a grenade he can
// cook in his hand, a missile he steers from a remote, a rotor pack that lifts him, and a charge he
// sticks on the floor or on a foe and sets off later.
// Speeds, jumps and the timing, damage and launch of every move copy Snake in Ultimate
// (docs/smash-reference.md, sections 2 and 3.6).
//
// What this engine does differently from Ultimate (simplified on purpose):
// - Grenade: he can walk while he holds it, but not dash, jump or grab. Shield drops it at his feet.
//   Touching a grenade before it explodes does nothing (Ultimate: 2 to 3% with no flinch), attacks do
//   not set it off early, and nobody else can pick it up.
// - Missile: attacks cannot shoot it down, and its flight speed, turn rate and fuel are guesses (the
//   sources give none). It becomes the strong missile once it flies at full speed.
// - Rotor pack: the flight path is a guess (the sources give none). The rotor cannot be destroyed,
//   and a hit gives the rotor back. Attack, shield or down lets go from frame 47, and the
//   rotor flies on up as a small hit, as in Ultimate.
// - Charge: it sticks to the floor or to a foe, never to a wall. It does not jump from one fighter to
//   another. It lies on thin platforms and rides the moving ones.
// - Down throw: Ultimate lays the foe flat on the floor. This engine cannot, so it pops them up a little.
// - Dash attack: Ultimate makes his head and arms intangible on frames 5 to 12. Left out.
import { endings } from './endings.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Match, Projectile } from '../sim/match.ts';
import { approach, clamp, sign } from '../sim/math.ts';
import type { AnimDef, AnimKey, BlastDef, CharacterDef, InputFrame, MoveDef, MoveScript, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { body, crouchPose, hb, kick, reach, stancePose, standardGetupAttack, standardGrabs, standardLedgeAttack, standardThrows } from './common.ts';

// Tall and lean: a little taller than BLAZE, with long legs and a small head.
const rig: RigDef = { thigh: 3.5, shin: 3.4, torso: 5.0, neck: 0.5, headR: 2.3, upperArm: 3.0, forearm: 2.9, weapon: 0 };
const { L, hs } = body(rig);
const cr = crouchPose(rig);

type P2 = readonly [number, number];
/** Hand target at full reach from the shoulder (0 = forward, 90 = up, 180 = back, -90 = down). */
const R = (hip: P2, torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);
/** Foot target at full reach from the hip (0 = forward, -90 = down, 180 = back). */
const K = (hip: P2, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => kick(rig, hip, ang, ext, side);

/** A pose with both arms aimed by angle and reach. Arms: [angle, reach] for the near and far arm. */
function P(hip: P2, torso: number, aN: readonly [number, number], aF: readonly [number, number], more: Pose = {}): Pose {
  return { hip, torso, armN: R(hip, torso, aN[0], aN[1]), armF: R(hip, torso, aF[0], aF[1], 'F'), ...more };
}

// A low, wide soldier's stance: knees bent, weight forward.
const FEET: Pose = { legN: [L * 0.42, 0], legF: [-L * 0.36, 0] };
const WIDE: Pose = { legN: [L * 0.55, 0], legF: [-L * 0.45, 0] };
const LUNGE: Pose = { legN: [L * 0.68, 0], legF: [-L * 0.46, 0] };

/** Combat stance: crouched a little, leaning in, both fists up in front of the chest. */
const GH: P2 = [0, hs * 0.88];
const st: Pose = { ...P(GH, 14, [-30, 0.7], [-12, 0.64]), head: -10, ...FEET, rot: 0, sx: 1, sy: 1 };
const GH2: P2 = [0, hs * 0.86];

/** Air pose: knees drawn up a little, fists in front. */
const AIR_HIP: P2 = [0, hs];
const air: Pose = { ...P(AIR_HIP, 8, [-20, 0.72], [-45, 0.72]), head: -6, legN: [L * 0.3, L * 0.32], legF: [-L * 0.1, L * 0.16], rot: 0, sx: 1, sy: 1 };

/** The shared helpers in common.ts end their moves in the stock stance. Swap in the combat stance. */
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
function hand(f: Fighter): { x: number; y: number } {
  return f.world(f.joints.handN.x, f.joints.handN.y);
}

// ---------------------------------------------------------------- neutral special: the grenade

/** The pin comes out on frame 1 and the fuse runs 150 frames from then (UFD, SmashWiki). */
const FUSE = 150;
/** Pulling the pin takes 21 frames before he can throw (UFD: interruptible on frame 22). */
const PULL = 21;
/** At most two grenades at a time (SmashWiki). */
const MAX_GRENADES = 2;
// Walking speed while holding a grenade is not in the sources (approx): about 60% of his walk.
const HOLD_WALK = 0.53;

const grenadeBlast: BlastDef = {
  id: 'grenade',
  // 12 units on the first frame, 20 on the second (SmashWiki hitbox table).
  r: 12,
  r2: 20,
  frames: 2,
  // He gets hurt by his own grenade if he still holds it or stands too close (SmashWiki).
  self: true,
  hit: { dmg: 9, ang: 80, bkb: 60, kbg: 69, fx: 'fire', shieldDmg: -4.5 },
};

interface Nade {
  /** Still in the thrower's hand. */
  held: boolean;
  /** Falling speed on the last frame, to tell when it hits the floor. */
  lastVy: number;
}
const nades = new WeakMap<Projectile, Nade>();
/** The grenade each fighter holds right now. */
const inHand = new WeakMap<Fighter, Projectile>();
const HOLD_MOVES = new Set(['nspecial', 'grenadeFwd', 'grenadeBack']);

const grenadeTick = (p: Projectile, m: Match): void => {
  let n = nades.get(p);
  if (!n) {
    n = { held: false, lastVy: p.vy };
    nades.set(p, n);
  }
  if (p.dead) return;
  const o = p.owner;
  if (n.held) {
    if (o.state === 'attack' && HOLD_MOVES.has(o.moveId) && inHand.get(o) === p) {
      const at = hand(o);
      p.x = p.px = at.x;
      p.y = p.py = at.y;
      p.vx = p.vy = 0;
    } else {
      // Knocked out of the move: the grenade drops where it was.
      n.held = false;
      if (inHand.get(o) === p) inHand.delete(o);
      p.vx = o.vx * 0.5;
      p.vy = 0.3;
    }
  } else {
    // Each bounce on the floor loses most of its height, and it rolls to a stop (approx).
    const bounced = n.lastVy < -0.3 && p.vy === p.def.bounce;
    if (bounced) {
      p.vy = -n.lastVy * 0.4;
      p.vx *= 0.6;
    } else if (p.vy === p.def.bounce) p.vx *= 0.88;
  }
  n.lastVy = p.vy;
  if (p.life <= 1) {
    if (onScreen(p, m)) m.explode(o, p.x, p.y, grenadeBlast);
    p.dead = true;
    if (inHand.get(o) === p) inHand.delete(o);
  }
};

// Throw speeds are not in the sources (approx), set from SmashWiki's description: the plain throw
// lands under half of a flat stage away, the forward throw flies far and nearly flat, the back
// throw lobs it high so it lands just outside the blast.
const grenade: ProjectileDef = {
  id: 'grenade',
  r: 1.3,
  life: FUSE,
  speed: 1.7,
  ang: 40,
  gravity: 0.1,
  maxFall: 2.4,
  bounce: 0.02,
  noHit: true,
  look: 'bomb',
  color: '#3d4a33',
  hit: grenadeBlast.hit,
  tick: grenadeTick,
};
const THROW_FWD = { vx: 2.7, vy: 0.7 };
const THROW_BACK = { vx: 0.75, vy: 2.5 };

/** Swap the grenade in hand for the one this frame's throw just made, keeping the fuse that is left. */
function release(f: Fighter, m: Match, v?: { vx: number; vy: number }): void {
  const q = justShot(f, m, 'grenade');
  if (!q) return;
  nades.set(q, { held: false, lastVy: q.vy });
  const held = inHand.get(f);
  if (held && !held.dead) {
    q.life = held.life;
    q.x = q.px = held.x;
    q.y = q.py = held.y;
    held.dead = true;
  }
  inHand.delete(f);
  if (v) {
    q.vx = v.vx * f.facing;
    q.vy = v.vy;
  }
}

const pullScript: MoveScript = (f, frame, m) => {
  if (frame === 1) {
    if (ownOf(f, m, 'grenade').length >= MAX_GRENADES) {
      // Two grenades out already: nothing comes out.
      f.endMove();
      return;
    }
    m.spawnProjectile(f, grenade);
    const p = m.projectiles[m.projectiles.length - 1];
    p.vx = p.vy = 0;
    nades.set(p, { held: true, lastVy: 0 });
    inHand.set(f, p);
    return;
  }
  if (frame === PULL) {
    const held = inHand.get(f);
    if (held && !held.dead && f.input.special) {
      if (f.pressed('shield')) {
        // Shield drops the grenade at his feet.
        const n = nades.get(held);
        if (n) n.held = false;
        inHand.delete(f);
        held.vx = 0;
        held.vy = 0.3;
        f.endMove();
        return;
      }
      // Cooking: stay on this frame while special is held. He can walk, facing the same way.
      f.mf = PULL - 1;
      if (f.grounded) f.vx = clamp(f.input.x, -1, 1) * HOLD_WALK;
      return;
    }
    if (!held || held.dead) {
      // The grenade blew up in his hand.
      f.endMove();
      return;
    }
    const dx = f.input.x * f.facing;
    if (dx > 0.4) f.startMove('grenadeFwd', m);
    else if (dx < -0.4) f.startMove('grenadeBack', m);
    return;
  }
  if (frame === PULL + 8) release(f, m);
};

/** The CPU throws as soon as the pin is out: forward at long range, a lob up close. */
const pullSteer = (f: Fighter, _m: Match, o: Fighter | null): Partial<InputFrame> | null => {
  if (f.mf >= PULL || !o) return { special: false };
  const d = Math.abs(o.x - f.x);
  return { special: false, x: d > 60 ? f.facing : d < 18 ? -f.facing : 0 };
};

/** Hand cocked back at the shoulder, holding the grenade. */
const NB: P2 = [0, hs * 0.88];
const HOLD: Pose = { ...P(NB, 8, [150, 0.62], [-20, 0.7]), head: -6, ...FEET, face: 'focus' };

function throwMove(name: string, rel: number, len: number, v: { vx: number; vy: number }, arm: number, follow: number): MoveDef {
  return {
    name,
    special: true,
    len,
    drift: 0.6,
    hit: [],
    shoot: [[rel, grenade]],
    script: (f, frame, m) => {
      if (frame === rel) release(f, m, v);
    },
    anim: {
      keys: [
        { f: 0, p: HOLD },
        { f: rel - 3, p: { ...P(NB, -6, [arm + 40, 0.9], [-30, 0.7]), head: 4, ...FEET, face: 'focus' }, e: 'out' },
        { f: rel, p: { ...P([0.8, hs * 0.86], 18, [arm, 1.04], [-50, 0.7]), head: -10, ...LUNGE, face: 'shout' }, e: 'out' },
        { f: rel + 6, p: { ...P([0.8, hs * 0.86], 22, [follow, 0.95], [-50, 0.7]), face: 'focus' }, e: 'out' },
        { f: len, p: st, e: 'inOut' },
      ],
    },
  };
}

// ---------------------------------------------------------------- side special: the remote missile

/** The missile appears on frame 41; the start animation runs 47 frames (SmashWiki). */
const MISSILE_AT = 41;
const MISSILE_START = 47;
/** After the missile is gone he can act again 35 frames later (SmashWiki: interruptible on 36 of 41). */
const MISSILE_END = 35;
/** Shield lets go of the missile; he can act 27 frames later (UFD). */
const MISSILE_SHIELD_END = 27;
// Fuel, speeds and turn rate are not in the sources (approx).
const MISSILE_FUEL = 150;
const MISSILE_SLOW = 1.1;
const MISSILE_FAST = 2.5;
const MISSILE_ACCEL = 0.045;
const MISSILE_TURN = 3.6;
/** At this speed it counts as the strong missile (approx). */
const MISSILE_STRONG = 2.1;

const missileWeak: BlastDef = { id: 'missile', r: 9, frames: 1, hit: { dmg: 7, ang: 50, bkb: 50, kbg: 90, fx: 'fire' } };
const missileStrong: BlastDef = { id: 'missile', r: 13, frames: 1, hit: { dmg: 14, ang: 50, bkb: 75, kbg: 70, fx: 'fire' } };

interface Missile {
  /** Heading in degrees, in the shooter's frame (0 = the way he faces, 90 = up). */
  ang: number;
  speed: number;
  /** Stick up or down this frame, from the shooter. */
  steer: number;
  slow: boolean;
  dropped: boolean;
  face: 1 | -1;
}
const missiles = new WeakMap<Projectile, Missile>();
/** The missile each fighter is steering. */
const steering = new WeakMap<Fighter, Projectile>();

const missileTick = (p: Projectile, m: Match): void => {
  const s = missiles.get(p);
  if (!s) return;
  const o = p.owner;
  const strong = !s.dropped && s.speed >= MISSILE_STRONG;
  if (p.dead) {
    // Hit the stage or ran out of fuel.
    if (onScreen(p, m)) m.explode(o, p.x, p.y, strong ? missileStrong : missileWeak);
    return;
  }
  if (!s.dropped && !(o.state === 'attack' && o.moveId === 'sspecial' && steering.get(o) === p)) s.dropped = true;
  if (s.dropped) {
    // Let go: it stops pushing and falls.
    p.vx *= 0.96;
    p.vy = Math.max(p.vy - 0.1, -2.4);
  } else {
    s.ang += s.steer * MISSILE_TURN;
    s.speed = approach(s.speed, s.slow ? MISSILE_SLOW : MISSILE_FAST, MISSILE_ACCEL);
    const a = (s.ang * Math.PI) / 180;
    p.vx = Math.cos(a) * s.speed * s.face;
    p.vy = Math.sin(a) * s.speed;
  }
  if (m.touching(o, p.x, p.y, strong ? 3.5 : 2)) {
    m.explode(o, p.x, p.y, strong ? missileStrong : missileWeak);
    p.dead = true;
  }
};

const missile: ProjectileDef = {
  id: 'missile',
  r: 2,
  life: MISSILE_FUEL,
  speed: 1.0,
  ang: 0,
  noHit: true,
  look: 'shell',
  color: '#5a5e58',
  hit: missileStrong.hit,
  tick: missileTick,
};

const SS_LEN = MISSILE_AT + MISSILE_FUEL + MISSILE_END;

const missileScript: MoveScript = (f, frame, m) => {
  if (frame === MISSILE_AT) {
    const p = justShot(f, m, 'missile');
    if (!p) return;
    const at = f.world(f.joints.chest.x + 4, f.joints.chest.y + 1.5);
    p.x = p.px = at.x;
    p.y = p.py = at.y;
    missiles.set(p, { ang: 0, speed: 1.0, steer: 0, slow: false, dropped: false, face: f.facing });
    steering.set(f, p);
    return;
  }
  if (frame <= MISSILE_AT || frame >= SS_LEN - MISSILE_END) return;
  const p = steering.get(f);
  const s = p ? missiles.get(p) : undefined;
  if (!p || !s || p.dead || s.dropped) {
    steering.delete(f);
    f.mf = SS_LEN - MISSILE_END;
    return;
  }
  if (f.pressed('shield')) {
    f.consume('shield');
    s.dropped = true;
    steering.delete(f);
    f.mf = SS_LEN - MISSILE_SHIELD_END;
    return;
  }
  // Up and down turn it. Any tilt slows it; a free stick lets it fly fast (SmashWiki).
  const y = f.input.y;
  s.steer = Math.abs(y) > 0.3 ? sign(y) : 0;
  s.slow = Math.hypot(f.input.x, y) > 0.3;
};

/** The CPU flies the missile at the foe's middle. */
const missileSteer = (f: Fighter, _m: Match, o: Fighter | null): Partial<InputFrame> | null => {
  const p = steering.get(f);
  const s = p ? missiles.get(p) : undefined;
  if (!p || !s || !o) return { y: 0 };
  const dx = (o.x - p.x) * s.face;
  const dy = o.centerY() - p.y;
  let diff = (Math.atan2(dy, dx) * 180) / Math.PI - s.ang;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  return { x: 0, y: Math.abs(diff) > 5 ? sign(diff) : 0 };
};

// ---------------------------------------------------------------- up special: the rotor pack

/** Damage-based armor on frames 7-94 (UFD): 8.4% in a 1v1, after the 1v1 boost. */
const ROTOR_LEN = 94;
/** He can let go from frame 47 (UFD). */
const ROTOR_CANCEL = 47;
// The flight is not in the sources (approx): a slow climb of about 95 units that eases off at the end.
const ROTOR_RISE = 1.35;
const ROTOR_RISE_ACCEL = 0.09;
const ROTOR_EASE_FROM = 70;
const ROTOR_SIDE = 0.8;
const ROTOR_SIDE_ACCEL = 0.05;

/** The empty rotor keeps flying up after he lets go and hits whoever it meets (UFD: 6%). */
const rotor: ProjectileDef = {
  id: 'rotor',
  r: 3,
  life: 45,
  speed: 1.6,
  ang: 90,
  look: 'spark',
  color: '#8a949c',
  hit: { dmg: 6, ang: 42, bkb: 63, kbg: 17 },
};

function letGo(f: Fighter, m: Match): void {
  m.spawnProjectile(f, rotor);
  const p = m.projectiles[m.projectiles.length - 1];
  p.x = p.px = f.x;
  p.y = p.py = f.y + f.attrs.height + 2;
  p.vx = 0;
  f.endMove();
}

const rotorScript: MoveScript = (f, frame, m) => {
  if (frame === 1) {
    // Riding the rotor uses up the midair jump; he is not left helpless (SmashWiki).
    f.jumpsLeft = 0;
    f.fastFalling = false;
  }
  if (frame >= ROTOR_CANCEL && (f.pressed('attack') || f.pressed('shield') || f.pressed('smash') || f.input.y <= -0.65)) {
    // Let go. A buffered attack or air dodge comes out on the next frame.
    letGo(f, m);
    return;
  }
  if (frame >= ROTOR_LEN) {
    letGo(f, m);
    return;
  }
  if (frame < 5) {
    f.vx *= 0.85;
    f.vy = Math.max(f.vy, 0) * 0.5;
    return;
  }
  if (f.grounded) f.grounded = false;
  const top = frame < ROTOR_EASE_FROM ? ROTOR_RISE : ROTOR_RISE * 0.25;
  f.vy = approach(Math.max(f.vy, 0), top, ROTOR_RISE_ACCEL);
  f.vx = approach(f.vx, clamp(f.input.x, -1, 1) * ROTOR_SIDE, ROTOR_SIDE_ACCEL);
  if (frame % 10 === 5) m.emit({ t: 'sfx', v: f.id, x: f.x, y: f.y, name: 'whirl' });
};

/**
 * The CPU rides the rotor toward the ledge. Below the stage top it aims just outside the edge so the
 * ledge catches it; above the top it drifts in and lets go once it is over the stage.
 */
const rotorSteer = (f: Fighter, m: Match): Partial<InputFrame> | null => {
  const [x1, x2] = m.stage.mainEdges();
  const top = m.stage.def.solids[0].top;
  const side = f.x < (x1 + x2) / 2 ? -1 : 1;
  const edge = side < 0 ? x1 : x2;
  const beyond = (f.x - edge) * side;
  if (f.y < top + 4) {
    const d = edge + side * (f.attrs.width + 1.5) - f.x;
    return { x: Math.abs(d) > 1.5 ? sign(d) : 0, y: 0 };
  }
  if (beyond < -6 && f.mf >= ROTOR_CANCEL) return { x: 0, y: -1 };
  return { x: -side, y: 0 };
};

/** Arms straight up, holding the rotor's grips; legs hanging. */
const FLY: Pose = { ...P(AIR_HIP, -4, [56, 1.04], [114, 1.04]), head: 6, legN: [L * 0.1, 0.2], legF: [-L * 0.06, 0.1], rot: 0, sx: 1, sy: 1 };
function rotorMove(): MoveDef {
  const keys: { f: number; p: Pose; e?: 'out' | 'inOut' }[] = [];
  for (let f = 10, i = 0; f <= ROTOR_LEN; f += 8, i++) keys.push({ f, p: { ...FLY, hip: [0, hs + (i % 2 ? -0.15 : 0.15)], face: 'focus' }, e: 'inOut' });
  return {
    name: 'Rotor Pack',
    special: true,
    len: ROTOR_LEN,
    oncePerAir: true,
    ledgeFrom: 1,
    gravity: 0,
    drift: 0,
    edgeStop: false,
    landLag: 4,
    armor: { f: [7, 94], max: 8.4 },
    script: rotorScript,
    cpuSteer: rotorSteer,
    hit: [],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 4, p: { ...P(GH, 4, [60, 0.9], [70, 0.9]), head: -4, ...FEET, face: 'focus' }, e: 'out' },
        { f: 7, p: { ...FLY, face: 'focus' }, e: 'out' },
        ...keys,
      ],
    },
  };
}

// ---------------------------------------------------------------- down special: the sticky charge

/** Planted on frame 9; it goes off by itself after 1600 frames (KH). */
const C4_AT = 9;
const C4_LIFE = 1600;
/** The second press sets it off on frame 25 of the remote move (UFD). */
const C4_BOOM = 25;
const c4Blast: BlastDef = {
  id: 'c4',
  r: 17,
  // Active 25-27.
  frames: 3,
  // It hurts him too, which lets him blast himself back up (SmashWiki).
  self: true,
  hit: { dmg: 17, ang: 80, bkb: 40, kbg: 90, fx: 'fire' },
};

interface Charge {
  /** The fighter it is stuck to, and where on them. */
  on: Fighter | null;
  ox: number;
  oy: number;
}
const charges = new WeakMap<Projectile, Charge>();

const c4Tick = (p: Projectile, m: Match): void => {
  const c = charges.get(p);
  if (!c || p.dead) return;
  if (c.on) {
    const v = c.on;
    if (v.state === 'dead' || v.state === 'respawn') {
      // Gone with the fighter it was stuck to.
      p.dead = true;
      return;
    }
    p.x = p.px = v.x + c.ox;
    p.y = p.py = v.y + c.oy;
    p.vx = p.vy = 0;
    p.life = Math.max(p.life, 2);
  } else if (p.vy === p.def.bounce) p.vx = 0;
  if (p.life <= 1) {
    if (onScreen(p, m)) m.explode(p.owner, p.x, p.y, c4Blast);
    p.dead = true;
  }
};

const c4: ProjectileDef = {
  id: 'c4',
  r: 1.2,
  life: C4_LIFE,
  speed: 0,
  gravity: 0.12,
  maxFall: 2.6,
  bounce: 0.01,
  noHit: true,
  look: 'bomb',
  color: '#4b4f3c',
  hit: c4Blast.hit,
  tick: c4Tick,
};

const plantScript: MoveScript = (f, frame, m) => {
  if (frame === 1 && ownOf(f, m, 'c4').length) {
    // One charge is out: this press sets it off.
    f.startMove('dspecialDet', m);
    return;
  }
  if (frame !== C4_AT) return;
  m.spawnProjectile(f, c4);
  const p = m.projectiles[m.projectiles.length - 1];
  p.x = p.px = f.x + f.facing * 2.5;
  p.y = p.py = f.y + c4.r + 0.1;
  p.vx = p.vy = 0;
  // Planted next to a foe, it sticks to them instead (SmashWiki).
  const v = m.touching(f, p.x, f.y + 5, 4);
  charges.set(p, v ? { on: v, ox: p.x - v.x, oy: 5 } : { on: null, ox: 0, oy: 0 });
};

const detonateScript: MoveScript = (f, frame, m) => {
  if (frame !== C4_BOOM) return;
  for (const p of ownOf(f, m, 'c4')) {
    if (onScreen(p, m)) m.explode(f, p.x, p.y, c4Blast);
    p.dead = true;
  }
};

// ---------------------------------------------------------------- up smash: the mortar

/** Shell fired on frame 35. Uncharged it flies 66 frames and lands in front of him (SmashWiki). */
const MORTAR_AT = 35;
const MORTAR_FLIGHT = 66;
const MORTAR_G = 0.11;
// Charging does not add damage; it fires the shell faster and higher (SmashWiki). The speed gain is a guess.
const MORTAR_CHARGE_SPEED = 0.5;
const mortarBlast: BlastDef = {
  id: 'mortar',
  r: 12,
  // Active 101-104 uncharged: 4 frames. It never hurts him (SmashWiki).
  frames: 4,
  hit: { dmg: 14, ang: 65, bkb: 87, kbg: 60, fx: 'fire' },
};
const mortarTick = (p: Projectile, m: Match): void => {
  if (p.dead) {
    // Hit the floor or ran out of time.
    if (onScreen(p, m)) m.explode(p.owner, p.x, p.y, mortarBlast);
    return;
  }
  // The shell's nose sets it off on any foe it touches (the "detector", 3.5 units).
  if (m.touching(p.owner, p.x, p.y, 3.5)) {
    m.explode(p.owner, p.x, p.y, mortarBlast);
    p.dead = true;
  }
};
const mortar: ProjectileDef = {
  id: 'mortar',
  r: 1.6,
  // The detector can last up to 300 frames (SmashWiki).
  life: 300,
  speed: 0,
  gravity: MORTAR_G,
  maxFall: 4,
  noHit: true,
  look: 'shell',
  color: '#4c5248',
  hit: mortarBlast.hit,
  tick: mortarTick,
};
const mortarScript: MoveScript = (f, frame, m) => {
  if (frame !== MORTAR_AT) return;
  m.spawnProjectile(f, mortar);
  const p = m.projectiles[m.projectiles.length - 1];
  const k = clamp(f.chargeFrames / 60, 0, 1);
  p.x = p.px = f.x + f.facing * 1.5;
  p.y = p.py = f.y + 9;
  p.vy = ((MORTAR_G * MORTAR_FLIGHT) / 2) * (1 + MORTAR_CHARGE_SPEED * k);
  // Lands about 12 units in front (approx).
  p.vx = (f.facing * 12) / MORTAR_FLIGHT;
};

// ---------------------------------------------------------------- the CPU's own plays

/**
 * Set off the charge when the foe stands in the blast and he does not. Plant a charge when the foe is
 * far away. Fire the missile at a foe who is off the stage or very far.
 */
const tactic = (f: Fighter, m: Match, o: Fighter, roll: () => number): Partial<InputFrame> | null => {
  if (!f.grounded || o.state === 'respawn' || o.state === 'dead') return null;
  const [x1, x2] = m.stage.mainEdges();
  const top = m.stage.def.solids[0].top;
  // Step away from his own grenade or charge when it is about to go off by itself.
  for (const p of [...ownOf(f, m, 'grenade'), ...ownOf(f, m, 'c4')]) {
    if (nades.get(p)?.held || charges.get(p)?.on) continue;
    const r = p.def.id === 'c4' ? c4Blast.r : grenadeBlast.r2 ?? grenadeBlast.r;
    const away = sign(f.x - p.x) || 1;
    if (p.life < 45 && Math.hypot(f.x - p.x, f.centerY() - p.y) < r + 6 && f.x + away * 12 > x1 && f.x + away * 12 < x2) return { x: away };
  }
  const bomb = ownOf(f, m, 'c4')[0];
  if (bomb) {
    const me = Math.hypot(f.x - bomb.x, f.centerY() - bomb.y);
    const them = Math.hypot(o.x - bomb.x, o.centerY() - bomb.y);
    if (them < c4Blast.r && me > c4Blast.r + 7 && !o.isIntangible()) return { special: true, y: -1, x: 0 };
  } else if (Math.abs(o.x - f.x) > 45 && f.x > x1 + 12 && f.x < x2 - 12 && roll() < 0.025) {
    return { special: true, y: -1, x: 0 };
  }
  const off = o.x < x1 - 2 || o.x > x2 + 2 || o.y < top - 4;
  const far = Math.abs(o.x - f.x);
  if ((off && far > 25 && roll() < 0.06) || (far > 85 && roll() < 0.008)) return { special: true, x: sign(o.x - f.x), y: 0 };
  return null;
};

// ---------------------------------------------------------------- hip positions reused by a move's keys

const J1: P2 = [0.8, hs * 0.88];
const FT: P2 = [1.0, hs * 0.92];
const FT2: P2 = [1.6, hs * 0.84];
const UT: P2 = [-0.6, hs * 0.94];
const DT: P2 = [-1.0, L * 0.46];
const DA: P2 = [1.6, hs * 0.8];
const KN: P2 = [-0.6, L * 0.62];
const DS: P2 = [0, L * 0.52];
const PL: P2 = [0.4, L * 0.55];

const grabs = restanceAll(standardGrabs(rig, { grab: [8, 35], dash: [11, 43], pummelDmg: 1.3 }));
const throws = restanceAll(
  standardThrows(rig, {
    f: { f: 21, faf: 40, dmg: 9, ang: 40, bkb: 60, kbg: 65 },
    // Ultimate's angle 140 is backward and up: 40 degrees behind him.
    b: { f: 20, faf: 31, dmg: 9, ang: 40, bkb: 65, kbg: 65 },
    u: { f: 23, faf: 48, dmg: 4, ang: 90, bkb: 55, kbg: 130 },
    // Ultimate lays the foe on the floor. This engine cannot: a weak pop straight up instead (approx).
    d: { f: 35, faf: 42, dmg: 9, ang: 90, bkb: 50, kbg: 30 },
  }),
);

const moves: Record<string, MoveDef> = {
  // ---------------------------------------------------------------- ground
  jab1: {
    name: 'Jab',
    len: 15,
    chain: [{ into: 'jab2', from: 6, to: 15, on: 'attack' }],
    hit: [
      // Hitbox places from the SmashWiki table, measured from his feet.
      hb([3, 4], { x: 5.5, y: 10.8, r: 1.9, dmg: 2.5, ang: 361, bkb: 25, kbg: 25 }),
      hb([3, 4], { x: 7.5, y: 10.6, r: 2.1, dmg: 2.5, ang: 361, bkb: 20, kbg: 25 }),
      hb([3, 4], { x: 9.8, y: 10.4, r: 2.3, dmg: 2.5, ang: 180, bkb: 26, kbg: 20 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 2, p: { ...P(J1, 16, [-20, 0.6], [-14, 0.62]), head: -12, ...FEET, face: 'focus' }, e: 'out' },
        { f: 3, p: { ...P(J1, 18, [2, 1.05], [-16, 0.6]), head: -14, legN: [L * 0.5, 0], face: 'focus' }, e: 'out' },
        { f: 7, p: { face: 'focus' } },
        { f: 15, p: st, e: 'inOut' },
      ],
    },
  },
  jab2: {
    name: 'Jab',
    len: 24,
    chain: [{ into: 'jab3', from: 7, to: 24, on: 'attack' }],
    hit: [
      hb([4, 5], { x: 4.0, y: 10.0, r: 2.6, dmg: 2.5, ang: 361, bkb: 28, kbg: 25 }),
      hb([4, 5], { x: 6.5, y: 10.0, r: 2.6, dmg: 2.5, ang: 361, bkb: 25, kbg: 25 }),
      hb([4, 5], { x: 9.2, y: 10.0, r: 3.2, dmg: 2.5, ang: 361, bkb: 25, kbg: 25 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { ...P(J1, 18, [2, 1.0], [-16, 0.6]), legN: [L * 0.5, 0], legF: [-L * 0.36, 0] } },
        { f: 2, p: { ...P(J1, 16, [-30, 0.6], [-10, 0.6]), head: -12, face: 'focus' }, e: 'out' },
        { f: 4, p: { ...P(J1, 22, [-36, 0.62], [0, 1.05]), head: -16, legN: [L * 0.55, 0], face: 'shout' }, e: 'out' },
        { f: 9, p: { face: 'focus' } },
        { f: 24, p: st, e: 'inOut' },
      ],
    },
  },
  jab3: {
    name: 'Side Kick',
    len: 46,
    hit: [
      hb([8, 9], { x: 4.0, y: 11.5, r: 3.3, dmg: 6, ang: 361, bkb: 70, kbg: 58 }),
      hb([8, 9], { x: 7.8, y: 11.2, r: 3.8, dmg: 6, ang: 361, bkb: 70, kbg: 58 }),
      hb([8, 9], { x: 13.0, y: 10.8, r: 4.3, dmg: 6, ang: 361, bkb: 70, kbg: 58, sweet: true }),
    ],
    trail: { bone: 'footN', f: [7, 10], width: 2.6 },
    anim: {
      keys: [
        { f: 0, p: { ...P(J1, 22, [-36, 0.62], [0, 1.0]) } },
        { f: 5, p: { ...P(J1, -6, [-60, 0.6], [-40, 0.6]), head: 4, legN: K(J1, -30, 0.55), legF: [-L * 0.3, 0], face: 'focus' }, e: 'out' },
        { f: 8, p: { ...P(J1, -24, [-120, 0.7], [-60, 0.65]), head: 18, legN: K(J1, 32, 1.06), legF: [-L * 0.28, 0], face: 'shout' }, e: 'out' },
        { f: 14, p: { face: 'shout' } },
        { f: 30, p: { ...P(J1, -6, [-60, 0.6], [-40, 0.6]), legN: K(J1, -50, 0.7) }, e: 'inOut' },
        { f: 46, p: st, e: 'inOut' },
      ],
    },
  },
  ftilt: {
    name: 'Knee',
    len: 31,
    chain: [{ into: 'ftilt2', from: 10, to: 31, on: 'attack' }],
    hit: [
      // One spot, two launches: up and away for foes in the air, lower for foes on the ground.
      hb([4, 5], { bone: 'kneeN', r: 4.5, dmg: 4, ang: 78, bkb: 42, kbg: 10, onlyAir: true }),
      hb([4, 5], { bone: 'kneeN', r: 4.5, dmg: 4, ang: 65, bkb: 20, kbg: 10, onlyGround: true }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 2, p: { ...P(FT, 4, [-50, 0.7], [-30, 0.68]), head: -6, ...FEET, face: 'focus' }, e: 'out' },
        { f: 4, p: { ...P(FT, -4, [-70, 0.7], [-50, 0.7]), head: -2, legN: [FT[0] + 3.6, FT[1] - 2.6], legF: [-L * 0.3, 0], face: 'shout' }, e: 'out' },
        { f: 9, p: { face: 'focus' } },
        { f: 31, p: st, e: 'inOut' },
      ],
    },
  },
  ftilt2: {
    name: 'Hammer Fists',
    len: 39,
    hit: [
      hb([8, 8], { x: 4.0, y: 8.5, r: 4.5, dmg: 9, ang: 361, bkb: 85, kbg: 62 }),
      hb([8, 8], { x: 10.0, y: 10.0, r: 6.0, dmg: 11, ang: 361, bkb: 85, kbg: 62, onlyAir: true, sweet: true }),
      hb([8, 8], { x: 10.0, y: 10.0, r: 6.0, dmg: 10, ang: 361, bkb: 85, kbg: 62, onlyGround: true, sweet: true }),
    ],
    trail: { bone: 'handN', f: [6, 9], width: 2.6 },
    anim: {
      keys: [
        { f: 0, p: { ...P(FT, -4, [-70, 0.7], [-50, 0.7]), legN: [FT[0] + 3.6, FT[1] - 2.6], legF: [-L * 0.3, 0] } },
        { f: 5, p: { ...P(FT, -10, [110, 0.95], [104, 0.92]), head: 6, ...FEET, face: 'focus' }, e: 'out' },
        { f: 8, p: { ...P(FT2, 30, [-6, 1.05], [-2, 1.02]), head: -18, ...LUNGE, face: 'shout' }, e: 'in' },
        { f: 14, p: { face: 'shout' } },
        { f: 39, p: st, e: 'inOut' },
      ],
    },
  },
  utilt: {
    name: 'High Kick',
    len: 37,
    hit: [
      // The kick sweeps from low in front to straight overhead: three places on frames 6, 7 and 8.
      hb([6, 6], { x: 7.0, y: 6.0, r: 3.5, dmg: 14.5, ang: 95, bkb: 65, kbg: 82 }),
      hb([6, 6], { x: 4.0, y: 4.0, r: 2.5, dmg: 14.5, ang: 95, bkb: 65, kbg: 82 }),
      hb([7, 7], { bone: 'footN', r: 4.6, dmg: 14.5, ang: 95, bkb: 65, kbg: 82, sweet: true }),
      hb([7, 7], { bone: 'kneeN', r: 3.0, dmg: 14.5, ang: 95, bkb: 65, kbg: 82 }),
      hb([8, 8], { bone: 'footN', r: 5.0, dmg: 14.5, ang: 95, bkb: 65, kbg: 82, sweet: true }),
      hb([8, 8], { bone: 'kneeN', r: 3.0, dmg: 14.5, ang: 95, bkb: 65, kbg: 82 }),
      // Late (9-13).
      hb([9, 13], { bone: 'footN', r: 5.0, dmg: 13.5, ang: 95, bkb: 50, kbg: 88 }),
      hb([9, 13], { bone: 'kneeN', r: 3.0, dmg: 13.5, ang: 95, bkb: 50, kbg: 88 }),
    ],
    trail: { bone: 'footN', f: [5, 10], width: 3 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 4, p: { ...P(UT, 0, [-60, 0.7], [-40, 0.7]), head: -4, legN: K(UT, -50, 0.8), legF: [-L * 0.3, 0], face: 'focus' }, e: 'out' },
        { f: 6, p: { ...P(UT, -8, [-80, 0.7], [-60, 0.7]), head: 0, legN: K(UT, -6, 1.05), face: 'shout' }, e: 'out' },
        { f: 7, p: { ...P(UT, -18, [-100, 0.7], [-80, 0.7]), head: 6, legN: K(UT, 50, 1.06), face: 'shout' }, e: 'out' },
        { f: 8, p: { ...P(UT, -24, [-110, 0.7], [-90, 0.7]), head: 8, legN: K(UT, 82, 1.06), face: 'shout' }, e: 'out' },
        { f: 13, p: { face: 'shout' } },
        { f: 24, p: { ...P(UT, -6, [-70, 0.7], [-50, 0.7]), legN: K(UT, -40, 0.7) }, e: 'inOut' },
        { f: 37, p: st, e: 'inOut' },
      ],
    },
  },
  dtilt: {
    name: 'Low Sweep',
    len: 30,
    hit: [
      // A long low kick: clean on frame 6, then slightly shorter on frame 7.
      hb([6, 6], { x: 13.0, y: 2.3, r: 4.0, dmg: 12, ang: 80, bkb: 60, kbg: 62, sweet: true }),
      hb([6, 6], { x: 9.0, y: 2.3, r: 3.8, dmg: 12, ang: 75, bkb: 60, kbg: 62 }),
      hb([6, 6], { x: 5.5, y: 2.3, r: 3.5, dmg: 12, ang: 70, bkb: 60, kbg: 62 }),
      hb([7, 7], { x: 11.0, y: 2.3, r: 4.2, dmg: 12, ang: 80, bkb: 60, kbg: 62 }),
      hb([7, 7], { x: 6.0, y: 2.3, r: 4.0, dmg: 12, ang: 75, bkb: 60, kbg: 62 }),
      hb([7, 7], { x: 3.5, y: 2.3, r: 3.5, dmg: 12, ang: 70, bkb: 60, kbg: 62 }),
    ],
    trail: { bone: 'footN', f: [5, 8], width: 2.6 },
    anim: {
      keys: [
        { f: 0, p: cr },
        { f: 4, p: { ...P(DT, 30, [-80, 0.8], [-100, 0.7]), head: -14, legN: K(DT, -40, 0.75), legF: [-L * 0.5, 0], face: 'focus' }, e: 'out' },
        { f: 6, p: { ...P([3.4, L * 0.36], -26, [-150, 0.85], [-120, 0.9]), head: 14, legN: K([3.4, L * 0.36], -4, 1.06), legF: [0.2, 0], face: 'shout' }, e: 'out' },
        { f: 12, p: { face: 'focus' } },
        { f: 30, p: cr, e: 'inOut' },
      ],
    },
  },
  dashAttack: {
    name: 'Dive Ram',
    len: 41,
    traction: 0.7,
    vel: [{ f: 1, vx: 1.6, set: true }],
    hit: [
      hb([5, 8], { bone: 'neck', x: 1.9, r: 4.5, dmg: 11, ang: 45, bkb: 95, kbg: 45, sweet: true }),
      hb([5, 8], { x: 4.0, y: 5.0, r: 3.0, dmg: 9, ang: 45, bkb: 95, kbg: 45 }),
      // Late (9-12).
      hb([9, 12], { bone: 'neck', x: 1.9, r: 4.5, dmg: 8, ang: 110, bkb: 40, kbg: 75, group: 1 }),
      hb([9, 12], { x: 4.0, y: 5.0, r: 3.0, dmg: 6, ang: 110, bkb: 40, kbg: 75, group: 1 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { ...st, torso: 22 } },
        { f: 3, p: { ...P(DA, 30, [-120, 0.8], [-130, 0.8]), head: -10, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 5, p: { ...P(DA, 62, [-150, 0.9], [-160, 0.9]), head: -30, ...LUNGE, face: 'shout' }, e: 'out' },
        { f: 12, p: { face: 'shout' } },
        { f: 28, p: { ...P(DA, 30, [-60, 0.8], [-40, 0.7]), head: -10, ...WIDE }, e: 'inOut' },
        { f: 41, p: st, e: 'inOut' },
      ],
    },
  },
  fsmash: {
    name: 'Launcher',
    len: 73,
    charge: { f: 38 },
    hit: [
      // The rocket bursts 16 units ahead: a big blast for foes in the air, a smaller one at floor level.
      hb([41, 43], { x: 16, y: 3, r: 12, dmg: 22, ang: 361, bkb: 66, kbg: 75, fx: 'fire', onlyAir: true, sweet: true }),
      hb([41, 43], { x: 16, y: 3, r: 7, dmg: 22, ang: 361, bkb: 66, kbg: 75, fx: 'fire', onlyGround: true, sweet: true }),
    ],
    script: (f, frame, m) => {
      // The blast shows whether it hits or not.
      if (frame !== 41) return;
      const at = f.world(16, 3);
      m.emit({ t: 'blast', v: f.id, x: at.x, y: at.y, r: 9 });
      m.emit({ t: 'sfx', v: f.id, x: at.x, y: at.y, name: 'boom' });
    },
    anim: {
      keys: [
        { f: 0, p: st },
        // Drop to one knee and shoulder the tube.
        { f: 12, p: { ...P(KN, 4, [8, 0.62], [-6, 0.5]), head: -2, legN: [L * 0.48, 0], legF: [-L * 0.62, 0.3], face: 'focus' }, e: 'out' },
        { f: 38, p: { ...P(KN, 6, [6, 0.6], [-8, 0.48]), head: 0, face: 'closed' }, e: 'inOut' },
        // Fire: the kick of the launch rocks him back.
        { f: 41, p: { ...P(KN, -10, [14, 0.6], [-2, 0.5]), head: 6, sx: 0.97, face: 'shout' }, e: 'out' },
        { f: 50, p: { sx: 1, face: 'shout' } },
        { f: 62, p: { ...P(KN, 4, [-20, 0.6], [-30, 0.5]), face: 'focus' }, e: 'inOut' },
        { f: 73, p: st, e: 'inOut' },
      ],
    },
  },
  usmash: {
    name: 'Mortar',
    len: 54,
    charge: { f: 24 },
    hit: [
      // Setting the mortar down knocks a foe in the air up into the shell's path (aerial foes only).
      hb([11, 12], { x: 1.0, y: 5.0, r: 5.0, dmg: 4, ang: 96, bkb: 0, fkb: 120, kbg: 100, onlyAir: true }),
      hb([11, 12], { x: 7.0, y: 5.0, r: 5.0, dmg: 4, ang: 96, bkb: 0, fkb: 120, kbg: 100, onlyAir: true }),
    ],
    script: mortarScript,
    sfx: [[MORTAR_AT, 'boost']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 8, p: { ...P(DS, 30, [-40, 0.9], [-60, 0.85]), head: -14, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 11, p: { ...P(DS, 18, [-60, 1.0], [-70, 0.95]), head: -10, face: 'shout' }, e: 'out' },
        { f: 24, p: { ...P(DS, 22, [-64, 1.0], [-74, 0.95]), head: -8, face: 'focus' }, e: 'inOut' },
        // The shell goes off: he ducks his head.
        { f: 35, p: { ...P(DS, 30, [-70, 1.0], [-80, 0.95]), head: -20, sy: 0.96, face: 'closed' }, e: 'out' },
        { f: 42, p: { sy: 1, face: 'focus' } },
        { f: 54, p: st, e: 'inOut' },
      ],
    },
  },
  dsmash: {
    name: 'Split Sweep',
    len: 44,
    charge: { f: 5 },
    hit: [
      // Front kick low along the floor, then a stronger kick behind.
      hb([8, 10], { bone: 'footN', r: 4.0, dmg: 12, ang: 25, bkb: 30, kbg: 87, sweet: true }),
      hb([8, 10], { bone: 'kneeN', r: 3.3, dmg: 12, ang: 25, bkb: 30, kbg: 87 }),
      hb([20, 22], { bone: 'footF', r: 4.0, dmg: 14, ang: 20, bkb: 30, kbg: 88, dir: 'back', group: 1, sweet: true }),
      hb([20, 22], { bone: 'kneeF', r: 3.3, dmg: 14, ang: 20, bkb: 30, kbg: 88, dir: 'back', group: 1 }),
    ],
    trail: { bone: 'footN', f: [7, 11], width: 2.6 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 5, p: { ...P(DS, 30, [-90, 0.85], [-100, 0.8]), head: -14, legN: K(DS, -60, 0.7), legF: [-L * 0.4, 0], face: 'focus' }, e: 'out' },
        { f: 8, p: { ...P(DS, 34, [-95, 0.95], [-110, 0.85]), head: -18, legN: K(DS, -12, 1.06), face: 'shout' }, e: 'out' },
        { f: 12, p: { face: 'shout' } },
        { f: 17, p: { ...P(DS, 30, [-80, 0.9], [-100, 0.85]), head: -14, legN: [L * 0.4, 0], legF: K(DS, -120, 0.7, 'F'), face: 'focus' }, e: 'inOut' },
        { f: 20, p: { ...P(DS, 34, [-70, 0.95], [-90, 0.9]), head: -16, legN: [L * 0.45, 0], legF: K(DS, -170, 1.06, 'F'), face: 'shout' }, e: 'out' },
        { f: 26, p: { face: 'shout' } },
        { f: 44, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- air
  nair: {
    name: 'Spin Kicks',
    air: true,
    len: 59,
    landLag: 16,
    autoCancel: [4, 49],
    hit: [
      // Three quick kicks that carry the foe along, then a big one.
      ...[10, 18, 26].flatMap((a, i) => [
        hb([a, a + 1], { x: 4, y: i ? 9 : 7, r: 4, dmg: 3, ang: 90, bkb: 0, kbg: 100, fkb: 50, link: true, group: i }),
        hb([a, a + 1], { x: 11, y: i ? 9 : 7, r: 4, dmg: 3, ang: 90, bkb: 0, kbg: 100, fkb: 50, link: true, group: i }),
      ]),
      hb([36, 38], { x: 7, y: 11, r: 7.5, dmg: 12, ang: 361, bkb: 25, kbg: 90, group: 3, sweet: true }),
    ],
    trail: { bone: 'footN', f: [9, 39], width: 2.4 },
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 8, p: { ...P(AIR_HIP, -4, [-40, 0.7], [-60, 0.7]), head: 2, legN: K(AIR_HIP, -60, 0.6), legF: [-L * 0.1, L * 0.2], face: 'focus' }, e: 'out' },
        { f: 10, p: { legN: K(AIR_HIP, 10, 1.04), face: 'shout' }, e: 'out' },
        { f: 14, p: { legN: K(AIR_HIP, -60, 0.6), legF: K(AIR_HIP, -20, 0.7, 'F') }, e: 'inOut' },
        { f: 18, p: { legN: [L * 0.1, L * 0.3], legF: K(AIR_HIP, 20, 1.04, 'F'), face: 'shout' }, e: 'out' },
        { f: 22, p: { legN: K(AIR_HIP, -50, 0.6), legF: K(AIR_HIP, -60, 0.6, 'F') }, e: 'inOut' },
        { f: 26, p: { legN: K(AIR_HIP, 20, 1.04), legF: [-L * 0.1, L * 0.2], face: 'shout' }, e: 'out' },
        { f: 32, p: { ...P(AIR_HIP, -10, [-60, 0.7], [-80, 0.7]), legN: K(AIR_HIP, -70, 0.55), face: 'focus' }, e: 'inOut' },
        { f: 36, p: { ...P(AIR_HIP, -24, [-120, 0.7], [-90, 0.7]), head: 12, legN: K(AIR_HIP, 34, 1.06), face: 'shout' }, e: 'out' },
        { f: 42, p: { face: 'shout' } },
        { f: 59, p: air, e: 'inOut' },
      ],
    },
  },
  fair: {
    name: 'Heel Drop',
    air: true,
    len: 69,
    landLag: 19,
    autoCancel: [4, 62],
    hit: [
      // The heel and shin drive foes straight down; the thigh pops them up.
      hb([23, 26], { bone: 'footN', r: 4.5, dmg: 15, ang: 269, bkb: 35, kbg: 90, sweet: true }),
      hb([23, 26], { bone: 'kneeN', r: 5.5, dmg: 15, ang: 269, bkb: 35, kbg: 90 }),
      hb([23, 26], { bone: 'hip', x: 1.5, r: 4.7, dmg: 14, ang: 80, bkb: 35, kbg: 90 }),
    ],
    trail: { bone: 'footN', f: [21, 27], width: 3 },
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 16, p: { ...P(AIR_HIP, -16, [-120, 0.7], [-100, 0.7]), head: 8, legN: K(AIR_HIP, 84, 1.04), legF: [-L * 0.1, L * 0.1], face: 'focus' }, e: 'out' },
        { f: 22, p: { ...P(AIR_HIP, -18, [-130, 0.7], [-110, 0.7]), head: 10, legN: K(AIR_HIP, 70, 1.05), face: 'focus' }, e: 'inOut' },
        { f: 23, p: { ...P(AIR_HIP, 6, [-110, 0.7], [-90, 0.7]), head: -2, legN: K(AIR_HIP, 20, 1.05), face: 'shout' }, e: 'out' },
        { f: 26, p: { ...P(AIR_HIP, 20, [-90, 0.7], [-70, 0.7]), head: -10, legN: K(AIR_HIP, -40, 1.05), face: 'shout' }, e: 'out' },
        { f: 40, p: { face: 'focus' } },
        { f: 69, p: air, e: 'inOut' },
      ],
    },
  },
  bair: {
    name: 'Back Kick',
    air: true,
    len: 42,
    landLag: 19,
    autoCancel: [1, 39],
    hit: [
      hb([7, 9], { x: -10, y: 4, r: 5.4, dmg: 16, ang: 361, bkb: 43, kbg: 72, dir: 'back', sweet: true }),
      hb([7, 9], { x: -4, y: 3, r: 4.5, dmg: 14, ang: 361, bkb: 42, kbg: 72, dir: 'back' }),
      // Late (10-26).
      hb([10, 26], { x: -10, y: 4, r: 5.0, dmg: 10, ang: 361, bkb: 25, kbg: 85, dir: 'back', group: 1 }),
      hb([10, 26], { x: -4, y: 3, r: 4.3, dmg: 9, ang: 361, bkb: 25, kbg: 85, dir: 'back', group: 1 }),
    ],
    trail: { bone: 'footN', f: [6, 12], width: 3 },
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 5, p: { ...P(AIR_HIP, 20, [-60, 0.7], [-80, 0.7]), head: -12, legN: [L * 0.3, L * 0.5], legF: [L * 0.2, L * 0.5], face: 'focus' }, e: 'out' },
        { f: 7, p: { ...P(AIR_HIP, 40, [-40, 0.7], [-60, 0.7]), head: -24, legN: K(AIR_HIP, -168, 1.05), legF: K(AIR_HIP, -176, 1.05, 'F'), face: 'shout' }, e: 'out' },
        { f: 26, p: { face: 'shout' } },
        { f: 34, p: { ...air, torso: 18 }, e: 'inOut' },
        { f: 42, p: air, e: 'inOut' },
      ],
    },
  },
  uair: {
    name: 'Rising Kick',
    air: true,
    len: 47,
    landLag: 15,
    autoCancel: [5, 35],
    hit: [
      hb([10, 12], { x: 1, y: 13.5, r: 3.7, dmg: 14, ang: 80, bkb: 65, kbg: 72 }),
      hb([10, 12], { x: 1, y: 16.2, r: 3.7, dmg: 14, ang: 80, bkb: 65, kbg: 72 }),
      hb([10, 12], { x: 1, y: 18.8, r: 3.7, dmg: 14, ang: 80, bkb: 65, kbg: 72, sweet: true }),
      // Late (13-23).
      hb([13, 23], { x: 1, y: 13.5, r: 3.7, dmg: 10, ang: 70, bkb: 10, kbg: 95, group: 1 }),
      hb([13, 23], { x: 1, y: 16.2, r: 3.7, dmg: 10, ang: 70, bkb: 10, kbg: 95, group: 1 }),
      hb([13, 23], { x: 1, y: 18.8, r: 3.7, dmg: 10, ang: 70, bkb: 10, kbg: 95, group: 1 }),
    ],
    trail: { bone: 'footN', f: [9, 14], width: 3 },
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 7, p: { ...P(AIR_HIP, 16, [-60, 0.7], [-80, 0.7]), head: -10, legN: K(AIR_HIP, -40, 0.6), face: 'focus' }, e: 'out' },
        { f: 10, p: { ...P([0.4, AIR_HIP[1] + 2.6], -62, [-150, 0.8], [-120, 0.8]), head: 34, legN: K([0.4, AIR_HIP[1] + 2.6], 86, 1.06), legF: K([0.4, AIR_HIP[1] + 2.6], 8, 0.62, 'F'), face: 'shout' }, e: 'out' },
        { f: 23, p: { face: 'shout' } },
        { f: 34, p: { ...air, torso: 0 }, e: 'inOut' },
        { f: 47, p: air, e: 'inOut' },
      ],
    },
  },
  dair: {
    name: 'Stomp Drill',
    air: true,
    len: 59,
    landLag: 20,
    autoCancel: [1, 53],
    // A small lift as the stomps start (SmashWiki); the size is a guess.
    vel: [{ f: 3, vy: 0.5, set: true }],
    hit: [
      // Three stomps that pull the foe along, then a strong one.
      ...[3, 10, 17].flatMap((a, i) => [
        hb([a, a + 1], { x: 3, y: -1, r: 5.5, dmg: i ? 3 : 4, ang: 266, bkb: 0, kbg: 100, fkb: 50, link: true, group: i }),
        hb([a, a + 1], { x: 1.5, y: 5, r: 4.5, dmg: i ? 3 : 4, ang: 70, bkb: 0, kbg: 100, fkb: 25, link: true, group: i }),
      ]),
      hb([25, 26], { x: 3, y: -1, r: 7, dmg: 10, ang: 361, bkb: 50, kbg: 80, group: 3, sweet: true }),
      hb([25, 26], { x: 1.5, y: 5, r: 6, dmg: 10, ang: 361, bkb: 50, kbg: 80, group: 3 }),
    ],
    trail: { bone: 'footN', f: [2, 27], width: 2.4 },
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 2, p: { ...P(AIR_HIP, 10, [-30, 0.7], [-50, 0.7]), head: 8, legN: [L * 0.2, L * 0.5], legF: [-L * 0.1, L * 0.3], face: 'focus' }, e: 'out' },
        ...[3, 10, 17, 25].flatMap((a, i): AnimKey[] => [
          { f: a, p: { legN: K(AIR_HIP, i % 2 ? -100 : -80, 1.05), legF: [-L * 0.1, L * 0.35], face: 'shout' }, e: 'out' },
          { f: a + 4, p: { legN: [L * 0.25, L * 0.45], legF: K(AIR_HIP, -90, 0.95, 'F') }, e: 'inOut' },
        ]),
        { f: 36, p: { face: 'focus' } },
        { f: 59, p: air, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- specials
  nspecial: {
    name: 'Frag',
    special: true,
    instant: true,
    len: PULL + 27,
    drift: 0.6,
    hit: [],
    shoot: [[PULL + 8, grenade]],
    script: pullScript,
    // The CPU waits while two grenades are out.
    ready: (f, m) => ownOf(f, m, 'grenade').length < MAX_GRENADES,
    cpuSteer: pullSteer,
    anim: {
      keys: [
        { f: 0, p: st },
        // Both hands at the chest, then the far hand pulls the pin away.
        { f: 5, p: { ...P(NB, 10, [-10, 0.45], [-4, 0.42]), head: -10, ...FEET, face: 'focus' }, e: 'out' },
        { f: 12, p: { ...P(NB, 8, [-10, 0.45], [-150, 0.8]), head: -8, face: 'focus' }, e: 'out' },
        { f: PULL, p: HOLD, e: 'inOut' },
        // The plain throw: overhand, a medium arc.
        { f: PULL + 5, p: { ...P(NB, -6, [140, 0.9], [-30, 0.7]), head: 4, face: 'focus' }, e: 'out' },
        { f: PULL + 8, p: { ...P([0.8, hs * 0.86], 16, [40, 1.04], [-50, 0.7]), head: -10, ...LUNGE, face: 'shout' }, e: 'out' },
        { f: PULL + 14, p: { ...P([0.8, hs * 0.86], 22, [-30, 0.95], [-50, 0.7]), face: 'focus' }, e: 'out' },
        { f: PULL + 27, p: st, e: 'inOut' },
      ],
    },
  },
  grenadeFwd: throwMove('Frag', 10, 31, THROW_FWD, 10, -40),
  grenadeBack: throwMove('Frag', 9, 25, THROW_BACK, 70, 50),
  sspecial: {
    name: 'Seeker',
    special: true,
    len: SS_LEN,
    gravity: 0.3,
    drift: 0,
    hit: [],
    shoot: [[MISSILE_AT, missile]],
    script: missileScript,
    cpuSteer: missileSteer,
    sfx: [[MISSILE_AT, 'boost']],
    anim: {
      keys: [
        { f: 0, p: st },
        // Kneel and shoulder the launch tube.
        { f: 16, p: { ...P(KN, 4, [8, 0.62], [-6, 0.5]), head: -2, legN: [L * 0.48, 0], legF: [-L * 0.62, 0.3], face: 'focus' }, e: 'out' },
        { f: MISSILE_AT, p: { ...P(KN, -6, [12, 0.6], [-2, 0.5]), head: 4, face: 'shout' }, e: 'out' },
        // Then hold the remote at the chest and watch the missile.
        { f: MISSILE_START, p: { ...P(KN, 10, [-30, 0.5], [-40, 0.45]), head: -14, face: 'focus' }, e: 'inOut' },
        { f: SS_LEN - MISSILE_END, p: { ...P(KN, 10, [-30, 0.5], [-40, 0.45]), head: -14, face: 'focus' } },
        // Done: a quick fist pump, then back to the stance.
        { f: SS_LEN - MISSILE_END + 8, p: { ...P(GH, 6, [80, 0.75], [-30, 0.5]), head: -4, ...FEET, face: 'shout' }, e: 'out' },
        { f: SS_LEN, p: st, e: 'inOut' },
      ],
    },
  },
  uspecial: rotorMove(),
  dspecial: {
    name: 'Breach Charge',
    special: true,
    len: 24,
    drift: 0.6,
    hit: [],
    script: plantScript,
    anim: {
      keys: [
        { f: 0, p: st },
        // Crouch and press the charge onto the floor in front.
        { f: 6, p: { ...P(PL, 34, [-70, 1.0], [-90, 0.8]), head: -16, ...WIDE, face: 'focus' }, e: 'out' },
        { f: C4_AT, p: { ...P(PL, 38, [-80, 1.04], [-96, 0.8]), head: -18, face: 'focus' }, e: 'out' },
        { f: 14, p: { face: 'focus' } },
        { f: 24, p: st, e: 'inOut' },
      ],
    },
  },
  dspecialDet: {
    name: 'Breach Charge',
    special: true,
    len: 32,
    drift: 0.6,
    hit: [],
    script: detonateScript,
    anim: {
      keys: [
        { f: 0, p: st },
        // Take out the remote and hold it up, then press.
        { f: 12, p: { ...P(GH, 6, [-40, 0.5], [-30, 0.45]), head: -12, ...FEET, face: 'focus' }, e: 'out' },
        { f: 20, p: { ...P(GH, -4, [60, 0.85], [-40, 0.45]), head: -2, face: 'focus' }, e: 'out' },
        { f: C4_BOOM, p: { ...P(GH, 2, [40, 0.95], [-40, 0.45]), head: -4, face: 'shout' }, e: 'out' },
        { f: 32, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- grabs, throws, ledge, getup
  ...grabs,
  ...throws,
  // Ledge attack: 10%, angle 45, 90 base and 20 growth (SmashWiki), the same frames as the stock one.
  ledgeAttack: restance(standardLedgeAttack(rig, 10)),
  // Getup attack numbers are not in the sources I read (approx).
  getupAttack: restance(standardGetupAttack(rig, 7)),
};

/** Idle: slow breathing, eyes on the foe. */
const idle: AnimDef = {
  loop: 100,
  keys: [
    { f: 0, p: st, e: 'inOut' },
    { f: 50, p: { ...st, ...P(GH2, 16, [-32, 0.7], [-14, 0.64]), head: -11 }, e: 'inOut' },
    { f: 100, p: st, e: 'inOut' },
  ],
};

export const WRAITH: CharacterDef = {
  id: 'wraith',
  name: 'WRAITH',
  tagline: 'Ghost soldier. Patient traps, loud endings.',
  rig,
  attrs: {
    weight: 106,
    walk: 0.882,
    // Walk acceleration: the engine uses one number; the same value as the other fighters (approx).
    walkAccel: 0.16,
    dashInit: 1.76,
    // Initial dash length is not in the sources I read (approx).
    dashFrames: 11,
    run: 1.595,
    runAccel: 0.17094,
    traction: 0.116,
    airSpeed: 0.987,
    airAccel: 0.03,
    airFriction: 0.005,
    gravity: 0.08,
    fall: 1.73,
    fastFall: 2.768,
    fullHop: 21.62,
    shortHop: 13.69,
    dJump: 34.07,
    jumps: 1,
    height: 16.8,
    width: 3.5,
    landLag: 2,
    shieldR: 12.3,
    // Roll distance is not in the sources I read (approx).
    rollDist: 24,
  },
  look: {
    head: 'round',
    chest: 3.0,
    waist: 2.3,
    limb: 1.5,
    hand: 1.35,
    foot: 1.7,
    parts: [{ kind: 'band' }, { kind: 'scarf', len: 6 }, { kind: 'belt' }, { kind: 'boots' }, { kind: 'gloves' }],
    eyes: 'fierce',
  },
  palettes: [
    { name: 'Gunmetal', main: '#4a4e55', accent: '#7d8a63', skin: '#c49a7a', dark: '#1b1d21', light: '#d9d5c9', eye: '#101214', glow: '#7fb8a8' },
    { name: 'Night', main: '#262a33', accent: '#5a6a8a', skin: '#b88c6e', dark: '#0d0f14', light: '#c8ccd6', eye: '#0a0c10', glow: '#6f8fc0' },
    { name: 'Desert', main: '#8a7658', accent: '#5a4a34', skin: '#c99c78', dark: '#2e261a', light: '#e8dcc4', eye: '#141008', glow: '#d0a05a' },
    { name: 'Woodland', main: '#4c5a3c', accent: '#2e3626', skin: '#b8906e', dark: '#181e14', light: '#d4dcc4', eye: '#0c100a', glow: '#a8c070' },
    { name: 'Frost', main: '#9aa2aa', accent: '#4e5862', skin: '#d0aa8c', dark: '#30363c', light: '#eef2f4', eye: '#141a20', glow: '#9fd0e0' },
    { name: 'Ash', main: '#3a3634', accent: '#8a4a32', skin: '#b08466', dark: '#141210', light: '#d8ccc4', eye: '#140806', glow: '#c0603a' },
  ],
  anims: { idle, ...endings('wraith', rig, st) },
  moves,
  ai: { aggression: 0.65, range: 13, zoner: true, upBx: 50, upBy: 90, sideBRecovery: false, tactic },
};
