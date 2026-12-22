// Finds the combos that really connect. A combo here means the next hit lands while the target
// still cannot act from the hit before (it is in hitstun), so no dodge or jump gets out of it.
// The target is a BLAZE that stands still and does not steer its flight.
// The inputs are those of the "arrows hit" keyboard layout, so every combo found can be played.
//
// Usage: node tools/combos.ts [fighter=blaze] [percents=0,40,80] [target=blaze]
//   node tools/combos.ts kestrel 0,30,60
// Add JSON=1 to print one JSON line per percent, for other tools.
import { charById } from '../src/characters/index.ts';
import type { Fighter } from '../src/sim/fighter.ts';
import { Match } from '../src/sim/match.ts';
import { TRAINING_STAGE } from '../src/sim/stage.ts';
import { type InputFrame, NEUTRAL_INPUT } from '../src/sim/types.ts';

const [charArg = 'blaze', pctArg = '0,40,80', targetArg = 'blaze'] = process.argv.slice(2);
const PERCENTS = pctArg.split(',').map(Number);
const KB: InputFrame = { ...NEUTRAL_INPUT, digital: true, tapJump: true, direct: true };

type Dir = 'up' | 'fwd' | 'back' | 'down' | 'neutral';
type GroundMove = 'jab1' | 'utilt' | 'dtilt' | 'ftilt' | 'dashAttack' | 'usmash' | 'fsmash' | 'dsmash';
type Act =
  | { k: 'g'; move: GroundMove; wait: number; dist?: number }
  | { k: 't'; dir: Dir; wait: number; dist?: number }
  | { k: 'a'; hop: 'sh' | 'fh' | 'dj'; dir: Dir; wait: number; delay: number; dist?: number };

/** A short name for a step, as a player would say it. */
function label(a: Act): string {
  if (a.k === 'g') return ({ jab1: 'jab', utilt: 'up tilt', dtilt: 'down tilt', ftilt: 'forward tilt', dashAttack: 'dash attack', usmash: 'up smash', fsmash: 'forward smash', dsmash: 'down smash' })[a.move];
  if (a.k === 't') return `grab, ${{ up: 'up', down: 'down', fwd: 'forward', back: 'back', neutral: '' }[a.dir]} throw`;
  const hop = { sh: 'short hop', fh: 'full hop', dj: 'double jump' }[a.hop];
  return `${hop} ${{ up: 'up', down: 'down', fwd: 'forward', back: 'back', neutral: 'neutral' }[a.dir]} air`;
}

/** The kind of a step without its timing, used to keep one result per kind. */
function kind(a: Act): string {
  return a.k === 'g' ? a.move : a.k === 't' ? 't' + a.dir : a.hop + a.dir;
}

interface StepResult {
  hit: boolean;
  /** The target could not act when this step's first hit landed. */
  real: boolean;
  dmg: number;
}

interface ChainResult {
  steps: StepResult[];
  total: number;
  /** The target was launched out of reach, off the stage or knocked out. */
  ko: boolean;
}

function newMatch(percent: number): Match {
  const m = new Match({
    stage: TRAINING_STAGE,
    players: [
      { char: charById(charArg), palette: 0, team: 0, cpu: 0, name: 'A' },
      { char: charById(targetArg), palette: 1, team: 1, cpu: 0, name: 'T' },
    ],
    stocks: 3, time: 0, teams: false, seed: 5,
  });
  m.phase = 'play';
  m.countdown = 0;
  const [a, v] = m.fighters;
  for (const f of [a, v]) {
    f.y = 0;
    f.vx = f.vy = f.kbx = f.kby = 0;
    f.grounded = true;
    f.groundId = 0;
    f.go('idle');
  }
  a.x = -10;
  a.facing = 1;
  v.facing = -1;
  v.percent = percent;
  return m;
}

