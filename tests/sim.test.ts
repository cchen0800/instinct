// Core checks: Ultimate's formulas give the reference numbers, matches replay identically,
// every character's data is sane, and CPUs can play full games without breaking anything.
import { describe, expect, it } from 'vitest';
import { EVERYONE as ROSTER } from '../src/characters/index.ts';
import { Cpu } from '../src/sim/ai/cpu.ts';
import { Match } from '../src/sim/match.ts';
import { STAGES, TRAINING_STAGE, stageById } from '../src/sim/stage.ts';
import { NEUTRAL_INPUT, type InputFrame } from '../src/sim/types.ts';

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

// The keyboard rules: W also jumps, and the "arrows aim" layout sends a side with each attack.
describe('keyboard inputs', () => {
  const KB: InputFrame = { ...NEUTRAL_INPUT, digital: true, tapJump: true };

  /** A match on the Training Arena that is past the countdown, with fighter 0 ready to act. */
  function ready() {
    const m = new Match({
      stage: TRAINING_STAGE,
      players: [
        { char: ROSTER[0], palette: 0, team: 0, cpu: 0, name: 'A' },
        { char: ROSTER[0], palette: 1, team: 1, cpu: 0, name: 'B' },
      ],
      stocks: 2, time: 0, teams: false, seed: 1,
    });
    for (let i = 0; i < 160; i++) m.step([KB, NEUTRAL_INPUT]);
    return m;
  }

  /** Play a list of frames for fighter 0 and return the first move it starts. */
  function firstMove(frames: Partial<InputFrame>[], m = ready()): string {
    const f = m.fighters[0];
    for (const fr of [...frames, {}, {}, {}, {}]) {
      m.step([{ ...KB, ...fr }, NEUTRAL_INPUT]);
      if (f.state === 'attack') return f.moveId;
    }
    return f.state;
  }

  it('up and attack together give an up tilt, not a jump', () => {
    expect(firstMove([{ y: 1, attack: true }])).toBe('utilt');
  });
  it('up, then attack two frames later, still gives an up tilt', () => {
    expect(firstMove([{ y: 1 }, { y: 1 }, { y: 1, attack: true }])).toBe('utilt');
  });
  it('up alone jumps', () => {
    const m = ready();
    for (let i = 0; i < 8; i++) m.step([{ ...KB, y: 1 }, NEUTRAL_INPUT]);
    expect(m.fighters[0].grounded).toBe(false);
  });
  it('up and special together give the up special', () => {
    expect(firstMove([{ y: 1, special: true }])).toMatch(/^uspecial/);
  });
  it('up and smash together give the up smash', () => {
    expect(firstMove([{ y: 1, smash: true }])).toBe('usmash');
  });
  it('a direction and attack give a forward tilt that way', () => {
    const m = ready();
    expect(firstMove([{ x: -0.5, attack: true }], m)).toBe('ftilt');
    expect(m.fighters[0].facing).toBe(-1);
  });

  it('arrows aim: an arrow alone jabs to that side', () => {
    const m = ready();
    expect(firstMove([{ attack: true, aim: -1 }], m)).toBe('jab1');
    expect(m.fighters[0].facing).toBe(-1);
  });
  it('arrows aim: the same side held gives a forward tilt, and down gives a down tilt', () => {
    expect(firstMove([{ x: 0.5, attack: true, aim: 1 }])).toBe('ftilt');
    expect(firstMove([{ y: -1, attack: true, aim: 1 }])).toBe('dtilt');
  });
  it('arrows aim: a smash press goes to the aimed side, or up with W', () => {
    const m = ready();
    expect(firstMove([{ x: -1, smash: true, aim: -1 }], m)).toBe('fsmash');
    expect(m.fighters[0].facing).toBe(-1);
    expect(firstMove([{ y: 1, smash: true, aim: 1 }])).toBe('usmash');
  });
  it('arrows aim: in the air an arrow hits toward its side', () => {
    const air = (aim: number) => {
      const m = ready();
      const f = m.fighters[0];
      for (let i = 0; i < 12; i++) m.step([{ ...KB, jump: i < 6 }, NEUTRAL_INPUT]);
      expect(f.grounded).toBe(false);
      return firstMove([{ attack: true, aim: aim * f.facing }], m);
    };
    expect(air(1)).toBe('fair');
    expect(air(-1)).toBe('bair');
  });
  // "Arrows hit": each arrow attacks the way it points, and the stick only moves the fighter.
  const D = { direct: true } as const;
  it('arrows hit: up and down arrows are the up and down tilts', () => {
    expect(firstMove([{ ...D, attack: true, aimY: 1 }])).toBe('utilt');
    expect(firstMove([{ ...D, attack: true, aimY: -1 }])).toBe('dtilt');
  });
  it('arrows hit: a side arrow jabs when standing still and turns the fighter', () => {
    const m = ready();
    expect(firstMove([{ ...D, attack: true, aim: -1 }], m)).toBe('jab1');
    expect(m.fighters[0].facing).toBe(-1);
  });
  it('arrows hit: a side arrow with its move key held is a forward tilt', () => {
    expect(firstMove([{ ...D, x: 1, attack: true, aim: 1 }])).toBe('ftilt');
  });
  it('arrows hit: a side arrow out of a run is a dash attack', () => {
    const m = ready();
    for (let i = 0; i < 30; i++) m.step([{ ...KB, ...D, x: 1 }, NEUTRAL_INPUT]);
    expect(m.fighters[0].state).toBe('run');
    expect(firstMove([{ ...D, x: 1, attack: true, aim: 1 }], m)).toBe('dashAttack');
  });
  it('arrows hit: the up key held does not turn a side arrow into an up attack', () => {
    const m = ready();
    const f = m.fighters[0];
    for (let i = 0; i < 14; i++) m.step([{ ...KB, ...D, y: 1 }, NEUTRAL_INPUT]);
    expect(f.grounded).toBe(false);
    expect(firstMove([{ ...D, y: 1, attack: true, aim: f.facing }], m)).toBe('fair');
    const m2 = ready();
    for (let i = 0; i < 14; i++) m2.step([{ ...KB, ...D, y: 1 }, NEUTRAL_INPUT]);
    expect(firstMove([{ ...D, y: 1, attack: true, aimY: -1 }], m2)).toBe('dair');
  });
  it('arrows hit: a second arrow while the first is held is a new attack', () => {
    const m = ready();
    const f = m.fighters[0];
    for (let i = 0; i < 14; i++) m.step([{ ...KB, ...D, y: 1 }, NEUTRAL_INPUT]);
    m.step([{ ...KB, ...D, y: 1, attack: true, aimY: 1 }, NEUTRAL_INPUT]);
    expect(f.moveId).toBe('uair');
    for (let i = 0; i < 80 && f.state === 'attack'; i++) m.step([{ ...KB, ...D, y: 1, attack: true, aimY: 1 }, NEUTRAL_INPUT]);
    for (let i = 0; i < 20 && f.grounded; i++) m.step([{ ...KB, ...D, y: i < 2 ? 0 : 1, attack: true, aimY: 1 }, NEUTRAL_INPUT]);
    expect(f.grounded).toBe(false);
    expect(firstMove([{ ...D, y: 1, attack: true, aim: f.facing }], m)).toBe('fair');
  });
  it('arrows hit: the strong key with an arrow is a smash, and alone it does nothing on the ground', () => {
    expect(firstMove([{ ...D, smash: true }, { ...D, smash: true, aimY: 1 }])).toBe('usmash');
    const m = ready();
    expect(firstMove([{ ...D, smash: true }, { ...D, smash: true, aim: -1 }], m)).toBe('fsmash');
    expect(m.fighters[0].facing).toBe(-1);
    expect(firstMove([{ ...D, smash: true }, { ...D, smash: true }, { ...D, smash: true }])).toBe('idle');
  });
  it('arrows hit: the strong key alone in the air is the neutral air attack', () => {
    const m = ready();
    for (let i = 0; i < 14; i++) m.step([{ ...KB, ...D, y: 1 }, NEUTRAL_INPUT]);
    expect(firstMove([{ ...D, y: 1, smash: true }], m)).toBe('nair');
  });
  it('arrows hit: shield and an arrow grab to that side', () => {
    const m = ready();
    expect(firstMove([{ ...D, shield: true, attack: true, aim: -1 }], m)).toBe('grab');
    expect(m.fighters[0].facing).toBe(-1);
  });
  it('arrows hit: the up key and an arrow together are a short hop attack', () => {
    const m = ready();
    const f = m.fighters[0];
    let top = 0;
    m.step([{ ...KB, ...D, y: 1, attack: true, aim: 1 }, NEUTRAL_INPUT]);
    let move = '';
    for (let i = 0; i < 60; i++) {
      m.step([{ ...KB, ...D, y: 1 }, NEUTRAL_INPUT]);
      if (f.state === 'attack' && !move) move = f.moveId;
      top = Math.max(top, f.y);
    }
    expect(move).toBe('fair');
    expect(top).toBeLessThan(f.attrs.shortHop + 0.5);
  });
  it('keyboard: a tap of the up key of 5 frames is a short hop, and a hold is a full hop', () => {
    const peak = (hold: number) => {
      const m = ready();
      const f = m.fighters[0];
      let top = 0;
      for (let i = 0; i < 70; i++) {
        m.step([{ ...KB, ...D, y: i < hold ? 1 : 0 }, NEUTRAL_INPUT]);
        top = Math.max(top, f.y);
      }
      return top / f.attrs.fullHop;
    };
    expect(peak(5)).toBeLessThan(0.6);
    expect(peak(2)).toBeLessThan(0.6);
    expect(peak(20)).toBeGreaterThan(0.95);
  });
  it('arrows hit: the down key held through the top of a jump starts a fast fall', () => {
    const m = ready();
    const f = m.fighters[0];
    let fast = false;
    for (let i = 0; i < 60 && !fast; i++) {
      m.step([{ ...KB, ...D, y: i < 12 ? 1 : -1 }, NEUTRAL_INPUT]);
      fast = f.fastFalling;
      if (fast) expect(f.vy).toBeLessThan(0);
    }
    expect(fast).toBe(true);
  });
});
