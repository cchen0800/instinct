// CIRRUS: the cloud-headed fighter from Chris's picture. His body was ROB's (TALOS's) until 2026-12-26.
// His moves are VOLT's finished ones (Fox's numbers, docs/smash-reference.md 3.2) under new names, as Chris decided:
// very fast on his feet, light, and quick to fall. What was lightning on VOLT is wind and cloud on him.
import { endings } from './endings.ts';
import type { Entrance } from '../sim/entrances.ts';
import type { CharacterDef, HitboxDef, MoveDef, Pose, ProjectileDef } from '../sim/types.ts';
import { body, crouchPose, reach, stancePose } from './common.ts';
import { VOLT } from './volt.ts';

const rig = VOLT.rig;
const { L, A, hs, sh } = body(rig);

const NAMES: Record<string, string> = {
  jab1: 'Quick Palm', jab2: 'Second Palm', rapidJab: 'Flurry', rapidEnd: 'Flurry End', ftilt: 'Side Wind', utilt: 'Updraft Heel', dtilt: 'Low Sweep', dashAttack: 'Gust Kick',
  fsmash: 'Front Heavy', usmash: 'Rolling Cloud', dsmash: 'Clearing', nair: 'Leading Edge', fair: 'Squall', bair: 'Tail Wind', uair: 'Thermal', dair: 'Downpour',
  nspecial: 'Breath', nspecialAir: 'Breath', sspecial: 'Slipstream', sspecialAir: 'Slipstream', uspecial: 'Pressure', uspecialAir: 'Pressure', dspecial: 'Veer', dspecialAir: 'Veer',
  dairLand: 'Downpour Landing', ledgeAttack: 'Ledge Sweep', getupAttack: 'Floor Sweep',
};
const WORDS: [RegExp, string][] = [[/Overcharge/, 'Pressure'], [/Static Mirror/, 'Veer'], [/Bolt Rush/, 'Slipstream'], [/Strobe Kicks/, 'Flurry'], [/Strobe Finisher/, 'Flurry End'], [/Rocket/, 'Updraft'], [/Piston Kicks/, 'Squall'], [/Jackhammer/, 'Downpour']];
const rename = (id: string, name: string): string => NAMES[id] ?? WORDS.reduce((n, [a, b]) => n.replace(a, b), name);

/** Lightning becomes wind. */
const soft = <T extends { fx?: HitboxDef['fx'] }>(h: T): T => (h.fx === 'elec' ? { ...h, fx: 'wind' } : h);
const shot = (p: ProjectileDef): ProjectileDef => ({ ...p, id: 'breath', look: 'breath', color: '#ffd0e6', hit: soft(p.hit) });
const SOUND: Record<string, string> = { elec: 'whirl', charge: 'whirl' };
const own = (id: string, mv: MoveDef): MoveDef => ({
  ...mv, name: rename(id, mv.name), hit: mv.hit.map(soft),
  ...(mv.shoot ? { shoot: mv.shoot.map(([f, p]) => [f, shot(p)] as const) } : {}),
  // The shot brings its own sound.
  ...(mv.sfx ? { sfx: mv.sfx.filter(([, s]) => s !== 'zap').map(([f, s]) => [f, SOUND[s] ?? s] as const) } : {}),
});
const moves = Object.fromEntries(Object.entries(VOLT.moves).map(([id, mv]) => [id, own(id, mv)]));

/** He sinks down sitting on the air with his legs crossed, unfolds just above the ground, lands on a cushion of cloud and opens one palm. */
const enter = (): Entrance => {
  const hip: [number, number] = [0, hs * 1.02], S = sh(hip[1]);
  const st = stancePose(rig);
  const sit = (up: number): Pose => ({ hip, torso: -3 + up, head: 6, armN: [L * 0.34, hip[1] + 0.9], armF: [-L * 0.20, hip[1] + 0.9], bendF: 1, legN: [L * 0.30, hip[1] - 1.6], legF: [-L * 0.02, hip[1] - 1.9], rot: 0, sx: 1, sy: 1, face: 'closed' });
  const open: Pose = { ...st, hip: [0, hs * 1.0], torso: 0, head: 0, armN: [A * 0.5, S - 1.4], armF: [-A * 0.6, S - 1.0], legN: [L * 0.10, 0.1], legF: [-L * 0.10, 0], face: 'focus' };
  const land: Pose = { ...crouchPose(rig), torso: 16, rot: 0, sx: 1, sy: 1, face: 'focus' };
  const low: [number, number] = [0.4, hs * 0.86];
  const palm: Pose = { ...st, hip: low, torso: 9, head: -6, armN: reach(rig, low, 9, 8, 0.98), armF: reach(rig, low, 9, 200, 0.6, 'F'), legN: [L * 0.55, 0], legF: [-L * 0.5, 0], face: 'focus' };
  return {
    start: [-4, 46],
    parts: [
      { n: 26, a: { keys: [{ f: 0, p: sit(0) }, { f: 9, p: sit(4), e: 'inOut' }, { f: 18, p: sit(-2), e: 'inOut' }, { f: 26, p: open, e: 'inOut' }] }, to: [0, 1.5], e: 'out', say: [[2, 'whirl'], [14, 'whirl']] },
      { n: 9, a: { keys: [{ f: 0, p: open }, { f: 4, p: land, e: 'out' }, { f: 9, p: { ...land, torso: 12 }, e: 'inOut' }] }, blend: 1, say: [[2, 'land']], fx: [[2, 'smoke'], [2, 'step']] },
      { n: 17, a: { keys: [{ f: 0, p: land }, { f: 7, p: palm, e: 'out' }, { f: 17, p: { ...palm, torso: 6 }, e: 'inOut' }] }, blend: 2, say: [[5, 'ready']], fx: [[6, 'glint']] },
      { n: 16, a: 'idle', blend: 14 },
    ],
  };
};

const pal = (name: string, main: string, accent: string, light: string, glow: string) => ({ name, main, accent, skin: '#e9d6cf', dark: '#2b302d', light, eye: '#3a1426', glow });

export const CIRRUS: CharacterDef = {
  ...VOLT,
  id: 'cirrus',
  name: 'CIRRUS',
  tagline: 'A cloud with a pair of legs. The fastest runner here, and the lightest.',
  look: { ...VOLT.look, parts: [{ kind: 'belt' }], eyes: 'glow' },
  palettes: [pal('Cirrus', '#efe4d2', '#ff5fa8', '#fff8ee', '#ffc4dd'), pal('Overcast', '#7b8ea6', '#5f9cff', '#eef4ff', '#bcd6ff'), pal('Dawn', '#e8b89a', '#ff8a4a', '#fff0e2', '#ffd2a8'), pal('Dusk', '#8d7ba6', '#b06aff', '#f3ecff', '#dcc2ff')],
  anims: endings('cirrus', rig, stancePose(rig)),
  moves,
  enter,
};
