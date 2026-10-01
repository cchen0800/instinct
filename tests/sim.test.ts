// Core checks: Ultimate's formulas give the reference numbers, matches replay identically,
// every character's data is sane, and CPUs can play full games without breaking anything.
import { describe, expect, it } from 'vitest';
import { ROSTER } from '../src/characters/index.ts';
import { Cpu } from '../src/sim/ai/cpu.ts';
import { Match } from '../src/sim/match.ts';
import { STAGES, stageById } from '../src/sim/stage.ts';

describe('knockback matches Ultimate', () => {
  // Worked examples from docs/smash-reference.md section 1.1.
  it('Fox up smash on Mario at 80%', () => {
    const kb = Match.knockback({ bkb: 30, kbg: 97 }, 16, 96, 98);
    expect(kb).toBeCloseTo(166.0, 0);
    expect(Match.hitstun(kb)).toBe(65);
  });
  it('Marth forward smash tip on Mario', () => {
    expect(Match.knockback({ bkb: 80, kbg: 80 }, 18, 18, 98)).toBeCloseTo(114.8, 0);
    expect(Match.knockback({ bkb: 80, kbg: 80 }, 18, 118, 98)).toBeCloseTo(227.9, 0);
  });
  it('set knockback ignores percent', () => {
    const a = Match.knockback({ bkb: 0, kbg: 100, fkb: 20 }, 1, 0, 98);
    const b = Match.knockback({ bkb: 0, kbg: 100, fkb: 20 }, 1, 150, 98);
    expect(a).toBeCloseTo(b, 6);
    expect(a).toBeCloseTo(33.6, 0);
  });
});

describe('every character', () => {
  for (const c of ROSTER) {
    it(`${c.id}: moves are well formed`, () => {
      for (const [id, mv] of Object.entries(c.moves)) {
        expect(mv.len, id).toBeGreaterThan(0);
        for (const h of mv.hit) {
          expect(h.f[0], `${id} hitbox start`).toBeGreaterThanOrEqual(1);
          expect(h.f[1], `${id} hitbox end`).toBeGreaterThanOrEqual(h.f[0]);
          expect(h.f[1], `${id} hitbox inside the move`).toBeLessThanOrEqual(mv.len);
          expect(h.r, `${id} radius`).toBeGreaterThan(0);
        }
        if (mv.air) expect(mv.landLag, `${id} landing lag`).toBeDefined();
      }
      for (const need of ['jab1', 'ftilt', 'utilt', 'dtilt', 'dashAttack', 'fsmash', 'usmash', 'dsmash', 'nair', 'fair', 'bair', 'uair', 'dair', 'nspecial', 'sspecial', 'uspecial', 'dspecial', 'grab', 'dashGrab', 'pummel', 'fthrow', 'bthrow', 'uthrow', 'dthrow', 'ledgeAttack', 'getupAttack']) {
        expect(c.moves[need], `${c.id} has ${need}`).toBeDefined();
      }
      expect(c.palettes.length).toBeGreaterThanOrEqual(4);
    });
  }
});

function cpuMatch(seed: number, a = ROSTER[0], b = ROSTER[0], levels = [7, 7], stage = STAGES[0], frames = 60 * 60 * 4) {
  const m = new Match({
    stage,
    players: [
      { char: a, palette: 0, team: 0, cpu: levels[0], name: 'A' },
      { char: b, palette: 1, team: 1, cpu: levels[1], name: 'B' },
    ],
    stocks: 2, time: 0, teams: false, seed,
  });
  const cpus = m.fighters.map((f, i) => new Cpu(f, levels[i], seed * 31 + i * 7919));
  let n = 0;
  while (m.phase !== 'end' && n < frames) {
    m.step(cpus.map((c) => c.think(m)));
    n++;
    for (const f of m.fighters) if (!Number.isFinite(f.x) || !Number.isFinite(f.y) || !Number.isFinite(f.percent)) throw new Error(`bad number at frame ${n}`);
  }
  return { m, n };
}

describe('matches', () => {
  it('replay identically from the same seed', () => {
    const a = cpuMatch(42, ROSTER[0], ROSTER[0], [9, 6], STAGES[0], 3000);
    const b = cpuMatch(42, ROSTER[0], ROSTER[0], [9, 6], STAGES[0], 3000);
    expect(a.m.fighters.map((f) => [f.x, f.y, f.percent, f.stocks])).toEqual(b.m.fighters.map((f) => [f.x, f.y, f.percent, f.stocks]));
  });

  for (const c of ROSTER) {
    it(`${c.id} vs every fighter: CPU games finish without self-destructs piling up`, () => {
      let sds = 0;
      let games = 0;
      for (const o of ROSTER) {
        const { m } = cpuMatch(7 + games, c, o, [8, 8], stageById(STAGES[games % STAGES.length].id));
        sds += m.fighters[0].stats.sds;
        games++;
        expect(m.phase).toBe('end');
      }
      expect(sds).toBeLessThanOrEqual(1);
    }, 120_000);
  }
});
