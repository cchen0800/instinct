// NOVA: the sword fighter from Chris's picture (2026-12-26): a clear helmet, a slate-blue jacket with very wide
// sleeves, white armored trousers and a long thin black sword.
// Her moves are KESTREL's finished ones (Marth's numbers, docs/smash-reference.md 3.4) under new names, as Chris asked.
// The tip of the blade hits hardest. What is her own: she stands with the sword held low behind her, so every
// attack is drawn from there, and she comes in with a long glide.
import { body } from './common.ts';
import { GUARD, KESTREL, aim } from './kestrel.ts';
import type { Entrance } from '../sim/entrances.ts';
import type { AnimDef, AnimId, CharacterDef, MoveDef, Pose } from '../sim/types.ts';

const { hs, L } = body(KESTREL.rig);

/** At ease: weight on the back foot, the sword low, its point behind her near the floor. */
const low = (breathe = 0): Pose =>
  aim({
    hip: [-0.4, hs * 0.93 - breathe], torso: 5, head: -6,
    armN: [2.0, 6.7 - breathe], armF: [-0.6, 6.9 - breathe], bendF: -1,
    legN: [L * 0.36, 0], legF: [-L * 0.38, 0],
    rot: 0, sx: 1, sy: 1,
  }, 202);
const LOW = low();
const same = (p: Pose): boolean => JSON.stringify([p.armN, p.wpn, p.hip]) === JSON.stringify([GUARD.armN, GUARD.wpn, GUARD.hip]);
/** The same motion, starting from and ending in her own stance. */
const own = (a: AnimDef): AnimDef => ({ ...a, keys: a.keys.map((k) => (same(k.p) ? { ...k, p: { ...k.p, ...LOW } } : k)) });

const NAMES: Record<string, string> = {
  jab1: 'First Cut', jab2: 'Second Cut', ftilt: 'Wide Cut', utilt: 'Overhead Ring', dtilt: 'Low Thrust', dashAttack: 'Running Draw',
  fsmash: 'Full Swing', usmash: 'Straight Up', dsmash: 'Both Sides', nair: 'Double Turn', fair: 'Falling Cut', bair: 'Turning Cut',
  uair: 'Arc Overhead', dair: 'Drop Cut', nspecial: 'Long Thrust', uspecial: 'Jet Cut', uspecialAir: 'Jet Cut', dspecial: 'Read and Return', counterHit: 'Return Cut',
  pummel: 'Knee', ledgeAttack: 'Edge Sweep', getupAttack: 'Floor Sweep',
};
const rename = (id: string, mv: MoveDef): string => NAMES[id] ?? mv.name.replace('Gale Dance', 'Four Cuts');

const moves = Object.fromEntries(Object.entries(KESTREL.moves).map(([id, mv]) => [id, { ...mv, name: rename(id, mv), anim: own(mv.anim) }]));

const anims: Partial<Record<AnimId, AnimDef>> = Object.fromEntries(Object.entries(KESTREL.anims).map(([id, a]) => [id, own(a as AnimDef)]));
anims.idle = { loop: 84, keys: [{ f: 0, p: low(0), e: 'inOut' }, { f: 42, p: low(0.17), e: 'inOut' }, { f: 84, p: low(0), e: 'inOut' }] };
// She carries the sword the same way when she walks: only her legs and body move.
if (anims.walk) anims.walk = { ...anims.walk, keys: anims.walk.keys.map((k) => ({ ...k, p: { ...k.p, armN: [2.1, 6.9 + ((k.p.hip?.[1] ?? hs * 0.9) - hs * 0.9)], armF: [-0.8, 7.0], bendF: -1, wpn: LOW.wpn } })) };
anims.turn = { keys: [{ f: 0, p: LOW }] };
anims.teeter = { keys: [{ f: 0, p: LOW }] };

