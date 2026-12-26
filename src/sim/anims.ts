// Default animations for every fighter. Poses are built from each character's own limb lengths,
// so one set of motions fits a short brawler and a tall golem alike. Characters can override any of these.
import { armLen, legLen } from './rig.ts';
import type { AnimDef, AnimId, AnimKey, CharacterDef, Pose } from './types.ts';

const cache = new WeakMap<CharacterDef, Record<AnimId, AnimDef>>();

export function defaultAnims(c: CharacterDef): Record<AnimId, AnimDef> {
  let a = cache.get(c);
  if (!a) {
    a = build(c);
    cache.set(c, a);
  }
  return a;
}

function build(c: CharacterDef): Record<AnimId, AnimDef> {
  const r = c.rig;
  const L = legLen(r);
  const T = r.torso;
  const A = armLen(r);
  const W = c.attrs.width;
  const H = c.attrs.height;
  const hs = L * 0.92; // standing hip height
  const sh = (hip: number): number => hip + T * 0.85; // shoulder height for a near-upright torso

  // Fighting stance: knees bent, near fist forward, far fist by the chin.
  const stance = (hip = hs * 0.93, breathe = 0): Pose => ({
    hip: [0, hip - breathe],
    torso: 12,
    head: -10,
    armN: [A * 0.66, sh(hip) - A * 0.12 - breathe],
    armF: [A * 0.4, sh(hip) + A * 0.02 - breathe],
    legN: [L * 0.38, 0],
    legF: [-L * 0.34, 0],
    rot: 0,
    sx: 1,
    sy: 1,
  });

  const airTuck = (k: number): Pose => ({
    hip: [0, hs],
    torso: 6,
    head: -6,
    armN: [A * 0.45, sh(hs) + A * 0.2 * k],
    armF: [-A * 0.3, sh(hs) + A * 0.1 * k],
    legN: [L * 0.28, L * (0.12 + 0.22 * k)],
    legF: [-L * 0.12, L * (0.05 + 0.12 * k)],
  });

  const lying: Pose = {
    hip: [0, 0.4],
    torso: 0,
    head: 10,
    rot: -90,
    armN: { a: [150, 20] },
    armF: { a: [120, 40] },
    legN: { a: [8, 15] },
    legF: { a: [-6, 30] },
  };

  const back: Pose = { hip: [0.2, L * 0.46], torso: 36, head: 16, armN: [L * 0.48, L * 0.3], armF: [-A * 0.55, sh(L * 0.46) - A * 0.4], legN: [L * 0.45, 0], legF: [-L * 0.55, 0], rot: 0, sx: 1, sy: 1, face: 'closed' };
  const up: Pose = { hip: [0, hs], torso: 0, head: -2, legN: [L * 0.18, 0], legF: [-L * 0.18, 0], armN: [A * 0.45, sh(hs) - A * 0.35], armF: [A * 0.4, sh(hs) - A * 0.3], rot: 0, sx: 1, sy: 1, face: 'normal' };

  const anims: Record<AnimId, AnimDef> = {
    idle: {
      loop: 80,
      keys: [
        { f: 0, p: stance(hs * 0.95, 0), e: 'inOut' },
        { f: 40, p: stance(hs * 0.95, 0.18), e: 'inOut' },
        { f: 80, p: stance(hs * 0.95, 0), e: 'inOut' },
      ],
    },
    entrance: {
      keys: [{ f: 0, p: { ...stance(), armN: [A * 0.3, sh(hs) - A * 0.7], armF: [-A * 0.2, sh(hs) - A * 0.7], torso: 2, head: 0 } }],
    },
    walk: {
      loop: 40,
      keys: [
        { f: 0, p: { hip: [0, hs * 0.94], torso: 6, head: -4, legN: [L * 0.36, 0], legF: [-L * 0.34, 0], armN: [-A * 0.25, sh(hs) - A * 0.85], armF: [A * 0.35, sh(hs) - A * 0.75] }, e: 'inOut' },
        { f: 10, p: { hip: [0, hs * 0.99], legN: [0, 0], legF: [L * 0.06, L * 0.22], armN: [A * 0.05, sh(hs) - A * 0.9], armF: [A * 0.05, sh(hs) - A * 0.9] }, e: 'inOut' },
        { f: 20, p: { hip: [0, hs * 0.94], legN: [-L * 0.34, 0], legF: [L * 0.36, 0], armN: [A * 0.35, sh(hs) - A * 0.75], armF: [-A * 0.25, sh(hs) - A * 0.85] }, e: 'inOut' },
        { f: 30, p: { hip: [0, hs * 0.99], legN: [L * 0.06, L * 0.22], legF: [0, 0], armN: [A * 0.05, sh(hs) - A * 0.9], armF: [A * 0.05, sh(hs) - A * 0.9] }, e: 'inOut' },
        { f: 40, p: { hip: [0, hs * 0.94], legN: [L * 0.36, 0], legF: [-L * 0.34, 0], armN: [-A * 0.25, sh(hs) - A * 0.85], armF: [A * 0.35, sh(hs) - A * 0.75] }, e: 'inOut' },
      ],
    },
    run: {
      loop: 24,
      keys: [
        { f: 0, p: { hip: [0.6, hs * 0.86], torso: 22, head: -18, legN: [L * 0.55, L * 0.05], legF: [-L * 0.55, L * 0.42], armN: [-A * 0.55, sh(hs) - A * 0.5], armF: [A * 0.7, sh(hs) - A * 0.15] } },
        { f: 6, p: { hip: [0.6, hs * 0.94], legN: [L * 0.05, 0], legF: [L * 0.3, L * 0.5], armN: [A * 0.1, sh(hs) - A * 0.65], armF: [A * 0.2, sh(hs) - A * 0.6] } },
        { f: 12, p: { hip: [0.6, hs * 0.86], legN: [-L * 0.55, L * 0.42], legF: [L * 0.55, L * 0.05], armN: [A * 0.7, sh(hs) - A * 0.15], armF: [-A * 0.55, sh(hs) - A * 0.5] } },
        { f: 18, p: { hip: [0.6, hs * 0.94], legN: [L * 0.3, L * 0.5], legF: [L * 0.05, 0], armN: [A * 0.2, sh(hs) - A * 0.6], armF: [A * 0.1, sh(hs) - A * 0.65] } },
        { f: 24, p: { hip: [0.6, hs * 0.86], legN: [L * 0.55, L * 0.05], legF: [-L * 0.55, L * 0.42], armN: [-A * 0.55, sh(hs) - A * 0.5], armF: [A * 0.7, sh(hs) - A * 0.15] } },
      ],
    },
    dash: {
      keys: [
        { f: 0, p: { hip: [0.4, hs * 0.8], torso: 28, head: -22, legN: [L * 0.62, L * 0.08], legF: [-L * 0.62, L * 0.15], armN: [-A * 0.75, sh(hs) - A * 0.55], armF: [A * 0.7, sh(hs) - A * 0.2], face: 'focus' } },
        { f: 6, p: { hip: [0.6, hs * 0.9], torso: 24, head: -18, legN: [L * 0.2, 0], legF: [-L * 0.35, L * 0.45], armN: [A * 0.4, sh(hs) - A * 0.35], armF: [-A * 0.5, sh(hs) - A * 0.55], face: 'focus' }, e: 'out' },
        { f: 12, p: { hip: [0.6, hs * 0.86], legN: [L * 0.5, L * 0.08], legF: [-L * 0.5, L * 0.35], armN: [-A * 0.5, sh(hs) - A * 0.5], armF: [A * 0.6, sh(hs) - A * 0.2] }, e: 'inOut' },
      ],
    },
    runBrake: {
      keys: [
        { f: 0, p: { hip: [-0.6, hs * 0.72], torso: -14, head: 8, legN: [L * 0.62, 0], legF: [-L * 0.12, 0], armN: [A * 0.75, sh(hs * 0.72) + A * 0.1], armF: [-A * 0.6, sh(hs * 0.72) + A * 0.25], face: 'focus' }, e: 'out' },
        { f: 12, p: { ...stance(), head: -4 }, e: 'inOut' },
      ],
    },
    runTurn: {
      keys: [
        { f: 0, p: { hip: [-0.6, hs * 0.72], torso: -16, head: 8, legN: [L * 0.62, 0], legF: [-L * 0.12, 0], armN: [A * 0.75, sh(hs * 0.72) + A * 0.1], armF: [-A * 0.6, sh(hs * 0.72) + A * 0.25] } },
        { f: 6, p: { hip: [0, hs * 0.74], torso: 0, head: 0, legN: [L * 0.2, 0], legF: [-L * 0.2, 0], armN: [A * 0.2, sh(hs * 0.74) - A * 0.4], armF: [-A * 0.2, sh(hs * 0.74) - A * 0.4] }, e: 'inOut' },
        { f: 7, p: { hip: [0.2, hs * 0.76], torso: 14, head: -10, legN: [-L * 0.2, 0], legF: [L * 0.3, 0], armN: [-A * 0.4, sh(hs) - A * 0.5], armF: [A * 0.5, sh(hs) - A * 0.3] }, e: 'step' },
        { f: 14, p: { hip: [0.6, hs * 0.86], torso: 22, head: -18, legN: [L * 0.5, L * 0.05], legF: [-L * 0.5, L * 0.38], armN: [-A * 0.55, sh(hs) - A * 0.5], armF: [A * 0.7, sh(hs) - A * 0.15] }, e: 'out' },
      ],
    },
    turn: { keys: [{ f: 0, p: stance() }] },
    crouch: {
      keys: [
        { f: 0, p: { ...stance(), hip: [-0.2, hs * 0.8] } },
        { f: 4, p: { hip: [-0.6, L * 0.5], torso: 26, head: -14, legN: [L * 0.38, 0], legF: [-L * 0.36, 0], armN: [A * 0.62, L * 0.5 + T * 0.55], armF: [A * 0.35, L * 0.5 + T * 0.78] }, e: 'out' },
        { f: 40, p: { hip: [-0.6, L * 0.48], torso: 27, head: -14, armN: [A * 0.62, L * 0.48 + T * 0.53], armF: [A * 0.35, L * 0.48 + T * 0.76] }, e: 'inOut' },
      ],
      loop: 80,
    },
    jumpSquat: {
      keys: [
        { f: 0, p: { ...stance(), hip: [0, hs * 0.85] } },
        { f: 3, p: { hip: [0, L * 0.55], torso: 18, head: -10, legN: [L * 0.3, 0], legF: [-L * 0.28, 0], armN: [-A * 0.45, L * 0.55 + T * 0.4], armF: [-A * 0.6, L * 0.55 + T * 0.55], sy: 0.94 }, e: 'out' },
      ],
    },
    jump: {
      keys: [
        { f: 0, p: { hip: [0, hs * 1.02], torso: 2, head: -2, legN: [L * 0.08, -L * 0.04], legF: [-L * 0.1, -L * 0.02], armN: [A * 0.35, sh(hs) + A * 0.65], armF: [-A * 0.25, sh(hs) + A * 0.55], sy: 1.08 } },
        { f: 8, p: { ...airTuck(0.7), sy: 1 }, e: 'out' },
        { f: 30, p: airTuck(0.3), e: 'inOut' },
      ],
    },
    doubleJump: {
      keys: [
        { f: 0, p: { ...airTuck(1), rot: 0 } },
        { f: 3, p: { hip: [0, hs], torso: 20, head: -5, legN: [L * 0.4, L * 0.62], legF: [L * 0.25, L * 0.5], armN: [A * 0.45, sh(hs) - A * 0.1], armF: [A * 0.3, sh(hs) - A * 0.2], rot: 40 }, e: 'in' },
        { f: 16, p: { rot: 360 }, e: 'out' },
        { f: 24, p: { ...airTuck(0.5), rot: 360 }, e: 'inOut' },
      ],
    },
    fall: {
      loop: 60,
      keys: [
        { f: 0, p: { hip: [0, hs], torso: 4, head: 2, legN: [L * 0.2, L * 0.12], legF: [-L * 0.16, L * 0.04], armN: [A * 0.55, sh(hs) + A * 0.15], armF: [-A * 0.5, sh(hs) + A * 0.3] }, e: 'inOut' },
        { f: 30, p: { legN: [L * 0.24, L * 0.16], legF: [-L * 0.12, L * 0.08], armN: [A * 0.55, sh(hs) + A * 0.25], armF: [-A * 0.5, sh(hs) + A * 0.4] }, e: 'inOut' },
        { f: 60, p: { legN: [L * 0.2, L * 0.12], legF: [-L * 0.16, L * 0.04], armN: [A * 0.55, sh(hs) + A * 0.15], armF: [-A * 0.5, sh(hs) + A * 0.3] }, e: 'inOut' },
      ],
    },
    land: {
      keys: [
        { f: 0, p: { hip: [0, L * 0.58], torso: 20, head: -10, legN: [L * 0.32, 0], legF: [-L * 0.3, 0], armN: [A * 0.55, L * 0.58 + T * 0.35], armF: [-A * 0.45, L * 0.58 + T * 0.6], sy: 0.93 } },
        { f: 8, p: stance(), e: 'out' },
      ],
    },
    shield: {
      keys: [
        { f: 0, p: stance() },
        { f: 3, p: { hip: [-0.3, hs * 0.8], torso: 4, head: 6, legN: [L * 0.3, 0], legF: [-L * 0.3, 0], armN: [A * 0.45, sh(hs * 0.8) + A * 0.2], armF: [A * 0.4, sh(hs * 0.8) - A * 0.05], face: 'focus' }, e: 'out' },
        { f: 30, p: { hip: [-0.3, hs * 0.8] }, e: 'inOut' },
        { f: 41, p: stance(), e: 'inOut' },
      ],
    },
    spotDodge: {
      keys: [
        { f: 0, p: stance() },
        { f: 3, p: { hip: [-1, hs * 0.75], torso: -18, head: 14, legN: [L * 0.2, 0], legF: [-L * 0.45, 0], armN: [A * 0.2, sh(hs * 0.75) + A * 0.4], armF: [-A * 0.3, sh(hs * 0.75) + A * 0.3], sx: 0.82, face: 'closed' }, e: 'out' },
        { f: 17, p: { hip: [-1, hs * 0.75], sx: 0.8, face: 'closed' } },
        { f: 26, p: stance(), e: 'inOut' },
      ],
    },
    roll: {
      keys: [
        { f: 0, p: { ...stance(), rot: 0 } },
        { f: 4, p: { hip: [0, L * 0.55], torso: 40, head: 10, legN: [L * 0.45, L * 0.55], legF: [L * 0.35, L * 0.4], armN: [A * 0.45, L * 0.55 + T * 0.3], armF: [A * 0.3, L * 0.55 + T * 0.4], rot: 30, face: 'closed' }, e: 'in' },
        { f: 20, p: { rot: 360, face: 'closed' }, e: 'out' },
        { f: 31, p: { ...stance(), rot: 360 }, e: 'inOut' },
      ],
    },
    rollBack: {
      keys: [
        { f: 0, p: { ...stance(), rot: 0 } },
        { f: 4, p: { hip: [0, L * 0.55], torso: 40, head: 10, legN: [L * 0.45, L * 0.55], legF: [L * 0.35, L * 0.4], armN: [A * 0.45, L * 0.55 + T * 0.3], armF: [A * 0.3, L * 0.55 + T * 0.4], rot: -30, face: 'closed' }, e: 'in' },
        { f: 20, p: { rot: -360, face: 'closed' }, e: 'out' },
        { f: 31, p: { ...stance(), rot: -360 }, e: 'inOut' },
      ],
    },
    airDodge: {
      keys: [
        { f: 0, p: airTuck(0.5) },
        { f: 4, p: { hip: [0, hs], torso: 25, head: 15, legN: [L * 0.35, L * 0.55], legF: [L * 0.15, L * 0.45], armN: [A * 0.3, sh(hs) + A * 0.1], armF: [A * 0.15, sh(hs) + A * 0.2], sx: 0.9, face: 'closed' }, e: 'out' },
        { f: 30, p: { face: 'closed' } },
        { f: 49, p: airTuck(0.4), e: 'inOut' },
      ],
    },
    hurt: {
      keys: [
        { f: 0, p: { hip: [-0.8, hs * 0.88], torso: -26, head: 22, legN: [L * 0.35, 0], legF: [-L * 0.2, 0], armN: [A * 0.5, sh(hs) + A * 0.45], armF: [-A * 0.6, sh(hs) + A * 0.2], face: 'hurt' } },
        { f: 10, p: { hip: [-0.5, hs * 0.9], torso: -14, head: 10, face: 'hurt' }, e: 'out' },
        { f: 24, p: stance(), e: 'inOut' },
      ],
    },
    hurtAir: {
      keys: [
        { f: 0, p: { hip: [0, hs], torso: -30, head: 25, legN: [L * 0.45, L * 0.25], legF: [L * 0.1, L * 0.05], armN: [A * 0.4, sh(hs) + A * 0.6], armF: [-A * 0.6, sh(hs) + A * 0.3], face: 'hurt' } },
        { f: 16, p: { torso: -15, head: 10, face: 'hurt' }, e: 'out' },
        { f: 30, p: airTuck(0.3), e: 'inOut' },
      ],
    },
    tumble: {
      loop: 36,
      keys: [
        { f: 0, p: { hip: [0, hs], torso: -20, head: 20, legN: [L * 0.5, L * 0.5], legF: [-L * 0.2, L * 0.2], armN: [A * 0.5, sh(hs) + A * 0.6], armF: [-A * 0.7, sh(hs) + A * 0.1], rot: 0, face: 'hurt' } },
        { f: 18, p: { legN: [L * 0.3, L * 0.6], legF: [-L * 0.3, L * 0.1], rot: -180, face: 'hurt' } },
        { f: 36, p: { legN: [L * 0.5, L * 0.5], legF: [-L * 0.2, L * 0.2], rot: -360, face: 'hurt' } },
      ],
    },
    knockdown: {
      keys: [
        { f: 0, p: { ...lying, hip: [0, 2.5], rot: -70, face: 'hurt' } },
        { f: 6, p: { ...lying, face: 'hurt' }, e: 'in' },
        { f: 12, p: { ...lying, hip: [0, 1.4], face: 'hurt' }, e: 'out' },
        { f: 18, p: { ...lying, face: 'closed' }, e: 'in' },
      ],
    },
    downWait: {
      loop: 60,
      keys: [
        { f: 0, p: { ...lying, face: 'closed' }, e: 'inOut' },
        { f: 30, p: { ...lying, torso: 3, face: 'closed' }, e: 'inOut' },
        { f: 60, p: { ...lying, face: 'closed' }, e: 'inOut' },
      ],
    },
    getup: {
      keys: [
        { f: 0, p: lying },
        { f: 10, p: { hip: [0, L * 0.45], torso: 30, head: -10, rot: 0, legN: [L * 0.45, 0], legF: [-L * 0.25, 0], armN: [A * 0.5, L * 0.6], armF: [-A * 0.3, L * 0.4] }, e: 'out' },
        { f: 30, p: stance(), e: 'inOut' },
      ],
    },
    tech: {
      keys: [
        { f: 0, p: { ...lying, rot: -60, face: 'focus' } },
        { f: 5, p: { hip: [0, L * 0.5], torso: 25, head: -10, rot: 0, legN: [L * 0.4, 0], legF: [-L * 0.3, 0], armN: [A * 0.6, L * 0.8], armF: [-A * 0.5, L * 0.6], face: 'focus' }, e: 'out' },
        { f: 26, p: stance(), e: 'inOut' },
      ],
    },
    techRoll: { keys: [{ f: 0, p: stance() }] },
    ledgeHang: {
      loop: 90,
      keys: [
        { f: 0, p: { hip: [-0.4, L * 0.98], torso: 12, head: -16, armN: [W * 0.9 - 0.2, H * 0.93], armF: [W * 0.9 - 0.8, H * 0.93], legN: { a: [12, 18] }, legF: { a: [-4, 30] } }, e: 'inOut' },
        { f: 45, p: { hip: [-0.5, L * 0.98], torso: 10, head: -14, legN: { a: [8, 24] }, legF: { a: [-8, 26] } }, e: 'inOut' },
        { f: 90, p: { hip: [-0.4, L * 0.98], torso: 12, head: -16, legN: { a: [12, 18] }, legF: { a: [-4, 30] } }, e: 'inOut' },
      ],
    },
    ledgeClimb: {
      keys: [
        { f: 0, p: { hip: [-0.4, L * 0.98], torso: 12, head: -16, armN: [W * 0.9, H * 0.93], armF: [W * 0.9 - 0.8, H * 0.93], legN: { a: [12, 18] }, legF: { a: [-4, 30] } } },
        { f: 12, p: { hip: [-1.2, L * 0.55], torso: 35, head: -15, armN: [A * 0.5, L * 0.3], armF: [A * 0.3, L * 0.3], legN: [L * 0.4, L * 0.5], legF: [-L * 0.3, 0] }, e: 'out' },
        { f: 22, p: { hip: [-0.2, hs * 0.85], torso: 15, legN: [L * 0.3, 0], legF: [-L * 0.3, 0], armN: [A * 0.5, sh(hs) - A * 0.4], armF: [A * 0.2, sh(hs) - A * 0.3] }, e: 'inOut' },
        { f: 33, p: stance(), e: 'inOut' },
      ],
    },
    ledgeRoll: {
      keys: [
        { f: 0, p: { hip: [-0.4, L * 0.98], torso: 12, head: -16, armN: [W * 0.9, H * 0.93], armF: [W * 0.9 - 0.8, H * 0.93], legN: { a: [12, 18] }, legF: { a: [-4, 30] }, rot: 0 } },
        { f: 12, p: { hip: [-1.2, L * 0.55], torso: 35, head: -15, armN: [A * 0.5, L * 0.3], armF: [A * 0.3, L * 0.3], legN: [L * 0.4, L * 0.5], legF: [-L * 0.3, 0], rot: 0 }, e: 'out' },
        { f: 16, p: { hip: [0, L * 0.55], torso: 40, head: 10, legN: [L * 0.45, L * 0.55], legF: [L * 0.35, L * 0.4], armN: [A * 0.45, L * 0.55 + T * 0.3], armF: [A * 0.3, L * 0.55 + T * 0.4], rot: 30, face: 'closed' }, e: 'in' },
        { f: 36, p: { rot: 360, face: 'closed' }, e: 'out' },
        { f: 47, p: { ...stance(), rot: 360 }, e: 'inOut' },
      ],
    },
    ledgeJump: { keys: [{ f: 0, p: airTuck(1) }] },
    grabHold: {
      loop: 40,
      keys: [
        { f: 0, p: { hip: [-0.3, hs * 0.9], torso: 2, head: -6, legN: [L * 0.35, 0], legF: [-L * 0.35, 0], armN: [A * 0.8, sh(hs) - A * 0.3], armF: [A * 0.7, sh(hs) - A * 0.15], face: 'focus' }, e: 'inOut' },
        { f: 20, p: { hip: [-0.3, hs * 0.88], armN: [A * 0.78, sh(hs) - A * 0.33], armF: [A * 0.68, sh(hs) - A * 0.18], face: 'focus' }, e: 'inOut' },
        { f: 40, p: { hip: [-0.3, hs * 0.9], armN: [A * 0.8, sh(hs) - A * 0.3], armF: [A * 0.7, sh(hs) - A * 0.15], face: 'focus' }, e: 'inOut' },
      ],
    },
    grabbed: {
      loop: 20,
      keys: [
        { f: 0, p: { hip: [0, hs], torso: -10, head: 10, armN: [A * 0.3, sh(hs) + A * 0.5], armF: [-A * 0.3, sh(hs) + A * 0.45], legN: { a: [10, 20] }, legF: { a: [-10, 25] }, face: 'hurt' } },
        { f: 10, p: { torso: -6, armN: [A * 0.4, sh(hs) + A * 0.3], armF: [-A * 0.2, sh(hs) + A * 0.6], legN: { a: [-5, 30] }, legF: { a: [12, 15] }, face: 'hurt' } },
        { f: 20, p: { torso: -10, armN: [A * 0.3, sh(hs) + A * 0.5], armF: [-A * 0.3, sh(hs) + A * 0.45], legN: { a: [10, 20] }, legF: { a: [-10, 25] }, face: 'hurt' } },
      ],
    },
    helpless: {
      loop: 40,
      keys: [
        { f: 0, p: { hip: [0, hs], torso: -6, head: 12, armN: [A * 0.3, sh(hs) + A * 0.75], armF: [-A * 0.3, sh(hs) + A * 0.7], legN: [L * 0.1, L * 0.05], legF: [-L * 0.1, L * 0.1], rot: -8, face: 'dizzy' }, e: 'inOut' },
        { f: 20, p: { rot: 8, face: 'dizzy' }, e: 'inOut' },
        { f: 40, p: { rot: -8, face: 'dizzy' }, e: 'inOut' },
      ],
    },
    dizzy: {
      loop: 50,
      keys: [
        { f: 0, p: { hip: [0, hs * 0.92], torso: -8, head: 15, armN: [A * 0.2, sh(hs) - A * 0.9], armF: [-A * 0.15, sh(hs) - A * 0.9], legN: [L * 0.2, 0], legF: [-L * 0.2, 0], face: 'dizzy' }, e: 'inOut' },
        { f: 25, p: { hip: [0.6, hs * 0.9], torso: 10, head: -12, face: 'dizzy' }, e: 'inOut' },
        { f: 50, p: { hip: [0, hs * 0.92], torso: -8, head: 15, face: 'dizzy' }, e: 'inOut' },
      ],
    },
    // Comes back down on one knee, gets up as the plate slows, and waits.
    respawn: {
      keys: [
        { f: 0, p: back },
        { f: 19, p: { ...back, torso: 32 }, e: 'inOut' },
        { f: 33, p: { hip: [0, hs * 1.01], torso: -7, head: -16, legN: [L * 0.24, 0], legF: [-L * 0.24, 0], armN: [A * 0.55, sh(hs) - A * 0.5], armF: [-A * 0.5, sh(hs) - A * 0.55], face: 'normal' }, e: 'inOut' },
        { f: 46, p: up, e: 'inOut' },
        ...[90, 135, 180, 225, 270, 315].map((f, i): AnimKey => ({ f, p: { ...up, hip: [0, hs * (i % 2 ? 1 : 0.98)] }, e: 'inOut' })),
      ],
    },
    taunt: {
      keys: [
        { f: 0, p: stance() },
        { f: 10, p: { hip: [0, hs * 0.97], torso: -4, head: -18, armN: [A * 0.2, sh(hs) + A * 0.95], armF: [-A * 0.2, sh(hs) - A * 0.6], legN: [L * 0.25, 0], legF: [-L * 0.25, 0], face: 'shout' }, e: 'outBack' },
        { f: 20, p: { armN: [A * 0.25, sh(hs) + A * 0.8], face: 'shout' }, e: 'inOut' },
        { f: 30, p: { armN: [A * 0.2, sh(hs) + A * 0.95], face: 'shout' }, e: 'inOut' },
        { f: 50, p: { face: 'shout' } },
        { f: 70, p: stance(), e: 'inOut' },
      ],
    },
    victory: {
      keys: [
        { f: 0, p: stance() },
        { f: 18, p: { hip: [0, hs], torso: -6, head: -20, armN: [A * 0.3, sh(hs) + A * 0.95], armF: [-A * 0.1, sh(hs) - A * 0.5], legN: [L * 0.2, 0], legF: [-L * 0.2, 0], face: 'shout' }, e: 'outBack' },
        { f: 60, p: { armN: [A * 0.35, sh(hs) + A * 0.9], face: 'shout' }, e: 'inOut' },
      ],
    },
    defeat: {
      loop: 70,
      keys: [0, 35, 70].map((f) => ({ f, p: { hip: [-0.5, hs * (f === 35 ? 0.93 : 0.9)] as [number, number], torso: f === 35 ? 32 : 38, head: 24, armN: [L * 0.42, L * 0.95] as [number, number], armF: [-L * 0.05, L * 0.95] as [number, number], legN: [L * 0.36, 0] as [number, number], legF: [-L * 0.4, 0] as [number, number], face: 'closed' as const }, e: 'inOut' as const })),
    },
    teeter: { keys: [{ f: 0, p: stance() }] },
  };
  return anims;
}
