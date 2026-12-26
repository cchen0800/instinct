// CPU vs CPU matches with no screen, to check the AI: who wins, how often fighters fall off by
// themselves (self-destructs), how much they hit, and how fast the AI thinks.
// Usage: node tools/cpu-test.ts [levelA=9] [levelB=5] [games=6] [stage=proving] [charA=blaze] [charB=blaze]
import { charById } from '../src/characters/index.ts';
import { Cpu, cpuLog } from '../src/sim/ai/cpu.ts';
import { Match } from '../src/sim/match.ts';
import { POWER } from '../src/sim/tempo.ts';
import { stageById } from '../src/sim/stage.ts';

// TUNE='{"talos":{"power":1.05,"aggression":0.7}}' tries other settings for a fighter without changing any file.
for (const [id, t] of Object.entries(JSON.parse(process.env.TUNE ?? '{}') as Record<string, Record<string, number>>)) {
  if (t.power) POWER[id] = t.power;
  Object.assign(charById(id).ai, t);
}

const [la = '9', lb = '5', gamesArg = '6', stageId = 'proving', ca = 'blaze', cb = 'blaze'] = process.argv.slice(2);
const levels = [Number(la), Number(lb)];
const games = Number(gamesArg);

const tally = { wins: [0, 0], kos: [0, 0], sds: [0, 0], dmg: [0, 0], hits: [0, 0], frames: 0, timeouts: 0, combo: [0, 0] };
const states = [new Map<string, number>(), new Map<string, number>()];
let thinkMs = 0;
let thinkCalls = 0;

for (let g = 0; g < games; g++) {
  const seed = 1000 + g * 77;
  const m = new Match({
    stage: stageById(stageId),
    players: [
      { char: charById(ca), palette: 0, team: 0, cpu: levels[0], name: 'A' },
      { char: charById(cb), palette: 1, team: 1, cpu: levels[1], name: 'B' },
    ],
    stocks: 3,
    time: 0,
    teams: false,
    seed,
  });
  if (process.env.SWAP) {
    const [a, b] = m.fighters;
    [a.x, b.x] = [b.x, a.x];
    a.facing = -1;
    b.facing = 1;
  }
  const cpus = m.fighters.map((f, i) => new Cpu(f, levels[i], seed * 31 + i * 7919));
  let frame = 0;
  const LIMIT = 60 * 60 * 6;
  const trail: string[][] = [[], []];
  const sdsBefore = [0, 0];
  while (m.phase !== 'end' && frame < LIMIT) {
    const t0 = performance.now();
    const inputs = cpus.map((c) => c.think(m));
    thinkMs += performance.now() - t0;
    thinkCalls += 2;
    m.step(inputs);
    frame++;
    m.fighters.forEach((f, i) => {
      states[i].set(f.state, (states[i].get(f.state) ?? 0) + 1);
      trail[i].push(`${f.state}${f.state === 'attack' ? ':' + f.moveId : ''}@${f.x.toFixed(0)},${f.y.toFixed(0)}j${f.jumpsLeft}`);
      if (trail[i].length > 160) trail[i].shift();
      if (f.stats.sds > sdsBefore[i]) {
        sdsBefore[i] = f.stats.sds;
        const compact: string[] = [];
        for (const e of trail[i]) {
          const k = e.split('@')[0];
          if (!compact.length || compact[compact.length - 1].split('@')[0] !== k) compact.push(e);
        }
        console.log(`SD by L${levels[i]} (game ${g + 1}, frame ${frame}): ${compact.slice(-30).join(' > ')}`);
      }
    });
    for (const f of m.fighters) if (!Number.isFinite(f.x) || !Number.isFinite(f.y)) throw new Error(`NaN in game ${g} at ${frame}`);
  }
  tally.frames += frame;
  if (m.phase !== 'end') tally.timeouts++;
  else if (m.winner >= 0) tally.wins[m.winner]++;
  m.fighters.forEach((f, i) => {
    tally.kos[i] += f.stats.kos;
    tally.sds[i] += f.stats.sds;
    tally.dmg[i] += f.stats.dmgDealt;
    tally.hits[i] += f.stats.hits;
    tally.combo[i] = Math.max(tally.combo[i], f.stats.bestCombo);
  });
  const line = m.fighters.map((f) => `L${levels[f.id]} stocks ${f.stocks} kos ${f.stats.kos} sd ${f.stats.sds} dmg ${f.stats.dmgDealt.toFixed(0)} hits ${f.stats.hits}`).join('  |  ');
  console.log(`game ${g + 1}: ${(frame / 60).toFixed(0)}s  ${line}`);
}

console.log('\n' + JSON.stringify({ ...tally, dmg: tally.dmg.map((d) => Math.round(d)), avgSeconds: Math.round(tally.frames / games / 60) }));
console.log(`think: ${((thinkMs / thinkCalls) * 1000).toFixed(1)} microseconds per CPU per frame`);
for (let i = 0; i < 2; i++) {
  const total = [...states[i].values()].reduce((a, b) => a + b, 0);
  const top = [...states[i].entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${((v / total) * 100).toFixed(1)}%`);
  console.log(`L${levels[i]} states: ${top.join(', ')}`);
}
const log = [...cpuLog.entries()].sort((a, b) => b[1] - a[1]);
console.log('decisions:', log.slice(0, 40).map(([k, v]) => `${k} ${v}`).join(', '));