/** She sinks down on her backpack's jet, sleeves out, lands softly, lifts the sword and lets it fall behind her. */
const enter = (): Entrance => {
  const float = (up: number): Pose => aim({ hip: [0, hs * 1.04], torso: 2 - up, head: 6, armN: [3.6, 8.2 + up * 0.5], armF: [-3.6, 8.8 + up * 0.5], bendF: 1, legN: [L * 0.10, L * 0.02], legF: [-L * 0.12, L * 0.14], rot: 0, sx: 1, sy: 1, face: 'focus' }, -64);
  const deep: Pose = aim({ hip: [-0.2, hs * 0.72], torso: 16, head: 4, armN: [3.4, 6.2], armF: [-3.2, 7.6], bendF: 1, legN: [L * 0.38, 0], legF: [-L * 0.36, 0], rot: 0, sx: 1, sy: 1, face: 'focus' }, -30);
  const raise: Pose = aim({ hip: [-0.1, hs * 0.96], torso: 0, head: -6, armN: [3.1, 9.4], armF: [1.6, 8.2], bendF: -1, legN: [L * 0.26, 0], legF: [-L * 0.3, 0], rot: 0, sx: 1, sy: 1, face: 'focus' }, 88);
  return {
    start: [-10, 58],
    parts: [
      { n: 26, a: { keys: [{ f: 0, p: float(0) }, { f: 13, p: float(3), e: 'inOut' }, { f: 26, p: float(0), e: 'inOut' }] }, e: 'out', say: [[2, 'whirl'], [15, 'whirl']], fx: [[2, 'jet'], [7, 'jet'], [12, 'jet'], [17, 'jet'], [22, 'jet']] },
      { n: 7, a: { keys: [{ f: 0, p: float(0) }, { f: 3, p: deep, e: 'out' }, { f: 7, p: { ...deep, hip: [-0.2, hs * 0.8] }, e: 'inOut' }] }, blend: 1, say: [[1, 'land']], fx: [[1, 'step'], [1, 'smoke']] },
      { n: 15, a: { keys: [{ f: 0, p: { ...deep, hip: [-0.2, hs * 0.8] } }, { f: 6, p: raise, e: 'out' }, { f: 15, p: { ...raise, torso: -5, head: -4, armF: [2.2, 8.9] }, e: 'inOut' }] }, blend: 2, say: [[2, 'swordSwing']], fx: [[7, 'glint']] },
      { n: 12, a: { keys: [{ f: 0, p: raise }, { f: 5, p: LOW, e: 'in' }, { f: 12, p: LOW }] }, blend: 1, say: [[2, 'swordSwing']] },
      { n: 16, a: 'idle', blend: 15 },
    ],
  };
};

export const NOVA: CharacterDef = {
  ...KESTREL,
  id: 'nova',
  name: 'NOVA',
  tagline: 'A space traveler with a long thin sword. The tip hits hardest.',
  look: {
    ...KESTREL.look,
    parts: [{ kind: 'sword' }, { kind: 'shoulders', size: 1.1 }, { kind: 'boots' }, { kind: 'gloves' }, { kind: 'belt' }],
  },
  palettes: [
    { name: 'Nova', main: '#5b687c', accent: '#ee7a34', skin: '#e8cdbf', dark: '#1a1c22', light: '#e3e6e2', eye: '#2a1a10', glow: '#ffd9b8' },
    { name: 'Dusk', main: '#7c5b5b', accent: '#349aee', skin: '#e8cdbf', dark: '#1a1c22', light: '#dfe3ea', eye: '#2a1a10', glow: '#a9d8ff' },
    { name: 'Moss', main: '#5d6b58', accent: '#e9c34a', skin: '#e8cdbf', dark: '#1a1c22', light: '#e9e6dc', eye: '#2a1a10', glow: '#e6ffc0' },
    { name: 'Coal', main: '#33363d', accent: '#d2433a', skin: '#e8cdbf', dark: '#101114', light: '#d5d8dc', eye: '#2a1a10', glow: '#ffb4a6' },
  ],
  anims,
  moves,
  enter,
};
