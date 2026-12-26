// A scorecard of how each fighter feels to play, measured by pressing the real keys in a real match:
//   node tools/feel.ts            every fighter        node tools/feel.ts granite talos     some of them
//   node tools/feel.ts --json     the same as data, for comparing two versions
//   node tools/feel.ts --check    how many of the pass marks below are met, and which are not
// Distances are in game units (Blaze is 15.4 tall). Times are in frames, 60 to a second.
import { EVERYONE as ROSTER } from '../src/characters/index.ts';
import { Input } from '../src/game/input.ts';
import { keys } from '../src/game/keys.ts';
import { Match } from '../src/sim/match.ts';
import { TRAINING_STAGE } from '../src/sim/stage.ts';
import { NEUTRAL_INPUT } from '../src/sim/types.ts';

keys.layout = 'stick';
const args = process.argv.slice(2);
const want = args.filter((a) => !a.startsWith('--'));
type Key = 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD' | 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

function table(id: string) {
  const on: Record<string, ((e: object) => void)[]> = {};
  const input = new Input({ addEventListener: (t: string, f: (e: object) => void) => (on[t] ??= []).push(f) } as unknown as Window);
  const p = (c: string, i: number) => ({ char: ROSTER.find((x) => x.id === c)!, palette: i, team: i, cpu: 0, name: c });
  const m = new Match({ stage: TRAINING_STAGE, players: [p(id, 0), p('blaze', 1)], stocks: 9, time: 0, teams: false, seed: 1 });
  const [f, foe] = m.fighters;
  const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); m.step([input.frame('kb'), NEUTRAL_INPUT]); input.endFrame(); } };
  const fire = (t: string, k: Key[]) => k.forEach((c) => on[t].forEach((fn) => fn({ code: c, repeat: false, preventDefault() {} })));
  step(200);
  f.x = -30; f.facing = 1; foe.x = 90;
  return { m, f, foe, step, down: (...k: Key[]) => fire('keydown', k), up: (...k: Key[]) => fire('keyup', k) };
}

/** Tap or hold D for n frames, then let go: how far he goes and how long until he stands still. */
function slide(id: string, n: number) {
  const t = table(id);
  const x = t.f.x;
  t.down('KeyD'); t.step(n); t.up('KeyD');
  const let0 = t.f.x;
  let stop = 0;
  while (stop < 90 && (Math.abs(t.f.vx) > 0.02 || t.f.state !== 'idle')) { t.step(); stop++; }
  return { far: t.f.x - x, after: t.f.x - let0, stop };
}
/** Run right, then hold left: frames until he moves left. */
function turn(id: string) {
  const t = table(id);
  t.down('KeyD'); t.step(25); t.up('KeyD'); t.down('KeyA');
  for (let i = 1; i < 60; i++) { t.step(); if (t.f.vx < -0.3) return i; }
  return 99;
}
/** Press the keys next to a standing foe. first: frames from the press to the hit. freeze: frames both stand frozen. */
function strike(id: string, k: Key[], air = false) {
  let best: Strike | null = null;
  for (const gap of [4, 7, 10, 14, 20]) {
    const s = strikeAt(id, k, air, gap);
    if (s && (!best || s.first < best.first)) best = s;
  }
  return best;
}
interface Strike { first: number; freeze: number; dmg: number }
function strikeAt(id: string, k: Key[], air: boolean, gap: number): Strike | null {
  const t = table(id);
  t.foe.x = t.f.x + gap;
  if (air) { t.f.y = 12; t.f.grounded = false; t.f.go('air'); t.foe.y = 0; }
  t.down(...k);
  for (let i = 1; i <= 90; i++) {
    t.step();
    if (i === 2) t.up(...k);
    const e = t.m.events.find((x) => x.t === 'hit' && x.a === 0);
    if (e) return { first: i, freeze: t.f.hitlag, dmg: e.t === 'hit' ? e.dmg : 0 };
  }
  return null;
}
const MOVES: [string, Key[], boolean?][] = [['tilt', ['ArrowRight']], ['up tilt', ['KeyW', 'ArrowRight']], ['down tilt', ['KeyS', 'ArrowRight']], ['smash', ['ArrowUp']], ['up smash', ['KeyW', 'ArrowUp']], ['down smash', ['KeyS', 'ArrowUp']], ['neutral air', ['ArrowUp'], true], ['forward air', ['ArrowRight'], true], ['special', ['ArrowDown']]];

