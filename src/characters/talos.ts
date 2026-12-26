// TALOS: the bronze guardian. A tall automaton of bronze plates on a stone frame, with a glowing eye.
// Stiff, mechanical swings, an eye ray that grows stronger while it rests, a spinning rotor that
// throws projectiles back, a long steerable thruster flight with fuel, and a spinning top that rolls.
// Speeds, jumps and the timing, damage and launch of every move copy R.O.B. in Ultimate
// (docs/smash-reference.md, sections 2 and 3.5).
import type { Fighter } from '../sim/fighter.ts';
import type { Match } from '../sim/match.ts';
import { approach, clamp } from '../sim/math.ts';
import type { AnimDef, CharacterDef, HitboxDef, MoveDef, MoveScript, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { body, crouchPose, hb, kick, reach, stancePose, standardGetupAttack, standardGrabs, standardLedgeAttack, standardThrows } from './common.ts';

// Tall and long-limbed: about 1.2x the height of BLAZE, with a boxy head on a short neck.
const rig: RigDef = { thigh: 3.9, shin: 3.8, torso: 5.6, neck: 0.9, headR: 2.6, upperArm: 3.4, forearm: 3.3, weapon: 0 };
const { L, A, hs } = body(rig);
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

// Feet planted straight under the hips, like a machine on two pillars.
const FEET: Pose = { legN: [L * 0.28, 0], legF: [-L * 0.26, 0] };
const WIDE: Pose = { legN: [L * 0.46, 0], legF: [-L * 0.4, 0] };
const LUNGE: Pose = { legN: [L * 0.62, 0], legF: [-L * 0.42, 0] };

/** Guard stance: upright, knees barely bent, both forearms raised in front like pistons. */
const GH: P2 = [0, hs * 0.95];
const st: Pose = { ...P(GH, 3, [-48, 0.8], [-36, 0.72]), head: -2, ...FEET, rot: 0, sx: 1, sy: 1 };
const GH2: P2 = [0, hs * 0.93];

/** Air pose: legs together and hanging straight, like a thruster base. */
const AIR_HIP: P2 = [0, hs];
const air: Pose = { ...P(AIR_HIP, 2, [-30, 0.8], [-55, 0.8]), head: -2, legN: [L * 0.12, -0.3], legF: [-L * 0.08, -0.1], rot: 0, sx: 1, sy: 1 };

/** The shared helpers in common.ts end their moves in the stock stance. Swap in the guard stance. */
const stockStance = JSON.stringify(stancePose(rig));
function restance(mv: MoveDef): MoveDef {
  return { ...mv, anim: { ...mv.anim, keys: mv.anim.keys.map((k) => (JSON.stringify(k.p) === stockStance ? { ...k, p: st } : k)) } };
}
function restanceAll<K2 extends string>(rec: Record<K2, MoveDef>): Record<K2, MoveDef> {
  const out = {} as Record<K2, MoveDef>;
  for (const k of Object.keys(rec) as K2[]) out[k] = restance(rec[k]);
  return out;
}

/** Spin in place: mirror the body every `step` frames between frames a and b. */
function spinKeys(a: number, b: number, step: number, face: Pose['face'] = 'focus'): { f: number; p: Pose }[] {
  const out: { f: number; p: Pose }[] = [];
  for (let f = a, i = 0; f <= b; f += step, i++) out.push({ f, p: { sx: i % 2 === 0 ? -1 : 1, face } });
  return out;
}

/** Hit ring for spins: one circle on the chest and one at each side, on the same frames. */
function spinRing(f: readonly [number, number], o: Omit<HitboxDef, 'f' | 'bone' | 'x' | 'y' | 'r'>, side = 6.4, rc = 3.8, rs = 3.4, y = 0): HitboxDef[] {
  return [
    hb(f, { bone: 'chest', y, r: rc, ...o }),
    hb(f, { bone: 'chest', x: side, y, r: rs, ...o }),
    hb(f, { bone: 'chest', x: -side, y, r: rs, ...o }),
  ];
}

// ---------------------------------------------------------------- neutral special: the eye ray

/**
 * The ray recharges while TALOS does not fire it. Ultimate (KH): the charge counter starts at 300
 * frames at the start of a match, the normal ray needs 160 frames, the super ray 860.
 * Below 160 only the short burst at the eye comes out.
 */
const RAY_READY = 160;
const RAY_SUPER = 860;
const RAY_START = 300;
/** Frame each fighter last fired, in match frames. */
const rayShot = new WeakMap<Fighter, number>();
function rayCharge(f: Fighter, m: Match): number {
  const last = rayShot.get(f);
  return last === undefined ? m.frame + RAY_START : m.frame - last;
}

// Beam speed is not in the sources: 4.5 u/f (approx) lets the normal ray cross most of a stage in its 19 frames.
const RAY_SPEED = 4.5;
const ray: ProjectileDef = {
  id: 'ray',
  r: 1.3,
  // Active 25-43.
  life: 19,
  speed: RAY_SPEED,
  ang: 0,
  pierce: 3,
  look: 'laser',
  color: '#ff4a3a',
  hit: { dmg: 4.5, ang: 60, bkb: 70, kbg: 40, hitlag: 0.6, sound: 0 },
};
const superRay: ProjectileDef = {
  id: 'superRay',
  r: 2.4,
  // Active 25-66.
  life: 42,
  speed: RAY_SPEED,
  ang: 0,
  pierce: 3,
  look: 'laser',
  color: '#ff2a6a',
  hit: { dmg: 15, ang: 45, bkb: 50, kbg: 43, sweet: true },
};

/** Point on the eye (front of the head), in world space. */
function eye(f: Fighter): { x: number; y: number } {
  const j = f.joints;
  return f.world(j.head.x + rig.headR * 0.9, j.head.y + rig.headR * 0.1);
}

const rayScript: MoveScript = (f, frame, m) => {
  if (frame !== 25) return;
  // The shoot entry just made a normal ray at the hand. Swap it for the right level, at the eye.
  const p = m.projectiles[m.projectiles.length - 1];
  if (!p || p.owner !== f || p.age !== 0) return;
  const c = rayCharge(f, m);
  rayShot.set(f, m.frame);
  p.dead = true;
  m.projectiles.pop();
  if (c < RAY_READY) return;
  m.spawnProjectile(f, c >= RAY_SUPER ? superRay : ray);
  const q = m.projectiles[m.projectiles.length - 1];
  const at = eye(f);
  q.x = q.px = at.x;
  // Keep the ray low enough to hit shorter fighters.
  q.y = q.py = Math.min(at.y, f.y + 12.5);
};

// ---------------------------------------------------------------- down special: the spinning top

/** Full charge on frame 98 (UFD): 6 frames to start charging, then 92 frames of charge. */
const TOP_CHARGE_FROM = 6;
const TOP_CHARGE_MAX = 92;
// Rolling speed is not in the sources (approx). Ultimate's damage depends on the top's speed:
// 6.1% uncharged up to 10.8% at full charge (SmashWiki).
const TOP_SPEED_MIN = 1.2;
const TOP_SPEED_MAX = 2.5;
const TOP_DMG_MIN = 6.1;
const TOP_DMG_MAX = 10.8;
const top: ProjectileDef = {
  id: 'top',
  r: 1.8,
  life: 150,
  speed: TOP_SPEED_MIN,
  ang: 0,
  gravity: 0.14,
  maxFall: 2.2,
  // A tiny bounce keeps it on the floor: it rolls instead of vanishing on contact.
  bounce: 0.02,
  look: 'rock',
  color: '#c8913f',
  // Launch values are not in the sources I read (approx).
  hit: { dmg: TOP_DMG_MIN, ang: 361, bkb: 40, kbg: 60, fx: 'normal' },
};

const topScript: MoveScript = (f, frame, m) => {
  if (frame !== 9) return;
  const p = m.projectiles[m.projectiles.length - 1];
  if (!p || p.owner !== f || p.age !== 0) return;
  // Only one top at a time: a second one fizzles.
  if (m.projectiles.some((q) => q !== p && q.owner === f && q.def.id === 'top')) {
    p.dead = true;
    m.projectiles.pop();
    return;
  }
  const k = clamp(f.chargeFrames / TOP_CHARGE_MAX, 0, 1);
  const speed = TOP_SPEED_MIN + (TOP_SPEED_MAX - TOP_SPEED_MIN) * k;
  p.vx = speed * f.facing;
  p.vy = f.grounded ? 0 : -0.6;
  p.y = p.py = f.y + top.r + 0.2;
  p.x = p.px = f.x + f.facing * 3.5;
  p.dmgMult = (TOP_DMG_MIN + (TOP_DMG_MAX - TOP_DMG_MIN) * k) / TOP_DMG_MIN;
};

// ---------------------------------------------------------------- up special: the thruster flight

/** Fuel lasts up to 143 frames of flight (UFD). It refills when TALOS lands. */
const FUEL_MAX = 143;
/** The flight always runs at least this long; after that it stops when special and up are let go. */
const BURN_MIN = 25;
// Flight speeds are not in the sources (approx), set so a full tank climbs about 190 units.
const BURN_RISE = 1.4;
const BURN_RISE_ACCEL = 0.15;
const BURN_SIDE = 1.0;
const BURN_SIDE_ACCEL = 0.07;

interface Tank {
  fuel: number;
  stocks: number;
}
const tanks = new WeakMap<Fighter, Tank>();
/** Marker in usedOnce: set when the flight starts, cleared by the engine on landing, ledge grab and respawn. */
const BURN_MARK = 'thrusterFuel';

function tankOf(f: Fighter): Tank {
  let t = tanks.get(f);
  if (!t) {
    t = { fuel: FUEL_MAX, stocks: f.stocks };
    tanks.set(f, t);
  }
  // A new stock, or a landing since the last flight, fills the tank. A ledge grab alone does not:
  // a ledge grab also clears usedOnce, but only a landing sets ledgeGrabs back to 0.
  const landed = f.grounded || (!f.usedOnce.has(BURN_MARK) && f.ledgeGrabs === 0);
  if (landed || t.stocks !== f.stocks) t.fuel = FUEL_MAX;
  t.stocks = f.stocks;
  return t;
}

const burnScript: MoveScript = (f, frame, m) => {
  const t = tankOf(f);
  f.usedOnce.add(BURN_MARK);
  if (frame === 1) {
    f.fastFalling = false;
    if (t.fuel <= 0) {
      // Empty tank: a short sputter and nothing more.
      m.emit({ t: 'sfx', v: f.id, x: f.x, y: f.y, name: 'stomp' });
      f.endMove();
      return;
    }
  }
  const held = f.input.special || f.input.y > 0.3;
  if (frame > BURN_MIN && (!held || f.pressed('attack') || f.pressed('jump') || f.pressed('shield'))) {
    // Let go: the flight ends and TALOS falls normally (not helpless). A buffered press acts next frame.
    f.endMove();
    return;
  }
  if (t.fuel <= 0 || frame >= FUEL_MAX) {
    f.endMove();
    return;
  }
  t.fuel--;
  if (frame < 3) {
    f.vx *= 0.8;
    f.vy = Math.max(f.vy, 0) * 0.5;
    return;
  }
  if (f.grounded) f.grounded = false;
  f.vy = approach(Math.max(f.vy, 0), BURN_RISE, BURN_RISE_ACCEL);
  f.vx = approach(f.vx, clamp(f.input.x, -1, 1) * BURN_SIDE, BURN_SIDE_ACCEL);
  if (Math.abs(f.input.x) > 0.3 && Math.sign(f.input.x) !== f.facing && frame > 4) f.facing = -f.facing as 1 | -1;
  if (frame % 8 === 3) m.emit({ t: 'sfx', v: f.id, x: f.x, y: f.y, name: 'boost' });
};

/** Flight pose: stiff upright body, arms out for balance, legs together over the thrusters. */
const FLY: Pose = { ...P(AIR_HIP, 0, [-20, 0.95], [-30, 0.95]), head: 4, legN: [L * 0.04, 0], legF: [-L * 0.04, 0], rot: 0, sx: 1, sy: 1 };
function burnMove(ground: boolean): MoveDef {
  const hover = (f: number, k: number): { f: number; p: Pose } => ({ f, p: { ...FLY, hip: [0, hs + 0.15 * k], armN: R([0, hs + 0.15 * k], 0, -20 + 6 * k, 0.95), face: 'focus' } });
  const keys: { f: number; p: Pose; e?: 'out' | 'inOut' }[] = [];
  for (let f = 8, i = 0; f <= FUEL_MAX; f += 6, i++) keys.push(hover(f, i % 2 === 0 ? 1 : -1));
  return {
    name: 'Thruster',
    special: true,
    len: FUEL_MAX,
    heldFlight: true,
    ledgeFrom: 1,
    gravity: 0,
    drift: 0,
    edgeStop: false,
    // Ground start: intangible on frames 2-4 (UFD).
    ...(ground ? { intan: [[2, 4]] as [number, number][] } : {}),
    script: burnScript,
    hit: [],
    trail: { bone: 'hip', f: [3, FUEL_MAX], color: '#ffb347', width: 3 },
    sfx: [[2, 'boost']],
    anim: {
      keys: [
        { f: 0, p: ground ? st : air },
        { f: 3, p: { ...FLY, sy: 0.94, face: 'focus' }, e: 'out' },
        { f: 6, p: { ...FLY, sy: 1, face: 'focus' }, e: 'out' },
        ...keys,
      ],
    },
  };
}

// ---------------------------------------------------------------- side special: the rotor

const ROTOR_LOOP = [13, 18, 23, 28, 33];
const ROTOR_FINAL = 44;
/** Arms straight out to both sides, the body turning at the waist. */
const RH: P2 = [0, hs * 0.92];
const ROTOR: Pose = { ...P(RH, 0, [2, 1.04], [178, 1.04]), head: 0, ...WIDE };

function rotorMove(): MoveDef {
  return {
    name: 'Rotor',
    special: true,
    len: 85,
    drift: 0.6,
    gravity: 0.5,
    script: (f, frame) => {
      // Steer with the stick while spinning, on the ground or in the air.
      if (frame >= 13 && frame <= 40) f.vx = approach(f.vx, clamp(f.input.x, -1, 1) * 0.8, f.grounded ? 0.12 : 0.05);
      if (frame === 1 && !f.grounded) f.vy = Math.max(f.vy, -0.3);
    },
    hit: [
      ...ROTOR_LOOP.flatMap((a, i) => spinRing([a, a + 1], { dmg: 1.5, ang: 90, bkb: 0, kbg: 0, link: true, group: i, hitlag: 0 })),
      ...spinRing([ROTOR_FINAL, ROTOR_FINAL], { dmg: 3, ang: 45, bkb: 40, kbg: 210, dir: 'rel', group: 9, sweet: true }, 6.8, 4.2, 3.8),
      // Throws projectiles back on frames 13-35.
      hb([13, 35], { bone: 'chest', r: 7.5, dmg: 0, ang: 0, bkb: 0, kbg: 0, reflect: true }),
    ],
    trail: { bone: 'handN', f: [12, 45], color: '#7ff0e0', width: 2.5 },
    sfx: [[12, 'whirl'], [44, 'spin']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 10, p: { ...P(RH, -6, [150, 0.9], [-20, 0.9]), head: 0, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 12, p: { ...ROTOR, sx: 1, face: 'focus' }, e: 'out' },
        ...spinKeys(13, 42, 2),
        { f: 43, p: { ...ROTOR, sx: 1, face: 'focus' } },
        // Final uppercut swing: the near arm sweeps up.
        { f: ROTOR_FINAL, p: { ...P(RH, -8, [70, 1.04], [190, 1.0]), face: 'shout' }, e: 'out' },
        { f: 52, p: { face: 'shout' } },
        { f: 85, p: st, e: 'inOut' },
      ],
    },
  };
}

