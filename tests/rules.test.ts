// Fight rules that were once broken. Each test plays the situation in a real match.
import { describe, expect, it } from 'vitest';
import { charById } from '../src/characters/index.ts';
import { Match } from '../src/sim/match.ts';
import { type StageDef, TRAINING_STAGE, stageById } from '../src/sim/stage.ts';
import { NEUTRAL_INPUT as N, type InputFrame } from '../src/sim/types.ts';

const KB: InputFrame = { ...N, digital: true, stick: true };
function ready(a = 'blaze', b = 'blaze', o: { stage?: StageDef; stocks?: number; time?: number } = {}) {
  const m = new Match({
    stage: o.stage ?? TRAINING_STAGE,
    players: [a, b].map((c, i) => ({ char: charById(c), palette: i, team: i, cpu: 0, name: c })),
    stocks: o.stocks ?? 3, time: o.time ?? 0, teams: false, seed: 1,
  });
  while (m.phase !== 'play') m.step([N, N]);
  for (let i = 0; i < 5; i++) m.step([N, N]);
  const [f, t] = m.fighters;
  f.facing = 1;
  t.facing = -1;
  return { m, f, t };
}
const air = (f: Match['fighters'][number], x: number, y: number) => {
  f.x = x;
  f.y = y;
  f.vx = f.vy = 0;
  f.grounded = false;
  f.go('air');
};

