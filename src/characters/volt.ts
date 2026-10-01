// VOLT: the speedster. A wiry courier in a flight jacket and visor. Light, fast, and falls hard.
// Quick kicks, a rapid blaster, a lightning dash, a charged rocket to recover, and a reflector.
// Speeds, jumps and the timing of every normal move copy Fox in Ultimate (docs/smash-reference.md, section 3.2).
import { MAX_PERCENT, ONE_ON_ONE_DAMAGE } from '../sim/constants.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Match } from '../sim/match.ts';
import type { AnimDef, AnimKey, CharacterDef, HitboxDef, MoveDef, MoveScript, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { airPose, body, crouchPose, hb, kick, reach, stancePose, standardGetupAttack, standardGrabs, standardLedgeAttack, standardThrows } from './common.ts';

// Taller and leaner than Blaze: longer legs and a smaller head.
const rig: RigDef = { thigh: 3.35, shin: 3.25, torso: 4.6, neck: 0.5, headR: 2.5, upperArm: 2.9, forearm: 2.75, weapon: 0 };
const { L, A, hs, sh } = body(rig);
const st = stancePose(rig);
const air = airPose(rig);
const cr = crouchPose(rig);
const S = sh(hs);

type P2 = readonly [number, number];
/** Hand target at full reach from the shoulder (0 = forward, 90 = up). */
const R = (hip: P2, torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);
/** Foot target at full reach from the hip (0 = forward, -90 = down, 180 = back). */
const K = (hip: P2, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => kick(rig, hip, ang, ext, side);
/** Knee pulled up with the foot tucked under it: the loaded position before a kick. */
const chamber = (hip: P2, up = 0.55, fwd = 0.42): P2 => [hip[0] + L * fwd, hip[1] - L * (0.92 - up)];

/** Body-frame target that lands on world point `w` once the whole body is rotated by `rot` (keeps a foot planted). */
const unrot = (hip: P2, rot: number, w: P2): P2 => {
  const r = (rot * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const px = hip[0];
  const py = hip[1] + rig.torso * 0.35;
  const dx = w[0] - px;
  const dy = w[1] - py;
  return [px + dx * c - dy * s, py + dx * s + dy * c];
};

const AIR_HIP: P2 = [0, hs];

/** The same hit with two launch angles: one for grounded targets, one for airborne targets. */
const groundAir = (f: readonly [number, number], h: Omit<HitboxDef, 'f'>, airAng: number): HitboxDef[] => [
  hb(f, { ...h, onlyGround: true }),
  hb(f, { ...h, ang: airAng, onlyAir: true }),
];

// ---------------------------------------------------------------- script helpers

/**
 * A small electric hit that adds damage but no knockback and no freeze.
 * The throws use it: the opponent is already flying (or held), and a normal hit would cancel the throw's launch.
 */
function zap(m: Match, a: Fighter, v: Fighter, dmg: number): void {
  if (v.state === 'dead' || v.isIntangible()) return;
  const d = Math.round(dmg * (m.fighters.length === 2 ? ONE_ON_ONE_DAMAGE : 1) * 10) / 10;
  v.percent = Math.min(MAX_PERCENT, v.percent + d);
  v.stats.dmgTaken += d;
  a.stats.dmgDealt += d;
  a.stats.hits++;
  v.lastHitBy = a.id;
  v.lastHitFrame = m.frame;
  const hand = a.world(a.joints.handN.x, a.joints.handN.y);
  m.emit({ t: 'shoot', v: a.id, x: hand.x, y: hand.y, kind: 'laser' });
  m.emit({ t: 'hit', a: a.id, v: v.id, x: v.x, y: v.centerY(), dmg: d, kb: 0, fx: 'elec', ang: 90, sound: 0, sweet: false, ko: false });
}

/** The opponent each throw holds, so the zaps after the release know where to go. */
const thrown = new WeakMap<Fighter, Fighter>();

/** Throw script: remember the victim, then zap them on the given frames. */
const zapThrow = (frames: readonly number[], dmg: number): MoveScript => (f, frame, m) => {
  if (f.grabbing) thrown.set(f, f.grabbing);
  if (!frames.includes(frame)) return;
  const v = f.grabbing ?? thrown.get(f);
  if (!v) return;
  // After the release, only zap an opponent who is still flying from the throw.
  if (!f.grabbing && v.state !== 'hitstun' && v.state !== 'tumble') return;
  zap(m, f, v, dmg);
};

/** The aerial frame VOLT was on when he landed, so a landing move can tell an auto-cancel from a laggy landing. */
const aerialFrame = new WeakMap<Fighter, number>();
const trackFrame: MoveScript = (f, frame) => {
  aerialFrame.set(f, frame);
};

/** Landing out of an aerial that has a landing hit. Inside the auto-cancel window it plays out as a normal 2-frame landing. */
function landingMove(name: string, lag: number, ac: readonly [number, number] | null, hit: HitboxDef[], anim: AnimDef): MoveDef {
  return {
    name,
    len: lag,
    hit,
    anim,
    script: (f, frame) => {
      if (frame !== 1 || !ac) return;
      const af = aerialFrame.get(f) ?? 0;
      if (af < ac[0] || af > ac[1]) f.mf = lag - f.attrs.landLag;
    },
  };
}

/** Jab: keep holding attack and the next part of the combo comes out on this frame. */
const holdInto = (next: string, frame: number): MoveScript => (f, fr, m) => {
  if (fr === frame && f.input.attack) f.startMove(next, m);
};

/** Down special: cancel into a jump from frame 4 on. */
function jumpCancel(f: Fighter, frame: number): void {
  if (frame < 4) return;
  const tap = f.input.tapJump && f.input.y >= 0.66 && f.prev.y < 0.66;
  const press = f.pressed('jump');
  if (!press && !tap) return;
  if (f.grounded) {
    f.consume('jump');
    f.jumpByTap = !press && tap;
    f.forceShortHop = false;
    f.queuedAerial = false;
    f.go('jumpSquat');
    return;
  }
  // In the air the jump press stays buffered, and the air state turns it into a double jump on the next frame.
  if (press && f.jumpsLeft > 0) f.endMove();
}

// ---------------------------------------------------------------- projectiles

const pulse: ProjectileDef = {
  id: 'pulse',
  r: 1.0,
  life: 26,
  speed: 4.6,
  ang: 0,
  look: 'laser',
  color: '#6ff0ff',
  // Flinch only: no knockback. Ultimate's damage drops with range (3.0 / 2.0 / 1.4); the engine has one value.
  hit: { dmg: 2, ang: 361, bkb: 0, kbg: 0, fx: 'elec', hitlag: 0.5, sound: 0 },
};

// ---------------------------------------------------------------- hip positions reused by a move's keys

const J1: P2 = [0.6, hs * 0.9];
const J2: P2 = [1.0, hs * 0.88];
const RJ: P2 = [0.7, hs * 0.98];
const RJF: P2 = [0.1, hs * 0.99];
const FT0: P2 = [-0.3, hs * 0.95];
const FT: P2 = [-0.9, hs * 0.97];
const UT0: P2 = [-0.2, hs * 0.98];
const UT: P2 = [0.3, hs * 1.0];
const DT0: P2 = [-1.0, L * 0.5];
const DT: P2 = [-1.5, L * 0.42];
const DA0: P2 = [0.6, hs];
const DA: P2 = [0.6, hs * 1.08];
const FS0: P2 = [-1.2, L * 0.62];
const FS1: P2 = [1.8, hs * 1.06];
const US0: P2 = [-0.2, L * 0.56];
const US1: P2 = [0, hs * 1.18];
const US2: P2 = [0, hs * 1.38];
const US3: P2 = [0, hs * 1.62];
const DS0: P2 = [0, L * 0.6];
const DS1: P2 = [0, L * 0.34];
const NB: P2 = [0.5, hs * 0.92];
const DB: P2 = [-0.2, hs * 0.86];
const HOLD: P2 = [-0.3, hs * 0.9];

// ---------------------------------------------------------------- up special: the rocket

/** Rocket speed while it flies, before it slows down. The whole flight covers about 47 units. */
const ROCKET_SPEED = 1.85;
/** Launch directions with their own body angle, from straight down (-90) to straight up (90), relative to facing. */
const ROCKET_ANGLES = [-90, -67.5, -45, -22.5, 0, 22.5, 45, 67.5, 90];
const ROCKET_FLAT = 4;

/** Charge script, shared by the ground and air versions. */
const rocketCharge: MoveScript = (f, frame, m) => {
  if (frame === 1) {
    f.vy = 0;
    f.fastFalling = false;
  }
  if (!f.grounded) {
    // Hover: momentum stops and VOLT sinks very slowly.
    f.vx *= 0.82;
    f.vy = Math.max(f.vy - 0.008, -0.12);
  }
  if (frame % 4 === 2 && frame >= 6) m.emit({ t: 'charge', v: f.id, x: f.x, y: f.centerY() });
  if (frame < 42) return;
  // Read the stick on the last charge frame. No direction means straight up.
  const x = f.input.x;
  const y = f.input.y;
  const mag = Math.hypot(x, y);
  let wx = 0;
  let wy = 1;
  if (mag >= 0.3) {
    wx = x / mag;
    wy = y / mag;
    if (Math.abs(wx) > 0.15 && Math.sign(wx) !== f.facing) f.facing = -f.facing as 1 | -1;
  }
  let pick = ROCKET_FLAT;
  if (f.grounded && wy <= 0.1) {
    // Aimed into the floor: fly flat along it instead.
    wx = f.facing;
    wy = 0;
  } else {
    const rel = (Math.atan2(wy, Math.abs(wx)) * 180) / Math.PI;
    for (let i = 0; i < ROCKET_ANGLES.length; i++) if (Math.abs(ROCKET_ANGLES[i] - rel) < Math.abs(ROCKET_ANGLES[pick] - rel)) pick = i;
  }
  f.startMove('rocket' + pick, m);
  f.vx = wx * ROCKET_SPEED;
  f.vy = wy * ROCKET_SPEED;
  // The engine keeps a grounded fighter on the floor, so lift off here.
  if (f.grounded && wy > 0.1) f.grounded = false;
};

function rocketMove(ang: number): MoveDef {
  const rot = 90 - ang;
  const fly: Pose = {
    hip: AIR_HIP,
    torso: 0,
    head: -4,
    armN: R(AIR_HIP, 0, -104, 1.0),
    armF: R(AIR_HIP, 0, -114, 1.0, 'F'),
    legN: K(AIR_HIP, -87, 1.03),
    legF: K(AIR_HIP, -95, 1.0, 'F'),
    rot,
    sx: 1,
    sy: 1,
  };
  const land: Pose = { hip: [-0.2, L * 0.6], torso: 20, head: -12, legN: [L * 0.4, 0], legF: [-L * 0.34, 0], armN: [A * 0.5, L * 0.6 + 2.4], armF: [-A * 0.3, L * 0.6 + 3.2], rot: 0 };
  return {
    name: 'Overcharge',
    special: true,
    len: 49,
    helpless: true,
    helplessLand: 20,
    ledgeFrom: 1,
    gravity: 0,
    drift: 0,
    traction: 0,
    edgeStop: false,
    script: (f, frame) => {
      // Ease off at the end of the flight, then fall helpless. On the ground the move plays to the end.
      if (frame >= 23 && frame <= 30) {
        f.vx *= 0.82;
        f.vy *= 0.82;
      }
      if (frame === 31 && !f.grounded) f.endMove();
      if (frame > 30 && f.grounded) f.vx *= 0.7;
    },
    hit: [
      hb([1, 4], { bone: 'head', r: 3.2, dmg: 16, ang: 60, bkb: 70, kbg: 60, fx: 'elec', shieldDmg: 5, sweet: true }),
      hb([1, 4], { bone: 'chest', r: 3.6, dmg: 16, ang: 60, bkb: 70, kbg: 60, fx: 'elec', shieldDmg: 5 }),
      hb([5, 30], { bone: 'head', r: 2.8, dmg: 10, ang: 60, bkb: 85, kbg: 50, fx: 'elec', shieldDmg: 5 }),
      hb([5, 30], { bone: 'chest', r: 3.2, dmg: 10, ang: 60, bkb: 85, kbg: 50, fx: 'elec', shieldDmg: 5 }),
    ],
    trail: { bone: 'hip', f: [1, 30], width: 3.2 },
    sfx: [[1, 'boost']],
    anim: {
      keys: [
        { f: 0, p: { ...fly, armN: [A * 0.4, S - 1.2], armF: [A * 0.3, S - 1.0], legN: [L * 0.35, L * 0.45], legF: [-L * 0.05, L * 0.35], sy: 0.92 } },
        { f: 2, p: { ...fly, sy: 1.08, face: 'shout' }, e: 'out' },
        { f: 6, p: { ...fly, face: 'shout' }, e: 'inOut' },
        { f: 30, p: { ...fly, legN: K(AIR_HIP, -82, 1.02), legF: K(AIR_HIP, -100, 1.0, 'F'), face: 'shout' } },
        { f: 36, p: { ...land, face: 'focus' }, e: 'out' },
        { f: 49, p: st, e: 'inOut' },
      ],
    },
  };
}

const rockets: Record<string, MoveDef> = Object.fromEntries(ROCKET_ANGLES.map((a, i) => ['rocket' + i, rocketMove(a)]));

/**
 * Sparks around the body while charging: seven quick hits that hold the opponent in place.
 * Electric hits freeze 1.5x longer, so hitlag 0.53 gives Ultimate's 0.8x in total.
 */
const rocketSparks: HitboxDef[] = [20, 22, 24, 26, 28, 30, 32].map((f, i) =>
  hb([f, f], { bone: 'chest', r: 5.4, dmg: 1.8, ang: 105, bkb: 20, kbg: 20, link: true, group: i, fx: 'elec', hitlag: 0.53 }),
);

/** Buzzing while charging: the body jitters a little every frame. */
function buzz(base: Pose, from: number, to: number): AnimKey[] {
  const out: AnimKey[] = [];
  const hip = base.hip ?? AIR_HIP;
  for (let f = from; f <= to; f++) out.push({ f, p: { ...base, hip: [hip[0] + (f % 2 === 0 ? 0.22 : -0.22), hip[1] + (f % 4 < 2 ? 0.1 : -0.1)], face: 'focus' } });
  return out;
}

const CHARGE_GROUND: Pose = { hip: [-0.4, L * 0.55], torso: 30, head: -18, armN: [A * 0.45, L * 0.55 + 2.2], armF: [A * 0.3, L * 0.55 + 2.8], legN: [L * 0.42, 0], legF: [-L * 0.38, 0], rot: 0, sx: 1, sy: 1 };
const CHARGE_AIR: Pose = { hip: AIR_HIP, torso: 34, head: -14, armN: [A * 0.42, hs + 2.0], armF: [A * 0.28, hs + 2.6], legN: [L * 0.34, hs - L * 0.38], legF: [-L * 0.02, hs - L * 0.48], rot: 0, sx: 1, sy: 1 };

function chargeMove(pose: Pose, start: Pose): MoveDef {
  return {
    name: 'Overcharge',
    special: true,
    len: 42,
    gravity: 0,
    drift: 0,
    script: rocketCharge,
    hit: rocketSparks,
    sfx: [[6, 'zap']],
    anim: {
      keys: [
        { f: 0, p: start },
        { f: 6, p: { ...pose, face: 'focus' }, e: 'out' },
        { f: 19, p: { ...pose, face: 'focus' } },
        ...buzz(pose, 20, 33),
        { f: 34, p: { ...pose, face: 'focus' } },
        { f: 42, p: { ...pose, sy: 0.94, face: 'focus' }, e: 'in' },
      ],
    },
  };
}

// ---------------------------------------------------------------- down special: the reflector

/** The straight near arm sweeps up and down in front, fast. Its trail draws a glowing barrier arc. */
function sweep(hip: P2, from: number, to: number, legs: Pose): AnimKey[] {
  const keys: AnimKey[] = [];
  for (let f = from, k = 0; f <= to; f += 3, k++) {
    keys.push({ f, p: { hip, torso: 6, head: -6, armN: R(hip, 6, k % 2 === 0 ? 70 : -48, 1.0), armF: R(hip, 6, -8, 0.86, 'F'), ...legs, face: 'focus' } });
  }
  return keys;
}

function mirrorMove(inAir: boolean): MoveDef {
  const hip: P2 = inAir ? AIR_HIP : DB;
  const legs: Pose = inAir ? { legN: [L * 0.3, hs - L * 0.62], legF: [-L * 0.12, hs - L * 0.74] } : { legN: [L * 0.44, 0], legF: [-L * 0.42, 0] };
  const rest = inAir ? air : st;
  return {
    name: 'Static Mirror',
    special: true,
    len: 36,
    intan: [[2, 3]],
    ...(inAir ? { gravity: 0.35, drift: 0.5, vel: [{ f: 1, vy: 0, set: true }] } : {}),
    script: (f, frame) => jumpCancel(f, frame),
    hit: [
      // A burst on frame 3 (Ultimate's Reflector) that knocks the opponent away at a low angle (ground 10, air 24).
      hb([3, 4], { bone: 'chest', r: 4.8, dmg: 2, ang: inAir ? 24 : 10, bkb: 66, kbg: inAir ? 45 : 32, fx: 'elec', sweet: true }),
      // The mirror: reflects projectiles from frame 4 to 23.
      hb([4, 23], { bone: 'chest', r: 6.6, dmg: 0, ang: 0, bkb: 0, kbg: 0, reflect: true }),
    ],
    trail: { bone: 'handN', f: [4, 23], width: 2.2 },
    sfx: [[3, 'zap']],
    anim: {
      keys: [
        { f: 0, p: rest },
        { f: 3, p: { hip, torso: -2, head: 0, armN: R(hip, -2, 50, 1.0), armF: R(hip, -2, 130, 1.0, 'F'), ...legs, sx: 1, face: 'shout' }, e: 'out' },
        ...sweep(hip, 4, 22, legs),
        { f: 23, p: { armN: R(hip, 6, 10, 1.0), face: 'focus' } },
        { f: 36, p: rest, e: 'inOut' },
      ],
    },
  };
}

// ---------------------------------------------------------------- side special: the lightning dash

/** Hold still for a moment, then streak forward. In the air it ends helpless. */
function boltRush(inAir: boolean): MoveDef {
  const h0: P2 = inAir ? AIR_HIP : [-0.6, L * 0.62];
  const streak: P2 = [0.4, hs * 0.92];
  return {
    name: 'Bolt Rush',
    special: true,
    len: inAir ? 72 : 55,
    helpless: true,
    helplessLand: 16,
    oncePerAir: inAir,
    ledgeFrom: 25,
    edgeStop: false,
    drift: 0,
    gravity: inAir ? 0.5 : 1,
    vel: [
      { f: 1, until: 24, vy: 0, set: true },
      { f: 25, until: 29, vx: 10, set: true },
      { f: 25, until: 29, vy: 0, set: true },
      { f: 30, vx: 1.6, set: true },
    ],
    script: (f, frame, m) => {
      if (frame <= 24) f.vx *= 0.8;
      if (frame > 30) f.vx *= f.grounded ? 0.85 : 0.94;
      if (frame === 25 && f.grounded) m.emit({ t: 'dash', v: f.id, x: f.x, y: f.y, dir: f.facing });
    },
    // VOLT does not freeze when the dash connects: he streaks on through.
    onHit: (f) => {
      f.hitlag = 0;
    },
    hit: [
      hb([25, 29], { bone: 'chest', r: 3.8, dmg: inAir ? 5 : 8, ang: inAir ? 60 : 85, bkb: inAir ? 15 : 35, kbg: inAir ? 148 : 110, fx: 'elec', sweet: true }),
      hb([25, 29], { bone: 'hip', r: 3.2, dmg: inAir ? 5 : 8, ang: inAir ? 60 : 85, bkb: inAir ? 15 : 35, kbg: inAir ? 148 : 110, fx: 'elec' }),
    ],
    trail: { bone: 'chest', f: [24, 32], width: 4 },
    sfx: [[2, 'zap'], [25, 'boost']],
    anim: {
      keys: [
        { f: 0, p: inAir ? air : st },
        { f: 6, p: { hip: h0, torso: 34, head: -26, legN: inAir ? [L * 0.36, hs - L * 0.45] : [L * 0.3, 0], legF: inAir ? [-L * 0.3, hs - L * 0.62] : [-L * 0.52, 0], armN: [-A * 0.55, h0[1] + 2.0], armF: [-A * 0.75, h0[1] + 2.6], face: 'focus' }, e: 'out' },
        { f: 24, p: { face: 'focus' } },
        { f: 25, p: { hip: streak, torso: 62, head: -50, legN: K(streak, -150, 1.0), legF: K(streak, -168, 1.0, 'F'), armN: R(streak, 62, 160, 1.02), armF: R(streak, 62, 172, 1.0, 'F'), face: 'shout' }, e: 'out' },
        { f: 29, p: { face: 'shout' } },
        ...(inAir
          ? [
              // In the air: pull out of the streak and tuck, drifting on.
              { f: 32, p: { hip: AIR_HIP, torso: -12, head: 8, legN: [L * 0.42, hs - L * 0.5], legF: [-L * 0.1, hs - L * 0.66], armN: [A * 0.55, S - 1.0], armF: [-A * 0.5, S - 0.4], face: 'focus' }, e: 'out' },
              { f: 44, p: { ...air, torso: -4, face: 'focus' }, e: 'inOut' },
            ] as AnimKey[]
          : [
              // On the ground: plant the feet and skid to a stop.
              { f: 31, p: { hip: [0.2, hs * 0.88], torso: 30, head: -18, legN: [L * 0.52, L * 0.22], legF: [-L * 0.36, L * 0.3], armN: [-A * 0.6, S - 0.6], armF: [-A * 0.7, S], face: 'focus' }, e: 'out' },
              { f: 33, p: { hip: [-0.4, hs * 0.8], torso: -14, head: 10, legN: [L * 0.62, 0], legF: [-L * 0.12, 0], armN: [A * 0.55, S - 1.6], armF: [-A * 0.45, S - 1.0], face: 'focus' }, e: 'out' },
              { f: 42, p: { hip: [-0.3, hs * 0.85], torso: -6, face: 'focus' }, e: 'inOut' },
            ] as AnimKey[]),
        { f: inAir ? 72 : 55, p: inAir ? air : st, e: 'inOut' },
      ],
    },
  };
}

// ---------------------------------------------------------------- throws

/** Fox's throw numbers. The forward throw strikes before the release; the others add three 2% zaps. */
function throws(): Record<'fthrow' | 'bthrow' | 'uthrow' | 'dthrow', MoveDef> {
  const t = standardThrows(rig, {
    f: { f: 11, faf: 34, dmg: 3, ang: 40, bkb: 35, kbg: 130 },
    b: { f: 10, faf: 50, dmg: 2, ang: 56, bkb: 80, kbg: 85 },
    u: { f: 7, faf: 50, dmg: 2, ang: 90, bkb: 75, kbg: 110 },
    d: { f: 34, faf: 55, dmg: 1, ang: 60, bkb: 85, kbg: 100 },
  });
  const hold: Pose = { hip: HOLD, torso: 2, head: -6, armN: [A * 0.8, S - A * 0.3], armF: [A * 0.7, S - A * 0.15], legN: [L * 0.35, 0], legF: [-L * 0.35, 0], rot: 0, sx: 1 };
  const FH: P2 = [0.9, hs * 0.88];
  // Aim at the flying opponent, kick back on each zap.
  const aim = (hip: P2, torso: number, ang: number, zaps: readonly number[], sx: number, from: number): AnimKey[] => [
    { f: from, p: { hip, torso, head: -10, armN: R(hip, torso, ang, 1.04), armF: [-A * 0.3, hip[1] + 2.0], legN: [L * 0.42, 0], legF: [-L * 0.38, 0], sx, face: 'focus' }, e: 'out' },
    ...zaps.flatMap((z, i) => [
      { f: z, p: { torso: torso - 8, armN: R(hip, torso - 8, ang + 8 + i * 5, 1.04), sx, face: 'shout' as const } },
      { f: z + 3, p: { torso, armN: R(hip, torso, ang + i * 5 + 4, 1.04), sx, face: 'focus' as const } },
    ]),
  ];
  const BH: P2 = [0, hs * 0.95];
  const UH: P2 = [0, hs * 0.97];
  return {
    // A palm strike on frame 10 (4%), then the release on frame 11.
    fthrow: {
      ...t.fthrow,
      script: zapThrow([10], 4),
      anim: {
        keys: [
          { f: 0, p: hold },
          { f: 6, p: { hip: [-0.8, hs * 0.9], torso: -8, head: -4, armN: [A * 0.62, S - 1.5], armF: [-A * 0.15, S - 2.8], face: 'focus' }, e: 'out' },
          { f: 10, p: { hip: FH, torso: 26, head: -18, armN: [A * 0.72, S - 1.2], armF: R(FH, 26, -2, 1.04, 'F'), legN: [L * 0.56, 0], legF: [-L * 0.36, 0], face: 'shout' }, e: 'in' },
          { f: 16, p: { face: 'shout' } },
          { f: 33, p: st, e: 'inOut' },
        ],
      },
    },
    // Spin and throw behind, then turn and zap the opponent three times as they fly.
    bthrow: {
      ...t.bthrow,
      script: zapThrow([16, 22, 28], 2),
      anim: {
        keys: [
          { f: 0, p: hold },
          { f: 4, p: { torso: -10, armN: [A * 0.9, S + A * 0.1], face: 'focus' } },
          { f: 7, p: { sx: -1, torso: 6, armN: [A * 0.8, S], face: 'focus' }, e: 'step' },
          { f: 10, p: { sx: -1, torso: 25, armN: [A * 1.0, S + A * 0.2], face: 'shout' }, e: 'out' },
          ...aim(BH, -6, 46, [16, 22, 28], -1, 13),
          { f: 36, p: { sx: -1, hip: BH, torso: 4, armN: [A * 0.5, S - 1.2], face: 'focus' }, e: 'inOut' },
          { f: 37, p: { ...st, sx: 1 }, e: 'step' },
          { f: 49, p: st },
        ],
      },
    },
    // Toss straight up, then zap upward three times.
    uthrow: {
      ...t.uthrow,
      script: zapThrow([14, 20, 26], 2),
      anim: {
        keys: [
          { f: 0, p: hold },
          { f: 3, p: { hip: [0, hs * 0.72], torso: 14, armN: [A * 0.5, sh(hs * 0.72) - A * 0.2], armF: [A * 0.4, sh(hs * 0.72) - A * 0.1], face: 'focus' }, e: 'out' },
          { f: 7, p: { hip: [0, hs * 1.02], torso: -6, armN: [A * 0.25, S + A * 0.95], armF: [A * 0.1, S + A * 0.9], face: 'shout' }, e: 'out' },
          ...aim(UH, -4, 86, [14, 20, 26], 1, 11).map((k) => ({ ...k, p: { ...k.p, head: -22 } })),
          { f: 34, p: { hip: UH, torso: 6, head: -6, armN: [A * 0.5, S - 0.8] }, e: 'inOut' },
          { f: 49, p: st, e: 'inOut' },
        ],
      },
    },
    // Hold the opponent at arm's length and zap them three times, then shove them away.
    dthrow: {
      ...t.dthrow,
      script: zapThrow([14, 20, 26], 2),
      anim: {
        keys: [
          { f: 0, p: hold },
          { f: 8, p: { hip: [-0.5, hs * 0.88], torso: -2, armN: [A * 0.82, S - A * 0.3], armF: [-A * 0.2, S - 2.6], face: 'focus' }, e: 'out' },
          ...[14, 20, 26].flatMap((z) => [
            { f: z, p: { hip: [-0.2, hs * 0.86] as P2, torso: 8, armF: R([-0.2, hs * 0.86], 8, 6, 0.95, 'F'), sy: 0.97, face: 'shout' as const }, e: 'out' as const },
            { f: z + 3, p: { hip: [-0.5, hs * 0.88] as P2, torso: -2, armF: [-A * 0.2, S - 2.6] as P2, sy: 1, face: 'focus' as const } },
          ]),
          { f: 31, p: { hip: [-0.9, hs * 0.9], torso: -10, armN: [A * 0.7, S - A * 0.25], face: 'focus' }, e: 'inOut' },
          { f: 34, p: { hip: [0.8, hs * 0.84], torso: 30, head: -20, armN: [A * 0.98, S - A * 0.3], armF: R([0.8, hs * 0.84], 30, -10, 1.0, 'F'), legN: [L * 0.56, 0], legF: [-L * 0.36, 0], face: 'shout' }, e: 'in' },
          { f: 40, p: { face: 'shout' } },
          { f: 54, p: st, e: 'inOut' },
        ],
      },
    },
  };
}

// ---------------------------------------------------------------- moves

const moves: Record<string, MoveDef> = {
  // ---------------------------------------------------------------- ground
  jab1: {
    name: 'Quick Jab',
    len: 17,
    chain: [{ into: 'jab2', from: 5, to: 17, on: 'attack' }],
    script: holdInto('jab2', 12),
    hit: [
      hb([2, 2], { bone: 'handN', r: 2.2, dmg: 1.8, ang: 361, bkb: 20, kbg: 35, hitlag: 1.8 }),
      hb([2, 2], { bone: 'elbowN', r: 1.9, dmg: 1.8, ang: 361, bkb: 20, kbg: 33, hitlag: 1.8 }),
      hb([2, 2], { bone: 'chest', x: 1.4, r: 1.8, dmg: 1.8, ang: 180, bkb: 15, kbg: 20, hitlag: 1.8 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 1, p: { hip: [0.2, hs * 0.92], torso: 14, head: -12, armN: [A * 0.32, S - 1.9], armF: [A * 0.3, S - 0.6], face: 'focus' } },
        { f: 2, p: { hip: J1, torso: 18, head: -14, armN: R(J1, 18, -4), armF: [A * 0.16, S - 0.9], legN: [L * 0.46, 0], legF: [-L * 0.36, 0], face: 'focus' }, e: 'out' },
        { f: 5, p: { face: 'focus' } },
        { f: 17, p: st, e: 'inOut' },
      ],
    },
  },
  jab2: {
    name: 'Cross',
    len: 20,
    chain: [{ into: 'jabRapid', from: 6, to: 20, on: 'attack' }],
    script: holdInto('jabRapid', 12),
    hit: [
      hb([2, 2], { bone: 'handF', r: 2.2, dmg: 1.0, ang: 361, bkb: 20, kbg: 35 }),
      hb([2, 2], { bone: 'elbowF', r: 1.9, dmg: 1.0, ang: 361, bkb: 20, kbg: 33 }),
      hb([2, 2], { bone: 'chest', x: 1.4, r: 1.8, dmg: 1.0, ang: 180, bkb: 20, kbg: 20 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: J1, torso: 18, head: -14, armN: R(J1, 18, -4), armF: [A * 0.16, S - 0.9], legN: [L * 0.46, 0], legF: [-L * 0.36, 0] } },
        { f: 1, p: { hip: [0.8, hs * 0.89], torso: 20, armN: [A * 0.3, S - 1.8], armF: [A * 0.05, S - 1.9], face: 'focus' } },
        { f: 2, p: { hip: J2, torso: 26, head: -18, armN: [-A * 0.04, S - 2.6], armF: R(J2, 26, 0, 1.04, 'F'), legN: [L * 0.52, 0], legF: [-L * 0.34, 0], face: 'focus' }, e: 'out' },
        { f: 6, p: { face: 'focus' } },
        { f: 20, p: st, e: 'inOut' },
      ],
    },
  },
  jabRapid: {
    name: 'Strobe Kicks',
    len: 14,
    rehit: 2,
    // Keep kicking while attack is held or mashed. Otherwise finish.
    script: (f, frame, m) => {
      if (frame !== 14) return;
      if (f.input.attack || f.pressed('attack', 8)) {
        f.consume('attack');
        f.mf = 4;
      } else f.startMove('jabFinish', m);
    },
    // The kicks blur past the foot, so each hit reaches a little beyond it.
    hit: [5, 7, 9, 11, 13].flatMap((k) => [
      hb([k, k], { bone: 'footN', r: 2.7, dmg: 0.6, ang: 361, bkb: 7, kbg: 20, hitlag: 0.5 }),
      hb([k, k], { bone: 'footN', x: 1.6, r: 2.2, dmg: 0.6, ang: 361, bkb: 7, kbg: 20, hitlag: 0.5 }),
      hb([k, k], { bone: 'kneeN', r: 2.2, dmg: 0.6, ang: 361, bkb: 7, kbg: 20, hitlag: 0.5 }),
    ]),
    anim: {
      keys: [
        { f: 0, p: { hip: J2, torso: 26, armN: [-A * 0.04, S - 2.6], armF: R(J2, 26, 0, 1.04, 'F'), legN: [L * 0.52, 0], legF: [-L * 0.34, 0] } },
        { f: 3, p: { hip: RJ, torso: -12, head: 8, armN: [A * 0.5, S - 0.6], armF: [A * 0.25, S + 0.2], legN: chamber(RJ, 0.6), legF: [-L * 0.12, 0], face: 'focus' }, e: 'out' },
        { f: 4, p: { legN: chamber(RJ, 0.6), face: 'focus' } },
        { f: 5, p: { torso: -16, legN: K(RJ, 8, 1.05), armN: [A * 0.3, S - 0.9], face: 'shout' } },
        { f: 6, p: { torso: -12, legN: chamber(RJ, 0.55), face: 'focus' } },
        { f: 7, p: { torso: -18, legN: K(RJ, -12, 1.05), armN: [A * 0.55, S - 0.3], face: 'shout' } },
        { f: 8, p: { torso: -12, legN: chamber(RJ, 0.6), face: 'focus' } },
        { f: 9, p: { torso: -20, legN: K(RJ, 24, 1.04), armN: [A * 0.3, S - 0.9], face: 'shout' } },
        { f: 10, p: { torso: -12, legN: chamber(RJ, 0.62), face: 'focus' } },
        { f: 11, p: { torso: -16, legN: K(RJ, 0, 1.05), armN: [A * 0.55, S - 0.3], face: 'shout' } },
        { f: 12, p: { torso: -12, legN: chamber(RJ, 0.55), face: 'focus' } },
        { f: 13, p: { torso: -18, legN: K(RJ, -16, 1.05), armN: [A * 0.3, S - 0.9], face: 'shout' } },
        { f: 14, p: { torso: -12, legN: chamber(RJ, 0.6), armN: [A * 0.5, S - 0.6], face: 'focus' } },
      ],
    },
  },
  jabFinish: {
    name: 'Strobe Finisher',
    len: 38,
    hit: [
      hb([3, 4], { bone: 'footN', r: 3.0, dmg: 2, ang: 361, bkb: 55, kbg: 130, hitlag: 3, sweet: true }),
      hb([3, 4], { bone: 'kneeN', r: 2.3, dmg: 2, ang: 361, bkb: 55, kbg: 130, hitlag: 3 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: RJ, torso: -12, head: 8, armN: [A * 0.5, S - 0.6], armF: [A * 0.25, S + 0.2], legN: chamber(RJ, 0.6), legF: [-L * 0.12, 0] } },
        { f: 2, p: { hip: [0.3, hs * 0.97], torso: -4, legN: chamber([0.3, hs * 0.97], 0.74, 0.34), armN: [-A * 0.2, S - 1.0], face: 'focus' }, e: 'out' },
        { f: 3, p: { hip: RJF, torso: -30, head: 22, legN: K(RJF, 18, 1.06), legF: [-L * 0.2, 0], armN: [-A * 0.7, S - 2.0], armF: [A * 0.15, S + 0.6], face: 'shout' }, e: 'out' },
        { f: 10, p: { face: 'shout' } },
        { f: 22, p: { hip: [-0.3, hs * 0.95], torso: -4, head: 2, legN: chamber([-0.3, hs * 0.95], 0.45), armN: [A * 0.2, S - 1.2] }, e: 'inOut' },
        { f: 38, p: st, e: 'inOut' },
      ],
    },
  },
  ftilt: {
    name: 'Snap Kick',
    len: 23,
    hit: [
      hb([6, 8], { bone: 'footN', r: 2.7, dmg: 6, ang: 361, bkb: 40, kbg: 80 }),
      hb([6, 8], { bone: 'kneeN', r: 2.2, dmg: 6, ang: 361, bkb: 40, kbg: 80 }),
    ],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 3, p: { hip: FT0, torso: -2, head: 2, legN: chamber(FT0, 0.62), legF: [-L * 0.24, 0], armN: [-A * 0.15, S - 1.3], armF: [A * 0.45, S - 0.5], face: 'focus' }, e: 'out' },
        { f: 6, p: { hip: FT, torso: -26, head: 18, legN: K(FT, 5, 1.05), legF: [-L * 0.34, 0], armN: [-A * 0.66, S - 1.9], armF: [A * 0.3, S - 0.2], face: 'shout' }, e: 'in' },
        { f: 9, p: { face: 'shout' } },
        { f: 15, p: { hip: FT0, torso: -6, head: 4, legN: chamber(FT0, 0.45) }, e: 'inOut' },
        { f: 23, p: st, e: 'inOut' },
      ],
    },
  },
  utilt: {
    name: 'Arc Flick',
    len: 27,
    hit: [
      ...groundAir([3, 5], { bone: 'footN', r: 3.0, dmg: 8, ang: 110, bkb: 20, kbg: 125, sweet: true }, 84),
      ...groundAir([3, 5], { bone: 'kneeN', r: 2.4, dmg: 7, ang: 110, bkb: 20, kbg: 125 }, 84),
      ...groundAir([3, 5], { bone: 'hip', r: 2.4, dmg: 6, ang: 110, bkb: 20, kbg: 125 }, 84),
      ...groundAir([6, 7], { bone: 'footN', r: 2.6, dmg: 6, ang: 110, bkb: 20, kbg: 110 }, 84),
      ...groundAir([6, 7], { bone: 'kneeN', r: 2.1, dmg: 5, ang: 110, bkb: 20, kbg: 110 }, 84),
    ],
    trail: { bone: 'footN', f: [2, 8] },
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 1, p: { hip: UT0, torso: -4, head: 2, legN: K(UT0, 18, 0.94), legF: unrot(UT0, -6, [-0.5, 0]), armN: [A * 0.3, S - 2.6], armF: [-A * 0.5, S - 1.4], rot: -6, face: 'focus' } },
        // The whole body tips back on the planted foot, so the kick sweeps up clear of the head.
        { f: 3, p: { hip: UT, torso: -10, head: 4, legN: K(UT, 50, 1.05), legF: unrot(UT, -16, [-0.6, 0]), armN: [A * 0.3, S - 3.8], armF: [-A * 0.7, S - 1.6], rot: -16, face: 'shout' }, e: 'out' },
        { f: 5, p: { torso: -14, head: 6, legN: K(UT, 64, 1.05), legF: unrot(UT, -24, [-0.6, 0]), rot: -24, face: 'shout' } },
        { f: 7, p: { torso: -16, head: 8, legN: K(UT, 76, 1.03), legF: unrot(UT, -28, [-0.6, 0]), rot: -28, face: 'shout' } },
        { f: 13, p: { hip: [-0.2, hs * 0.96], torso: -8, head: 4, legN: chamber([-0.2, hs * 0.96], 0.52), legF: [-L * 0.1, 0], armN: [A * 0.4, S - 1.6], armF: [-A * 0.3, S - 1.2], rot: 0 }, e: 'inOut' },
        { f: 27, p: st, e: 'inOut' },
      ],
    },
  },
  dtilt: {
    name: 'Ground Wire',
    len: 27,
    hit: [
      hb([7, 8], { bone: 'footN', r: 2.7, dmg: 8, ang: 77, bkb: 70, kbg: 50, sweet: true }),
      hb([7, 8], { bone: 'kneeN', r: 2.2, dmg: 7, ang: 75, bkb: 70, kbg: 50 }),
      hb([7, 8], { bone: 'hip', x: 1.2, r: 2.2, dmg: 7, ang: 72, bkb: 70, kbg: 50 }),
    ],
    anim: {
      keys: [
        { f: 0, p: cr },
        { f: 4, p: { hip: DT0, torso: 18, head: -10, legN: chamber(DT0, 0.42, 0.3), legF: [-L * 0.36, 0], armN: [A * 0.42, DT0[1] + 4.2], armF: [A * 0.22, DT0[1] + 4.8], face: 'focus' }, e: 'out' },
        { f: 7, p: { hip: DT, torso: 8, head: -4, legN: K(DT, -8, 1.05), legF: [-L * 0.4, 0], armN: [A * 0.32, DT[1] + 4.6], armF: [A * 0.12, DT[1] + 5.2], face: 'shout' }, e: 'in' },
        { f: 12, p: { face: 'shout' } },
        { f: 27, p: cr, e: 'inOut' },
      ],
    },
  },
  dashAttack: {
    name: 'Courier Kick',
    len: 31,
    traction: 0.9,
    vel: [{ f: 1, vx: 2.3, set: true }],
    hit: [
      hb([4, 7], { bone: 'footN', r: 3.0, dmg: 6, ang: 70, bkb: 55, kbg: 90, hitlag: 1.15, sweet: true }),
      hb([4, 7], { bone: 'kneeN', r: 2.4, dmg: 6, ang: 70, bkb: 55, kbg: 90, hitlag: 1.15 }),
      hb([8, 15], { bone: 'footN', r: 2.6, dmg: 4, ang: 70, bkb: 40, kbg: 90, hitlag: 1.15 }),
      hb([8, 15], { bone: 'kneeN', r: 2.1, dmg: 4, ang: 70, bkb: 40, kbg: 90, hitlag: 1.15 }),
    ],
    anim: {
      keys: [
        { f: 0, p: { hip: [0.6, hs * 0.86], torso: 22, head: -18, legN: [L * 0.5, L * 0.05], legF: [-L * 0.5, L * 0.38], armN: [-A * 0.5, S - 2.2], armF: [A * 0.6, S - 1.2] } },
        { f: 2, p: { hip: DA0, torso: -2, head: 0, legN: chamber(DA0, 0.66), legF: [-L * 0.4, L * 0.35], armN: [-A * 0.4, S - 1.0], armF: [A * 0.3, S - 0.4], face: 'focus' }, e: 'out' },
        { f: 4, p: { hip: DA, torso: -30, head: 22, legN: K(DA, 2, 1.06), legF: [-L * 0.2, L * 0.62], armN: [-A * 0.62, S - 0.6], armF: [-A * 0.3, S + 1.4], face: 'shout' }, e: 'in' },
        { f: 15, p: { torso: -24, legN: K(DA, -4, 1.03), face: 'shout' } },
        { f: 22, p: { hip: [0.4, hs * 0.8], torso: 12, head: -6, legN: [L * 0.42, 0], legF: [-L * 0.32, 0], armN: [A * 0.4, S - 1.6], armF: [-A * 0.2, S - 1.2] }, e: 'inOut' },
        { f: 31, p: st, e: 'inOut' },
      ],
    },
  },
  fsmash: {
    name: 'Breaker Kick',
    len: 45,
    charge: { f: 4 },
    vel: [{ f: 11, vx: 1.2, set: true }],
    hit: [
      hb([13, 14], { bone: 'footN', r: 3.2, dmg: 14, ang: 361, bkb: 28, kbg: 100, fx: 'elec', sweet: true }),
      hb([13, 14], { bone: 'kneeN', r: 2.5, dmg: 14, ang: 361, bkb: 28, kbg: 100, fx: 'elec' }),
      hb([15, 16], { bone: 'footN', r: 2.8, dmg: 11, ang: 361, bkb: 30, kbg: 100 }),
      hb([15, 16], { bone: 'kneeN', r: 2.2, dmg: 11, ang: 361, bkb: 30, kbg: 100 }),
    ],
    trail: { bone: 'footN', f: [11, 16], width: 3 },
    sfx: [[13, 'zap']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 4, p: { hip: FS0, torso: 24, head: -16, legN: [L * 0.3, 0], legF: [-L * 0.48, 0], armN: [-A * 0.55, L * 0.62 + 2.2], armF: [A * 0.45, L * 0.62 + 3.4], face: 'focus' }, e: 'out' },
        { f: 9, p: { hip: [-1.4, L * 0.6], torso: 28, face: 'focus' }, e: 'inOut' },
        { f: 11, p: { hip: [0.2, hs], torso: -4, head: 4, legN: chamber([0.2, hs], 0.72, 0.4), legF: [-L * 0.25, L * 0.12], armN: [-A * 0.3, S - 0.8], armF: [A * 0.3, S - 0.2], face: 'focus' }, e: 'out' },
        { f: 13, p: { hip: FS1, torso: -32, head: 22, legN: K(FS1, 6, 1.06), legF: [-L * 0.1, L * 0.5], armN: [-A * 0.72, S - 0.6], armF: [-A * 0.3, S + 1.4], face: 'shout' }, e: 'in' },
        { f: 18, p: { face: 'shout' } },
        { f: 26, p: { hip: [1.6, hs * 0.82], torso: 10, head: -4, legN: [L * 0.48, 0], legF: [-L * 0.3, 0], armN: [A * 0.3, S - 1.6], armF: [-A * 0.3, S - 1.0] }, e: 'inOut' },
        { f: 45, p: st, e: 'inOut' },
      ],
    },
  },
  usmash: {
    name: 'Static Flip',
    len: 55,
    charge: { f: 2 },
    hit: [
      hb([8, 9], { bone: 'footN', r: 3.4, dmg: 16, ang: 80, bkb: 30, kbg: 97, fx: 'elec', sweet: true }),
      hb([8, 9], { bone: 'kneeN', r: 2.6, dmg: 16, ang: 80, bkb: 30, kbg: 97, fx: 'elec' }),
      hb([10, 11], { bone: 'footN', r: 3.0, dmg: 11, ang: 361, bkb: 10, kbg: 100 }),
      hb([10, 11], { bone: 'kneeN', r: 2.3, dmg: 11, ang: 361, bkb: 10, kbg: 100 }),
    ],
    trail: { bone: 'footN', f: [6, 13], width: 3 },
    sfx: [[8, 'zap']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 2, p: { hip: US0, torso: 28, head: -14, legN: [L * 0.36, 0], legF: [-L * 0.36, 0], armN: [-A * 0.35, US0[1] + 1.8], armF: [-A * 0.55, US0[1] + 2.2], face: 'focus' }, e: 'out' },
        { f: 6, p: { hip: US1, torso: -6, head: 6, legN: K(US1, 26, 1.0), legF: K(US1, -96, 1.0, 'F'), armN: R(US1, -6, -120, 1.0), armF: R(US1, -6, -135, 1.0, 'F'), rot: -16, face: 'focus' }, e: 'out' },
        { f: 8, p: { hip: US2, torso: -10, head: 10, legN: K(US2, 40, 1.06), legF: K(US2, -116, 1.0, 'F'), armN: R(US2, -10, -110, 1.0), armF: R(US2, -10, -130, 1.0, 'F'), rot: -50, face: 'shout' }, e: 'out' },
        { f: 11, p: { hip: [0, hs * 1.5], legN: K([0, hs * 1.5], 38, 1.05), legF: K([0, hs * 1.5], -116, 1.0, 'F'), rot: -96, face: 'shout' } },
        { f: 15, p: { hip: US3, torso: 20, head: -6, legN: chamber(US3, 0.74, 0.4), legF: chamber(US3, 0.62, 0.2), armN: [A * 0.4, US3[1] + 2.0], armF: [A * 0.2, US3[1] + 2.4], rot: -200, face: 'focus' }, e: 'inOut' },
        { f: 20, p: { hip: [0, hs * 1.25], torso: 10, legN: [L * 0.25, hs * 1.25 - L * 0.95], legF: [-L * 0.2, hs * 1.25 - L * 0.92], armN: [A * 0.5, hs * 1.25 + 2.4], armF: [-A * 0.2, hs * 1.25 + 3.0], rot: -330 }, e: 'inOut' },
        { f: 24, p: { hip: [-0.2, L * 0.6], torso: 22, head: -12, legN: [L * 0.38, 0], legF: [-L * 0.34, 0], armN: [A * 0.5, L * 0.6 + 2.2], armF: [-A * 0.3, L * 0.6 + 3.0], rot: -360, face: 'focus' }, e: 'out' },
        { f: 55, p: { ...st, rot: -360 }, e: 'inOut' },
      ],
    },
  },
  dsmash: {
    name: 'Grounding Split',
    len: 52,
    charge: { f: 3 },
    hit: [
      hb([6, 7], { bone: 'footN', r: 3.2, dmg: 14, ang: 25, bkb: 30, kbg: 75, fx: 'elec', sweet: true }),
      hb([6, 7], { bone: 'footF', r: 3.2, dmg: 14, ang: 25, bkb: 30, kbg: 75, fx: 'elec', dir: 'back', sweet: true }),
      hb([6, 7], { bone: 'kneeN', r: 2.5, dmg: 12, ang: 361, bkb: 30, kbg: 75 }),
      hb([6, 7], { bone: 'kneeF', r: 2.5, dmg: 12, ang: 361, bkb: 30, kbg: 75, dir: 'back' }),
    ],
    sfx: [[6, 'zap']],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 3, p: { hip: DS0, torso: 10, head: -8, legN: [L * 0.2, 0], legF: [-L * 0.2, 0], armN: [A * 0.3, DS0[1] + 4.0], armF: [-A * 0.2, DS0[1] + 4.2], face: 'focus' }, e: 'out' },
        { f: 6, p: { hip: DS1, torso: 4, head: -4, legN: K(DS1, -8, 1.06), legF: K(DS1, 188, 1.06, 'F'), armN: R(DS1, 4, 40, 0.98), armF: R(DS1, 4, 140, 0.98, 'F'), face: 'shout' }, e: 'in' },
        { f: 14, p: { face: 'shout' } },
        { f: 32, p: { hip: DS0, torso: 18, head: -10, legN: [L * 0.36, 0], legF: [-L * 0.34, 0], armN: [A * 0.5, DS0[1] + 2.6], armF: [A * 0.2, DS0[1] + 3.2] }, e: 'inOut' },
        { f: 52, p: st, e: 'inOut' },
      ],
    },
  },

  // ---------------------------------------------------------------- air
  nair: {
    name: 'Live Wire',
    air: true,
    len: 38,
    landLag: 7,
    autoCancel: [4, 31],
    hit: [
      hb([4, 6], { bone: 'footN', r: 2.9, dmg: 9, ang: 361, bkb: 10, kbg: 100, sweet: true }),
      hb([4, 6], { bone: 'kneeN', r: 2.4, dmg: 9, ang: 361, bkb: 10, kbg: 100 }),
      hb([7, 23], { bone: 'footN', r: 2.5, dmg: 6, ang: 361, bkb: 0, kbg: 100 }),
      hb([7, 23], { bone: 'kneeN', r: 2.1, dmg: 6, ang: 361, bkb: 0, kbg: 100 }),
    ],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 2, p: { hip: AIR_HIP, torso: -6, head: 4, legN: chamber(AIR_HIP, 0.7), legF: [-L * 0.1, L * 0.5], armN: [-A * 0.3, S - 1.6], armF: [A * 0.3, S + 0.2], face: 'focus' }, e: 'out' },
        { f: 4, p: { torso: -18, head: 12, legN: K(AIR_HIP, -10, 1.05), legF: [-L * 0.08, L * 0.62], armN: [-A * 0.55, S - 2.4], armF: [A * 0.35, S + 0.2], face: 'shout' }, e: 'in' },
        { f: 23, p: { torso: -12, head: 8, legN: K(AIR_HIP, -16, 1.02), face: 'shout' } },
        { f: 38, p: air, e: 'inOut' },
      ],
    },
  },
  fair: {
    name: 'Piston Kicks',
    air: true,
    len: 43,
    landLag: 18,
    autoCancel: [1, 45],
    landInto: 'fairLand',
    hit: [
      // Four quick kicks that carry the opponent along, then a fifth that launches.
      ...[7, 11, 16, 21].flatMap((f, i) => {
        const fr: [number, number] = [f, f + 1];
        const dmg = [1.8, 1.3, 1.8, 2.8][i];
        return [
          hb(fr, { bone: 'footN', r: 3.0, dmg, ang: 75, bkb: 0, kbg: 100, fkb: 50, group: i, hitlag: 0.66, onlyGround: true }),
          hb(fr, { bone: 'footN', r: 3.0, dmg, ang: 0, bkb: 0, kbg: 0, link: true, group: i, hitlag: 0.66, onlyAir: true }),
        ];
      }),
      hb([26, 27], { bone: 'footN', r: 3.2, dmg: 4.8, ang: 70, bkb: 60, kbg: 103, fx: 'elec', group: 4, sweet: true }),
      hb([26, 27], { bone: 'kneeN', r: 2.5, dmg: 4.8, ang: 70, bkb: 60, kbg: 103, fx: 'elec', group: 4 }),
    ],
    script: trackFrame,
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 5, p: { hip: AIR_HIP, torso: -8, head: 6, legN: chamber(AIR_HIP, 0.72, 0.36), legF: chamber(AIR_HIP, 0.6, 0.06), armN: [-A * 0.45, S - 2.2], armF: [A * 0.35, S + 0.4], face: 'focus' }, e: 'out' },
        ...[[7, 4], [11, 22], [16, -12], [21, 10]].flatMap(([f, ang]) => [
          { f, p: { torso: -16, legN: K(AIR_HIP, ang, 1.05), face: 'shout' as const } },
          { f: f + 2, p: { torso: -8, legN: chamber(AIR_HIP, 0.72, 0.36), face: 'focus' as const } },
        ]),
        { f: 24, p: { torso: -2, legN: chamber(AIR_HIP, 0.78, 0.3), face: 'focus' }, e: 'out' },
        { f: 26, p: { torso: -26, head: 18, legN: K(AIR_HIP, 6, 1.07), armN: [-A * 0.6, S - 2.4], armF: [A * 0.2, S + 1.0], face: 'shout' }, e: 'in' },
        { f: 30, p: { face: 'shout' } },
        { f: 43, p: air, e: 'inOut' },
      ],
    },
  },
  fairLand: landingMove('Piston Landing', 18, null, [hb([1, 1], { bone: 'footN', r: 3.2, dmg: 2, ang: 60, bkb: 100, kbg: 35 })], {
    keys: [
      { f: 0, p: { hip: AIR_HIP, torso: -16, legN: K(AIR_HIP, 4, 1.05), legF: chamber(AIR_HIP, 0.6, 0.06) } },
      { f: 2, p: { hip: [0.2, L * 0.56], torso: 22, head: -12, legN: [L * 0.44, 0], legF: [-L * 0.3, 0], armN: [A * 0.5, L * 0.56 + 2.4], armF: [-A * 0.3, L * 0.56 + 3.2], sy: 0.95, face: 'focus' }, e: 'out' },
      { f: 18, p: st, e: 'inOut' },
    ],
  }),
  bair: {
    name: 'Back Spark',
    air: true,
    len: 48,
    landLag: 9,
    autoCancel: [7, 17],
    hit: [
      hb([9, 11], { bone: 'footN', r: 3.1, dmg: 13, ang: 30, dir: 'back', bkb: 20, kbg: 88, fx: 'elec', sweet: true }),
      hb([9, 11], { bone: 'kneeN', r: 2.5, dmg: 13, ang: 30, dir: 'back', bkb: 20, kbg: 88, fx: 'elec' }),
    ],
    sfx: [[9, 'zap']],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 6, p: { hip: AIR_HIP, torso: 22, head: -14, legN: [L * 0.18, hs - L * 0.2], legF: [L * 0.1, hs - L * 0.45], armN: [A * 0.6, S - 0.4], armF: [A * 0.45, S + 0.4], face: 'focus' }, e: 'out' },
        { f: 9, p: { torso: 40, head: -28, legN: K(AIR_HIP, 186, 1.06), legF: [L * 0.15, hs - L * 0.5], armN: [A * 0.8, S - 1.6], armF: [A * 0.6, S - 0.8], face: 'shout' }, e: 'in' },
        { f: 13, p: { face: 'shout' } },
        { f: 22, p: { torso: 14, head: -8, legN: [-L * 0.25, L * 0.5], legF: [L * 0.05, L * 0.3] }, e: 'inOut' },
        { f: 48, p: air, e: 'inOut' },
      ],
    },
  },
  uair: {
    name: 'Scissor Bolt',
    air: true,
    len: 35,
    landLag: 13,
    autoCancel: [9, 24],
    hit: [
      hb([9, 10], { bone: 'footF', r: 3.0, dmg: 5, ang: 92, bkb: 0, kbg: 130, fkb: 30, group: 0 }),
      hb([9, 10], { bone: 'kneeF', r: 2.3, dmg: 5, ang: 92, bkb: 0, kbg: 130, fkb: 30, group: 0 }),
      hb([12, 13], { bone: 'footN', r: 3.2, dmg: 10, ang: 85, bkb: 30, kbg: 108, fx: 'elec', group: 1, sweet: true }),
      hb([12, 13], { bone: 'kneeN', r: 2.5, dmg: 10, ang: 85, bkb: 30, kbg: 108, fx: 'elec', group: 1 }),
    ],
    trail: { bone: 'footN', f: [10, 14] },
    anim: {
      keys: [
        { f: 0, p: air },
        // The body tips back so both kicks go straight up, clear of the torso.
        { f: 5, p: { hip: AIR_HIP, torso: -4, head: 2, legN: chamber(AIR_HIP, 0.5, 0.2), legF: chamber(AIR_HIP, 0.7, 0.36), armN: [A * 0.5, S - 2.4], armF: [-A * 0.4, S - 1.6], rot: -24, face: 'focus' }, e: 'out' },
        { f: 9, p: { legF: K(AIR_HIP, 36, 1.05, 'F'), legN: K(AIR_HIP, -122, 0.92), rot: -50, face: 'shout' }, e: 'in' },
        { f: 10, p: { face: 'shout' } },
        { f: 12, p: { legN: K(AIR_HIP, 32, 1.06), legF: K(AIR_HIP, -126, 0.92, 'F'), rot: -60, face: 'shout' }, e: 'in' },
        { f: 14, p: { legN: K(AIR_HIP, 44, 1.04), rot: -64, face: 'shout' } },
        { f: 22, p: { torso: 2, legN: [L * 0.2, hs - L * 0.6], legF: [-L * 0.12, hs - L * 0.7], armN: [A * 0.4, S - 1.0], armF: [-A * 0.3, S - 0.6], rot: -10 }, e: 'inOut' },
        { f: 35, p: air, e: 'inOut' },
      ],
    },
  },
  dair: {
    name: 'Jackhammer',
    air: true,
    len: 49,
    landLag: 17,
    autoCancel: [5, 27],
    landInto: 'dairLand',
    hit: [
      // Six stomps that drag the opponent along, then a two-footed stomp that launches.
      ...[5, 8, 11, 14, 17, 20].map((f, i) => hb([f, f + 1], { bone: 'footN', r: 3.0, dmg: 1.4, ang: 325, bkb: 0, kbg: 0, link: true, group: i })),
      hb([23, 24], { bone: 'footN', r: 3.4, dmg: 3, ang: 60, bkb: 50, kbg: 140, fx: 'elec', group: 6, sweet: true }),
      hb([23, 24], { bone: 'footF', r: 3.0, dmg: 3, ang: 60, bkb: 50, kbg: 140, fx: 'elec', group: 6 }),
    ],
    script: trackFrame,
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 3, p: { hip: AIR_HIP, torso: 6, head: 6, legN: chamber(AIR_HIP, 0.72, 0.3), legF: chamber(AIR_HIP, 0.62, 0.06), armN: [A * 0.62, S - 1.8], armF: [-A * 0.55, S - 1.0], face: 'focus' }, e: 'out' },
        ...[5, 8, 11, 14, 17, 20].flatMap((f, i) => [
          { f, p: { legN: K(AIR_HIP, i % 2 === 0 ? -80 : -92, 1.05), torso: 9, face: 'shout' as const } },
          { f: f + 2, p: { legN: chamber(AIR_HIP, 0.72, 0.3), torso: 5, face: 'focus' as const } },
        ]),
        { f: 23, p: { torso: 8, legN: K(AIR_HIP, -82, 1.06), legF: K(AIR_HIP, -98, 1.05, 'F'), armN: [A * 0.75, S + 0.2], armF: [-A * 0.7, S + 0.6], face: 'shout' }, e: 'out' },
        { f: 28, p: { face: 'shout' } },
        { f: 49, p: air, e: 'inOut' },
      ],
    },
  },
  dairLand: landingMove('Jackhammer Landing', 17, [5, 27], [
    hb([1, 2], { bone: 'footN', r: 3.4, dmg: 1, ang: 45, bkb: 20, kbg: 150, fx: 'elec' }),
    hb([1, 2], { bone: 'footF', r: 3.4, dmg: 1, ang: 45, bkb: 20, kbg: 150, fx: 'elec', dir: 'back' }),
  ], {
    keys: [
      { f: 0, p: { hip: AIR_HIP, torso: 8, legN: K(AIR_HIP, -82, 1.06), legF: K(AIR_HIP, -98, 1.05, 'F') } },
      { f: 2, p: { hip: [0, L * 0.5], torso: 24, head: -14, legN: [L * 0.48, 0], legF: [-L * 0.44, 0], armN: [A * 0.6, L * 0.5 + 2.0], armF: [-A * 0.4, L * 0.5 + 2.8], sy: 0.94, face: 'focus' }, e: 'out' },
      { f: 17, p: st, e: 'inOut' },
    ],
  }),

  // ---------------------------------------------------------------- specials
  nspecial: {
    name: 'Pulse Shot',
    special: true,
    len: 36,
    shoot: [[11, pulse]],
    // Press again to fire again: one shot every 10 frames.
    script: (f, frame) => {
      if (frame >= 20 && frame <= 30 && f.pressed('special')) {
        f.consume('special');
        f.mf = 10;
      }
    },
    sfx: [[11, 'zap']],
    hit: [],
    anim: {
      keys: [
        { f: 0, p: st },
        { f: 6, p: { hip: [-0.2, hs * 0.92], torso: 4, head: -6, armN: [A * 0.3, S - 2.2], armF: [A * 0.45, S - 0.6], face: 'focus' }, e: 'out' },
        { f: 9, p: { hip: NB, torso: 10, head: -10, armN: R(NB, 10, 0, 1.04), armF: [A * 0.2, S - 1.0], legN: [L * 0.44, 0], legF: [-L * 0.4, 0], face: 'focus' }, e: 'out' },
        { f: 12, p: { hip: [0.2, hs * 0.92], torso: 6, armN: R([0.2, hs * 0.92], 6, 6, 1.0), face: 'focus' }, e: 'out' },
        { f: 24, p: { face: 'focus' } },
        { f: 36, p: st, e: 'inOut' },
      ],
    },
  },
  nspecialAir: {
    name: 'Pulse Shot',
    special: true,
    len: 34,
    drift: 1,
    shoot: [[9, pulse]],
    script: (f, frame) => {
      if (frame >= 18 && frame <= 28 && f.pressed('special')) {
        f.consume('special');
        f.mf = 8;
      }
    },
    sfx: [[9, 'zap']],
    hit: [],
    anim: {
      keys: [
        { f: 0, p: air },
        { f: 5, p: { hip: AIR_HIP, torso: 2, head: -4, armN: [A * 0.3, S - 1.8], armF: [A * 0.4, S - 0.4], legN: [L * 0.3, L * 0.3], legF: [-L * 0.12, L * 0.16], face: 'focus' }, e: 'out' },
        { f: 7, p: { torso: 8, head: -8, armN: R(AIR_HIP, 8, 0, 1.04), armF: [A * 0.15, S - 0.8], face: 'focus' }, e: 'out' },
        { f: 10, p: { torso: 4, armN: R(AIR_HIP, 4, 6, 1.0), face: 'focus' }, e: 'out' },
        { f: 22, p: { face: 'focus' } },
        { f: 34, p: air, e: 'inOut' },
      ],
    },
  },
  sspecial: boltRush(false),
  sspecialAir: boltRush(true),
  uspecial: chargeMove(CHARGE_GROUND, st),
  uspecialAir: chargeMove(CHARGE_AIR, air),
  ...rockets,
  dspecial: mirrorMove(false),
  dspecialAir: mirrorMove(true),

  // ---------------------------------------------------------------- grabs, throws, ledge, getup
  ...standardGrabs(rig, { grab: [6, 37], dash: [10, 45], pummelDmg: 1.0 }),
  ...throws(),
  ledgeAttack: standardLedgeAttack(rig),
  getupAttack: standardGetupAttack(rig),
};

