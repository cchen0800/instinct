// The shortened timing (src/sim/tempo.ts): it must keep every frame of a move and the order between moves.
import { afterEach, describe, expect, it } from 'vitest';
import { EVERYONE as ROSTER } from '../src/characters/index.ts';
import { TEMPO, clockOf, freezeSteps, stepOf } from '../src/sim/tempo.ts';
import type { MoveDef } from '../src/sim/types.ts';

const was = { ...TEMPO };
afterEach(() => void Object.assign(TEMPO, was));
const first = (mv: MoveDef) => Math.min(...mv.hit.map((h) => h.f[0]));

describe('tempo', () => {
  it('with both settings at 1, everything takes as long as in Ultimate', () => {
    Object.assign(TEMPO, { freeze: 1, windup: 1 });
    for (let n = 0; n <= 30; n++) expect(freezeSteps(n)).toBe(n);
    // A copy of each move, because a move's clock is worked out once.
    for (const c of ROSTER) for (const mv of Object.values(c.moves)) expect(clockOf({ ...mv }).next.every((n) => n === 1), `${c.id} ${mv.name}`).toBe(true);
  });

  for (const c of ROSTER) {
    it(`${c.id}: a move is never longer than Ultimate's, and its frames only skip in the wind-up and the way back`, () => {
      for (const mv of Object.values(c.moves)) {
        if (!mv.hit.length) continue;
        const { next } = clockOf(mv);
        for (const h of mv.hit) for (let f = h.f[0]; f < h.f[1]; f++) expect(next[f], `${mv.name} frame ${f}`).toBe(1);
        expect(stepOf(mv, first(mv))).toBeLessThanOrEqual(first(mv));
        // What is left after the hit is never longer than before, so combos stay.
        const faf = mv.faf ?? mv.len + 1;
        expect(stepOf(mv, faf) - stepOf(mv, first(mv))).toBeLessThanOrEqual(faf - first(mv));
      }
    });
    it(`${c.id}: the jab comes out before the forward tilt, and that before the forward smash`, () => {
      const at = (id: string) => stepOf(c.moves[id], first(c.moves[id]));
      expect(at('jab1')).toBeLessThanOrEqual(at('ftilt'));
      expect(at('ftilt')).toBeLessThan(at('fsmash'));
    });
  }
});
