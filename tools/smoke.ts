// Quick headless run: two fighters mashing random inputs. Prints a few stats and fails on NaN.
import { ROSTER } from '../src/characters/index.ts';
import { Match } from '../src/sim/match.ts';
import { Rng } from '../src/sim/rng.ts';
import { STAGES } from '../src/sim/stage.ts';
import type { InputFrame } from '../src/sim/types.ts';

const rng = new Rng(7);
const m = new Match({
  stage: STAGES[0],
  players: [
    { char: ROSTER[0], palette: 0, team: 0, cpu: 0, name: 'P1' },
    { char: ROSTER[0], palette: 1, team: 1, cpu: 0, name: 'P2' },
  ],
  stocks: 3, time: 0, teams: false, seed: 1,
});
const held: InputFrame[] = [0, 1].map(() => ({ x: 0, y: 0, cx: 0, cy: 0, attack: false, special: false, jump: false, shield: false, grab: false, taunt: false, smash: false, digital: false, tapJump: true }));
const states = new Map<string, number>();
let hits = 0, kos = 0;
for (let i = 0; i < 20000; i++) {
  for (const h of held) {
    if (rng.chance(0.08)) { h.x = rng.pick([-1, -0.5, 0, 0, 0.5, 1]); h.y = rng.pick([-1, 0, 0, 0, 0, 1]); }
    // Bias toward the opponent so they fight.
    h.attack = rng.chance(0.06); h.special = rng.chance(0.02); h.jump = rng.chance(0.03);
    h.shield = rng.chance(0.02); h.grab = rng.chance(0.01); h.smash = rng.chance(0.01);
  }
  const [a, b] = m.fighters;
  held[0].x = Math.sign(b.x - a.x) * (rng.chance(0.7) ? 1 : 0);
  held[1].x = Math.sign(a.x - b.x) * (rng.chance(0.7) ? 1 : 0);
  m.step(held);
  for (const e of m.events) { if (e.t === 'hit') hits++; if (e.t === 'ko') kos++; }
  for (const f of m.fighters) {
    states.set(f.state, (states.get(f.state) ?? 0) + 1);
    if (!Number.isFinite(f.x) || !Number.isFinite(f.y)) throw new Error(`NaN at frame ${i} state ${f.state}`);
  }
  if (m.phase === 'end') { console.log('game ended at frame', i); break; }
}
console.log({ hits, kos, percent: m.fighters.map((f) => f.percent.toFixed(1)), stocks: m.fighters.map((f) => f.stocks) });
console.log([...states.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '));