export const VOLT: CharacterDef = {
  id: 'volt',
  name: 'VOLT',
  tagline: 'Gone before the thunder hits.',
  rig,
  attrs: {
    weight: 77,
    walk: 1.523,
    walkAccel: 0.16,
    dashInit: 2.09,
    dashFrames: 10,
    run: 2.402,
    runAccel: 0.166,
    traction: 0.115,
    airSpeed: 1.11,
    airAccel: 0.09,
    airFriction: 0.015,
    gravity: 0.23,
    fall: 2.1,
    fastFall: 3.36,
    fullHop: 35,
    shortHop: 16.4,
    dJump: 37,
    jumps: 1,
    height: 16.1,
    width: 3.1,
    landLag: 2,
    shieldR: 9.2,
    rollDist: 24,
  },
  look: {
    head: 'tall',
    chest: 2.1,
    waist: 1.5,
    limb: 1.1,
    hand: 0.95,
    foot: 1.35,
    parts: [{ kind: 'scarf', len: 9 }, { kind: 'spikes', n: 4, len: 1.3, color: 'dark' }, { kind: 'visor' }, { kind: 'gloves' }, { kind: 'boots' }, { kind: 'belt' }],
    eyes: 'visor',
  },
  palettes: [
    { name: 'Volt', main: '#f2c230', accent: '#2ad4ff', skin: '#eab88f', dark: '#1b2233', light: '#fffbe6', eye: '#081018', glow: '#5fe9ff' },
    { name: 'Ion', main: '#2f6bff', accent: '#ffe14a', skin: '#d9a27c', dark: '#101a38', light: '#eaf2ff', eye: '#0a1024', glow: '#ffe95a' },
    { name: 'Static', main: '#e8e8f0', accent: '#ff3d6e', skin: '#f3cdb0', dark: '#2b2d3a', light: '#ffffff', eye: '#1a1020', glow: '#ff5f8f' },
    { name: 'Surge', main: '#7a2cff', accent: '#b6ff3b', skin: '#c88e69', dark: '#1a0f33', light: '#f3ecff', eye: '#120a20', glow: '#c4ff4f' },
    { name: 'Blackout', main: '#25252e', accent: '#ff8a1f', skin: '#a87250', dark: '#0c0c10', light: '#ffeedd', eye: '#140a04', glow: '#ffa040' },
    { name: 'Aurora', main: '#1fbf8f', accent: '#ff5bd2', skin: '#f0c49e', dark: '#0d2a24', light: '#e8fff7', eye: '#06201a', glow: '#ff7ae0' },
  ],
  anims: {},
  moves,
  ai: { aggression: 0.85, range: 9, zoner: false, upBx: 45, upBy: 43, sideBRecovery: true },
};