/** Steps in which the body really moves between the start of the match and the fight, and after a lost life. */
function comingIn(id: string) {
  const p = (c: string, i: number) => ({ char: ROSTER.find((x) => x.id === c)!, palette: i, team: i, cpu: 0, name: c });
  const m = new Match({ stage: TRAINING_STAGE, players: [p(id, 0), p('blaze', 1)], stocks: 9, time: 0, teams: false, seed: 1 });
  const f = m.fighters[0];
  const at = () => [f.joints.handN, f.joints.footN, f.joints.head].flatMap((j) => [j.x + f.x, j.y + f.y]);
  const moving = (state: string, max: number) => {
    let n = 0;
    for (let i = 0; i < max && f.state === state; i++) {
      const was = at();
      m.step([NEUTRAL_INPUT, NEUTRAL_INPUT]);
      if (at().some((x, k) => Math.abs(x - was[k]) > 0.05)) n++;
    }
    return n;
  };
  const start = moving('entrance', 400);
  f.y = -900; f.grounded = false; // standing on the floor he would be put back on it
  for (let i = 0; i < 200 && (f.state as string) !== 'respawn'; i++) m.step([NEUTRAL_INPUT, NEUTRAL_INPUT]);
  return { start, back: moving('respawn', 60) };
}

const r1 = (x: number) => +x.toFixed(1);
/** The most each may be. Granite and ROB are heavy, so their blows may be slower, but Granite must cover less ground. */
const HEAVY = new Set(['granite']);
/** Moves that are traps or lobbed shots: their wind-up is the point, so only the freeze counts. */
const SLOW_BY_DESIGN = new Set(['wraith smash', 'wraith up smash', 'wraith special']);
function marks(o: (typeof out)[number]): [string, number, number, 'most' | 'least'][] {
  const h = HEAVY.has(o.id);
  const list: [string, number, number, 'most' | 'least'][] = [
    ['tap goes', o.tapFar, h ? 12 : 16, 'most'], ['tap stops', o.tapStop, 14, 'most'], ['run slides', o.runSlide, h ? 6 : 8, 'most'], ['turn back', o.turn, 10, 'most'],
    ['entrance moves', o.start, 45, 'least'], ['return moves', o.back, 20, 'least'],
  ];
  for (const [n, v] of Object.entries(o.moves)) {
    if (!v) continue;
    const kind = n.includes('tilt') ? 0 : n.includes('smash') ? 1 : n.includes('air') ? 2 : 3;
    if (!SLOW_BY_DESIGN.has(`${o.id} ${n}`)) list.push([`${n} hits`, v.first, [6, 13, 10, 16][kind] + (h ? 3 : 0), 'most']);
    list.push([`${n} freeze`, v.freeze, [6, 10, 7, 8][kind], 'most']);
  }
  return list;
}

const out = ROSTER.filter((c) => !want.length || want.includes(c.id)).map((c) => {
  const tap = slide(c.id, 3), run = slide(c.id, 40);
  return { id: c.id, tapFar: r1(tap.far), tapStop: tap.stop, runSlide: r1(run.after), runStop: run.stop, turn: turn(c.id), ...comingIn(c.id), moves: Object.fromEntries(MOVES.map(([n, k, a]) => [n, strike(c.id, k, a)])) };
});
if (args.includes('--json')) console.log(JSON.stringify(out));
else if (args.includes('--check')) {
  let met = 0, all = 0;
  for (const o of out) {
    const list = marks(o);
    const bad = list.filter(([, v, lim, way]) => (way === 'most' ? v > lim : v < lim));
    met += list.length - bad.length;
    all += list.length;
    console.log(`${o.id.padEnd(9)} ${String(list.length - bad.length).padStart(2)} of ${list.length}${bad.length ? '   not yet: ' + bad.map(([n, v, lim]) => `${n} ${v} (${lim})`).join(', ') : ''}`);
  }
  console.log(`FEEL ${met} of ${all}`);
}
else {
  console.log('fighter   tap D: goes, stops in | run: slides, stops in | turn back | frames to hit / frames frozen on hit');
  for (const o of out) console.log(`${o.id.padEnd(9)} ${String(o.tapFar).padStart(5)} u  ${String(o.tapStop).padStart(3)} f       | ${String(o.runSlide).padStart(5)} u  ${String(o.runStop).padStart(3)} f      | ${String(o.turn).padStart(3)} f     | ${Object.entries(o.moves).map(([n, v]) => `${n} ${v ? `${v.first}/${v.freeze}` : '-'}`).join(', ')}`);
}