/** Play a list of steps from a fresh match. Deterministic, so a prefix always plays the same way. */
function play(acts: Act[], percent: number): ChainResult {
  const m = newMatch(percent);
  const [a, v] = m.fighters;
  v.x = a.x + (acts[0].dist ?? 7);
  const steps: StepResult[] = [];
  let ko = false;
  // A few idle frames so the first press is a clean new press.
  for (let i = 0; i < 3; i++) m.step([KB, NEUTRAL_INPUT]);

  for (let n = 0; n < acts.length; n++) {
    const act = acts[n];
    const res: StepResult = { hit: false, real: false, dmg: 0 };
    steps.push(res);
    let waited = 0;
    let fired = -1;
    let airFrame = -1;
    let pressed = false;
    let threw = false;
    const startPct = v.percent;
    const limit = 130;
    let t = 0;
    for (; t < limit; t++) {
      const inp: InputFrame = { ...KB };
      const dx = v.x - a.x;
      const side = dx >= 0 ? 1 : -1;
      const want = act.k === 'a' ? (act.hop === 'dj' ? !a.grounded || fired >= 0 : a.grounded) : a.grounded;
      if (fired < 0) {
        const stop = act.k === 'g' && act.move === 'dashAttack' ? 0 : act.k === 'a' ? 1.5 : act.k === 't' ? 6 : 4;
        if (Math.abs(dx) > stop) inp.x = side;
        // In the air while the step needs the floor: fall fast.
        if (!a.grounded && act.k !== 'a') inp.y = -1;
        if (!a.grounded && act.k === 'a' && act.hop !== 'dj') inp.y = -1;
        const ready = a.isActionable() && a.hitlag === 0 && (act.k === 'a' && act.hop === 'dj' ? true : want);
        const runOk = !(act.k === 'g' && act.move === 'dashAttack') || a.state === 'run';
        if (ready && runOk) {
          if (waited++ >= act.wait) fired = t;
        }
      }
      if (fired >= 0) {
        const since = t - fired;
        if (act.k === 'g') {
          if (since === 0) {
            const mv = act.move;
            if (mv === 'utilt') Object.assign(inp, { attack: true, aimY: 1, x: 0 });
            else if (mv === 'dtilt') Object.assign(inp, { attack: true, aimY: -1, x: 0 });
            else if (mv === 'jab1') Object.assign(inp, { attack: true, aim: side, x: 0 });
            else if (mv === 'ftilt') Object.assign(inp, { attack: true, aim: side, x: side });
            else if (mv === 'dashAttack') Object.assign(inp, { attack: true, aim: a.facing, x: a.facing });
            else if (mv === 'usmash') Object.assign(inp, { smash: true, aimY: 1, x: 0 });
            else if (mv === 'dsmash') Object.assign(inp, { smash: true, aimY: -1, x: 0 });
            else Object.assign(inp, { smash: true, aim: side, x: 0 });
          }
        } else if (act.k === 't') {
          if (since === 0) Object.assign(inp, { shield: true, attack: true, aim: side, x: 0 });
          else if (a.state === 'grabHold' && !threw) {
            threw = true;
            if (act.dir === 'up') inp.y = 1;
            else if (act.dir === 'down') inp.y = -1;
            else inp.x = act.dir === 'fwd' ? a.facing : -a.facing;
          } else if (threw && a.state === 'grabHold') {
            if (act.dir === 'up') inp.y = 1;
            else if (act.dir === 'down') inp.y = -1;
            else inp.x = act.dir === 'fwd' ? a.facing : -a.facing;
          }
        } else {
          // Jump, then the air attack after `delay` frames in the air.
          const hold = act.hop === 'sh' ? 2 : 12;
          if (act.hop === 'dj' && !a.grounded && airFrame < 0 && since === 0) {
            inp.y = 1;
            airFrame = t;
          } else if (act.hop !== 'dj' || airFrame < 0) {
            if (since < hold) inp.y = 1;
            if (!a.grounded && airFrame < 0) airFrame = t;
            // A double jump from the floor: full hop first, then jump again at the set delay.
            if (act.hop === 'dj' && airFrame >= 0 && since === hold + 2) inp.y = 1;
          }
          if (!pressed && Math.abs(dx) > 1.5) inp.x = side;
          const start = act.hop === 'dj' && fired >= 0 && a.grounded ? Infinity : airFrame;
          if (!pressed && airFrame >= 0 && t - start >= act.delay && !a.grounded && a.state !== 'jumpSquat') {
            pressed = true;
            const d = act.dir;
            if (d === 'up') Object.assign(inp, { attack: true, aimY: 1 });
            else if (d === 'down') Object.assign(inp, { attack: true, aimY: -1 });
            else if (d === 'neutral') Object.assign(inp, { smash: true });
            else Object.assign(inp, { attack: true, aim: d === 'fwd' ? a.facing : -a.facing });
          }
        }
      }
      const stuck = v.state === 'hitstun' || (v.hitlag > 0 && !!v.pending) || v.state === 'grabbed';
      const grabbedBefore = !!a.grabbing;
      m.step([inp, NEUTRAL_INPUT]);
      if (fired >= 0 && !res.hit) {
        const landed = m.events.some((e) => e.t === 'hit' && e.a === 0 && e.v === 1) || (!grabbedBefore && !!a.grabbing);
        if (landed) {
          res.hit = true;
          res.real = stuck;
        }
      }
      if (v.state === 'dead' || v.stocks < 3) {
        ko = true;
        break;
      }
      // The step is over once its hit has landed and the attacker can act again.
      if (res.hit && fired >= 0 && t - fired > 2 && !a.grabbing && a.isActionable() && a.hitlag === 0) break;
      if (fired >= 0 && !res.hit && t - fired > 70) break;
    }
    res.dmg = v.percent - startPct;
    if (!res.hit || ko) break;
  }
  return { steps, total: steps.reduce((s, x) => s + x.dmg, 0), ko };
}

