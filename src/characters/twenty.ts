// TWENTY: the cyborg soldier from Chris's picture (2026-12-26). Huge, matte black and heavy, with a rifle.
// His moves are his own: short rifle bursts, the rifle's butt, a grenade and a shoulder charge.
// The timing of the normal moves follows Samus, a heavy shooter in Smash Ultimate, and two follow Mii Gunner
// (ultimateframedata.com/samus and /mii_gunner, read 2026-12-26). Each move names its source. "approx" means no source.
import type { Entrance } from '../sim/entrances.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Match, Projectile } from '../sim/match.ts';
import type { AnimDef, AnimKey, BlastDef, CharacterDef, HitboxDef, MoveDef, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { type PoseN, basePose, resolvePose } from '../sim/rig.ts';
import type { EaseName } from '../sim/math.ts';
import { airPose, body, crouchPose, hb, kick, reach, stancePose, standardGetupAttack, standardGrabs, standardLedgeAttack, standardThrows } from './common.ts';

/** weapon: from the near hand to the end of the barrel. */
const rig: RigDef = { thigh: 4.2, shin: 4.0, torso: 6.4, neck: 0.3, headR: 2.4, upperArm: 3.6, forearm: 3.4, weapon: 6.4 };
const { L, A, hs, sh } = body(rig);
type P2 = readonly [number, number];
const R = (hip: P2, torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);
const K = (hip: P2, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => kick(rig, hip, ang, ext, side);
const S = sh(hs);

// ---------------------------------------------------------------- aiming the rifle
// Keys can say where the rifle points: `b` is its angle (0 = forward, 90 = up) as it is seen.
const B0 = basePose(rig);
const wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;
interface Key { f: number; p: Pose; e?: EaseName; b?: number }
const aimed = (p: Pose, prev: PoseN, b: number): Pose => {
  const n = resolvePose(rig, p, prev);
  return { ...p, wpn: wrap((n.sx < 0 ? 180 - b : b) + n.rot + 90 - (n.aN - n.t + n.eN)) };
};
function anim(keys: Key[], loop?: number): AnimDef {
  let prev = B0;
  const out: AnimKey[] = keys.map((k) => {
    const p = k.b === undefined ? k.p : aimed(k.p, prev, k.b);
    prev = resolvePose(rig, p, prev);
    return k.e ? { f: k.f, p, e: k.e } : { f: k.f, p };
  });
  return loop ? { keys: out, loop } : { keys: out };
}

// ---------------------------------------------------------------- stock poses

const GH: P2 = [-0.2, hs * 0.92];
/** Both hands: the near one at the grip by his ribs, the far one under the barrel. */
const two = (hip: P2, torso: number, ang: number, ext = 0.56): Pose => ({ armN: R(hip, torso, ang, ext), armF: R(hip, torso, ang + 4, ext + 0.34, 'F'), bendF: 1 });
/** Low ready: the barrel points at the floor in front of him. */
const st: Pose = aimed({ hip: GH, torso: 10, head: -9, ...two(GH, 10, -46, 0.62), legN: [L * 0.40, 0], legF: [-L * 0.38, 0], rot: 0, sx: 1, sy: 1 }, B0, -38);
const st2: Pose = aimed({ ...st, hip: [-0.2, hs * 0.905], torso: 11, ...two([-0.2, hs * 0.905], 11, -47, 0.62) }, B0, -39);
const air: Pose = aimed({ ...airPose(rig), ...two([0, hs], 6, -30, 0.6) }, B0, -24);
const cr: Pose = aimed({ ...crouchPose(rig), ...two([-0.6, L * 0.5], 26, -28, 0.6) }, B0, -14);
const AH: P2 = [0, hs];
const WIDE = { legN: [L * 0.48, 0], legF: [-L * 0.46, 0] } as const;
const LUNGE = { legN: [L * 0.62, 0], legF: [-L * 0.5, 0] } as const;

/** The shared helpers end in the stock stance. He ends in his own. */
const stock = JSON.stringify(stancePose(rig));
const own = <T extends Record<string, MoveDef>>(rec: T): T =>
  Object.fromEntries(Object.entries(rec).map(([id, mv]) => [id, { ...mv, anim: { ...mv.anim, keys: mv.anim.keys.map((k) => (JSON.stringify(k.p) === stock ? { ...k, p: st } : { ...k, p: { ...k.p, wpn: k.p.wpn ?? -20 } })) } }])) as T;

type HitOpts = Omit<HitboxDef, 'f' | 'bone' | 'along' | 'r'>;
/** The rifle as a club or a lance: the muzzle, the middle and the hand. */
const rifle = (f: readonly [number, number], o: HitOpts, r = 2.6): HitboxDef[] => [
  hb(f, { bone: 'wpn', along: rig.weapon - 0.6, r, sweet: true, ...o }),
  hb(f, { bone: 'wpn', along: rig.weapon * 0.45, r, ...o }),
  hb(f, { bone: 'handN', r: r * 0.95, ...o }),
];
/** A burst out of the muzzle: a short cone of fire. */
const muzzle = (f: readonly [number, number], o: HitOpts, group: number, r = 3.0): HitboxDef[] => [
  hb(f, { bone: 'wpn', along: rig.weapon + 1.6, r, fx: 'fire', group, hitlag: 0.6, ...o }),
  hb(f, { bone: 'wpn', along: rig.weapon * 0.5, r: r * 0.8, fx: 'fire', group, hitlag: 0.6, ...o }),
];

// ---------------------------------------------------------------- neutral special: rifle bursts

/** Three rounds a burst, 4 frames apart. Holding the key fires again, up to four bursts, then he lowers the rifle (approx). */
const BURST = [11, 15, 19] as const;
const BURST_END = 27;
const MAX_BURSTS = 4;
const round = (id: string, ang: number): ProjectileDef => ({
  id, r: 0.9, life: 26, speed: 4.6, ang, from: 'muzzle', look: 'bullet', color: '#ffcf8a',
  hit: { dmg: 2.2, ang: 361, bkb: 14, kbg: 24, hitlag: 0.35, sound: 0 },
});
const ROUNDS = { 0: round('round', 0), 1: round('roundUp', 15), [-1]: round('roundDown', -15) } as Record<number, ProjectileDef>;
const fired = new WeakMap<Fighter, { n: number; tilt: number }>();
const burstScript = (f: Fighter, frame: number, m: Match): void => {
  let s = fired.get(f);
  if (frame === 1 || !s) fired.set(f, (s = { n: 1, tilt: 0 }));
  if (frame < BURST[0]) s.tilt = f.input.y > 0.4 ? 1 : f.input.y < -0.4 ? -1 : 0;
  if ((BURST as readonly number[]).includes(frame)) {
    m.spawnProjectile(f, ROUNDS[s.tilt]);
    if (f.grounded) f.vx -= f.facing * 0.10;
  }
  if (frame === BURST_END && f.input.special && s.n < MAX_BURSTS) {
    s.n++;
    f.mf = BURST[0] - 1;
  }
};
/** Which way the bursts go: 1 up, -1 down. For the picture of the arms. */
export const burstTilt = (f: Fighter): number => (f.moveId === 'nspecial' ? fired.get(f)?.tilt ?? 0 : 0);

// ---------------------------------------------------------------- side special: the grenade

const boomDef: BlastDef = { id: 'shell20', r: 5.5, r2: 8, frames: 3, hit: { dmg: 11, ang: 70, bkb: 50, kbg: 72, fx: 'fire' } };
const lastVy = new WeakMap<Projectile, number>();
/** It bounces, and goes off at the end of its fuse or on the first opponent it meets. */
const shellTick = (p: Projectile, m: Match): void => {
  if (p.dead && p.life > 0) return;
  const was = lastVy.get(p) ?? 0;
  if (was < -0.3 && p.vy === p.def.bounce) {
    p.vy = -was * 0.5;
    p.vx *= 0.7;
  }
  lastVy.set(p, p.vy);
  if (p.life <= 1 || (p.age > 3 && m.touching(p.owner, p.x, p.y, p.def.r + 0.6))) {
    m.explode(p.owner, p.x, p.y, boomDef);
    p.dead = true;
  }
};
const shell: ProjectileDef = {
  id: 'shell20', r: 1.2, life: 66, speed: 2.35, ang: 34, gravity: 0.095, maxFall: 2.4, bounce: 0.02, from: 'muzzle', noHit: true, look: 'bomb', color: '#2c3130', hit: boomDef.hit, tick: shellTick,
};
const mine = (f: Fighter, m: Match) => m.projectiles.filter((p) => p.owner === f && p.def.id === 'shell20').length;

// ---------------------------------------------------------------- up and down specials

/** The jets in his back and boots: a hard push off the ground, then a long burn he can steer a little. */
const boost = (from: number): MoveDef => ({
  name: 'Booster',
  special: true,
  len: 46,
  helpless: true,
  helplessLand: 22,
  ledgeFrom: 14,
  drift: 0.85,
  gravity: 0,
  edgeStop: false,
  hit: [
    hb([from, from + 2], { bone: 'hip', r: 5.4, dmg: 8, ang: 76, bkb: 62, kbg: 62, fx: 'fire', sweet: true }),
    ...[0, 1, 2].map((i) => hb([from + 5 + i * 6, from + 8 + i * 6], { bone: 'hip', y: -2.5, r: 4.4, dmg: 2, ang: 90, bkb: 40, kbg: 20, fx: 'fire', group: i + 1, hitlag: 0.5 })),
  ],
  sfx: [[from, 'boost'], [from + 12, 'fire']],
  script: (f, frame) => {
    if (frame < from) { f.vy = Math.max(f.vy, -0.4) * 0.8; return; }
    if (frame === from) { f.grounded = false; f.vx *= 0.5; }
    const k = (frame - from) / 30;
    f.vy = frame <= from + 28 ? 2.75 * (1 - k * k * 0.92) : Math.max(f.vy - 0.09, -1.2);
  },
  anim: anim([
    { f: 0, p: st },
    { f: from - 1, p: { hip: [0, L * 0.5], torso: 20, head: -8, ...two([0, L * 0.5], 20, -60, 0.6), legN: [L * 0.36, 0], legF: [-L * 0.34, 0], face: 'focus' }, b: -60, e: 'out' },
    { f: from + 3, p: { hip: AH, torso: 2, head: -14, armN: R(AH, 2, -70, 0.8), armF: R(AH, 2, -112, 0.9, 'F'), bendF: 1, legN: { a: [4, 12] }, legF: { a: [-10, 16] }, sy: 1.04, face: 'shout' }, b: -78, e: 'out' },
    { f: 38, p: { torso: 6, head: -10, legN: { a: [10, 22] }, legF: { a: [-6, 26] }, sy: 1, face: 'focus' }, b: -70, e: 'inOut' },
    { f: 46, p: { ...air, face: 'focus' }, e: 'inOut' },
  ]),
});

const CHARGE = 13;
const CH: P2 = [1.0, hs * 0.78];
const charge: MoveDef = {
  name: 'Shoulder Charge',
  special: true,
  len: 52,
  oncePerAir: true,
  traction: 0.7,
  gravity: 0.25,
  drift: 0,
  // Weak hits do not stop him (approx: Bowser's and K. Rool's armor on big moves, up to 8 damage).
  armor: { f: [6, 28], max: 8 },
  hit: [
    hb([CHARGE, 19], { bone: 'chest', x: 3.2, y: 0.6, r: 4.4, dmg: 14, ang: 42, bkb: 62, kbg: 78, sweet: true }),
    hb([20, 29], { bone: 'chest', x: 3.0, y: 0.6, r: 3.8, dmg: 10, ang: 48, bkb: 55, kbg: 70 }),
    hb([CHARGE, 29], { bone: 'hip', x: 1.5, r: 3.4, dmg: 10, ang: 48, bkb: 55, kbg: 70 }),
  ],
  sfx: [[5, 'boost'], [CHARGE, 'dash']],
  script: (f, frame) => {
    if (frame >= CHARGE - 1 && frame <= 27) f.vx = f.facing * 2.5 * (1 - 0.35 * Math.max(0, (frame - 20) / 8));
    else if (frame > 27) f.vx *= 0.86;
  },
  anim: anim([
    { f: 0, p: st },
    { f: 9, p: { hip: [-1.0, hs * 0.72], torso: 8, head: 4, armN: R([-1.0, hs * 0.72], 8, -120, 0.7), armF: R([-1.0, hs * 0.72], 8, -60, 0.6, 'F'), bendF: 1, ...WIDE, face: 'focus' }, b: 170, e: 'out' },
    { f: CHARGE, p: { hip: CH, torso: 42, head: -34, armN: R(CH, 42, -86, 0.62), armF: R(CH, 42, -120, 0.7, 'F'), ...LUNGE, face: 'shout' }, b: 178, e: 'out' },
    { f: 28, p: { torso: 40, legN: [L * 0.5, L * 0.1], legF: [-L * 0.6, L * 0.14], face: 'shout' }, b: 178 },
    { f: 36, p: { hip: [0.4, hs * 0.82], torso: 14, head: -10, ...two([0.4, hs * 0.82], 14, -40), ...WIDE, face: 'focus' }, b: -10, e: 'out' },
    { f: 52, p: st, e: 'inOut' },
  ]),
};

// ---------------------------------------------------------------- moves

const J: P2 = [0.4, hs * 0.9];
const F1: P2 = [1.4, hs * 0.84];
const AIM: P2 = [-0.3, hs * 0.88];
const UP: P2 = [-0.2, hs * 0.80];
const LOW: P2 = [0.2, L * 0.44];

const moves: Record<string, MoveDef> = {
  jab1: {
    // Samus: out on 3, 17 in all, 3 damage.
    name: 'Barrel Jab', len: 17, chain: [{ into: 'jab2', from: 6, to: 17, on: 'attack' }],
    hit: rifle([3, 4], { dmg: 3, ang: 361, bkb: 25, kbg: 25 }, 2.3),
    anim: anim([
      { f: 0, p: st },
      { f: 2, p: { hip: J, torso: 8, head: -8, ...two(J, 8, -24, 0.5), ...WIDE, face: 'focus' }, b: -6, e: 'out' },
      { f: 3, p: { torso: 16, head: -14, ...two(J, 16, -8, 0.86), face: 'focus' }, b: 0, e: 'out' },
      { f: 7, p: { face: 'focus' }, b: 0 },
      { f: 17, p: st, e: 'inOut' },
    ]),
  },
  jab2: {
    // Samus: out on 6, 29 in all, 8 damage. The far fist follows the barrel.
    name: 'Off Hand', len: 29,
    hit: [hb([6, 8], { bone: 'handF', r: 3.1, dmg: 8, ang: 44, bkb: 50, kbg: 75, sweet: true }), hb([6, 8], { bone: 'elbowF', r: 2.5, dmg: 7, ang: 44, bkb: 50, kbg: 75 })],
    anim: anim([
      { f: 0, p: { hip: J, torso: 16, head: -14, ...two(J, 16, -8, 0.86), ...WIDE } , b: 0 },
      { f: 3, p: { torso: -4, head: 0, armN: R(J, -4, -50, 0.6), armF: R(J, -4, 170, 0.8, 'F'), face: 'focus' }, b: -30, e: 'out' },
      { f: 6, p: { hip: F1, torso: 26, head: -20, armN: R(F1, 26, -110, 0.6), armF: R(F1, 26, 0, 1.05, 'F'), ...LUNGE, face: 'shout' }, b: -60, e: 'out' },
      { f: 11, p: { face: 'shout' }, b: -60 },
      { f: 29, p: st, e: 'inOut' },
    ]),
  },
  ftilt: {
    // Samus: out on 8 to 10, 33 in all, 10 damage at the foot.
    name: 'Front Kick', len: 33,
    hit: [hb([8, 10], { bone: 'footN', r: 3.3, dmg: 10, ang: 361, bkb: 40, kbg: 88, sweet: true }), hb([8, 10], { bone: 'kneeN', r: 2.8, dmg: 8, ang: 361, bkb: 40, kbg: 85 })],
    trail: { bone: 'footN', f: [7, 11], width: 3 },
    anim: anim([
      { f: 0, p: st },
      { f: 5, p: { hip: [-0.4, hs * 0.96], torso: -8, head: 4, ...two([-0.4, hs * 0.96], -8, -40), legN: [L * 0.35, L * 0.55], legF: [-L * 0.08, 0], face: 'focus' }, b: -20, e: 'out' },
      { f: 8, p: { hip: [0.6, hs * 0.96], torso: -16, head: 8, ...two([0.6, hs * 0.96], -16, -40), legN: K([0.6, hs * 0.96], 8, 1.05), legF: [-L * 0.1, 0], face: 'shout' }, b: -14, e: 'out' },
      { f: 13, p: { face: 'focus' }, b: -14 },
      { f: 20, p: { legN: [L * 0.4, L * 0.4], face: 'focus' }, b: -24, e: 'inOut' },
      { f: 33, p: st, e: 'inOut' },
    ]),
  },
  utilt: {
    // Samus's up tilt comes out on 15, which is late for a close fight, so this one is approx: 8 to 12, 35 in all.
    name: 'Barrel Lift', len: 35,
    hit: rifle([8, 12], { dmg: 10, ang: 92, bkb: 48, kbg: 84 }, 3.0),
    trail: { bone: 'wpn', f: [7, 13], width: 3 },
    anim: anim([
      { f: 0, p: st },
      { f: 5, p: { hip: [0, hs * 0.72], torso: 22, head: -8, ...two([0, hs * 0.72], 22, -60, 0.7), ...WIDE, face: 'focus' }, b: -30, e: 'out' },
      { f: 8, p: { hip: [0.5, hs * 0.94], torso: 6, head: -14, armN: R([0.5, hs * 0.94], 6, 22, 0.9), armF: R([0.5, hs * 0.94], 6, 40, 0.95, 'F'), face: 'shout' }, b: 34, e: 'out' },
      { f: 10, p: { torso: -6, armN: R([0.5, hs * 0.94], -6, 58, 0.95), armF: R([0.5, hs * 0.94], -6, 76, 0.95, 'F'), face: 'shout' }, b: 78 },
      { f: 12, p: { torso: -12, armN: R([0.5, hs * 0.94], -12, 80, 0.95), armF: R([0.5, hs * 0.94], -12, 96, 0.95, 'F'), face: 'shout' }, b: 112, e: 'out' },
      { f: 18, p: { face: 'focus' }, b: 112 },
      { f: 35, p: st, e: 'inOut' },
    ]),
  },
  dtilt: {
    // Samus: out on 6 to 8, 44 in all, 12 damage. Shorter recovery (approx), because he has no second hit.
    name: 'Boot Sweep', len: 38,
    hit: [hb([6, 8], { bone: 'footN', r: 3.1, dmg: 10, ang: 72, bkb: 48, kbg: 62, sweet: true }), hb([6, 8], { bone: 'kneeN', r: 2.8, dmg: 9, ang: 72, bkb: 48, kbg: 62 })],
    trail: { bone: 'footN', f: [5, 9], width: 2.6 },
    anim: anim([
      { f: 0, p: cr },
      { f: 4, p: { hip: LOW, torso: 18, head: -10, ...two(LOW, 18, -30), legN: K(LOW, -50, 0.7), legF: [-L * 0.42, 0], face: 'focus' }, b: -10, e: 'out' },
      { f: 6, p: { hip: [1.0, L * 0.38], torso: -14, head: 6, ...two([1.0, L * 0.38], -14, -20), legN: K([1.0, L * 0.38], -8, 1.05), legF: [-L * 0.3, 0], face: 'shout' }, b: 0, e: 'out' },
      { f: 12, p: { face: 'focus' }, b: 0 },
      { f: 38, p: cr, e: 'inOut' },
    ]),
  },
  dashAttack: {
    // Samus: out on 8 to 18, 41 in all, 10 then 6 damage.
    name: 'Slide Kick', len: 41, traction: 0.45, vel: [{ f: 2, vx: 1.9, set: true }],
    hit: [hb([8, 11], { bone: 'footN', r: 3.3, dmg: 10, ang: 62, bkb: 70, kbg: 55, sweet: true }), hb([12, 18], { bone: 'footN', r: 2.9, dmg: 6, ang: 70, bkb: 60, kbg: 50 }), hb([8, 18], { bone: 'kneeN', r: 2.8, dmg: 6, ang: 70, bkb: 60, kbg: 50 })],
    anim: anim([
      { f: 0, p: { ...st, torso: 18 } },
      { f: 5, p: { hip: [-0.4, L * 0.46], torso: -10, head: 6, ...two([-0.4, L * 0.46], -10, -20), legN: [L * 0.5, 0.6], legF: [-L * 0.2, 0], face: 'focus' }, b: 0, e: 'out' },
      { f: 8, p: { hip: [-0.6, L * 0.30], torso: -34, head: 22, ...two([-0.6, L * 0.30], -34, -8), legN: K([-0.6, L * 0.30], -10, 1.05), legF: [L * 0.05, 0.2], face: 'shout' }, b: 6, e: 'out' },
      { f: 20, p: { face: 'focus' }, b: 6 },
      { f: 30, p: { hip: [0, hs * 0.72], torso: 14, head: -8, ...two([0, hs * 0.72], 14, -40), ...WIDE }, b: -24, e: 'inOut' },
      { f: 41, p: st, e: 'inOut' },
    ]),
  },
  fsmash: {
    // Samus: out on 10 and 11, 48 in all. Heavier: he swings a rifle, not a cannon arm (damage approx).
    name: 'Rifle Butt', len: 50, charge: { f: 6 },
    hit: [
      hb([12, 14], { bone: 'handN', x: 1.4, r: 4.0, dmg: 18, ang: 361, bkb: 34, kbg: 92, hitlag: 1.2, sweet: true }),
      hb([12, 14], { bone: 'elbowN', r: 3.0, dmg: 15, ang: 361, bkb: 34, kbg: 90 }),
      hb([12, 14], { bone: 'wpn', along: -2.6, r: 3.0, dmg: 18, ang: 361, bkb: 34, kbg: 92, hitlag: 1.2 }),
    ],
    trail: { bone: 'handN', f: [11, 16], width: 4 },
    anim: anim([
      { f: 0, p: st },
      { f: 6, p: { hip: [-1.0, hs * 0.86], torso: -10, head: 4, armN: R([-1.0, hs * 0.86], -10, 150, 0.8), armF: R([-1.0, hs * 0.86], -10, 120, 0.62, 'F'), ...WIDE, face: 'focus' }, b: 150, e: 'out' },
      { f: 10, p: { hip: [-1.1, hs * 0.85], torso: -12, armN: R([-1.1, hs * 0.85], -12, 154, 0.82), face: 'focus' }, b: 156, e: 'inOut' },
      { f: 12, p: { hip: [2.0, hs * 0.82], torso: 24, head: -18, armN: R([2.0, hs * 0.82], 24, 12, 1.05), armF: R([2.0, hs * 0.82], 24, -14, 0.8, 'F'), ...LUNGE, face: 'shout' }, b: 168, e: 'out' },
      { f: 14, p: { torso: 30, armN: R([2.0, hs * 0.82], 30, -6, 1.05), face: 'shout' }, b: 160 },
      { f: 22, p: { face: 'shout' }, b: 158 },
      { f: 36, p: { hip: [0.6, hs * 0.86], torso: 14, head: -10, ...two([0.6, hs * 0.86], 14, -30, 0.6), ...WIDE, face: 'focus' }, b: 30, e: 'inOut' },
      { f: 50, p: st, e: 'inOut' },
    ]),
  },
  usmash: {
    // Samus: five bursts on 11, 15, 19, 23 and 27, 56 in all, 3 damage each and 6 at the end.
    name: 'Sky Burst', len: 56, charge: { f: 6 },
    hit: [
      ...[11, 15, 19, 23].flatMap((f, i) => muzzle([f, f + 1], { dmg: 3, ang: 90, bkb: 0, fkb: 38, kbg: 100, wi: true }, i, 3.4)),
      ...[11].map((f) => hb([f, f + 1], { x: 3.4, y: 8, r: 3.6, dmg: 3, ang: 112, bkb: 0, fkb: 96, kbg: 100, wi: true, group: 0 })),
      ...muzzle([27, 28], { dmg: 7, ang: 88, bkb: 50, kbg: 128, sweet: true, hitlag: 1.2 }, 5, 4.4),
    ],
    sfx: [[11, 'fire'], [15, 'fire'], [19, 'fire'], [23, 'fire'], [27, 'boom']],
    anim: anim([
      { f: 0, p: st },
      { f: 6, p: { hip: UP, torso: 14, head: -8, armN: R(UP, 14, -20, 0.55), armF: R(UP, 14, 10, 0.7, 'F'), ...WIDE, face: 'focus' }, b: 40, e: 'out' },
      { f: 10, p: { hip: [-0.2, hs * 0.86], torso: -8, head: -18, armN: R([-0.2, hs * 0.86], -8, 30, 0.6), armF: R([-0.2, hs * 0.86], -8, 68, 0.9, 'F'), face: 'shout' }, b: 84, e: 'out' },
      ...[11, 15, 19, 23].flatMap((f): Key[] => [
        { f, p: { armN: R([-0.2, hs * 0.86], -8, 38, 0.74), face: 'shout' }, b: 86 },
        { f: f + 2, p: { armN: R([-0.2, hs * 0.86], -8, 26, 0.58), face: 'shout' }, b: 82, e: 'out' },
      ]),
      { f: 27, p: { hip: [-0.2, hs * 0.94], torso: -12, armN: R([-0.2, hs * 0.94], -12, 50, 0.86), armF: R([-0.2, hs * 0.94], -12, 78, 1.0, 'F'), face: 'shout' }, b: 88, e: 'out' },
      { f: 31, p: { hip: [-0.2, hs * 0.80], armN: R([-0.2, hs * 0.80], -10, 24, 0.55), face: 'shout' }, b: 80, e: 'out' },
      { f: 56, p: st, e: 'inOut' },
    ]),
  },
  dsmash: {
    // Mii Gunner: 9 in front, 23 to 25 behind, 52 in all, 11.5 and 14 damage.
    name: 'Both Ways', len: 52, charge: { f: 5 },
    hit: [
      ...muzzle([9, 10], { dmg: 12, ang: 32, bkb: 42, kbg: 84, hitlag: 1 }, 0, 3.4),
      ...muzzle([23, 25], { dmg: 14, ang: 32, bkb: 42, kbg: 86, dir: 'back', hitlag: 1, sweet: true }, 1, 3.6),
    ],
    sfx: [[9, 'fire'], [23, 'fire']],
    anim: anim([
      { f: 0, p: st },
      { f: 5, p: { hip: LOW, torso: 16, head: -8, ...two(LOW, 16, -10, 0.5), ...WIDE, face: 'focus' }, b: -14, e: 'out' },
      { f: 8, p: { ...two(LOW, 16, -8, 0.6), face: 'focus' }, b: -20 },
      { f: 9, p: { torso: 18, ...two(LOW, 18, -14, 0.72), face: 'shout' }, b: -22, e: 'out' },
      { f: 12, p: { torso: 10, ...two(LOW, 10, -4, 0.5), face: 'shout' }, b: -10, e: 'out' },
      { f: 17, p: { sx: 0.1, face: 'focus' }, b: -14, e: 'in' },
      { f: 21, p: { sx: -1, ...two(LOW, 14, -8, 0.6), face: 'focus' }, b: 200, e: 'out' },
      { f: 23, p: { torso: 18, ...two(LOW, 18, -14, 0.74), face: 'shout' }, b: 202, e: 'out' },
      { f: 27, p: { torso: 8, ...two(LOW, 8, -2, 0.5), face: 'shout' }, b: 190, e: 'out' },
      { f: 38, p: { hip: [0, hs * 0.74], face: 'focus' }, b: 200, e: 'inOut' },
      { f: 45, p: { sx: 0.1 }, e: 'in' },
      { f: 49, p: { ...st, sx: 1 }, e: 'out' },
      { f: 52, p: st },
    ]),
  },
  nair: {
    // Samus: 8 in front and 14 behind, 45 in all, 10 and 9 damage, 9 landing lag.
    name: 'Elbow Turn', air: true, len: 45, landLag: 9, autoCancel: [7, 35],
    hit: [
      hb([6, 10], { bone: 'elbowN', x: 1, r: 3.6, dmg: 10, ang: 361, bkb: 40, kbg: 78, sweet: true }), hb([6, 10], { bone: 'chest', r: 4.0, dmg: 9, ang: 361, bkb: 40, kbg: 78 }), hb([6, 10], { bone: 'kneeN', r: 3.2, dmg: 9, ang: 361, bkb: 40, kbg: 78 }),
      hb([14, 20], { bone: 'elbowF', x: -1, r: 3.6, dmg: 9, ang: 361, bkb: 40, kbg: 76, dir: 'rel', group: 1 }), hb([14, 20], { bone: 'footF', r: 3.2, dmg: 8, ang: 361, bkb: 40, kbg: 76, dir: 'rel', group: 1 }),
    ],
    anim: anim([
      { f: 0, p: air },
      { f: 4, p: { hip: AH, torso: -8, head: 2, armN: R(AH, -8, -130, 0.6), armF: R(AH, -8, -40, 0.6, 'F'), legN: [L * 0.3, L * 0.45], legF: [-L * 0.1, L * 0.3], face: 'focus' }, b: 150, e: 'out' },
      { f: 7, p: { torso: 14, head: -10, armN: R(AH, 14, 6, 0.62), armF: R(AH, 14, -60, 0.6, 'F'), legN: [L * 0.52, L * 0.42], face: 'shout' }, b: 172, e: 'out' },
      { f: 10, p: { face: 'shout' }, b: 172 },
      { f: 14, p: { torso: -10, armN: R(AH, -10, -40, 0.6), armF: R(AH, -10, 176, 0.8, 'F'), bendF: -1, legN: [L * 0.2, L * 0.4], legF: K(AH, -160, 0.9, 'F'), face: 'shout' }, b: -40, e: 'out' },
      { f: 21, p: { face: 'focus' }, b: -40 },
      { f: 45, p: air, e: 'inOut' },
    ]),
  },
  fair: {
    // Samus: bursts on 6, 12, 18, 24 and 30, 59 in all, 14 landing lag. Three bursts here, so it ends sooner.
    name: 'Falling Burst', air: true, len: 47, landLag: 13, autoCancel: [1, 38],
    hit: [
      ...muzzle([7, 8], { dmg: 3, ang: 361, bkb: 0, fkb: 24, kbg: 100, wi: true }, 0, 3.2), ...muzzle([12, 13], { dmg: 3, ang: 361, bkb: 0, fkb: 24, kbg: 100, wi: true }, 1, 3.2),
      ...muzzle([18, 19], { dmg: 7, ang: 45, bkb: 46, kbg: 108, sweet: true, hitlag: 1.1 }, 2, 4.0),
    ],
    sfx: [[7, 'fire'], [12, 'fire'], [18, 'boom']],
    anim: anim([
      { f: 0, p: air },
      { f: 5, p: { hip: AH, torso: 4, head: -4, ...two(AH, 4, 0, 0.5), legN: [L * 0.3, L * 0.4], legF: [-L * 0.1, L * 0.3], face: 'focus' }, b: 6, e: 'out' },
      { f: 7, p: { torso: 8, ...two(AH, 8, -8, 0.72), face: 'shout' }, b: 2, e: 'out' }, { f: 10, p: { torso: 2, ...two(AH, 2, 2, 0.5), face: 'shout' }, b: 10, e: 'out' },
      { f: 12, p: { torso: 10, ...two(AH, 10, -12, 0.72), face: 'shout' }, b: -6, e: 'out' }, { f: 15, p: { torso: 2, ...two(AH, 2, -2, 0.5), face: 'shout' }, b: 4, e: 'out' },
      { f: 18, p: { torso: 14, ...two(AH, 14, -14, 0.8), face: 'shout' }, b: -10, e: 'out' }, { f: 23, p: { torso: -8, head: 4, ...two(AH, -8, 8, 0.5), face: 'shout' }, b: 20, e: 'out' },
      { f: 47, p: air, e: 'inOut' },
    ]),
  },
  bair: {
    // Samus: out on 9, 41 in all, 14 damage at the foot, 9 when late, 14 landing lag.
    name: 'Back Kick', air: true, len: 41, landLag: 14, autoCancel: [8, 36],
    hit: [hb([9, 10], { bone: 'footF', r: 3.8, dmg: 14, ang: 361, bkb: 30, kbg: 96, dir: 'back', sweet: true }), hb([9, 10], { bone: 'kneeF', r: 3.0, dmg: 12, ang: 361, bkb: 30, kbg: 92, dir: 'back' }), hb([11, 14], { bone: 'footF', r: 3.2, dmg: 9, ang: 361, bkb: 20, kbg: 85, dir: 'back' })],
    trail: { bone: 'footF', f: [8, 14], width: 3.4 },
    anim: anim([
      { f: 0, p: air },
      { f: 6, p: { hip: AH, torso: 24, head: -14, ...two(AH, 24, -50, 0.5), legN: [L * 0.25, L * 0.4], legF: [L * 0.15, L * 0.55], face: 'focus' }, b: -40, e: 'out' },
      { f: 9, p: { torso: 46, head: -30, ...two(AH, 46, -70, 0.6), legN: [L * 0.1, L * 0.3], legF: K(AH, 178, 1.05, 'F'), face: 'shout' }, b: -50, e: 'out' },
      { f: 14, p: { face: 'shout' }, b: -50 },
      { f: 41, p: air, e: 'inOut' },
    ]),
  },
  uair: {
    // Samus: out on 5 to 17, 39 in all, 18 landing lag. One solid hit here (approx).
    name: 'Barrel Up', air: true, len: 39, landLag: 12, autoCancel: [2, 34],
    hit: rifle([7, 12], { dmg: 11, ang: 82, bkb: 38, kbg: 82 }, 3.2),
    trail: { bone: 'wpn', f: [6, 13], width: 3 },
    anim: anim([
      { f: 0, p: air },
      { f: 4, p: { hip: AH, torso: 14, head: -6, ...two(AH, 14, -50, 0.6), legN: [L * 0.3, L * 0.45], legF: [-L * 0.05, L * 0.4], face: 'focus' }, b: 20, e: 'out' },
      { f: 7, p: { torso: -4, head: -16, armN: R(AH, -4, 62, 0.92), armF: R(AH, -4, 78, 1.0, 'F'), legN: [L * 0.18, L * 0.1], legF: [-L * 0.15, L * 0.05], face: 'shout' }, b: 74, e: 'out' },
      { f: 12, p: { torso: -10, armN: R(AH, -10, 80, 0.95), armF: R(AH, -10, 94, 1.0, 'F'), face: 'shout' }, b: 106 },
      { f: 18, p: { face: 'focus' }, b: 106 },
      { f: 39, p: air, e: 'inOut' },
    ]),
  },
  dair: {
    // Samus: out on 17 to 23, 48 in all, 14 damage and straight down at its best, 12 landing lag.
    name: 'Boot Drop', air: true, len: 48, landLag: 14, autoCancel: [3, 40],
    hit: [
      hb([15, 17], { bone: 'footN', r: 3.6, dmg: 14, ang: 275, bkb: 24, kbg: 88, sweet: true, hitlag: 1.2 }), hb([15, 17], { bone: 'kneeN', r: 3.0, dmg: 12, ang: 300, bkb: 24, kbg: 84 }),
      hb([18, 23], { bone: 'footN', r: 3.2, dmg: 10, ang: 60, bkb: 30, kbg: 78 }),
    ],
    trail: { bone: 'footN', f: [14, 20], width: 4 },
    anim: anim([
      { f: 0, p: air },
      // Coiled: knees to the chest, the rifle held high.
      { f: 8, p: { hip: [0, hs * 1.1], torso: 26, head: 6, ...two([0, hs * 1.1], 26, 24, 0.5), legN: [L * 0.42, L * 0.86], legF: [L * 0.1, L * 0.6], face: 'focus' }, b: 26, e: 'out' },
      { f: 13, p: { torso: 22, legN: [L * 0.44, L * 0.92], legF: [L * 0.06, L * 0.62], face: 'focus' }, b: 30 },
      // The stomp: the whole body folds over the boot and the rifle is thrown down with it.
      { f: 15, p: { hip: AH, torso: 34, head: 2, ...two(AH, 34, -48, 0.6), legN: K(AH, -84, 1.06), legF: [L * 0.34, L * 0.86], sy: 1.05, face: 'shout' }, b: -44, e: 'out' },
      { f: 19, p: { torso: 38, ...two(AH, 38, -56, 0.56), sy: 0.97, face: 'shout' }, b: -52 },
      { f: 26, p: { torso: 30, ...two(AH, 30, -44, 0.56), legN: K(AH, -78, 0.98), legF: [L * 0.2, L * 0.7], sy: 1, face: 'focus' }, b: -40, e: 'inOut' },
      // And open again: chest up, legs loose.
      { f: 36, p: { torso: 4, head: 6, ...two(AH, 4, -6, 0.55), legN: [L * 0.22, L * 0.3], legF: [-L * 0.16, L * 0.4], face: 'focus' }, b: 0, e: 'inOut' },
      { f: 48, p: air, e: 'inOut' },
    ]),
  },
  nspecial: {
    name: 'Rifle Burst', special: true, len: 46, drift: 0.5, gravity: 0.9, hit: [], script: burstScript,
    sfx: [],
    anim: anim([
      { f: 0, p: st },
      { f: 8, p: { hip: AIM, torso: 8, head: -8, ...two(AIM, 8, 0, 0.62), ...WIDE, face: 'focus' }, b: 0, e: 'out' },
      ...BURST.flatMap((f): Key[] => [{ f, p: { torso: 8, ...two(AIM, 8, 0, 0.64), face: 'shout' }, b: 0 }, { f: f + 1, p: { torso: 5, ...two(AIM, 5, 3, 0.48), face: 'shout' }, b: 3, e: 'out' }, { f: f + 3, p: { torso: 8, ...two(AIM, 8, 0, 0.62), face: 'shout' }, b: 0, e: 'inOut' }]),
      { f: BURST_END, p: { face: 'focus' }, b: 0 },
      { f: 46, p: st, e: 'inOut' },
    ]),
  },
  sspecial: {
    // Mii Gunner's Grenade Launch: 53 in all. It leaves the barrel on 32 there, on 20 here: this one flies slower (approx).
    name: 'Grenade', special: true, len: 50, drift: 0.4, hit: [], shoot: [[20, shell]], sfx: [[20, 'boost']],
    ready: (f, m) => mine(f, m) < 1,
    anim: anim([
      { f: 0, p: st },
      { f: 12, p: { hip: [-0.6, hs * 0.84], torso: -4, head: -4, ...two([-0.6, hs * 0.84], -4, -14, 0.55), ...WIDE, face: 'focus' }, b: 34, e: 'out' },
      { f: 19, p: { ...two([-0.6, hs * 0.84], -4, -12, 0.58), face: 'focus' }, b: 36, e: 'inOut' },
      { f: 21, p: { hip: [-1.0, hs * 0.82], torso: -12, head: 2, ...two([-1.0, hs * 0.82], -12, -4, 0.42), face: 'shout' }, b: 46, e: 'out' },
      { f: 30, p: { face: 'focus' }, b: 42 },
      { f: 50, p: st, e: 'inOut' },
    ]),
  },
  uspecial: boost(8),
  uspecialAir: boost(6),
  dspecial: charge,
  ...own(standardGrabs(rig, { grab: [8, 41], dash: [11, 49], reach: 0.95, pummelDmg: 1.5 })),
  ...own(standardThrows(rig, {
    f: { f: 14, faf: 36, dmg: 10, ang: 42, bkb: 62, kbg: 62 }, b: { f: 16, faf: 42, dmg: 11, ang: 42, bkb: 64, kbg: 66 },
    u: { f: 18, faf: 44, dmg: 9, ang: 90, bkb: 70, kbg: 62 }, d: { f: 20, faf: 42, dmg: 8, ang: 70, bkb: 66, kbg: 46 },
  })),
  ...own({ ledgeAttack: standardLedgeAttack(rig, 10), getupAttack: standardGetupAttack(rig, 8) }),
};
for (const [id, name] of [['pummel', 'Knee'], ['ledgeAttack', 'Ledge Sweep'], ['getupAttack', 'Floor Kick']] as const) moves[id] = { ...moves[id], name };

/** He drops like a crate, cracks the ground, stands up, sweeps the stage with his light and lowers the rifle. */
/** Won: the rifle goes up to the sky in one hand and comes down on his shoulder. Lost: he leans on it. */
const ends = (() => {
  const w = (hip: P2, torso: number, head: number, a: number, x: number, b: number, face: Pose['face']): Pose => aimed({ hip, torso, head, armN: R(hip, torso, a, x), armF: R(hip, torso, -70, 0.7, 'F'), ...WIDE, rot: 0, sx: 1, sy: 1, face }, B0, b);
  const key = (f: number, p: Pose) => ({ f, p, e: 'inOut' as const });
  const rest = w([0, hs], -2, -6, 6, 0.62, 118, 'normal'), high = w([0, hs], -8, -16, 74, 0.95, 84, 'shout');
  const lean = w([-0.4, hs * 0.9], 26, 18, -34, 0.8, -88, 'closed');
  return { victory: { loop: 150, keys: [key(0, rest), key(30, high), key(70, high), key(105, rest), key(150, rest)] }, defeat: { loop: 80, keys: [key(0, lean), key(40, { ...lean, hip: [-0.4, hs * 0.93], torso: 22 }), key(80, lean)] } };
})();

const enter = (): Entrance => {
  const fall: Pose = aimed({ hip: AH, torso: 4, head: 4, ...two(AH, 4, -50, 0.6), legN: { a: [6, 10] }, legF: { a: [-6, 14] }, rot: 0, sx: 1, sy: 1, face: 'focus' }, B0, -70);
  const down: Pose = aimed({ hip: [0.2, L * 0.42], torso: 34, head: -8, armN: R([0.2, L * 0.42], 34, -100, 0.8), armF: [L * 0.5, 0.7], bendF: 1, legN: [L * 0.42, 0], legF: [-L * 0.52, 0], rot: 0, sx: 1, sy: 1, face: 'focus' }, B0, 150);
  const scan: Pose = aimed({ hip: AIM, torso: 4, head: -4, ...two(AIM, 4, -2, 0.6), ...WIDE, rot: 0, sx: 1, sy: 1, face: 'focus' }, B0, 12);
  return {
    start: [-3, 74],
    parts: [
      { n: 15, a: { keys: [{ f: 0, p: fall }, { f: 15, p: { ...fall, torso: 8 } }] }, e: 'in', say: [[2, 'boost']] },
      { n: 17, a: { keys: [{ f: 0, p: fall }, { f: 2, p: { ...down, hip: [0.2, L * 0.34] }, e: 'out' }, { f: 7, p: down, e: 'inOut' }, { f: 17, p: { ...down, torso: 30, head: -14 }, e: 'inOut' }] }, blend: 1, say: [[1, 'quake']], fx: [[1, 'slam'], [1, 'smoke']] },
      { n: 24, a: { keys: [{ f: 0, p: { ...down, torso: 30 } }, { f: 9, p: scan, e: 'inOut' }, { f: 16, p: aimed({ ...scan, torso: 0 }, B0, 2), e: 'inOut' }, { f: 24, p: aimed({ ...scan, torso: 6 }, B0, -6), e: 'inOut' }] }, blend: 2, say: [[9, 'ready']], fx: [[10, 'glint']] },
      { n: 15, a: 'idle', blend: 14 },
    ],
  };
};

const pal = (name: string, main: string, accent: string, light: string, glow: string) => ({ name, main, accent, skin: '#d8d3c4', dark: '#0d0e10', light, eye: '#160606', glow });

export const TWENTY: CharacterDef = {
  id: 'twenty',
  name: 'TWENTY',
  tagline: 'A heavy cyborg soldier. Holds the middle with a rifle and charges through weak hits.',
  rig,
  attrs: {
    // Between Samus (108) and Bowser (135). His speeds are Samus's, a little slower on foot and faster to fall (approx).
    weight: 124, walk: 1.02, walkAccel: 0.12, dashInit: 1.8, dashFrames: 13, run: 1.6, runAccel: 0.1, traction: 0.118,
    airSpeed: 1.02, airAccel: 0.07, airFriction: 0.008, gravity: 0.1, fall: 1.72, fastFall: 2.75, fullHop: 32.5, shortHop: 15.6, dJump: 32, jumps: 1,
    height: 19.4, width: 4.8, landLag: 2, shieldR: 12.6, rollDist: 25,
  },
  look: { head: 'block', chest: 4.0, waist: 2.6, limb: 1.9, hand: 1.7, foot: 1.9, parts: [{ kind: 'shoulders', size: 2.2 }, { kind: 'sword' }, { kind: 'boots' }, { kind: 'gloves' }, { kind: 'belt' }], eyes: 'glow' },
  palettes: [pal('Twenty', '#1f2326', '#d8383a', '#d8d5cc', '#ffb27a'), pal('Arctic', '#3a3d40', '#3a38d8', '#d8d5cc', '#7ab2ff'), pal('Dust', '#4a4335', '#d8383a', '#d8d5cc', '#ffcf9a'), pal('Moss', '#2c3528', '#d8a138', '#d8d5cc', '#d8ff9a')],
  anims: { ...ends, idle: { loop: 96, keys: [{ f: 0, p: st, e: 'inOut' }, { f: 48, p: st2, e: 'inOut' }, { f: 96, p: st, e: 'inOut' }] } },
  moves,
  enter,
  ai: { aggression: 0.55, range: 14, zoner: false, upBx: 14, upBy: 44, sideBRecovery: false },
};