// ---------------------------------------------------------------- hip positions reused by a move's keys

const J1: P2 = [0.8, hs * 0.92];
const J2: P2 = [1.1, hs * 0.92];
const FT0: P2 = [-0.8, hs * 0.94];
const FT: P2 = [1.6, hs * 0.86];
const UT0: P2 = [0, hs * 0.88];
const UT: P2 = [0, hs * 0.98];
const DT: P2 = [0.4, L * 0.5];
const DA: P2 = [1.2, hs * 0.88];
const FS0: P2 = [-1.0, hs * 0.92];
const FS1: P2 = [1.0, hs * 0.9];
const US0: P2 = [0, L * 0.6];
const DS: P2 = [0, L * 0.58];
const NB: P2 = [0.4, hs * 0.94];
const DB: P2 = [0, L * 0.6];

/** Handstand for up smash: the whole body flips (rot 180) so the thruster base points up. */
const HS_HIP: P2 = [0, hs * 0.9];
const HANDSTAND: Pose = { ...P(HS_HIP, 0, [88, 1.04], [92, 1.04]), head: 0, legN: [L * 0.06, 0], legF: [-L * 0.06, 0], rot: 180 };

const grabs = restanceAll(standardGrabs(rig, { grab: [6, 38], dash: [9, 46], pummelDmg: 1.3 }));
const throws = restanceAll(
  standardThrows(rig, {
    f: { f: 11, faf: 24, dmg: 8, ang: 45, bkb: 60, kbg: 65 },
    b: { f: 12, faf: 27, dmg: 10, ang: 45, bkb: 60, kbg: 65 },
    u: { f: 59, faf: 82, dmg: 12, ang: 80, bkb: 60, kbg: 70 },
    // Ultimate's down throw buries. This engine has no bury: a weak pop straight up instead (approx).
    d: { f: 50, faf: 76, dmg: 5, ang: 90, bkb: 60, kbg: 40 },
  }),
);