const WAITS_G = [0, 1, 2, 4, 6, 9, 13];
const WAITS_A = [0, 2, 5, 9];
const DELAYS = [0, 2, 4, 6, 9, 12, 16, 21];
const GROUND: GroundMove[] = ['jab1', 'utilt', 'dtilt', 'ftilt', 'dashAttack', 'usmash', 'fsmash', 'dsmash'];
const DIRS: Dir[] = ['up', 'fwd', 'back', 'down', 'neutral'];

/** Every way to try each kind of step, grouped by kind. */
function options(first: boolean): Map<string, Act[]> {
  const out = new Map<string, Act[]>();
  const add = (a: Act) => {
    const k = kind(a);
    if (!out.has(k)) out.set(k, []);
    out.get(k)!.push(a);
  };
  const dists = first ? [5, 8, 11] : [undefined];
  for (const dist of dists) {
    for (const move of GROUND) for (const wait of first ? [0] : WAITS_G) add({ k: 'g', move, wait, dist });
    for (const dir of ['up', 'down', 'fwd', 'back'] as Dir[]) for (const wait of first ? [0] : [0, 1, 3, 6]) add({ k: 't', dir, wait, dist });
    for (const hop of ['sh', 'fh', 'dj'] as const) {
      if (first && hop !== 'sh') continue;
      for (const dir of DIRS) for (const wait of first ? [0] : WAITS_A) for (const delay of DELAYS) add({ k: 'a', hop, dir, wait, delay, dist });
    }
  }
  return out;
}

interface Chain {
  acts: Act[];
  total: number;
  ko: boolean;
}

/** For each kind of next step, the first timing that lands as a real combo (or just lands, for the first step). */
function extend(chain: Act[], percent: number): Chain[] {
  const found: Chain[] = [];
  for (const [, list] of options(chain.length === 0)) {
    for (const act of list) {
      const acts = [...chain, act];
      const r = play(acts, percent);
      const s = r.steps[acts.length - 1];
      if (!s || !s.hit || s.dmg <= 0.01) continue;
      if (chain.length > 0 && !s.real) continue;
      found.push({ acts, total: r.total, ko: r.ko });
      break;
    }
  }
  return found;
}

const text = (c: Chain) => `${c.acts.map(label).join('  >  ')}   (${c.total.toFixed(0)}%${c.ko ? ', KO' : ''})`;

for (const pct of PERCENTS) {
  const starters = extend([], pct);
  const all: Chain[] = [];
  for (const st of starters) {
    const two = extend(st.acts, pct);
    all.push(...two);
    // Go deeper only from the best few, or the search takes too long.
    const best = [...two].filter((c) => !c.ko).sort((x, y) => y.total - x.total).slice(0, 2);
    for (const b of best) {
      const three = extend(b.acts, pct);
      all.push(...three);
      const top = [...three].filter((c) => !c.ko).sort((x, y) => y.total - x.total)[0];
      if (top) all.push(...extend(top.acts, pct));
    }
  }
  all.sort((x, y) => y.acts.length - x.acts.length || y.total - x.total);
  if (process.env.JSON) {
    console.log(JSON.stringify({ char: charArg, percent: pct, starters: starters.length, combos: all.map((c) => ({ steps: c.acts.map(label), total: +c.total.toFixed(1), ko: c.ko })) }));
    continue;
  }
  console.log(`\n${charArg.toUpperCase()} against ${targetArg.toUpperCase()} at ${pct}%: ${starters.length} openers land, ${all.length} real combos found`);
  const byOpener = new Map<string, Chain[]>();
  for (const c of all) {
    const k = kind(c.acts[0]);
    if (!byOpener.has(k)) byOpener.set(k, []);
    byOpener.get(k)!.push(c);
  }
  for (const st of starters) {
    const list = byOpener.get(kind(st.acts[0])) ?? [];
    console.log(`  ${label(st.acts[0])}: ${list.length ? '' : 'no real follow-up'}`);
    for (const c of list.slice(0, 6)) console.log(`      ${text(c)}`);
    if (list.length > 6) console.log(`      ... and ${list.length - 6} more`);
  }
}
