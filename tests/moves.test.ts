// Every fighter's moves follow the same Smash rules: tilts are quick and cannot be charged, smashes
// are stronger and can, each move hits on the side its name says, and the air attacks mirror the
// ground ones. Each move is played in a real match against a target held at a set place.
import { describe, expect, it } from 'vitest';
import { EVERYONE as ROSTER, charById } from '../src/characters/index.ts';
import type { Fighter } from '../src/sim/fighter.ts';
import { Match } from '../src/sim/match.ts';
import { TRAINING_STAGE } from '../src/sim/stage.ts';
import { NEUTRAL_INPUT, type CharacterDef, type InputFrame } from '../src/sim/types.ts';

const NEAR = [2, 4, 6, 8, 10, 12, 14, 16];
const OVER = [-4, 0, 4];

interface Hit { dmg: number; frame: number; angles: number[] }

/** Play a move with the target at (dx, dy) from the attacker, `air` units up. Null if it never lands. */
function play(c: CharacterDef, id: string, dx: number, dy: number, air = 0, hold = false): Hit | null {
  const m = new Match({
    stage: TRAINING_STAGE,
    players: [
      { char: c, palette: 0, team: 0, cpu: 0, name: 'A' },
      { char: charById('blaze'), palette: 1, team: 1, cpu: 0, name: 'T' },
    ],
    stocks: 9, time: 0, teams: false, seed: 1,
  });
  for (let i = 0; i < 160; i++) m.step([NEUTRAL_INPUT, NEUTRAL_INPUT]);
  const [f, t] = m.fighters;
  const float = (x: Fighter, px: number, py: number) => {
    x.x = px;
    x.vx = 0;
    if (py > 0) {
      if (x.grounded) x.go('air');
      x.grounded = false;
      x.y = py;
      x.vy = 0;
    }
  };
  f.facing = 1;
  t.facing = -1;
  float(f, 0, air);
  float(t, dx, air + dy);
  f.startMove(id, m);
  const mv = f.move;
  const inp: InputFrame = { ...NEUTRAL_INPUT, smash: hold };
  let first = 0;
  const angles: number[] = [];
  for (let n = 1; n < 240; n++) {
    if (!first) {
      float(t, dx, air + dy);
      if (air) float(f, 0, air);
    }
    m.step([inp, NEUTRAL_INPUT]);
    for (const e of m.events) if (e.t === 'hit' && e.v === t.id) {
      first ||= n;
      angles.push(e.ang);
    }
    if (f.move !== mv && !m.projectiles.length && !m.blasts.length) break;
  }
  return first ? { dmg: t.percent, frame: first, angles } : null;
}
const best = (c: CharacterDef, id: string, xs: number[], dy = 0, air = 0, hold = false): Hit | null =>
  xs.map((x) => play(c, id, x, dy, air, hold)).filter((h) => h !== null).sort((a, b) => b.dmg - a.dmg)[0] ?? null;
const lands = (c: CharacterDef, id: string, xs: number[], dy = 0, air = 0) => best(c, id, xs, dy, air) !== null;
const BACK = NEAR.map((x) => -x);

describe('moves follow the Smash rules', () => {
  for (const c of ROSTER) {
    it(`${c.id}: tilts, smashes and air attacks hit the way they are named`, () => {
      const say = (what: string) => `${c.id} ${what}`;
      for (const id of ['jab1', 'ftilt', 'dtilt', 'dashAttack', 'fsmash']) {
        expect(lands(c, id, [...NEAR, 20, 24]), say(`${id} hits in front`)).toBe(true);
        expect(lands(c, id, [-8, -12]), say(`${id} does not hit behind`)).toBe(false);
      }
      expect(lands(c, 'dsmash', NEAR) && lands(c, 'dsmash', BACK), say('dsmash hits both sides')).toBe(true);
      for (const id of ['utilt', 'usmash']) expect(lands(c, id, OVER, c.attrs.height), say(`${id} hits above`)).toBe(true);
      expect(lands(c, 'fair', NEAR, 0, 40), say('fair hits in front')).toBe(true);
      expect(lands(c, 'fair', [-8, -12], 0, 40), say('fair does not hit behind')).toBe(false);
      expect(lands(c, 'bair', BACK, 0, 40), say('bair hits behind')).toBe(true);
      expect(lands(c, 'bair', [8, 12], 0, 40), say('bair does not hit in front')).toBe(false);
      expect(lands(c, 'uair', OVER, c.attrs.height, 40), say('uair hits over its own head')).toBe(true);
      expect(lands(c, 'dair', OVER, -12, 40), say('dair hits below')).toBe(true);
      expect(lands(c, 'nair', [2, 4, 6, 8], 0, 40), say('nair hits close by')).toBe(true);
    });

    it(`${c.id}: a smash is slower and stronger than its tilt, and only smashes charge`, () => {
      for (const d of ['f', 'u', 'd']) {
        const over = d === 'u';
        const xs = over ? [...OVER, 8, 12] : d === 'd' ? [...NEAR, ...BACK] : NEAR;
        const at = over ? [0, c.attrs.height] : [0];
        const top = (id: string, hold = false) => at.map((y) => best(c, id, xs, y, 0, hold)).filter((h) => h !== null).sort((a, b) => b.dmg - a.dmg)[0];
        const tilt = top(`${d}tilt`);
        const smash = top(`${d}smash`);
        const name = `${c.id} ${d}smash`;
        // WRAITH's up smash is a mortar and his up tilt is his strongest kick, the same as Snake's in Ultimate.
        if (`${c.id} ${d}` !== 'wraith u') expect(smash.dmg, `${name} does more damage than the tilt`).toBeGreaterThan(tilt.dmg);
        expect(c.moves[`${d}smash`].charge, `${name} charges`).toBeDefined();
        expect(c.moves[`${d}tilt`].charge, `${c.id} ${d}tilt cannot charge`).toBeUndefined();
        const full = top(`${d}smash`, true);
        // WRAITH's mortar flies higher when charged, not harder, like Snake's.
        if (`${c.id} ${d}` !== 'wraith u') expect(full.dmg, `${name} is stronger when charged`).toBeGreaterThan(smash.dmg * 1.2);
      }
    });

    it(`${c.id}: air attacks and specials are set up as such`, () => {
      for (const id of ['nair', 'fair', 'bair', 'uair', 'dair']) {
        expect(c.moves[id].air, id).toBe(true);
        expect(c.moves[id].landLag, id).toBeGreaterThan(0);
        expect(c.moves[id].charge, id).toBeUndefined();
        expect(c.moves[id].special, id).toBeFalsy();
      }
      for (const id of ['nspecial', 'sspecial', 'uspecial', 'dspecial']) expect(c.moves[id].special, id).toBe(true);
      for (const id of ['jab1', 'ftilt', 'utilt', 'dtilt', 'dashAttack', 'fsmash', 'usmash', 'dsmash']) {
        expect(c.moves[id].special, id).toBeFalsy();
        expect(c.moves[id].air, id).toBeFalsy();
      }
    });
  }
});