const moves: Record<string, MoveDef> = {
  // ---------------------------------------------------------------- ground
  jab1: {
    name: 'Piston Jab',
    len: 20,
    chain: [{ into: 'jab2', from: 11, to: 20, on: 'attack' }],
    hit: [
      hb([3, 4], { bone: 'handN', r: 2.6, dmg: 3, ang: 361, bkb: 18, kbg: 15 }),
      hb([3, 4], { bone: 'elbowN', r: 2.2, dmg: 3, ang: 361, bkb: 18, kbg: 15 }),
      hb([3, 4], { bone: 'chest', x: 2.6, r: 2.4, dmg: 3, ang: 180, bkb: 40, kbg: 15 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 2, p: { ...P(J1, 6, [-60, 0.6], [-36, 0.7]), head: -2, ...FEET, face: 'focus' }, e: 'out' },
        { f: 3, p: { ...P(J1, 8, [-4, 1.05], [-40, 0.68]), head: -4, legN: [L * 0.4, 0], face: 'focus' }, e: 'out' },
        { f: 8, p: { face: 'focus' } },
        { f: 20, p: st, e: 'inOut' },
      ],
    },
  },
  jab2: {
    name: 'Piston Jab',
    len: 20,
    hit: [
      hb([3, 4], { bone: 'handF', r: 2.7, dmg: 3, ang: 361, bkb: 40, kbg: 120 }),
      hb([3, 4], { bone: 'elbowF', r: 2.2, dmg: 3, ang: 361, bkb: 40, kbg: 120 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { ...P(J1, 8, [-4, 1.0], [-40, 0.68]), legN: [L * 0.4, 0], legF: [-L * 0.26, 0] } },
        { f: 3, p: { ...P(J2, 10, [-60, 0.6], [-2, 1.05]), head: -4, legN: [L * 0.44, 0], face: 'focus' }, e: 'out' },
        { f: 8, p: { face: 'focus' } },
        { f: 20, p: st, e: 'inOut' },
      ],
    },
  },
  ftilt: {
    name: 'Ram Hook',
    len: 33,
    hit: [
      hb([7, 9], { bone: 'handN', r: 2.8, dmg: 10, ang: 361, bkb: 48, kbg: 77, sweet: true }),
      hb([7, 9], { bone: 'elbowN', r: 2.5, dmg: 8, ang: 361, bkb: 48, kbg: 77 }),
      hb([7, 9], { bone: 'chest', x: 1.5, r: 2.8, dmg: 7, ang: 361, bkb: 48, kbg: 77 }),
    ],
    trail: { bone: 'handN', f: [6, 10], width: 2.5 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 5, p: { ...P(FT0, -6, [150, 0.8], [-40, 0.7]), head: 2, ...FEET, face: 'focus' }, e: 'out' },
        { f: 7, p: { ...P(FT, 14, [4, 1.06], [-60, 0.7]), head: -8, ...LUNGE, face: 'shout' }, e: 'out' },
        { f: 12, p: { face: 'shout' } },
        { f: 22, p: { ...P(FT, 10, [-20, 0.95], [-50, 0.72]), face: 'focus' }, e: 'inOut' },
        { f: 33, p: st, e: 'inOut' },
      ],
    },
  },
  utilt: {
    name: 'Lift Arms',
    len: 26,
    hit: [
      hb([4, 5], { bone: 'handN', r: 2.8, dmg: 3, ang: 90, bkb: 0, fkb: 60, kbg: 100 }),
      hb([4, 5], { bone: 'handF', r: 2.6, dmg: 3, ang: 105, bkb: 0, fkb: 50, kbg: 100 }),
      hb([4, 5], { bone: 'neck', x: 1.5, r: 2.8, dmg: 3, ang: 105, bkb: 0, fkb: 50, kbg: 100 }),
      hb([6, 7], { bone: 'handN', r: 3.0, dmg: 5, ang: 90, bkb: 55, kbg: 80, group: 1, sweet: true }),
      hb([6, 7], { bone: 'elbowN', r: 2.6, dmg: 6, ang: 90, bkb: 55, kbg: 80, group: 1 }),
      hb([6, 7], { bone: 'handF', r: 2.8, dmg: 6, ang: 90, bkb: 55, kbg: 80, group: 1 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 3, p: { ...P(UT0, 4, [-70, 0.7], [-80, 0.7]), head: 0, ...FEET, face: 'focus' }, e: 'out' },
        { f: 5, p: { ...P(UT, 0, [60, 1.0], [70, 1.0]), head: -6, face: 'shout' }, e: 'out' },
        { f: 7, p: { ...P(UT, -2, [92, 1.05], [96, 1.04]), head: -10, face: 'shout' } },
        { f: 12, p: { face: 'shout' } },
        { f: 26, p: st, e: 'inOut' },
      ],
    },
  },
  dtilt: {
    name: 'Floor Sweep',
    len: 14,
    hit: [
      hb([3, 3], { bone: 'handN', r: 2.8, dmg: 5, ang: 361, bkb: 2, kbg: 100 }),
      hb([3, 3], { bone: 'elbowN', r: 2.4, dmg: 5, ang: 361, bkb: 2, kbg: 100 }),
      hb([3, 3], { bone: 'handF', r: 2.6, dmg: 5, ang: 361, bkb: 2, kbg: 100 }),
    ],
    anim: {
      keys: [
        { f: 0, p: cr },
        { f: 2, p: { ...P(DT, 30, [-90, 0.7], [-80, 0.7]), head: -10, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 3, p: { ...P(DT, 34, [-30, 1.06], [-36, 1.04]), head: -14, face: 'shout' }, e: 'out' },
        { f: 7, p: { face: 'focus' } },
        { f: 14, p: cr, e: 'inOut' },
      ],
    },
  },
  dashAttack: {
    name: 'Forearm Ram',
    len: 31,
    traction: 0.8,
    vel: [{ f: 1, vx: 1.7, set: true }],
    hit: [
      hb([7, 8], { bone: 'handN', r: 3.0, dmg: 7, ang: 60, bkb: 70, kbg: 70, sweet: true }),
      hb([7, 8], { bone: 'handF', r: 2.8, dmg: 7, ang: 60, bkb: 70, kbg: 70 }),
      hb([7, 8], { bone: 'elbowN', r: 2.6, dmg: 7, ang: 60, bkb: 65, kbg: 70 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { ...st, torso: 14 } },
        { f: 5, p: { ...P(DA, 6, [110, 0.9], [118, 0.9]), head: -2, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 7, p: { ...P(DA, 22, [-10, 1.05], [-4, 1.04]), head: -14, ...LUNGE, face: 'shout' }, e: 'in' },
        { f: 12, p: { face: 'shout' } },
        { f: 31, p: st, e: 'inOut' },
      ],
    },
  },
  fsmash: {
    name: 'Eye Blast',
    len: 54,
    charge: { f: 6 },
    hit: [
      // Close to the eye is strongest; the blast weakens toward its far end. TALOS leans in, so the blast
      // comes out at chest height and hits shorter fighters too.
      hb([16, 17], { x: 5.5, y: 11.6, r: 3.4, dmg: 15, ang: 41, bkb: 32, kbg: 105, fx: 'elec', hitlag: 0.67, sweet: true }),
      hb([16, 17], { x: 10.0, y: 10.9, r: 3.0, dmg: 11.5, ang: 41, bkb: 32, kbg: 110 }),
      hb([16, 17], { x: 14.2, y: 10.3, r: 2.6, dmg: 6, ang: 41, bkb: 32, kbg: 110 }),
    ],
    sfx: [[16, 'zap']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 6, p: { ...P(FS0, -12, [-120, 0.85], [-110, 0.8]), head: 8, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 14, p: { ...P(FS0, -14, [-124, 0.85], [-114, 0.8]), head: 10, face: 'focus' }, e: 'inOut' },
        { f: 16, p: { ...P(FS1, 34, [-150, 0.9], [-140, 0.85]), head: 4, ...LUNGE, sy: 1.03, face: 'shout' }, e: 'out' },
        { f: 24, p: { sy: 1, face: 'shout' } },
        { f: 40, p: { ...P(FS1, 20, [-80, 0.8], [-70, 0.75]), head: -2, face: 'focus' }, e: 'inOut' },
        { f: 54, p: st, e: 'inOut' },
      ],
    },
  },
  usmash: {
    name: 'Thruster Stand',
    len: 48,
    charge: { f: 7 },
    hit: [
      // The hands on the floor scoop a nearby opponent into the flames (grounded only). The lift ignores
      // weight (wi), or light fighters would fly over the fire.
      hb([10, 11], { x: 6, y: 2.0, r: 3.2, dmg: 3, ang: 111, bkb: 0, fkb: 135, wi: true, kbg: 100, onlyGround: true }),
      hb([10, 11], { x: -6, y: 2.0, r: 3.2, dmg: 3, ang: 111, bkb: 0, fkb: 135, wi: true, kbg: 100, dir: 'rel', onlyGround: true }),
      hb([14, 18], { x: 0, y: 20.5, r: 4.2, dmg: 14, ang: 80, bkb: 40, kbg: 98, fx: 'fire', group: 1, sweet: true }),
      hb([14, 18], { x: 0, y: 26.5, r: 3.8, dmg: 13, ang: 85, bkb: 40, kbg: 98, fx: 'fire', group: 1 }),
    ],
    sfx: [[13, 'fire']],
    trail: { bone: 'footN', f: [13, 19], color: '#ffb347', width: 4 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 5, p: { ...P(US0, 30, [-60, 0.8], [-70, 0.8]), head: -10, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 10, p: { ...HANDSTAND, face: 'focus' }, e: 'out' },
        { f: 14, p: { ...HANDSTAND, sy: 1.04, face: 'shout' }, e: 'out' },
        { f: 19, p: { ...HANDSTAND, sy: 1, face: 'shout' } },
        { f: 34, p: { ...HANDSTAND, face: 'focus' } },
        { f: 42, p: { ...P(US0, 30, [-60, 0.8], [-70, 0.8]), head: -10, ...WIDE, rot: 0 }, e: 'inOut' },
        { f: 48, p: st, e: 'inOut' },
      ],
    },
  },
  dsmash: {
    name: 'Low Rotor',
    len: 45,
    charge: { f: 3 },
    hit: [
      // Two pulling hits, then a low launch behind (Ultimate's "semi-spike").
      ...spinRing([7, 8], { dmg: 3.5, ang: 170, bkb: 20, kbg: 20, dir: 'rel' }, 6.6, 3.4, 3.4, -1),
      ...spinRing([11, 12], { dmg: 3, ang: 170, bkb: 20, kbg: 20, dir: 'rel', group: 1 }, 6.6, 3.4, 3.4, -1),
      ...spinRing([16, 16], { dmg: 5, ang: 33, bkb: 37, kbg: 160, dir: 'back', group: 2, sweet: true }, 7.0, 3.8, 3.8, -1),
    ],
    sfx: [[6, 'whirl']],
    trail: { bone: 'handN', f: [6, 17], color: '#7ff0e0', width: 2.5 },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 3, p: { ...P(DS, 18, [-10, 1.0], [190, 1.0]), head: -6, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 6, p: { ...P(DS, 14, [-6, 1.04], [186, 1.04]), sx: 1, face: 'focus' } },
        ...spinKeys(7, 16, 2),
        { f: 17, p: { ...P(DS, 14, [-12, 1.04], [190, 1.0]), sx: 1, face: 'shout' } },
        { f: 30, p: { face: 'focus' } },
        { f: 45, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- air
  nair: {
    name: 'Flame Wheel',
    air: true,
    len: 47,
    landLag: 7,
    autoCancel: [1, 32],
    hit: [
      // The flame at the thruster base is the strong spot; the body is weaker.
      hb([14, 32], { bone: 'footN', r: 3.6, dmg: 9.5, ang: 60, bkb: 48, kbg: 90, fx: 'fire', sweet: true }),
      hb([14, 32], { bone: 'hip', r: 4.0, dmg: 7.5, ang: 70, bkb: 52, kbg: 83, fx: 'fire' }),
      hb([14, 32], { bone: 'chest', r: 3.6, dmg: 7.5, ang: 70, bkb: 52, kbg: 83 }),
    ],
    trail: { bone: 'footN', f: [13, 33], color: '#ff8a2a', width: 4 },
    sfx: [[13, 'fire']],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 12, p: { ...P(AIR_HIP, 10, [40, 0.9], [30, 0.9]), legN: [L * 0.2, L * 0.3], legF: [L * 0.1, L * 0.3], rot: 0, face: 'focus' }, e: 'out' },
        { f: 14, p: { rot: 20, face: 'shout' } },
        { f: 20, p: { rot: 140, face: 'shout' }, e: 'lin' },
        { f: 26, p: { rot: 260, face: 'shout' }, e: 'lin' },
        { f: 32, p: { rot: 360, face: 'shout' }, e: 'lin' },
        { f: 40, p: { ...air, rot: 360 }, e: 'inOut' },
        { f: 41, p: { ...air, rot: 0 }, e: 'step' },
        { f: 47, p: air },
      ],
    },
  },
  fair: {
    name: 'Hammer Arms',
    air: true,
    len: 35,
    landLag: 9,
    autoCancel: [1, 24],
    hit: [
      hb([6, 8], { bone: 'handN', r: 3.0, dmg: 7, ang: 361, bkb: 30, kbg: 90, sweet: true }),
      hb([6, 8], { bone: 'handF', r: 2.8, dmg: 7, ang: 361, bkb: 30, kbg: 90 }),
      hb([6, 8], { bone: 'elbowN', r: 2.5, dmg: 7, ang: 361, bkb: 30, kbg: 90 }),
    ],
    trail: { bone: 'handN', f: [5, 9], width: 2.5 },
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 4, p: { ...P(AIR_HIP, -8, [120, 0.9], [112, 0.88]), head: 6, face: 'focus' }, e: 'out' },
        { f: 6, p: { ...P(AIR_HIP, 14, [10, 1.05], [16, 1.03]), head: -8, legN: [L * 0.2, L * 0.15], face: 'shout' }, e: 'in' },
        { f: 8, p: { ...P(AIR_HIP, 18, [-30, 1.04], [-24, 1.02]), face: 'shout' } },
        { f: 18, p: { face: 'focus' } },
        { f: 35, p: air, e: 'inOut' },
      ],
    },
  },
  bair: {
    name: 'Back Burner',
    air: true,
    len: 52,
    landLag: 13,
    autoCancel: [1, 45],
    // The blast pushes TALOS forward a little.
    vel: [{ f: 19, vx: 0.7 }],
    hit: [
      hb([19, 23], { bone: 'footN', x: -2.5, r: 3.8, dmg: 15, ang: 35, bkb: 41, kbg: 87, dir: 'back', fx: 'fire', sweet: true }),
      hb([19, 23], { bone: 'footN', x: -7.5, r: 3.4, dmg: 13, ang: 35, bkb: 35, kbg: 83, dir: 'back', fx: 'fire' }),
      hb([24, 32], { bone: 'footN', x: -2.5, r: 3.4, dmg: 9, ang: 35, bkb: 35, kbg: 76, dir: 'back', fx: 'fire', group: 1 }),
      hb([24, 32], { bone: 'footN', x: -7.0, r: 3.0, dmg: 7.5, ang: 35, bkb: 35, kbg: 74, dir: 'back', fx: 'fire', group: 1 }),
    ],
    trail: { bone: 'footN', f: [18, 33], color: '#ff8a2a', width: 5 },
    sfx: [[18, 'fire']],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 14, p: { ...P(AIR_HIP, 30, [-70, 0.8], [-80, 0.8]), head: -20, legN: K(AIR_HIP, -140, 1.0), legF: K(AIR_HIP, -146, 1.0, 'F'), face: 'focus' }, e: 'out' },
        { f: 19, p: { ...P(AIR_HIP, 44, [-60, 0.85], [-70, 0.85]), head: -30, legN: K(AIR_HIP, -170, 1.02), legF: K(AIR_HIP, -176, 1.0, 'F'), face: 'shout' }, e: 'out' },
        { f: 32, p: { face: 'shout' } },
        { f: 44, p: { ...air, torso: 10 }, e: 'inOut' },
        { f: 52, p: air, e: 'inOut' },
      ],
    },
  },
  uair: {
    name: 'Propeller Arms',
    air: true,
    len: 51,
    landLag: 13,
    autoCancel: [1, 39],
    hit: [
      ...[7, 9, 13, 17].flatMap((a, i) => [
        hb([a, a], { bone: 'handN', r: 3.0, dmg: 1.5, ang: 90, bkb: 0, kbg: 0, link: true, group: i }),
        hb([a, a], { bone: 'handF', r: 3.0, dmg: 1.5, ang: 90, bkb: 0, kbg: 0, link: true, group: i }),
      ]),
      hb([23, 24], { bone: 'handN', r: 3.4, dmg: 4, ang: 70, bkb: 45, kbg: 180, group: 4, sweet: true }),
      hb([23, 24], { bone: 'handF', r: 3.4, dmg: 4, ang: 70, bkb: 45, kbg: 180, group: 4 }),
      hb([23, 24], { bone: 'head', y: 2, r: 3.0, dmg: 4, ang: 70, bkb: 45, kbg: 180, group: 4 }),
    ],
    trail: { bone: 'handN', f: [6, 25], color: '#7ff0e0', width: 2.5 },
    sfx: [[6, 'whirl']],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 5, p: { ...P(AIR_HIP, 0, [60, 1.0], [120, 1.0]), head: -10, face: 'focus' }, e: 'out' },
        // Arms whirl overhead: near and far arm swap sides every couple of frames.
        ...[7, 9, 11, 13, 15, 17, 19, 21].map((f, i) => ({ f, p: { ...P(AIR_HIP, 0, i % 2 === 0 ? [120, 1.04] : [60, 1.04], i % 2 === 0 ? [60, 1.04] : [120, 1.04]), face: 'focus' as const } })),
        { f: 23, p: { ...P(AIR_HIP, -4, [90, 1.06], [92, 1.05]), head: -14, sy: 1.04, face: 'shout' }, e: 'out' },
        { f: 30, p: { sy: 1, face: 'shout' } },
        { f: 51, p: air, e: 'inOut' },
      ],
    },
  },
  dair: {
    name: 'Down Burner',
    air: true,
    len: 69,
    landLag: 13,
    autoCancel: [1, 44],
    script: (f, frame) => {
      // The downward blast holds TALOS in the air for a moment.
      if (frame >= 17 && frame <= 26) {
        f.vy = Math.max(f.vy, 0.1);
        f.vx *= 0.92;
        f.fastFalling = false;
      }
    },
    hit: [
      // Clean (20-21). Near the base, the middle of the blast (a meteor on aerial targets), and its tip.
      hb([20, 21], { x: 0, y: -1.5, r: 3.6, dmg: 12, ang: 80, bkb: 10, kbg: 100, fx: 'fire' }),
      hb([20, 26], { x: 0, y: -6.0, r: 3.4, dmg: 11, ang: 280, bkb: 20, kbg: 110, fx: 'fire', onlyAir: true, sweet: true }),
      hb([20, 21], { x: 0, y: -6.0, r: 3.4, dmg: 11, ang: 45, bkb: 30, kbg: 100, fx: 'fire', onlyGround: true }),
      hb([20, 21], { x: 0, y: -10.0, r: 2.8, dmg: 6, ang: 361, bkb: 10, kbg: 100, fx: 'fire' }),
      // Late (22-26).
      hb([22, 26], { x: 0, y: -1.5, r: 3.4, dmg: 8, ang: 361, bkb: 30, kbg: 100, fx: 'fire' }),
      hb([22, 26], { x: 0, y: -6.0, r: 3.2, dmg: 8, ang: 361, bkb: 30, kbg: 100, fx: 'fire', onlyGround: true }),
      hb([22, 26], { x: 0, y: -10.0, r: 2.6, dmg: 6, ang: 361, bkb: 10, kbg: 100, fx: 'fire' }),
    ],
    trail: { bone: 'footN', f: [19, 27], color: '#ff8a2a', width: 5 },
    sfx: [[19, 'fire']],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 14, p: { ...P(AIR_HIP, -4, [10, 1.0], [170, 1.0]), head: 10, legN: [L * 0.12, L * 0.3], legF: [-L * 0.12, L * 0.3], face: 'focus' }, e: 'out' },
        { f: 20, p: { ...P(AIR_HIP, 0, [20, 1.04], [160, 1.04]), head: 16, legN: K(AIR_HIP, -88, 1.0), legF: K(AIR_HIP, -92, 1.0, 'F'), sy: 1.03, face: 'shout' }, e: 'out' },
        { f: 27, p: { sy: 1, face: 'shout' } },
        { f: 50, p: { ...air, head: 4 }, e: 'inOut' },
        { f: 69, p: air, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- specials
  nspecial: {
    name: 'Eye Ray',
    special: true,
    len: 49,
    drift: 0.5,
    hit: [
      // The short burst at the eye comes out every time; a charged ray flies on from it.
      hb([25, 27], { x: 5.0, y: 12.2, r: 3.0, dmg: 7, ang: 361, bkb: 40, kbg: 95, fx: 'elec', hitlag: 0.67 }),
    ],
    shoot: [[25, ray]],
    script: rayScript,
    // The CPU waits for the ray to recharge instead of firing the short burst.
    ready: (f, m) => rayCharge(f, m) >= RAY_READY,
    sfx: [[25, 'zap']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 12, p: { ...P(NB, -4, [-100, 0.8], [-110, 0.75]), head: 4, ...WIDE, face: 'closed' }, e: 'out' },
        { f: 22, p: { ...P(NB, -6, [-104, 0.8], [-114, 0.75]), head: 6, face: 'focus' }, e: 'inOut' },
        { f: 25, p: { ...P(NB, 30, [-120, 0.8], [-130, 0.75]), head: 6, sx: 1.04, face: 'shout' }, e: 'out' },
        { f: 34, p: { sx: 1, face: 'shout' } },
        { f: 49, p: st, e: 'inOut' },
      ],
    },
  },
  sspecial: rotorMove(),
  uspecial: burnMove(true),
  uspecialAir: burnMove(false),
  dspecial: {
    name: 'Spinning Top',
    special: true,
    len: 36,
    drift: 0.6,
    charge: { f: TOP_CHARGE_FROM, max: TOP_CHARGE_MAX },
    hit: [],
    shoot: [[9, top]],
    script: topScript,
    sfx: [[9, 'spin']],
    anim: {
      keys: [
        { f: 0, p: st },
        // Bend at the knees and lower the top to the floor; the hands spin it.
        { f: 6, p: { ...P(DB, 26, [-64, 1.0], [-72, 0.98]), head: -12, ...WIDE, face: 'focus' }, e: 'out' },
        { f: 9, p: { ...P(DB, 22, [-20, 1.05], [-30, 1.0]), head: -8, face: 'shout' }, e: 'out' },
        { f: 18, p: { face: 'focus' } },
        { f: 36, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- grabs, throws, ledge, getup
  ...grabs,
  ...throws,
  ledgeAttack: restance(standardLedgeAttack(rig, 9)),
  getupAttack: restance(standardGetupAttack(rig, 7)),
};

/** Idle: a slow mechanical bob, like a motor holding the body up. */
const idle: AnimDef = {
  loop: 96,
  keys: [
    { f: 0, p: st, e: 'inOut' },
    { f: 48, p: { ...st, ...P(GH2, 3, [-50, 0.8], [-38, 0.72]), head: -1 }, e: 'inOut' },
    { f: 96, p: st, e: 'inOut' },
  ],
};

export const TALOS: CharacterDef = {
  id: 'talos',
  name: 'TALOS',
  tagline: 'Bronze guardian. Patient fire, endless flight.',
  rig,
  attrs: {
    weight: 106,
    walk: 1.178,
    // Walk acceleration: the engine uses one number; the same value as the other fighters (approx).
    walkAccel: 0.16,
    dashInit: 2.002,
    // Initial dash length is not in the sources I read (approx).
    dashFrames: 11,
    run: 1.725,
    runAccel: 0.168,
    traction: 0.105,
    airSpeed: 1.134,
    airAccel: 0.085,
    airFriction: 0.015,
    gravity: 0.09,
    fall: 1.6,
    fastFall: 2.56,
    fullHop: 38,
    shortHop: 18.38,
    dJump: 38,
    jumps: 1,
    height: 19.5,
    width: 4.0,
    landLag: 2,
    shieldR: 13.4,
    rollDist: 25,
  },
  look: {
    head: 'block',
    chest: 3.2,
    waist: 2.4,
    limb: 1.6,
    hand: 1.6,
    foot: 2.0,
    parts: [{ kind: 'shoulders', size: 1.8 }, { kind: 'belt' }, { kind: 'boots' }],
    eyes: 'glow',
  },
  palettes: [
    { name: 'Bronze', main: '#b07a3a', accent: '#4fe0c8', skin: '#c99a5c', dark: '#3a2614', light: '#f6e2bf', eye: '#0c2a26', glow: '#3ef0d0' },
    { name: 'Marble', main: '#e8e2d4', accent: '#d4a640', skin: '#f4f0e6', dark: '#4a4438', light: '#ffffff', eye: '#2a1e06', glow: '#ffc23a' },
    { name: 'Basalt', main: '#4a4a52', accent: '#ff9a3a', skin: '#5e5e68', dark: '#16161b', light: '#d6d6de', eye: '#1e0c02', glow: '#ff8a1a' },
    { name: 'Verdigris', main: '#3f8f80', accent: '#e8c060', skin: '#5aa898', dark: '#123a33', light: '#e6fff6', eye: '#1a1404', glow: '#ffd25a' },
    { name: 'Ivory', main: '#efe4c8', accent: '#3fb8c8', skin: '#fff6e0', dark: '#5a4a2e', light: '#ffffff', eye: '#062026', glow: '#4ad8ff' },
    { name: 'Sandstone', main: '#c89a64', accent: '#c84a2e', skin: '#dcb27e', dark: '#4b331c', light: '#fff1d8', eye: '#2a0a04', glow: '#ff5a3a' },
  ],
  anims: { idle },
  moves,
  ai: { aggression: 0.45, range: 14, zoner: false, upBx: 80, upBy: 100, sideBRecovery: false },
};
