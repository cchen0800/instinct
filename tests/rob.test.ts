// ROB's own rules, as R.O.B. has them in Ultimate (docs/smash-reference.md, section 3.5).
import { describe, expect, it } from 'vitest';
import { FUEL_MAX, beamLight, fuelLeft, topOut } from '../src/characters/talos.ts';
import { charById } from '../src/characters/index.ts';
import { Match } from '../src/sim/match.ts';
import { TRAINING_STAGE } from '../src/sim/stage.ts';
import { NEUTRAL_INPUT as N, type InputFrame } from '../src/sim/types.ts';

function ready() {
  const p = (id: string, i: number) => ({ char: charById(id), palette: 0, team: i, cpu: 0, name: id });
  const m = new Match({ stage: TRAINING_STAGE, players: [p('talos', 0), p('blaze', 1)], stocks: 3, time: 0, teams: false, seed: 1 });
  m.phase = 'play';
  for (const f of m.fighters) f.ready();
  const [f, foe] = m.fighters;
  f.x = -30; foe.x = 60;
  const run = (n: number, i: Partial<InputFrame> = {}) => { for (let k = 0; k < n; k++) m.step([{ ...N, ...i }, N]); };
  run(2);
  return { m, f, foe, run };
}
const gyros = (m: Match) => m.projectiles.filter((p) => p.def.id === 'top');

describe('ROB', () => {
  it('has one gyro out at a time, and it slows down and spins on the spot', () => {
    const { m, f, run } = ready();
    run(1, { y: -1, special: true }); run(40);
    expect(gyros(m).length).toBe(1);
    expect(topOut(f)).toBe(true);
    f.x = -60;
    run(1, { y: -1, special: true }); run(20);
    expect(gyros(m).length).toBe(1);
    run(80);
    expect(Math.abs(gyros(m)[0].vx)).toBeLessThan(0.3);
    run(300);
    expect(topOut(f)).toBe(false);
  });
  it('picks the gyro up next to it, and throws it again at once with its spin', () => {
    const { m, f, run } = ready();
    run(1, { y: -1, special: true }); run(60);
    f.x = gyros(m)[0].x - 5;
    run(1, { y: -1, special: true }); run(12);
    expect(gyros(m).length).toBe(0);
    run(30);
    run(1, { y: -1, special: true }); run(12);
    expect(gyros(m).length).toBe(1);
  });
  it('keeps the charge when he shields', () => {
    const { m, f, run } = ready();
    run(70, { y: -1, special: true });
    expect(f.charging).toBe(true);
    run(3, { y: -1, special: true, shield: true });
    expect(f.isShielding()).toBe(true);
    run(40);
    run(1, { y: -1, special: true }); run(9);
    expect(gyros(m)[0].vx).toBeGreaterThan(1.6);
  });
  it('burns fuel in flight, gets none back in the air, and fills up in 1.5 seconds on the ground', () => {
    const { f, run } = ready();
    run(1, { y: 1, special: true }); run(80, { y: 1, special: true });
    const left = fuelLeft(f);
    expect(left).toBeLessThan(FUEL_MAX - 60);
    run(5);
    expect(f.grounded).toBe(false);
    expect(fuelLeft(f)).toBeCloseTo(left, -1);
    while (!f.grounded) run(1);
    run(45);
    expect(fuelLeft(f)).toBeGreaterThan(left + 40);
    run(60);
    expect(fuelLeft(f)).toBe(FUEL_MAX);
  });
  it('buries the opponent with the down throw, who comes out again', () => {
    const { m, f, foe, run } = ready();
    foe.x = f.x + 6;
    run(1);
    m.startGrab(f, foe);
    f.startMove('dthrow', m);
    let deep = 0;
    for (let i = 0; i < 150; i++) { run(1); if (foe.state === 'buried') { deep++; expect(foe.y).toBeLessThan(0); } }
    expect(deep).toBeGreaterThan(25);
    expect(foe.y).toBeGreaterThanOrEqual(0);
    expect(foe.state).toBe('idle');
  });
  it('shows an empty lamp after the beam and a ready one 160 steps later', () => {
    const { f, run } = ready();
    expect(beamLight(f)).toBe(1);
    run(1, { special: true }); run(40);
    expect(beamLight(f)).toBe(0);
    run(160);
    expect(beamLight(f)).toBe(1);
  });
});
