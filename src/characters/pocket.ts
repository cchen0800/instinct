// POCKET: the small round robot from Chris's picture (2026-12-26). Short, sturdy, quick on his feet.
// His moves use what he carries: the antenna is a whip, the hands fly out on their hoses, the backpack is a jet, and the
// glass face can flash. ROB is tall, slow and shoots; POCKET stays close, hits often and pulls people in.
// The timing follows Kirby, a small quick fighter in Smash Ultimate, and the jet follows Diddy Kong's
// (ultimateframedata.com/kirby and /diddy_kong, ssbwiki.com/Kirby_(SSBU), read 2026-12-26). "approx" means no source.
import { endings } from './endings.ts';
import type { Entrance } from '../sim/entrances.ts';
import type { AnimDef, AnimKey, CharacterDef, HitboxDef, MoveDef, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { body, hb, kick, reach, stancePose, standardGetupAttack, standardGrabs, standardLedgeAttack, standardThrows } from './common.ts';
import { HOSE, SIZE, mastAt } from './pocket-parts.ts';

const rig: RigDef = { thigh: 1.5 * SIZE, shin: 1.45 * SIZE, torso: 4.4 * SIZE, neck: 0, headR: 3.7 * SIZE, upperArm: 3.3 * SIZE, forearm: 3.2 * SIZE, weapon: 0 };
const { L, hs } = body(rig);
type P2 = readonly [number, number];
const R = (hip: P2, torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);
const K = (hip: P2, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => kick(rig, hip, ang, ext, side);

// ---------------------------------------------------------------- stock poses
const GH: P2 = [0, hs];
/** The arms hang at his sides. */
const arms = (h: P2): Pose => ({ armN: [h[0] + 1.6, h[1] + 0.4], armF: [h[0] + 0.6, h[1] + 0.4], bendF: 1 });
// His own drawing stands the near boot behind and the far one ahead, as in the picture.
const FEET = { legN: [-0.3, 0], legF: [0.3, 0] } as const;
const st: Pose = { hip: GH, torso: 2, head: 0, ...arms(GH), ...FEET, rot: 0, sx: 1, sy: 1 };
const st2: Pose = { ...st, hip: [0, hs - 0.12], torso: 3, sy: 0.985, ...arms([0, hs - 0.2]) };
const AH: P2 = [0, hs];
const air: Pose = { ...st, torso: 4, armN: R(AH, 4, -30, 0.8), armF: R(AH, 4, 200, 0.8, 'F'), legN: [0.9, 0.9], legF: [-0.6, 0.5] };
const cr: Pose = { ...st, hip: [0, hs * 0.72], torso: 6, sy: 0.88, ...arms([0, hs * 0.7]), legN: [-0.6, 0], legF: [0.7, 0] };
const WIDE = { legN: [-0.9, 0], legF: [1.1, 0] } as const;
const STEP = { legN: [-1.0, 0], legF: [1.9, 0] } as const;

const stock = JSON.stringify(stancePose(rig));
const own = <T extends Record<string, MoveDef>>(rec: T): T =>
  Object.fromEntries(Object.entries(rec).map(([id, mv]) => [id, { ...mv, anim: { ...mv.anim, keys: mv.anim.keys.map((k) => (JSON.stringify(k.p) === stock ? { ...k, p: st } : k)) } }])) as T;

type HitOpts = Omit<HitboxDef, 'f' | 'bone' | 'along' | 'r' | 'x' | 'y'>;
/** The antenna is a thin rod that turns fast: two circles for each frame, at its tip and halfway, exactly where it is drawn. */
const mast = (move: string, from: number, to: number, o: HitOpts, tip: Partial<HitOpts> = {}): HitboxDef[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((f) => {
    const a = mastAt(move, f, 0.96, hs), b = mastAt(move, f, 0.6, hs);
    return [hb([f, f], { x: a.x, y: a.y, r: 2.5, fx: 'elec', group: 0, sweet: true, ...o, ...tip }), hb([f, f], { x: b.x, y: b.y, r: 2.5, fx: 'elec', group: 0, ...o })];
  });
/** The hand on its hose, frame by frame, and the hose behind it. */
const hosed = (move: string, from: number, to: number, o: HitOpts, tip: Partial<HitOpts> = {}, r = 2.6): HitboxDef[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((f) => {
    const t = HOSE[move];
    let n = 1;
    while (n < t.length - 1 && t[n][0] < f) n++;
    const [a, x0, y0] = t[n - 1], [b, x1, y1] = t[n], k = Math.min(1, Math.max(0, (f - a) / (b - a))), x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k;
    return [hb([f, f], { x, y, r, group: 0, sweet: true, ...o, ...tip }), hb([f, f], { x: x * 0.6, y, r: r * 0.85, group: 0, ...o })];
  });

// ---------------------------------------------------------------- neutral special: Radio Wave
/** Rings from the antenna. They pass through one opponent and carry on, but not far. */
const wave: ProjectileDef = {
  id: 'radio', r: 2.7, life: 17, speed: 1.75, pierce: 2, look: 'radio', color: '#8fd8ff',
  hit: { dmg: 5, ang: 48, bkb: 44, kbg: 38, hitlag: 0.8, fx: 'elec' },
};

// ---------------------------------------------------------------- up special: Backpack Jet
const AIM = 9, GO = 11, BURN = 17;
const jetUp: MoveDef = {
  name: 'Backpack Jet', special: true, len: 50, helpless: true, helplessLand: 20, ledgeFrom: 14, gravity: 0, drift: 0.25, edgeStop: false,
  hit: [
    hb([GO, GO + 4], { bone: 'chest', y: 2.4, r: 5.0, dmg: 10, ang: 74, bkb: 58, kbg: 62, sweet: true }),
    hb([GO + 5, GO + 14], { bone: 'chest', y: 2.4, r: 4.4, dmg: 6, ang: 70, bkb: 50, kbg: 50 }),
    // The flame below him, as he leaves the floor.
    hb([GO, GO + 2], { x: -3, y: 0.5, r: 3.6, dmg: 6, ang: 40, bkb: 50, kbg: 50, fx: 'fire' }),
  ],
  sfx: [[4, 'charge'], [GO, 'boost']],
  script: (f, frame) => {
    if (frame < GO) {
      f.vy = f.grounded ? 0 : Math.max(f.vy, -0.35) * 0.75;
      f.vx *= 0.8;
      return;
    }
    if (frame === GO) {
      // The stick leans the start to one side, up to 52 degrees.
      const lean = Math.min(1, Math.abs(f.input.x)) * Math.sign(f.input.x) * 52 * (Math.PI / 180);
      f.grounded = false;
      f.vx = Math.sin(lean) * 3.0;
      f.vy = Math.cos(lean) * 3.0;
    } else if (frame <= GO + BURN) {
      const k = (frame - GO) / BURN;
      const v = 3.0 * (1 - 0.72 * k * k), now = Math.hypot(f.vx, f.vy) || 1;
      f.vx = (f.vx / now) * v;
      f.vy = (f.vy / now) * v;
    } else f.vy = Math.max(f.vy - 0.09, -1.3);
  },
  anim: {
    keys: [
      { f: 0, p: st },
      { f: AIM, p: { hip: [0, hs * 0.66], torso: 8, sy: 0.82, ...arms([0, hs * 0.5]), legN: [-0.7, 0], legF: [0.8, 0], face: 'focus' }, e: 'out' },
      { f: GO, p: { hip: AH, torso: 0, sy: 1.12, armN: R(AH, 0, -70, 0.9), armF: R(AH, 0, -110, 0.9, 'F'), legN: [0.5, 0.1], legF: [-0.5, 0], face: 'shout' }, e: 'out' },
      { f: GO + BURN, p: { sy: 1.02, face: 'focus' }, e: 'out' },
      { f: 50, p: air, e: 'inOut' },
    ],
  },
};

// ---------------------------------------------------------------- side special: Hose Grab
/** The hand flies out and pulls whoever it meets back to him. */
const hook = (len: number): MoveDef => ({
  name: 'Hose Hook', special: true, len, gravity: 0.45, drift: 0.2,
  hit: hosed('sspecial', 13, 20, { dmg: 7, ang: 156, bkb: 46, kbg: 10, hitlag: 1.3 }, {}, 2.4),
  sfx: [[12, 'whirl'], [30, 'clang']],
  anim: {
    keys: [
      { f: 0, p: st },
      { f: 9, p: { hip: [-0.5, hs * 0.92], torso: -8, head: 2, armN: R([-0.5, hs * 0.92], -8, 200, 0.8), armF: R([-0.5, hs * 0.92], -8, 10, 0.7, 'F'), ...WIDE, face: 'focus' }, e: 'out' },
      { f: 13, p: { hip: [0.9, hs * 0.92], torso: 12, head: -4, armN: R([0.9, hs * 0.92], 12, 0), armF: R([0.9, hs * 0.92], 12, 190, 0.8, 'F'), ...STEP, face: 'shout' }, e: 'out' },
      { f: 22, p: { torso: 8, face: 'shout' } },
      { f: 32, p: { hip: [-0.4, hs * 0.94], torso: -6, armN: R([-0.4, hs * 0.94], -6, -10, 0.7), ...WIDE, face: 'focus' }, e: 'out' },
      { f: len, p: st, e: 'inOut' },
    ],
  },
});

const J: P2 = [0.5, hs * 0.96];
const J2: P2 = [1.0, hs * 0.94];
const BACK: P2 = [-0.7, hs * 0.94];
const spin: AnimKey[] = [
  { f: 5, p: { hip: [0, hs * 0.8], torso: 0, sy: 0.92, armN: R([0, hs * 0.8], 0, 0, 0.9), armF: R([0, hs * 0.8], 0, 180, 0.9, 'F'), ...WIDE, face: 'focus' }, e: 'out' },
  { f: 8, p: { hip: [0, hs * 0.9], sy: 1, armN: R([0, hs * 0.9], 0, 0), armF: R([0, hs * 0.9], 0, 180, 1.04, 'F'), face: 'shout' }, e: 'out' },
  { f: 20, p: { face: 'shout' } },
];

const moves: Record<string, MoveDef> = {
  jab1: {
    // Kirby: out on 2, 14 in all, 1.8 damage.
    name: 'Tap', len: 14, chain: [{ into: 'jab2', from: 5, to: 14, on: 'attack' }],
    hit: [hb([2, 3], { bone: 'handN', x: 0.6, r: 2.4, dmg: 2, ang: 361, bkb: 20, kbg: 20 }), hb([2, 3], { bone: 'elbowN', r: 2.4, dmg: 2, ang: 361, bkb: 20, kbg: 20 })],
    anim: { keys: [{ f: 0, p: st }, { f: 2, p: { hip: J, torso: 7, armN: R(J, 7, 0), armF: R(J, 7, -120, 0.7, 'F'), legN: [-0.6, 0], legF: [1.2, 0], face: 'focus' }, e: 'out' }, { f: 5, p: { face: 'focus' } }, { f: 14, p: st, e: 'inOut' }] },
  },
  jab2: {
    // Kirby: out on 3, 15 in all, 1.6 damage, then a rapid jab. One firm second fist here (approx).
    name: 'Tap Tap', len: 22,
    hit: [hb([3, 5], { bone: 'handF', x: 0.8, r: 2.8, dmg: 5, ang: 50, bkb: 50, kbg: 60, sweet: true }), hb([3, 5], { bone: 'elbowF', r: 2.5, dmg: 4.5, ang: 50, bkb: 50, kbg: 60 })],
    anim: { keys: [{ f: 0, p: { hip: J, torso: 7, armN: R(J, 7, 0), armF: R(J, 7, -120, 0.7, 'F') } }, { f: 3, p: { hip: J2, torso: 14, head: -4, armN: R(J2, 14, -110, 0.7), armF: R(J2, 14, 6, 1.04, 'F'), ...STEP, face: 'shout' }, e: 'out' }, { f: 8, p: { face: 'shout' } }, { f: 22, p: st, e: 'inOut' }] },
  },
  ftilt: {
    // Kirby: out on 5 to 8, 23 in all, 8 damage.
    name: 'Boot', len: 24,
    hit: [hb([5, 8], { bone: 'footN', x: 0.9, r: 2.9, dmg: 8, ang: 361, bkb: 34, kbg: 88, sweet: true }), hb([5, 8], { bone: 'hip', x: 2.6, r: 2.8, dmg: 7, ang: 361, bkb: 34, kbg: 84 })],
    anim: { keys: [{ f: 0, p: st }, { f: 3, p: { hip: [-0.4, hs * 1.0], torso: -6, armN: R([-0.4, hs], -6, 160, 0.7), legN: [0.6, 1.4], legF: [-0.5, 0], face: 'focus' }, e: 'out' }, { f: 5, p: { hip: [1.3, hs * 1.1], torso: -16, head: 4, armN: R([1.3, hs * 1.1], -16, 170, 0.8), armF: R([1.3, hs * 1.1], -16, 30, 0.7, 'F'), legN: K([1.3, hs * 1.1], 12, 1.5), legF: [-0.2, 0], face: 'shout' }, e: 'out' }, { f: 10, p: { face: 'focus' } }, { f: 24, p: st, e: 'inOut' }] },
  },
  utilt: {
    // Kirby: out on 4 to 10, 20 in all, 5 damage. The antenna swings from the front over his head to behind him.
    name: 'Antenna Whip', len: 22,
    hit: mast('utilt', 4, 10, { dmg: 5, ang: 88, bkb: 40, kbg: 86, hitlag: 0.8 }, { dmg: 6 }),
    anim: { keys: [{ f: 0, p: st }, { f: 3, p: { hip: [0.3, hs * 0.82], torso: 10, sy: 0.92, ...WIDE, face: 'focus' }, e: 'out' }, { f: 6, p: { hip: [0.2, hs * 1.0], torso: 2, sy: 1.05, face: 'shout' }, e: 'out' }, { f: 10, p: { hip: [-0.2, hs * 0.94], torso: -8, sy: 0.98, face: 'shout' }, e: 'out' }, { f: 22, p: st, e: 'inOut' }] },
  },
  dtilt: {
    // Kirby: out on 4 to 6, 20 in all, 6 damage.
    name: 'Low Boot', len: 20,
    hit: [hb([4, 6], { bone: 'footN', x: 1.0, r: 2.6, dmg: 6, ang: 74, bkb: 34, kbg: 56, sweet: true }), hb([4, 6], { bone: 'hip', x: 2.4, r: 2.3, dmg: 5.5, ang: 74, bkb: 34, kbg: 56 })],
    anim: { keys: [{ f: 0, p: cr }, { f: 2, p: { hip: [-0.6, hs * 0.68], torso: -4, legN: [0.4, 0.5], face: 'focus' }, e: 'out' }, { f: 4, p: { hip: [0.9, hs * 0.62], torso: -10, armN: R([0.9, hs * 0.62], -10, 190, 0.7), legN: K([0.9, hs * 0.62], -14, 1.6), legF: [-0.8, 0], face: 'shout' }, e: 'out' }, { f: 8, p: { face: 'focus' } }, { f: 20, p: cr, e: 'inOut' }] },
  },
  dashAttack: {
    // Kirby: out on 9 to 34 in three strengths, 51 in all, 12, 9 and 6 damage. Shorter here (approx).
    name: 'Belly Slide', len: 42, traction: 0.35, vel: [{ f: 6, vx: 2.3, set: true }],
    hit: [hb([8, 13], { bone: 'chest', x: 2.6, y: 0.6, r: 4.4, dmg: 10, ang: 56, bkb: 62, kbg: 66, sweet: true }), hb([14, 24], { bone: 'chest', x: 2.4, y: 0.4, r: 3.9, dmg: 6, ang: 66, bkb: 56, kbg: 48 })],
    sfx: [[6, 'boost']],
    anim: { keys: [{ f: 0, p: { ...st, torso: 10 } }, { f: 5, p: { hip: [-0.4, hs * 0.8], torso: 4, sy: 0.88, ...WIDE, face: 'focus' }, e: 'out' }, { f: 8, p: { hip: [-1.4, hs * 0.86], torso: 62, head: -30, sy: 1.05, armN: R([-1.4, hs * 0.86], 62, 40, 0.9), armF: R([-1.4, hs * 0.86], 62, 60, 0.9, 'F'), legN: [-3.6, 1.4], legF: [-3.8, 1.0], face: 'shout' }, e: 'out' }, { f: 24, p: { face: 'shout' } }, { f: 33, p: { hip: [0, hs * 0.78], torso: 12, sy: 0.9, ...arms([0, hs * 0.7]), ...WIDE, face: 'focus' }, e: 'inOut' }, { f: 42, p: st, e: 'inOut' }] },
  },
  fsmash: {
    // Kirby: out on 13 to 19, 47 in all, 15 then 11 damage. His fist flies out on its hose, so it reaches farther and is weak near him.
    name: 'Long Fist', len: 48, charge: { f: 8 },
    hit: hosed('fsmash', 13, 16, { dmg: 11, ang: 361, bkb: 30, kbg: 84 }, { dmg: 15, kbg: 94, hitlag: 1.3 }, 3.0),
    sfx: [[13, 'swingHeavy']],
    anim: { keys: [{ f: 0, p: st }, { f: 8, p: { hip: BACK, torso: -14, head: 4, sy: 0.95, armN: R(BACK, -14, 196, 0.95), armF: R(BACK, -14, 10, 0.8, 'F'), ...WIDE, face: 'focus' }, e: 'out' }, { f: 11, p: { hip: [-0.8, hs * 0.92], torso: -16, face: 'focus' } }, { f: 13, p: { hip: [1.5, hs * 0.9], torso: 18, head: -8, sy: 1, armN: R([1.5, hs * 0.9], 18, 0), armF: R([1.5, hs * 0.9], 18, 190, 0.9, 'F'), legN: [-1.3, 0], legF: [2.3, 0], face: 'shout' }, e: 'out' }, { f: 20, p: { face: 'shout' } }, { f: 33, p: { hip: [0.2, hs * 0.94], torso: 2, armN: R([0.2, hs * 0.94], 2, -20, 0.7), ...WIDE, face: 'focus' }, e: 'inOut' }, { f: 48, p: st, e: 'inOut' }] },
  },
  usmash: {
    // Kirby: out on 12 to 17, 45 in all, 15 down to 12 damage. He jumps up with the top of his shell.
    name: 'Head Butt', len: 45, charge: { f: 7 },
    hit: [hb([11, 14], { bone: 'head', x: 0.4, y: 2.6, r: 4.8, dmg: 14, ang: 88, bkb: 34, kbg: 92, hitlag: 1.2, sweet: true }), hb([15, 17], { bone: 'head', x: 0.4, y: 2.2, r: 4.2, dmg: 11, ang: 88, bkb: 34, kbg: 86 })],
    sfx: [[11, 'swingHeavy']],
    anim: { keys: [{ f: 0, p: st }, { f: 7, p: { hip: [0, hs * 0.6], torso: 8, sy: 0.76, ...arms([0, hs * 0.5]), ...WIDE, face: 'focus' }, e: 'out' }, { f: 9, p: { sy: 0.74, face: 'focus' } }, { f: 11, p: { hip: [0.2, hs * 1.9], torso: 0, sy: 1.18, armN: R([0.2, hs * 1.9], 0, -70), armF: R([0.2, hs * 1.9], 0, -110, 1, 'F'), legN: [0.6, 2.2], legF: [-0.6, 1.9], face: 'shout' }, e: 'out' }, { f: 16, p: { hip: [0.2, hs * 1.8], sy: 1.08, face: 'shout' } }, { f: 24, p: { hip: [0, hs * 0.7], sy: 0.84, ...arms([0, hs * 0.6]), ...WIDE, face: 'focus' }, e: 'in' }, { f: 45, p: st, e: 'inOut' }] },
  },
  dsmash: {
    // Kirby: out on 7 to 19, 50 in all, 14 then 10 damage. He spins with both arms out.
    name: 'Top Spin', len: 47, charge: { f: 4 },
    hit: [
      ...[1, -1].map((s) => hb([7, 11], { x: 6.0 * s, y: 5.4, r: 3.2, dmg: 12, ang: 30, dir: 'rel', bkb: 34, kbg: 84, group: 0, hitlag: 1.1, sweet: true })), hb([7, 11], { bone: 'chest', r: 4.2, dmg: 11, ang: 40, dir: 'rel', bkb: 34, kbg: 82, group: 0 }),
      ...[1, -1].map((s) => hb([12, 19], { x: 6.0 * s, y: 5.4, r: 2.9, dmg: 8, ang: 34, dir: 'rel', bkb: 34, kbg: 78, group: 0 })), hb([12, 19], { bone: 'chest', r: 4.0, dmg: 8, ang: 40, dir: 'rel', bkb: 34, kbg: 76, group: 0 }),
    ],
    sfx: [[6, 'spin']],
    anim: { keys: [{ f: 0, p: st }, ...spin, { f: 30, p: { hip: [0, hs * 0.86], torso: -5, ...arms([0, hs * 0.8]), ...WIDE, face: 'dizzy' }, e: 'inOut' }, { f: 47, p: st, e: 'inOut' }] },
  },
  nair: {
    // Kirby: out on 8 to 32 in four strengths, 52 in all, 10 down to 4 damage, 6 landing lag.
    name: 'Round and Round', air: true, len: 44, landLag: 7, autoCancel: [5, 36],
    hit: [hb([6, 9], { bone: 'chest', r: 6.2, dmg: 9, ang: 361, dir: 'rel', bkb: 34, kbg: 78, sweet: true }), hb([10, 22], { bone: 'chest', r: 5.6, dmg: 5.5, ang: 361, dir: 'rel', bkb: 26, kbg: 70 })],
    sfx: [[5, 'spin']],
    anim: { keys: [{ f: 0, p: air }, { f: 5, p: { hip: AH, torso: 0, armN: R(AH, 0, 0, 0.9), armF: R(AH, 0, 180, 0.9, 'F'), legN: [0.8, 0.9], legF: [-0.8, 0.9], face: 'focus' }, e: 'out' }, { f: 7, p: { armN: R(AH, 0, 0), armF: R(AH, 0, 180, 1.04, 'F'), face: 'shout' }, e: 'out' }, { f: 24, p: { face: 'shout' } }, { f: 44, p: air, e: 'inOut' }] },
  },
  fair: {
    // Kirby: three kicks on 10, 17 and 25, 47 in all, 8 landing lag. One clap of both hands here (approx).
    name: 'Clap', air: true, len: 36, landLag: 9, autoCancel: [4, 30],
    hit: [hb([8, 11], { bone: 'handN', r: 3.1, dmg: 9, ang: 361, bkb: 32, kbg: 84, sweet: true }), hb([8, 11], { bone: 'handF', r: 3.1, dmg: 9, ang: 361, bkb: 32, kbg: 84 }), hb([8, 11], { bone: 'elbowN', r: 2.6, dmg: 8, ang: 361, bkb: 32, kbg: 80 })],
    anim: { keys: [{ f: 0, p: air }, { f: 5, p: { hip: AH, torso: -12, head: 4, armN: R(AH, -12, 118, 0.95), armF: R(AH, -12, 126, 0.95, 'F'), legN: [1.2, 1.2], legF: [-0.3, 0.9], face: 'focus' }, e: 'out' }, { f: 8, p: { torso: 12, armN: R(AH, 12, 34), armF: R(AH, 12, 28, 1.04, 'F'), face: 'shout' }, e: 'out' }, { f: 11, p: { torso: 20, armN: R(AH, 20, -28), armF: R(AH, 20, -34, 1.04, 'F'), face: 'shout' } }, { f: 16, p: { face: 'focus' } }, { f: 36, p: air, e: 'inOut' }] },
  },
  bair: {
    // Kirby: out on 6 to 12, 40 in all, 13 then 8 damage, 10 landing lag. The jets of the backpack fire straight back.
    name: 'Back Blast', air: true, len: 38, landLag: 11, autoCancel: [4, 33],
    hit: [hb([6, 8], { x: -8.2, y: 6.2, r: 3.6, dmg: 12.5, ang: 361, dir: 'back', bkb: 30, kbg: 92, fx: 'fire', hitlag: 1.1, sweet: true }), hb([6, 8], { x: -5, y: 6.2, r: 3.4, dmg: 11, ang: 361, dir: 'back', bkb: 30, kbg: 88, fx: 'fire' }), hb([9, 12], { x: -7.4, y: 6.2, r: 3.0, dmg: 8, ang: 361, dir: 'back', bkb: 24, kbg: 80, fx: 'fire' })],
    sfx: [[6, 'boost']],
    script: (f, frame) => { if (frame === 6) f.vx += f.facing * 0.35; },
    anim: { keys: [{ f: 0, p: air }, { f: 4, p: { hip: AH, torso: 14, armN: R(AH, 14, -60, 0.7), armF: R(AH, 14, -80, 0.7, 'F'), legN: [0.8, 1.2], legF: [0.2, 1.0], face: 'focus' }, e: 'out' }, { f: 6, p: { torso: 4, armN: R(AH, 4, 20, 0.95), armF: R(AH, 4, 10, 0.95, 'F'), legN: [1.6, 1.0], legF: [1.0, 0.7], face: 'shout' }, e: 'out' }, { f: 13, p: { torso: 8, face: 'shout' } }, { f: 38, p: air, e: 'inOut' }] },
  },
  uair: {
    // Kirby: out on 8 to 13, 35 in all, 10 damage, 7 landing lag. The antenna again, back to front.
    name: 'Rod Arc', air: true, len: 34, landLag: 7, autoCancel: [4, 28],
    hit: mast('uair', 7, 12, { dmg: 8, ang: 82, bkb: 36, kbg: 82 }, { dmg: 9 }),
    anim: { keys: [{ f: 0, p: air }, { f: 5, p: { hip: AH, torso: -12, sy: 0.94, legN: [1.0, 1.2], legF: [-0.6, 0.8], face: 'focus' }, e: 'out' }, { f: 9, p: { torso: 2, sy: 1.06, face: 'shout' }, e: 'out' }, { f: 13, p: { torso: 14, face: 'shout' }, e: 'out' }, { f: 34, p: air, e: 'inOut' }] },
  },
  dair: {
    // Kirby: six kicks from 18 to 34, 54 in all, 16 landing lag. Three quick stamps here, then one that sends them down (approx).
    name: 'Stamp Stamp', air: true, len: 44, landLag: 13, autoCancel: [4, 38],
    hit: [...[10, 14, 18].map((f, i) => hb([f, f + 1], { x: 0.4, y: 0.4, r: 3.4, dmg: 2, ang: 300, bkb: 0, fkb: 20, kbg: 100, wi: true, group: i, hitlag: 0.6 })), hb([22, 24], { x: 0.4, y: -0.2, r: 3.8, dmg: 7, ang: 275, bkb: 26, kbg: 92, group: 4, sweet: true, hitlag: 1.2 })],
    anim: { keys: [{ f: 0, p: air }, { f: 7, p: { hip: [0, hs * 1.2], torso: 2, head: 10, sy: 0.94, armN: R([0, hs * 1.2], 2, 40, 0.9), armF: R([0, hs * 1.2], 2, 140, 0.9, 'F'), legN: [0.7, 1.7], legF: [-0.5, 1.6], face: 'focus' }, e: 'out' }, ...[10, 14, 18].flatMap((f, i): AnimKey[] => [{ f, p: { sy: 1.02, [i % 2 ? 'legF' : 'legN']: [0.4, -0.9], [i % 2 ? 'legN' : 'legF']: [-0.2, 1.4], face: 'shout' }, e: 'out' }]), { f: 20, p: { sy: 0.9, legN: [0.7, 1.7], legF: [-0.7, 1.7], face: 'focus' }, e: 'out' }, { f: 22, p: { sy: 1.12, legN: [0.7, -1.0], legF: [-0.7, -1.0], face: 'shout' }, e: 'out' }, { f: 28, p: { sy: 1, face: 'shout' } }, { f: 44, p: air, e: 'inOut' }] },
  },
  nspecial: {
    name: 'Radio Wave', special: true, len: 40, drift: 0.7, gravity: 0.9, hit: [], shoot: [[13, wave]], sfx: [[12, 'zap']],
    anim: { keys: [{ f: 0, p: st }, { f: 8, p: { hip: [-0.3, hs * 0.86], torso: -4, sy: 0.93, armN: R([-0.3, hs * 0.86], -4, 150, 0.6), armF: R([-0.3, hs * 0.86], -4, 150, 0.6, 'F'), ...WIDE, face: 'closed' }, e: 'out' }, { f: 13, p: { hip: [0.5, hs * 0.98], torso: 9, sy: 1.04, armN: R([0.5, hs * 0.98], 9, 10), armF: R([0.5, hs * 0.98], 9, 0, 0.9, 'F'), face: 'shout' }, e: 'out' }, { f: 20, p: { face: 'shout' } }, { f: 40, p: st, e: 'inOut' }] },
  },
  sspecial: hook(50),
  sspecialAir: hook(46),
  uspecial: jetUp,
  dspecial: {
    name: 'Bright Face', special: true, len: 42, drift: 0.4, gravity: 0.5,
    hit: [hb([9, 12], { bone: 'chest', x: 4.4, y: 1.4, r: 4.6, dmg: 9, ang: 82, bkb: 60, kbg: 52, hitlag: 1.6, fx: 'elec', sweet: true }), hb([9, 12], { bone: 'chest', x: 9.4, y: 1.4, r: 3.8, dmg: 6, ang: 70, bkb: 52, kbg: 46, hitlag: 1.3, fx: 'elec' })],
    sfx: [[4, 'charge'], [9, 'zap']],
    anim: { keys: [{ f: 0, p: st }, { f: 7, p: { hip: [-0.4, hs * 0.88], torso: -8, sy: 0.92, armN: R([-0.4, hs * 0.88], -8, 60, 0.8), armF: R([-0.4, hs * 0.88], -8, 60, 0.8, 'F'), ...WIDE, face: 'closed' }, e: 'out' }, { f: 9, p: { hip: [0.7, hs * 0.98], torso: 10, sy: 1.05, armN: R([0.7, hs * 0.98], 10, 150, 0.9), armF: R([0.7, hs * 0.98], 10, 210, 0.9, 'F'), ...STEP, face: 'shout' }, e: 'out' }, { f: 18, p: { sy: 1, face: 'shout' } }, { f: 42, p: st, e: 'inOut' }] },
  },
  ...own(standardGrabs(rig, { grab: [6, 34], dash: [9, 41], reach: 1.05, pummelDmg: 1.2 })),
  ...own(standardThrows(rig, {
    f: { f: 12, faf: 32, dmg: 7, ang: 45, bkb: 64, kbg: 52 }, b: { f: 16, faf: 38, dmg: 8, ang: 45, bkb: 60, kbg: 64 },
    u: { f: 14, faf: 36, dmg: 8, ang: 90, bkb: 68, kbg: 66 }, d: { f: 18, faf: 38, dmg: 6, ang: 76, bkb: 66, kbg: 42 },
  })),
  ...own({ ledgeAttack: standardLedgeAttack(rig, 8), getupAttack: standardGetupAttack(rig, 7) }),
};
for (const [id, name] of [['pummel', 'Bonk'], ['ledgeAttack', 'Ledge Boot'], ['getupAttack', 'Floor Boot']] as const) moves[id] = { ...moves[id], name };

/** He drops on his jets with his eyes shut, bounces twice, the antenna slides out, and he looks up and waves. */
const enter = (): Entrance => {
  const hang: Pose = { ...air, torso: 0, face: 'closed' };
  const flat: Pose = { ...st, hip: [0, hs * 0.66], sy: 0.78, torso: 0, ...arms([0, hs * 0.5]), ...WIDE, face: 'closed' };
  const up: Pose = { ...st, hip: [0, hs * 1.7], sy: 1.12, torso: 0, armN: R([0, hs * 1.7], 0, 30, 0.9), armF: R([0, hs * 1.7], 0, 150, 0.9, 'F'), legN: [0.6, 1.4], legF: [-0.6, 1.4], face: 'closed' };
  const wave1: Pose = { ...st, torso: -6, armN: R([0, hs], -6, 62), face: 'shout' }, wave2: Pose = { ...wave1, torso: -3, armN: R([0, hs], -3, 104) };
  const an = (keys: AnimKey[]): AnimDef => ({ keys });
  return {
    start: [0, 58],
    parts: [
      { n: 19, a: an([{ f: 0, p: hang }, { f: 10, p: { ...hang, torso: 6 }, e: 'inOut' }, { f: 19, p: hang, e: 'inOut' }]), e: 'inOut', say: [[2, 'boost']], fx: [[4, 'jet'], [9, 'jet'], [14, 'jet']] },
      { n: 13, a: an([{ f: 0, p: hang }, { f: 2, p: flat, e: 'out' }, { f: 7, p: up, e: 'out' }, { f: 13, p: { ...flat, sy: 0.86, hip: [0, hs * 0.76] }, e: 'in' }]), blend: 1, say: [[1, 'land'], [13, 'land']], fx: [[1, 'smoke'], [13, 'step']] },
      { n: 24, a: an([{ f: 0, p: { ...flat, sy: 0.86, hip: [0, hs * 0.76] } }, { f: 5, p: { ...st, face: 'normal' }, e: 'out' }, { f: 10, p: wave1, e: 'inOut' }, { f: 14, p: wave2, e: 'inOut' }, { f: 18, p: wave1, e: 'inOut' }, { f: 24, p: wave2, e: 'inOut' }]), blend: 1, say: [[3, 'whirl'], [6, 'ready']], fx: [[6, 'glint']] },
      { n: 14, a: 'idle', blend: 12 },
    ],
  };
};

const pal = (name: string, main: string, accent: string, light: string) => ({ name, main, accent, skin: main, dark: '#161518', light, eye: '#0a0a0c', glow: '#8fd8ff' });

export const POCKET: CharacterDef = {
  id: 'pocket',
  name: 'POCKET',
  tagline: 'A small round robot. Quick feet, a whip of an antenna, and hands that fly out on hoses.',
  rig,
  attrs: {
    // Between Kirby (79) and Mario (98), because he is sturdy. On foot quicker than Kirby (1.727), in the air as slow (approx).
    weight: 91, walk: 1.18, walkAccel: 0.14, dashInit: 2.05, dashFrames: 11, run: 1.95, runAccel: 0.13, traction: 0.13,
    airSpeed: 1.04, airAccel: 0.085, airFriction: 0.008, gravity: 0.092, fall: 1.52, fastFall: 2.43, fullHop: 31, shortHop: 15, dJump: 30, jumps: 1,
    height: 13.4, width: 4.4, landLag: 2, shieldR: 10.8, rollDist: 26,
  },
  look: { head: 'block', chest: 4.0, waist: 3.8, limb: 1.3, hand: 1.1, foot: 1.4, parts: [{ kind: 'boots' }], eyes: 'glow' },
  palettes: [pal('Orange', '#ea7a18', '#c83f1a', '#f8983a'), pal('Mint', '#3fa98c', '#2f5f9e', '#6fd0b4'), pal('Cherry', '#c93a34', '#f0b03a', '#ea6a5e'), pal('Cloud', '#c6cacd', '#e07a34', '#eceeee')],
  anims: { ...endings('pocket', rig, st), idle: { loop: 64, keys: [{ f: 0, p: st, e: 'inOut' }, { f: 32, p: st2, e: 'inOut' }, { f: 64, p: st, e: 'inOut' }] } },
  moves,
  enter,
  ai: { aggression: 0.62, range: 8, zoner: false, upBx: 34, upBy: 40, sideBRecovery: false },
};