describe('fight rules', () => {
  it('a jump spends three steps crouched and leaves the ground on the fourth, as in Ultimate', () => {
    for (const id of ['blaze', 'wraith', 'granite']) {
      const { m, f } = ready(id);
      const seen: string[] = [];
      for (let i = 0; i < 5; i++) {
        m.step([{ ...N, jump: true }, N]);
        seen.push(f.state);
      }
      expect(seen, id).toEqual(['jumpSquat', 'jumpSquat', 'jumpSquat', 'air', 'air']);
    }
  });

  it('a dash lasts its full length, and a dash the other way plants the feet for three steps first', () => {
    const run = (x: number) => {
      const { m, f } = ready();
      f.x = 0;
      m.fighters[1].x = 60;
      const moved: number[] = [];
      for (let i = 0; i < 30; i++) {
        const was = f.x;
        m.step([{ ...N, x }, N]);
        if (f.state !== 'dash') break;
        moved.push(Math.abs(f.x - was));
      }
      return moved;
    };
    const ahead = run(1);
    expect(ahead.length).toBe(10);
    expect(ahead[0]).toBeGreaterThan(1.5);
    const about = run(-1);
    expect(about.length).toBe(12);
    expect(Math.max(...about.slice(0, 3))).toBeLessThan(0.1);
    expect(about[3]).toBeGreaterThan(1.5);
  });

  it('a held fighter can escape while being pummeled', () => {
    const { m, f, t } = ready();
    f.x = 0;
    t.x = 9;
    m.step([{ ...N, grab: true }, N]);
    for (let i = 0; i < 12 && !f.grabbing; i++) m.step([N, N]);
    expect(f.grabbing).toBe(t);
    let n = 0;
    for (; n < 400 && f.grabbing; n++) m.step([{ ...N, attack: n % 12 === 0 }, { ...N, attack: n % 4 < 2, special: n % 4 >= 2 }]);
    expect(n).toBeLessThan(120);
  });

  it('W pressed a little early still jumps when the landing ends, and leaves the respawn platform', () => {
    for (let early = 0; early <= 8; early++) {
      const { m, f } = ready();
      f.go('landLag');
      f.stunLen = 20;
      let jumped = false;
      for (let i = 0; i < 40; i++) {
        m.step([{ ...KB, y: i >= 20 - early ? 1 : 0 }, N]);
        jumped ||= f.state === 'jumpSquat';
      }
      expect(jumped, `${early} frames early`).toBe(true);
    }
    const { m, f } = ready();
    f.respawnAt(0, 60);
    for (let i = 0; i < 30; i++) m.step([KB, N]);
    expect(f.state).toBe('respawn');
    m.step([{ ...KB, y: 1 }, N]);
    m.step([{ ...KB, y: 1 }, N]);
    expect(f.state).toBe('air');
    expect(f.vy).toBeGreaterThan(0);
  });

  it('W and an attack pressed early together still give the up version, with no jump after it', () => {
    for (const [key, move] of [['attack', 'utilt'], ['smash', 'usmash'], ['special', 'uspecial']] as const) {
      const { m, f } = ready();
      f.go('landLag');
      f.stunLen = 20;
      let first = '';
      let left = false;
      for (let i = 0; i < 75; i++) {
        m.step([{ ...KB, y: i >= 15 && i < 40 ? 1 : 0, [key]: i >= 16 && i < 20 }, N]);
        if (!first && f.state === 'attack') first = f.moveId;
        left ||= !f.grounded;
      }
      expect(first, key).toBe(move);
      if (key !== 'special') expect(left, `${key} then jumps`).toBe(false);
    }
  });

  for (const id of ['blaze', 'wraith', 'harrier', 'kestrel', 'granite', 'talos', 'vesper']) {
    it(`${id}: a jump from the ledge lands on the stage`, () => {
      const { m, f } = ready(id);
      const L = m.stage.ledges[0];
      m.fighters[1].x = 60;
      air(f, L.x + L.side * f.attrs.width, L.y - f.attrs.height * 0.9);
      f.facing = -L.side as 1 | -1;
      for (let i = 0; i < 40 && f.state !== 'ledgeHang'; i++) m.step([N, N]);
      expect(f.state).toBe('ledgeHang');
      for (let i = 0; i < 30; i++) m.step([N, N]);
      m.step([{ ...N, jump: true }, N]);
      for (let i = 0; i < 90 && !f.grounded; i++) m.step([N, N]);
      expect(f.grounded).toBe(true);
    });
  }

  it('being hit gives a once-per-airtime special back', () => {
    for (const [id, special] of [['wraith', 'uspecial'], ['harrier', 'uspecial'], ['blaze', 'sspecial']]) {
      const { m, f } = ready(id);
      air(f, 0, 60);
      expect(f.startMove(special, m), id).toBe(true);
      f.takeLaunch({ kb: 40, ang: 90, hitstun: 5, tumble: false }, 0);
      expect(f.startMove(special, m), `${id} again`).toBe(true);
    }
  });

  it('two smashes that land on the same frame both keep their charge', () => {
    const dealt = [0, 1].map((charger) => {
      const { m, f, t } = ready();
      f.x = -5;
      t.x = 5;
      for (const x of [f, t]) x.startMove('fsmash', m);
      m.fighters[charger].chargeFrames = 60;
      for (const x of [f, t]) x.chargeDone = true;
      for (let i = 0; i < 40; i++) m.step([N, N]);
      return m.fighters[1 - charger].percent;
    });
    expect(dealt[0]).toBeGreaterThan(20);
    expect(dealt[1]).toBeCloseTo(dealt[0], 1);
  });

  it('bombs and fireballs land on platforms, and a planted charge rides a moving one', () => {
    for (const [id, move] of [['wraith', 'dspecial'], ['blaze', 'nspecial'], ['talos', 'dspecial'], ['harrier', 'nspecial']]) {
      const { m, f, t } = ready(id, 'blaze', { stage: stageById('skyline') });
      t.x = 70;
      const p = m.stage.plats[0];
      air(f, (p.x1 + p.x2) / 2, p.y + 1);
      for (let i = 0; i < 20; i++) m.step([N, N]);
      expect(f.groundId).toBeGreaterThanOrEqual(100);
      f.startMove(move, m);
      let low = Infinity;
      let off = 0;
      for (let i = 0; i < 150; i++) {
        m.step([N, N]);
        const b = m.projectiles[0];
        if (b && b.x > p.x1 && b.x < p.x2) low = Math.min(low, b.y - p.y);
        if (id === 'wraith' && i === 60) off = b.x - p.x1;
        if (id === 'wraith' && i === 140) expect(Math.abs(b.x - p.x1 - off)).toBeLessThan(0.5);
      }
      expect(low, id).toBeGreaterThan(0);
    }
  });

  it('coming back after a KO starts clean', () => {
    const { m, f } = ready();
    f.fastFalling = true;
    f.shortHop = true;
    f.ledgeGrabs = 6;
    f.respawnAt(0, 60);
    for (let i = 0; i < 30; i++) m.step([N, N]);
    m.step([{ ...N, x: 1 }, N]);
    m.step([{ ...N, x: 1 }, N]);
    expect(f.state).toBe('air');
    expect(f.vy).toBeGreaterThan(-0.5);
    expect([f.shortHop, f.ledgeGrabs]).toEqual([false, 0]);
  });

  it('time up: equal lives and damage is a draw, and a fighter waiting to come back has no damage', () => {
    const tie = ready('blaze', 'blaze', { time: 30 });
    for (let i = 0; i < 40; i++) tie.m.step([N, N]);
    expect([tie.m.phase, tie.m.winner]).toEqual(['end', -1]);
    const { m, f, t } = ready('blaze', 'blaze', { time: 30 });
    f.stocks = 2;
    f.percent = 150;
    f.go('dead');
    f.respawnTimer = 999;
    t.stocks = 2;
    t.percent = 10;
    for (let i = 0; i < 40; i++) m.step([N, N]);
    expect(m.winner).toBe(f.id);
  });

  it('a winner who falls out after the end keeps their lives', () => {
    const { m, f, t } = ready('blaze', 'blaze', { stocks: 1 });
    air(t, 0, -400);
    air(f, 400, 40);
    m.step([N, N]);
    f.x = 0;
    const { m: m2, f: a, t: b } = ready('blaze', 'blaze', { stocks: 2 });
    b.stocks = 1;
    air(b, 0, -400);
    m2.step([N, N]);
    expect(m2.phase).toBe('end');
    air(a, 0, -400);
    m2.step([N, N]);
    expect([a.stocks, a.stats.falls, a.state]).toEqual([2, 0, 'dead']);
  });

  it('a fighter frozen by a hit rides the moving platform', () => {
    const { m, f } = ready('blaze', 'blaze', { stage: stageById('skyline') });
    const p = m.stage.plats[0];
    air(f, (p.x1 + p.x2) / 2, p.y + 1);
    for (let i = 0; i < 20; i++) m.step([N, N]);
    const at = f.x - p.x1;
    f.hitlag = 25;
    for (let i = 0; i < 25; i++) m.step([N, N]);
    expect(f.x - p.x1).toBeCloseTo(at, 3);
  });

  it('moves meant for close range hit a foe who stands close', () => {
    for (const [id, move, xs] of [['vesper', 'utilt', [6, 7.5]], ['blaze', 'uspecial', [6, 7.5]], ['kestrel', 'nspecial', [5, 6, 7]], ['talos', 'usmash', [6, 8, 10]], ['harrier', 'dsmash', [7, 8, 10]]] as const) {
      for (const foe of ['blaze', 'wraith', 'harrier', 'kestrel', 'granite', 'talos', 'vesper']) for (const x of xs) {
        const { m, f, t } = ready(id, foe);
        f.x = 0;
        t.x = x;
        f.startMove(move, m);
        for (let i = 0; i < 90; i++) m.step([N, N]);
        const least = move === 'usmash' ? 14 : move === 'dsmash' ? 15 : 0.1;
        expect(t.percent, `${id} ${move} on ${foe} at ${x}`).toBeGreaterThan(least);
      }
    }
  });
});
