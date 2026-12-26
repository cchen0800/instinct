// GLYPH: the swordsman made of letters, from Chris's picture (2026-12-26). A straw hat, a long robe, a sword in a cane.
// His moves are his own. He stands with the blade put away, walks slowly, and every attack is one very fast draw that
// ends with the blade back in the cane. NOVA swings a long sword and wants the tip; he waits, cuts once, and leaves.
// The timing follows Mythra, a quick sword fighter in Smash Ultimate, and his vanish follows Sheik's
// (ultimateframedata.com/mythra and /sheik, ssbwiki.com/Mythra_(SSBU), read 2026-12-26). "approx" means no source.
import type { Entrance } from '../sim/entrances.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Match, Projectile } from '../sim/match.ts';
import type { EaseName } from '../sim/math.ts';
import { type PoseN, basePose, resolvePose } from '../sim/rig.ts';
import type { AnimDef, AnimKey, CharacterDef, HitboxDef, MoveDef, Pose, ProjectileDef, RigDef } from '../sim/types.ts';
import { airPose, body, crouchPose, hb, kick, reach, stancePose, standardGetupAttack, standardGrabs, standardLedgeAttack, standardThrows } from './common.ts';

const rig: RigDef = { thigh: 3.8, shin: 3.7, torso: 5.4, neck: 0.5, headR: 2.1, upperArm: 3.1, forearm: 2.9, weapon: 7.6 };
const { L, A, hs, sh } = body(rig);
type P2 = readonly [number, number];
const R = (hip: P2, torso: number, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => reach(rig, hip, torso, ang, ext, side);
const K = (hip: P2, ang: number, ext = 1.04, side: 'N' | 'F' = 'N') => kick(rig, hip, ang, ext, side);
const S = sh(hs);

// Keys can say where the blade points: `b` is its angle (0 = forward, 90 = up, 180 = back) as it is seen.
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
const GH: P2 = [-0.1, hs * 0.95];
/** The cane at his hip: the near hand on the grip, the far one on the wood below it. */
const hip = (h: P2): Pose => ({ armN: [h[0] + 1.5, h[1] + 1.5], armF: [h[0] + 0.5, h[1] + 0.9], bendF: 1 });
const st: Pose = aimed({ hip: GH, torso: 6, head: 2, ...hip(GH), legN: [L * 0.30, 0], legF: [-L * 0.30, 0], rot: 0, sx: 1, sy: 1 }, B0, 238);
const st2: Pose = aimed({ ...st, hip: [-0.1, hs * 0.935], ...hip([-0.1, hs * 0.935]) }, B0, 238);
const AH: P2 = [0, hs];
const air: Pose = aimed({ ...airPose(rig), ...hip(AH) }, B0, 232);
const cr: Pose = aimed({ ...crouchPose(rig), ...hip([-0.6, L * 0.5]) }, B0, 205);
const LOW: P2 = [0.1, L * 0.52];
/** Coiled: low over the front foot, hand on the grip, blade still away. */
const coil = (h: P2, torso = 22): Pose => ({ hip: h, torso, head: 4 - torso * 0.5, armN: [h[0] - 0.6, h[1] + 2.0], armF: [h[0] + 0.2, h[1] + 1.2], bendF: 1, face: 'focus' });
const WIDE = { legN: [L * 0.52, 0], legF: [-L * 0.50, 0] } as const;
const LUNGE = { legN: [L * 0.72, 0], legF: [-L * 0.62, 0] } as const;
/** Put the blade away: the hand comes back to the hip, slowly, the way it left quickly. */
const away = (from: number, len: number, end: Pose = st): Key[] => [
  { f: from, p: { armN: [2.4, hs + 2.6], face: 'focus' }, b: 120, e: 'inOut' },
  { f: Math.round((from + len) / 2), p: { hip: [0, hs * 0.9], torso: 8, head: 2, ...hip([0, hs * 0.9]), ...WIDE, face: 'focus' }, b: 215, e: 'out' },
  { f: len, p: end, e: 'inOut' },
];

const stock = JSON.stringify(stancePose(rig));
const own = <T extends Record<string, MoveDef>>(rec: T): T =>
  Object.fromEntries(Object.entries(rec).map(([id, mv]) => [id, { ...mv, anim: { ...mv.anim, keys: mv.anim.keys.map((k) => (JSON.stringify(k.p) === stock ? { ...k, p: st } : { ...k, p: { ...k.p, wpn: k.p.wpn ?? 150 } })) } }])) as T;

type HitOpts = Omit<HitboxDef, 'f' | 'bone' | 'along' | 'r'>;
/** The whole blade cuts alike, from the hand to the point: he has no sweet spot to look for. */
const blade = (f: readonly [number, number], o: HitOpts, r = 2.3): HitboxDef[] => [
  hb(f, { bone: 'wpn', along: rig.weapon - 0.4, r, fx: 'slash', sweet: true, ...o }),
  hb(f, { bone: 'wpn', along: rig.weapon * 0.52, r: r * 1.05, fx: 'slash', ...o }),
  hb(f, { bone: 'handN', r: r * 0.95, fx: 'slash', ...o }),
];

// ---------------------------------------------------------------- neutral special: Held Breath
// He waits with his hand on the grip. Let go and he cuts; the longer the wait, the longer and harder the cut (approx).
const DRAW = 10;
const long = (f: readonly [number, number], o: HitOpts): HitboxDef[] => [
  ...blade(f, o, 2.6),
  ...[14, 19, 24].map((x, i) => hb(f, { x, y: 8.6, r: 2.5 - i * 0.3, ...o, fx: 'slash' })),
];

// ---------------------------------------------------------------- down special: Loose Letters
/** Three letters stay hanging in the air where he cut. They drift, turn, and hurt whoever walks into them. */
const drift = (p: Projectile): void => {
  p.vx *= 0.86;
  p.vy = p.vy * 0.86 + Math.sin((p.age + p.def.life) * 0.11) * 0.006;
};
const loose = (i: number, speed: number, ang: number): ProjectileDef => ({
  id: `letter${i}`, r: 2.0, life: 92 + i * 6, speed, ang, look: 'letter', color: '#f2f3f0', tick: drift,
  hit: { dmg: 4, ang: 72, bkb: 48, kbg: 40, hitlag: 0.7, fx: 'slash' },
});
const LETTERS = [loose(0, 0.75, 48), loose(1, 1.35, -14), loose(2, 2.2, 8)];
const mine = (f: Fighter, m: Match) => m.projectiles.filter((p) => p.owner === f && p.def.look === 'letter').length;

// ---------------------------------------------------------------- side special: Between the Lines
/** He is gone, stands behind the opponent, puts the blade away, and only then does the cut open. */
const PASS: readonly [number, number] = [11, 14];
const PASS_V = 7.2;
const OPEN = 25;
const between = (inAir: boolean): MoveDef => ({
  name: 'Between the Lines', special: true, len: 52, oncePerAir: true, gravity: 0.18, drift: 0, traction: 3,
  intan: [[PASS[0], PASS[1]]], gone: [PASS[0] - 1, PASS[1]],
  hit: [0, 1, 2, 3].map((i) => hb([OPEN, OPEN + 1], { x: -4 - i * 7, y: 8.4, r: 4.0, dmg: 10, ang: 68, dir: 'back', bkb: 58, kbg: 66, fx: 'slash', hitlag: 1.4, sweet: i === 1 })),
  sfx: [[PASS[0], 'dash'], [OPEN, 'slash'], [OPEN + 1, 'tipper']],
  script: (f, frame) => {
    if (frame >= PASS[0] && frame <= PASS[1]) { f.vx = f.facing * PASS_V; f.vy = 0; }
    else if (frame === PASS[1] + 1) f.vx = f.facing * (inAir ? 0.5 : 0.25);
    else if (inAir && frame < PASS[0]) f.vy *= 0.75;
  },
  anim: anim([
    { f: 0, p: inAir ? air : st },
    { f: 6, p: { ...coil([-0.4, hs * 0.68], 34), ...WIDE }, b: 196, e: 'out' },
    { f: PASS[0] - 1, p: { ...coil([-0.6, hs * 0.66], 38), ...WIDE }, b: 192 },
    { f: PASS[0], p: { hip: [1.4, hs * 0.66], torso: 52, head: -34, armN: R([1.4, hs * 0.66], 52, -10), armF: R([1.4, hs * 0.66], 52, -150, 0.8, 'F'), ...LUNGE, face: 'shout' }, b: 0, e: 'out' },
    { f: PASS[1] + 2, p: { hip: [0.4, hs * 0.72], torso: 20, head: -8, armN: R([0.4, hs * 0.72], 20, 14), armF: [0.6, hs * 0.72 + 1.2], ...WIDE, face: 'focus' }, b: 12, e: 'out' },
    { f: 20, p: { hip: [0, hs * 0.86], torso: 4, head: 6, armN: [2.4, hs * 0.86 + 2.2], armF: [0.6, hs * 0.86 + 1.2], face: 'focus' }, b: 170, e: 'inOut' },
    { f: OPEN, p: { hip: [0, hs * 0.93], torso: 2, head: 10, ...hip([0, hs * 0.93]), legN: [L * 0.24, 0], legF: [-L * 0.24, 0], face: 'focus' }, b: 236, e: 'in' },
    { f: 36, p: { face: 'focus' }, b: 236 },
    { f: 52, p: inAir ? air : st, e: 'inOut' },
  ]),
});

// ---------------------------------------------------------------- up special: Scatter
/** He falls apart into letters and comes together again where the stick points (after Sheik's Vanish, sooner: approx). */
const scatter = (from: number): MoveDef => {
  const back = from + 13;
  return {
    name: 'Scatter', special: true, len: back + 26, helpless: true, helplessLand: 20, ledgeFrom: back, gravity: 0, drift: 0.35, edgeStop: false,
    intan: [[from, back - 1]], gone: [from, back - 1],
    hit: [
      hb([from, from + 1], { bone: 'hip', r: 6.0, dmg: 5, ang: 80, bkb: 60, kbg: 50, fx: 'slash' }),
      hb([back, back + 2], { bone: 'hip', r: 7.0, dmg: 10, ang: 70, bkb: 60, kbg: 72, fx: 'slash', sweet: true, group: 1 }),
    ],
    sfx: [[from, 'whirl'], [back, 'slash']],
    script: (f, frame) => {
      if (frame < from) { f.vy = f.grounded ? 0 : Math.max(f.vy, -0.3) * 0.8; f.vx *= 0.8; }
      else if (frame < back) {
        if (frame === from) {
          // Straight up, unless a direction is held: then up to 65 degrees to that side.
          const a = (Math.abs(f.input.x) > 0.3 ? 90 - Math.sign(f.input.x) * (f.input.y > 0.5 ? 32 : 55) : 90) * (Math.PI / 180);
          f.usedOnce.delete('glyph:way');
          f.grounded = false;
          f.vx = Math.cos(a) * 3.45;
          f.vy = Math.sin(a) * 3.45;
        }
      } else if (frame === back) { f.vx *= 0.12; f.vy *= 0.16; }
      else f.vy = Math.max(f.vy - 0.07, -1);
    },
    anim: anim([
      { f: 0, p: st },
      { f: from - 1, p: { ...coil([0, hs * 0.7], 30), ...WIDE }, b: 210, e: 'out' },
      { f: from + 1, p: { hip: AH, torso: 0, head: 0, armN: R(AH, 0, 70, 0.8), armF: R(AH, 0, 110, 0.8, 'F'), legN: [0.8, 0.4], legF: [-0.8, 0.2], sy: 1.05, face: 'focus' }, b: 90, e: 'out' },
      { f: back, p: { hip: AH, torso: -4, head: -4, armN: R(AH, -4, 30), armF: R(AH, -4, 160, 1, 'F'), bendF: -1, legN: [L * 0.3, L * 0.3], legF: [-L * 0.25, L * 0.2], sy: 1, face: 'shout' }, b: 30, e: 'out' },
      { f: back + 5, p: { armN: R(AH, -4, -40), face: 'shout' }, b: -50, e: 'out' },
      { f: back + 26, p: air, e: 'inOut' },
    ]),
  };
};

const C1: P2 = [-0.5, hs * 0.84];
const D1: P2 = [1.0, hs * 0.80];
const D2: P2 = [1.9, hs * 0.72];

const moves: Record<string, MoveDef> = {
  jab1: {
    // Mythra: out on 2 to 4, 20 in all, 2 damage. He only pops the grip into them, blade still away.
    name: 'Thumb Guard', len: 18, chain: [{ into: 'jab2', from: 5, to: 18, on: 'attack' }],
    hit: [hb([3, 4], { bone: 'handN', x: 1.2, r: 2.7, dmg: 2.5, ang: 361, bkb: 22, kbg: 25 }), hb([3, 4], { bone: 'elbowN', r: 2.3, dmg: 2.5, ang: 361, bkb: 22, kbg: 25 })],
    anim: anim([
      { f: 0, p: st },
      { f: 3, p: { hip: [0.7, hs * 0.92], torso: 14, head: -6, armN: R([0.7, hs * 0.92], 14, -12, 0.96), armF: R([0.7, hs * 0.92], 14, -34, 0.7, 'F'), bendF: 1, legN: [L * 0.46, 0], legF: [-L * 0.36, 0], face: 'focus' }, b: 200, e: 'out' },
      { f: 7, p: { face: 'focus' }, b: 200 },
      { f: 18, p: st, e: 'inOut' },
    ]),
  },
  jab2: {
    // Mythra's third jab: out on 4 to 6, 29 in all, 4 damage. One short cut here, a little harder (approx).
    name: 'Short Draw', len: 29,
    hit: blade([4, 6], { dmg: 6, ang: 45, bkb: 48, kbg: 78 }, 2.2), trail: { bone: 'wpn', f: [3, 8], width: 2 },
    anim: anim([
      { f: 0, p: { ...coil([0.4, hs * 0.88], 12), ...WIDE }, b: 210 },
      { f: 3, p: { armN: R([0.7, hs * 0.86], 12, -40, 0.7), face: 'shout' }, b: 110, e: 'out' },
      { f: 4, p: { hip: D1, torso: 18, head: -12, armN: R(D1, 18, -8), armF: R(D1, 18, -150, 0.7, 'F'), ...WIDE, face: 'shout' }, b: 58 },
      { f: 6, p: { armN: R(D1, 18, 4), face: 'shout' }, b: -6 },
      { f: 9, p: { armN: R(D1, 18, 10), face: 'shout' }, b: -34, e: 'out' },
      ...away(16, 29),
    ]),
  },
  ftilt: {
    // Mythra: out on 8 and 9, 25 in all, 5.5 damage. Longer to put away and harder (approx).
    name: 'Draw Cut', len: 32,
    hit: blade([7, 9], { dmg: 9, ang: 361, bkb: 38, kbg: 84 }), trail: { bone: 'wpn', f: [6, 11], width: 2.4 },
    anim: anim([
      { f: 0, p: st },
      { f: 5, p: { ...coil(C1, 26), ...WIDE }, b: 200, e: 'out' },
      { f: 6, p: { hip: [0.2, hs * 0.82], torso: 20, armN: R([0.2, hs * 0.82], 20, -70, 0.8), armF: [0.2, hs + 1], face: 'shout' }, b: 288 },
      { f: 7, p: { hip: D1, torso: 18, head: -12, armN: R(D1, 18, -26), armF: R(D1, 18, -160, 0.8, 'F'), ...LUNGE, face: 'shout' }, b: 338 },
      { f: 9, p: { torso: 14, armN: R(D1, 14, 14), face: 'shout' }, b: 384 },
      { f: 12, p: { torso: 10, armN: R(D1, 10, 34), face: 'shout' }, b: 410, e: 'out' },
      ...away(19, 32),
    ]),
  },
  utilt: {
    // Mythra: out on 7 to 12, 26 in all, 4 damage. A bigger cut with a longer end (approx).
    name: 'Hat Line', len: 30,
    hit: blade([6, 10], { dmg: 7, ang: 88, bkb: 46, kbg: 80 }), trail: { bone: 'wpn', f: [5, 12], width: 2.4 },
    anim: anim([
      { f: 0, p: st },
      { f: 4, p: { ...coil([0, hs * 0.76], 24), ...WIDE }, b: 200, e: 'out' },
      { f: 6, p: { hip: [0.4, hs * 0.94], torso: 4, head: -8, armN: R([0.4, hs * 0.94], 4, 10), armF: R([0.4, hs * 0.94], 4, -120, 0.7, 'F'), face: 'shout' }, b: 372, e: 'out' },
      { f: 8, p: { torso: -4, armN: R([0.4, hs * 0.94], -4, 66), face: 'shout' }, b: 444 },
      { f: 10, p: { torso: -10, armN: R([0.4, hs * 0.94], -10, 104), face: 'shout' }, b: 506 },
      { f: 14, p: { armN: R([0.4, hs * 0.94], -10, 118), face: 'focus' }, b: 530, e: 'out' },
      ...away(20, 30),
    ]),
  },
  dtilt: {
    // Mythra: out on 5 to 7, 20 in all, 3 or 4 damage.
    name: 'Reed Cut', len: 23,
    hit: blade([5, 7], { dmg: 5, ang: 78, bkb: 46, kbg: 50 }, 2.1), trail: { bone: 'wpn', f: [4, 8], width: 2 },
    anim: anim([
      { f: 0, p: cr },
      { f: 3, p: { ...coil(LOW, 30), armN: [-0.4, L * 0.5 + 1.2], ...WIDE }, b: 190, e: 'out' },
      { f: 5, p: { hip: [0.8, L * 0.46], torso: 36, head: -20, armN: R([0.8, L * 0.46], 36, -34), armF: R([0.8, L * 0.46], 36, -170, 0.8, 'F'), ...LUNGE, face: 'shout' }, b: 330, e: 'out' },
      { f: 7, p: { armN: R([0.8, L * 0.46], 36, -20), face: 'shout' }, b: 372 },
      { f: 11, p: { face: 'focus' }, b: 384, e: 'out' },
      { f: 23, p: cr, e: 'inOut' },
    ]),
  },
  dashAttack: {
    // Mythra: out on 9 and 10, 39 in all, 8.5 damage.
    name: 'Passing Cut', len: 38, traction: 0.5, vel: [{ f: 5, vx: 2.5, set: true }],
    hit: blade([9, 12], { dmg: 9, ang: 60, bkb: 64, kbg: 62 }, 2.5), trail: { bone: 'wpn', f: [8, 14], width: 2.6 },
    anim: anim([
      { f: 0, p: { ...st, torso: 18 } },
      { f: 6, p: { ...coil([-0.4, hs * 0.72], 40), ...WIDE }, b: 196, e: 'out' },
      { f: 9, p: { hip: [1.2, hs * 0.70], torso: 38, head: -26, armN: R([1.2, hs * 0.70], 38, -10), armF: R([1.2, hs * 0.70], 38, -170, 0.8, 'F'), ...LUNGE, face: 'shout' }, b: 340, e: 'out' },
      { f: 12, p: { torso: 30, armN: R([1.2, hs * 0.70], 30, 40), face: 'shout' }, b: 420 },
      { f: 17, p: { torso: 20, armN: R([1.2, hs * 0.70], 20, 70), face: 'focus' }, b: 450, e: 'out' },
      ...away(26, 38),
    ]),
  },
  fsmash: {
    // Mythra: out on 14 to 17, 49 in all, 13.5 damage. One cut, harder, with a longer end (approx).
    name: 'One Stroke', len: 54, charge: { f: 9 },
    hit: blade([14, 16], { dmg: 16, ang: 361, bkb: 32, kbg: 90, hitlag: 1.3 }, 2.9), trail: { bone: 'wpn', f: [13, 19], width: 3.6 },
    anim: anim([
      { f: 0, p: st },
      { f: 9, p: { ...coil([-1.2, hs * 0.72], 34), ...WIDE }, b: 192, e: 'out' },
      { f: 12, p: { ...coil([-1.3, hs * 0.71], 36), ...WIDE }, b: 190 },
      { f: 13, p: { hip: [0.6, hs * 0.70], torso: 34, armN: R([0.6, hs * 0.70], 34, -70, 0.85), face: 'shout' }, b: 290 },
      { f: 14, p: { hip: D2, torso: 32, head: -22, armN: R(D2, 32, -18), armF: R(D2, 32, 180, 0.9, 'F'), bendF: -1, legN: [L * 0.86, 0], legF: [-L * 0.66, 0], face: 'shout' }, b: 346 },
      { f: 16, p: { torso: 24, armN: R(D2, 24, 24), face: 'shout' }, b: 398 },
      { f: 20, p: { torso: 18, armN: R(D2, 18, 44), face: 'shout' }, b: 424, e: 'out' },
      { f: 32, p: { torso: 16, face: 'focus' }, b: 428 },
      ...away(38, 54),
    ]),
  },
  usmash: {
    // Mythra: out on 9, 52 in all, several hits. One rising half circle here (approx).
    name: 'Moon Line', len: 48, charge: { f: 6 },
    hit: blade([10, 14], { dmg: 14, ang: 90, bkb: 36, kbg: 90, hitlag: 1.2 }, 2.8), trail: { bone: 'wpn', f: [9, 17], width: 3.4 },
    anim: anim([
      { f: 0, p: st },
      { f: 6, p: { ...coil([-0.2, hs * 0.62], 36), ...WIDE }, b: 190, e: 'out' },
      { f: 8, p: { ...coil([-0.2, hs * 0.61], 38), ...WIDE }, b: 190 },
      { f: 10, p: { hip: [0.6, hs * 0.92], torso: 10, head: -10, armN: R([0.6, hs * 0.92], 10, -8), armF: R([0.6, hs * 0.92], 10, -140, 0.8, 'F'), face: 'shout' }, b: 356, e: 'out' },
      { f: 12, p: { hip: [0.5, hs * 1.0], torso: -4, armN: R([0.5, hs], -4, 62), face: 'shout' }, b: 440 },
      { f: 14, p: { torso: -14, armN: R([0.5, hs], -14, 112), face: 'shout' }, b: 516 },
      { f: 19, p: { hip: [0.3, hs * 0.94], torso: -16, armN: R([0.3, hs * 0.94], -16, 130), face: 'shout' }, b: 544, e: 'out' },
      ...away(34, 48),
    ]),
  },
  dsmash: {
    // Mythra: 8 to 10 in front, 14 to 16 behind, 44 in all, 10.5 and 7.5 damage.
    name: 'Two Lines', len: 46, charge: { f: 5 },
    hit: [
      ...blade([8, 10], { dmg: 11, ang: 32, bkb: 40, kbg: 80, hitlag: 1.1 }, 2.6),
      ...blade([15, 17], { dmg: 12, ang: 32, bkb: 40, kbg: 80, dir: 'back', group: 1, hitlag: 1.1 }, 2.6),
    ],
    trail: { bone: 'wpn', f: [7, 19], width: 3 },
    anim: anim([
      { f: 0, p: st },
      { f: 5, p: { ...coil(LOW, 26), ...WIDE }, b: 190, e: 'out' },
      { f: 7, p: { hip: LOW, torso: 24, armN: R(LOW, 24, -70, 0.8), armF: [0.2, L * 0.6], ...WIDE, face: 'shout' }, b: 300 },
      { f: 8, p: { torso: 24, armN: R(LOW, 24, -34), ...LUNGE, face: 'shout' }, b: 330 },
      { f: 10, p: { torso: 18, armN: R(LOW, 18, -14), face: 'shout' }, b: 372 },
      { f: 12, p: { torso: 6, armN: R(LOW, 6, 60, 0.95), face: 'shout' }, b: 440 },
      { f: 15, p: { torso: -14, head: 14, armN: R(LOW, -14, 192), armF: R(LOW, -14, -20, 0.8, 'F'), face: 'shout' }, b: 556 },
      { f: 17, p: { torso: -18, armN: R(LOW, -18, 204), face: 'shout' }, b: 572 },
      { f: 26, p: { face: 'focus' }, b: 572 },
      { f: 36, p: { hip: [0, hs * 0.8], torso: 6, ...hip([0, hs * 0.8]), face: 'focus' }, b: 598, e: 'inOut' },
      { f: 46, p: st, e: 'inOut' },
    ]),
  },
  nair: {
    // Mythra: out on 8, 50 in all, 13 landing lag.
    name: 'Round Word', air: true, len: 44, landLag: 11, autoCancel: [5, 34],
    hit: blade([7, 13], { dmg: 8, ang: 361, bkb: 40, kbg: 74, dir: 'rel' }, 2.5), trail: { bone: 'wpn', f: [6, 15], width: 2.4 },
    anim: anim([
      { f: 0, p: air },
      { f: 5, p: { ...coil(AH, 16), legN: [L * 0.36, L * 0.44], legF: [-L * 0.05, L * 0.36] }, b: 200, e: 'out' },
      { f: 7, p: { torso: 10, armN: R(AH, 10, -40), armF: R(AH, 10, -160, 0.7, 'F'), face: 'shout' }, b: 322 },
      { f: 9, p: { torso: 2, armN: R(AH, 2, 30), face: 'shout' }, b: 400 },
      { f: 11, p: { torso: -8, armN: R(AH, -8, 100), face: 'shout' }, b: 480 },
      { f: 13, p: { torso: -10, armN: R(AH, -10, 170), face: 'shout' }, b: 552 },
      { f: 17, p: { armN: R(AH, -6, 200), face: 'focus' }, b: 588, e: 'out' },
      { f: 44, p: aimed(air, B0, 592 - 360), e: 'inOut' },
    ]),
  },
  fair: {
    // Mythra: out on 8 to 11, 37 in all, 7 damage, 10 landing lag.
    name: 'Rain Line', air: true, len: 36, landLag: 10, autoCancel: [4, 30],
    hit: blade([8, 10], { dmg: 8, ang: 361, bkb: 34, kbg: 82 }), trail: { bone: 'wpn', f: [7, 12], width: 2.4 },
    anim: anim([
      { f: 0, p: air },
      { f: 5, p: { hip: AH, torso: -6, head: 4, armN: R(AH, -6, 120, 0.8), armF: [0.4, hs + 1.2], legN: [L * 0.34, L * 0.40], legF: [-L * 0.12, L * 0.3], face: 'focus' }, b: 170, e: 'out' },
      { f: 7, p: { torso: 6, armN: R(AH, 6, 84), face: 'shout' }, b: 104 },
      { f: 8, p: { torso: 14, head: -10, armN: R(AH, 14, 46), armF: R(AH, 14, 190, 0.8, 'F'), bendF: -1, face: 'shout' }, b: 48 },
      { f: 10, p: { torso: 22, armN: R(AH, 22, -22), face: 'shout' }, b: -36 },
      { f: 14, p: { armN: R(AH, 22, -44), face: 'focus' }, b: -62, e: 'out' },
      { f: 36, p: aimed(air, B0, -128), e: 'inOut' },
    ]),
  },
  bair: {
    // Mythra: out on 10 and 11, 33 in all, 7.5 damage, 10 landing lag.
    name: 'Without Looking', air: true, len: 34, landLag: 10, autoCancel: [5, 28],
    hit: blade([9, 11], { dmg: 11, ang: 361, bkb: 32, kbg: 88, dir: 'back', hitlag: 1.1 }), trail: { bone: 'wpn', f: [8, 13], width: 2.6 },
    anim: anim([
      { f: 0, p: air },
      { f: 6, p: { hip: AH, torso: 16, head: -4, armN: [1.8, hs + 2.2], armF: [0.8, hs + 1.2], legN: [L * 0.3, L * 0.44], legF: [-L * 0.1, L * 0.3], face: 'focus' }, b: 200, e: 'out' },
      { f: 9, p: { torso: 8, head: 0, armN: R(AH, 8, 206, 1.0), armF: R(AH, 8, -30, 0.7, 'F'), face: 'shout' }, b: 204, e: 'out' },
      { f: 11, p: { torso: 4, armN: R(AH, 4, 178, 1.04), face: 'shout' }, b: 168 },
      { f: 16, p: { armN: R(AH, 4, 166, 1.04), face: 'focus' }, b: 156, e: 'out' },
      { f: 34, p: air, e: 'inOut' },
    ]),
  },
  uair: {
    // Mythra: out on 9 to 13, 30 in all, 6 damage, 8 landing lag.
    name: 'Sky Line', air: true, len: 32, landLag: 8, autoCancel: [4, 26],
    hit: blade([7, 11], { dmg: 8, ang: 84, bkb: 38, kbg: 78 }), trail: { bone: 'wpn', f: [6, 13], width: 2.4 },
    anim: anim([
      { f: 0, p: air },
      { f: 5, p: { ...coil(AH, 14), legN: [L * 0.34, L * 0.44], legF: [-L * 0.05, L * 0.4] }, b: 220, e: 'out' },
      { f: 7, p: { torso: 0, head: -10, armN: R(AH, 0, 24), armF: R(AH, 0, -100, 0.7, 'F'), face: 'shout' }, b: 390, e: 'out' },
      { f: 9, p: { torso: -8, armN: R(AH, -8, 76), face: 'shout' }, b: 452 },
      { f: 11, p: { torso: -14, armN: R(AH, -14, 118), face: 'shout' }, b: 512 },
      { f: 15, p: { armN: R(AH, -14, 130), face: 'focus' }, b: 528, e: 'out' },
      { f: 32, p: aimed(air, B0, 592 - 360), e: 'inOut' },
    ]),
  },
  dair: {
    // Mythra: out on 13 to 15, 40 in all, 8 damage, 11 landing lag. He falls on the point of the blade (approx).
    name: 'Full Stop', air: true, len: 42, landLag: 14, autoCancel: [5, 36], fastFall: true,
    hit: [
      hb([13, 15], { bone: 'wpn', along: rig.weapon - 0.5, r: 2.7, dmg: 12, ang: 275, bkb: 22, kbg: 80, fx: 'slash', sweet: true, hitlag: 1.2 }), hb([13, 15], { bone: 'wpn', along: 2.6, r: 2.6, dmg: 11, ang: 285, bkb: 22, kbg: 78, fx: 'slash' }),
      hb([16, 22], { bone: 'wpn', along: rig.weapon - 0.8, r: 2.4, dmg: 7, ang: 60, bkb: 36, kbg: 60, fx: 'slash' }),
    ],
    trail: { bone: 'wpn', f: [12, 18], width: 2.4 },
    anim: anim([
      { f: 0, p: air },
      { f: 8, p: { hip: [0, hs * 1.04], torso: 8, head: 12, armN: R([0, hs * 1.04], 8, 58, 0.75), armF: R([0, hs * 1.04], 8, 66, 0.75, 'F'), bendF: 1, legN: [L * 0.34, L * 0.56], legF: [-L * 0.14, L * 0.5], face: 'focus' }, b: -96, e: 'out' },
      { f: 12, p: { armN: R([0, hs * 1.04], 8, 64, 0.8), face: 'focus' }, b: -94 },
      { f: 13, p: { hip: AH, torso: 14, head: 14, armN: R(AH, 14, -58, 0.8), armF: R(AH, 14, -50, 0.75, 'F'), legN: [L * 0.2, L * 0.5], legF: [-L * 0.34, L * 0.52], face: 'shout' }, b: -90 },
      { f: 23, p: { face: 'shout' }, b: -90 },
      { f: 42, p: aimed(air, B0, -128), e: 'inOut' },
    ]),
  },
  nspecial: {
    name: 'Held Breath', special: true, len: 48, charge: { f: 7, max: 60 }, chargeMult: 2.3, shieldMult: 1.3, gravity: 0.5, drift: 0.25,
    hit: long([DRAW, DRAW + 1], { dmg: 9, ang: 40, bkb: 46, kbg: 80, hitlag: 1.5 }), trail: { bone: 'wpn', f: [DRAW - 1, DRAW + 4], width: 3.4 },
    sfx: [[DRAW, 'slash']],
    anim: anim([
      { f: 0, p: st },
      { f: 6, p: { ...coil([-0.6, hs * 0.74], 30), ...WIDE }, b: 194, e: 'out' },
      { f: DRAW - 2, p: { ...coil([-0.7, hs * 0.73], 32), ...WIDE }, b: 192 },
      { f: DRAW - 1, p: { hip: [0.5, hs * 0.72], torso: 30, armN: R([0.5, hs * 0.72], 30, -60, 0.9), face: 'shout' }, b: 300 },
      { f: DRAW, p: { hip: D2, torso: 30, head: -20, armN: R(D2, 30, -8), armF: R(D2, 30, 176, 0.9, 'F'), bendF: -1, legN: [L * 0.84, 0], legF: [-L * 0.64, 0], face: 'shout' }, b: 358 },
      { f: DRAW + 2, p: { torso: 26, armN: R(D2, 26, 8), face: 'shout' }, b: 376 },
      { f: DRAW + 7, p: { face: 'focus' }, b: 384, e: 'out' },
      ...away(32, 48),
    ]),
  },
  sspecial: between(false),
  sspecialAir: between(true),
  uspecial: scatter(9),
  uspecialAir: scatter(7),
  dspecial: {
    name: 'Loose Letters', special: true, len: 42, drift: 0.5, gravity: 0.8, hit: blade([12, 14], { dmg: 4, ang: 60, bkb: 40, kbg: 50 }, 2.1),
    shoot: [[12, LETTERS[0]], [13, LETTERS[1]], [14, LETTERS[2]]], sfx: [[12, 'slash']], trail: { bone: 'wpn', f: [11, 17], width: 2.4 },
    ready: (f, m) => mine(f, m) === 0,
    anim: anim([
      { f: 0, p: st },
      { f: 9, p: { ...coil([-0.4, hs * 0.8], 20), ...WIDE }, b: 200, e: 'out' },
      { f: 11, p: { hip: [0.6, hs * 0.84], torso: 6, armN: R([0.6, hs * 0.84], 6, 70), armF: [0.4, hs + 1], face: 'shout' }, b: 84 + 360, e: 'out' },
      { f: 12, p: { torso: 10, armN: R([0.6, hs * 0.84], 10, 42), face: 'shout' }, b: 44 + 360 },
      { f: 14, p: { torso: 16, armN: R([0.6, hs * 0.84], 16, -20), face: 'shout' }, b: -26 + 360 },
      { f: 18, p: { armN: R([0.6, hs * 0.84], 16, -34), face: 'focus' }, b: -44 + 360, e: 'out' },
      { f: 30, p: { hip: [0, hs * 0.9], torso: 8, ...hip([0, hs * 0.9]), face: 'focus' }, b: 215, e: 'inOut' },
      { f: 42, p: st, e: 'inOut' },
    ]),
  },
  ...own(standardGrabs(rig, { grab: [6, 36], dash: [11, 43], pummelDmg: 1.4 })),
  ...own(standardThrows(rig, {
    f: { f: 11, faf: 30, dmg: 7, ang: 45, bkb: 66, kbg: 50 }, b: { f: 15, faf: 36, dmg: 8, ang: 45, bkb: 60, kbg: 64 },
    u: { f: 12, faf: 32, dmg: 7, ang: 90, bkb: 70, kbg: 60 }, d: { f: 20, faf: 40, dmg: 6, ang: 78, bkb: 68, kbg: 40 },
  })),
  ...own({ ledgeAttack: standardLedgeAttack(rig, 9), getupAttack: standardGetupAttack(rig, 7) }),
};
for (const [id, name] of [['pummel', 'Knee'], ['ledgeAttack', 'Ledge Line'], ['getupAttack', 'Floor Line']] as const) moves[id] = { ...moves[id], name };

/** Letters blow in from the side and gather into a man. He walks two steps, stops, and moves his hand to the grip. */
/** Won: he bows, the hat hides him, and he stands up again. Lost: he stays down. */
const ends = (() => {
  const w = (h: number, torso: number, head: number): Pose => { const at: P2 = [0, hs * h]; return aimed({ hip: at, torso, head, ...hip(at), legN: [L * 0.2, 0], legF: [-L * 0.24, 0], rot: 0, sx: 1, sy: 1, face: 'closed' }, B0, 238); };
  const key = (f: number, p: Pose) => ({ f, p, e: 'inOut' as const });
  return { victory: { loop: 190, keys: [key(0, w(1, 2, 0)), key(50, w(0.96, 38, 16)), key(100, w(0.96, 40, 18)), key(150, w(1, 2, 0)), key(190, w(1, 2, 0))] }, defeat: { loop: 90, keys: [key(0, w(0.7, 40, 22)), key(45, w(0.72, 36, 20)), key(90, w(0.7, 40, 22))] } };
})();

const enter = (): Entrance => {
  const still: Pose = aimed({ hip: [0, hs], torso: 0, head: 8, ...hip([0, hs]), legN: [L * 0.10, 0], legF: [-L * 0.10, 0], rot: 0, sx: 1, sy: 1 }, B0, 256);
  const step = (a: number): Pose => ({ ...still, hip: [0, hs * 0.975], torso: 3, legN: [L * 0.30 * a, 0], legF: [-L * 0.30 * a, 0] });
  const show: Pose = aimed({ ...st, hip: [0.2, hs * 0.86], torso: 14, head: -2, armN: R([0.2, hs * 0.86], 14, 16, 0.96), armF: [0.4, hs], ...WIDE, face: 'focus' }, B0, 78);
  return {
    start: [-13, 0],
    gone: [2, 22],
    parts: [
      { n: 20, a: { keys: [{ f: 0, p: { ...still, torso: 12, sy: 0.96 } }, { f: 20, p: still, e: 'inOut' }] }, to: [-11, 0], e: 'inOut', say: [[2, 'whirl'], [14, 'whirl']], fx: [[4, 'step']] },
      { n: 20, a: { keys: [{ f: 0, p: still }, { f: 5, p: step(1), e: 'inOut' }, { f: 10, p: step(0.1), e: 'inOut' }, { f: 15, p: step(-1), e: 'inOut' }, { f: 20, p: step(-0.1), e: 'inOut' }] }, to: [0, 0], e: 'inOut', blend: 2, say: [[5, 'land'], [15, 'land']], fx: [[5, 'step'], [15, 'step']] },
      { n: 13, a: { keys: [{ f: 0, p: still }, { f: 4, p: show, e: 'out' }, { f: 13, p: { ...show, torso: 10 }, e: 'inOut' }] }, blend: 2, say: [[3, 'slash']], fx: [[4, 'glint']] },
      { n: 14, a: { keys: [{ f: 0, p: show }, { f: 9, p: st, e: 'inOut' }, { f: 14, p: st }] }, blend: 1, say: [[9, 'ledge']] },
      { n: 10, a: 'idle', blend: 9 },
    ],
  };
};

const pal = (name: string, light: string, accent: string, glow: string) => ({ name, main: '#17181b', accent, skin: '#c9c9c4', dark: '#0a0a0c', light, eye: '#0a0a0c', glow });

export const GLYPH: CharacterDef = {
  id: 'glyph',
  name: 'GLYPH',
  tagline: 'A swordsman made of letters. Walks slowly, waits, and cuts once.',
  rig,
  attrs: {
    // Mythra's jumps, a little lighter (92) and much slower on foot (his picture walks with a cane): approx.
    weight: 86, walk: 0.82, walkAccel: 0.09, dashInit: 1.9, dashFrames: 12, run: 1.5, runAccel: 0.1, traction: 0.12,
    airSpeed: 1.08, airAccel: 0.075, airFriction: 0.008, gravity: 0.1, fall: 1.62, fastFall: 2.6, fullHop: 32, shortHop: 15.6, dJump: 33, jumps: 1,
    height: 18.6, width: 4.0, landLag: 2, shieldR: 12, rollDist: 27,
  },
  look: { head: 'wide', chest: 2.9, waist: 2.5, limb: 1.3, hand: 1.2, foot: 1.3, parts: [{ kind: 'sword' }, { kind: 'belt' }], eyes: 'glow' },
  palettes: [pal('Glyph', '#f2f3f0', '#e6bfa6', '#f2f3f0'), pal('Amber', '#f2c99c', '#f0b294', '#ffd9a0'), pal('Green', '#b8f2b0', '#e6d9a6', '#b8f2b0'), pal('Blue', '#a8d4ff', '#e6bfa6', '#a8d4ff')],
  anims: { ...ends, idle: { loop: 110, keys: [{ f: 0, p: st, e: 'inOut' }, { f: 55, p: st2, e: 'inOut' }, { f: 110, p: st, e: 'inOut' }] } },
  moves,
  enter,
  ai: { aggression: 0.42, range: 13, zoner: false, upBx: 26, upBy: 44, sideBRecovery: true },
};
