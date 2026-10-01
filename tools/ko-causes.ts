// CPU against CPU, and for each KO: who died, at what percent, from which move, off which side,
// and how long after the last hit. A KO long after the last hit means the fighter failed to get back.
// Usage: node tools/ko-causes.ts <charA> <charB> [games=6] [stage=final] [level=9]
// Add TRACE=1 to print the last states before each failed return, with the opponent's state beside them.
import { charById } from '../src/characters/index.ts';
import { Cpu } from '../src/sim/ai/cpu.ts';
import { Match } from '../src/sim/match.ts';
import { stageById } from '../src/sim/stage.ts';

const [ca = 'blaze', cb = 'kestrel', gamesArg = '6', stageId = 'final', levelArg = '9'] = process.argv.slice(2);
const LEVEL = Number(levelArg);
/** A KO this many frames or more after the last hit counts as a failed return, not a launch. */
const FELL_AFTER = 150;

const byCause = new Map<string, number>();
const koPercents: number[][] = [[], []];

for (let g = 0; g < Number(gamesArg); g++) {
  const seed = 1000 + g * 77;
  const m = new Match({
    stage: stageById(stageId),
    players: [
      { char: charById(ca), palette: 0, team: 0, cpu: LEVEL, name: 'A' },
      { char: charById(cb), palette: 1, team: 1, cpu: LEVEL, name: 'B' },
    ],
    stocks: 3,
    time: 0,
    teams: false,
    seed,
  });
  const cpus = m.fighters.map((f, i) => new Cpu(f, LEVEL, seed * 31 + i * 7919));
  const last = [0, 1].map(() => ({ move: '-', frame: 0, pct: 0, kb: 0, ang: 0, off: false }));
  const trail: string[][] = [[], []];
  let frame = 0;
  while (m.phase !== 'end' && frame < 60 * 60 * 6) {
    m.step(cpus.map((c) => c.think(m)));
    frame++;
    m.fighters.forEach((f, i) => {
      const o = m.fighters[1 - i];
      const me = `${f.state}${f.state === 'attack' ? ':' + f.moveId : ''}`;
      const them = `${o.state}${o.state === 'attack' ? ':' + o.moveId : ''}`;
      trail[i].push(`${me}@${f.x.toFixed(0)},${f.y.toFixed(0)} jumps ${f.jumpsLeft} | foe ${them}@${o.x.toFixed(0)},${o.y.toFixed(0)}`);
      if (trail[i].length > 260) trail[i].shift();
    });
    for (const e of m.events) {
      if (e.t === 'hit') {
        const v = m.fighters[e.v];
        const [x1, x2] = m.stage.mainEdges();
        last[e.v] = { move: m.fighters[e.a].moveId ?? 'projectile', frame, pct: v.percent, kb: e.kb, ang: e.ang, off: v.x < x1 || v.x > x2 || v.y < m.stage.def.solids[0].top - 1 };
      }
      if (e.t !== 'ko') continue;
      const l = last[e.v];
      const gap = frame - l.frame;
      const fell = gap >= FELL_AFTER;
      const who = e.v === 0 ? ca : cb;
      const cause = `${who} by ${fell ? 'falling' : l.move}`;
      byCause.set(cause, (byCause.get(cause) ?? 0) + 1);
      koPercents[e.v].push(l.pct);
      console.log(`game ${g + 1} ${who.padEnd(8)} KO at ${l.pct.toFixed(0).padStart(3)}% by ${l.move.padEnd(12)} kb ${l.kb.toFixed(0).padStart(3)} angle ${l.ang.toFixed(0).padStart(3)} side ${e.side} ${gap}f after the hit${l.off ? ' (hit while off the stage)' : ''}`);
      if (fell && process.env.TRACE) {
        // One line per change of state, for me or the foe.
        const key = (t: string) => t.split('@')[0] + '|' + t.split('| foe ')[1].split('@')[0];
        const compact: string[] = [];
        for (const t of trail[e.v]) if (!compact.length || key(compact[compact.length - 1]) !== key(t)) compact.push(t);
        console.log('   ' + compact.slice(-(Number(process.env.TRACE) > 1 ? Number(process.env.TRACE) : 40)).join('\n   '));
      }
    }
  }
}

const avg = (a: number[]) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(0) : '-');
console.log(`average KO percent: ${ca} ${avg(koPercents[0])}%  ${cb} ${avg(koPercents[1])}%`);
console.log([...byCause.entries()].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(', '));
