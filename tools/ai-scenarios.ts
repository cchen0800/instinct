// Small staged situations to check single CPU skills, each run many times with different seeds.
// Usage: node tools/ai-scenarios.ts [level=9] [trials=20] [only=<scenario name or empty>] [cpu fighter=blaze]
import { charById } from '../src/characters/index.ts';
import { Cpu } from '../src/sim/ai/cpu.ts';
import type { Fighter } from '../src/sim/fighter.ts';
import { Match } from '../src/sim/match.ts';
import { Rng } from '../src/sim/rng.ts';
import { stageById } from '../src/sim/stage.ts';
import { type InputFrame, NEUTRAL_INPUT } from '../src/sim/types.ts';

const [levelArg = '9', trialsArg = '20', only = '', cpuChar = 'blaze'] = process.argv.slice(2);
const LEVEL = Number(levelArg);
const TRIALS = Number(trialsArg);

type Dummy = (t: number, me: Fighter, cpu: Fighter, m: Match) => Partial<InputFrame>;

interface Setup {
  cpu: { x: number; y?: number; air?: boolean; jumps?: number; facing?: 1 | -1; percent?: number };
  dummy: { x: number; y?: number; air?: boolean; facing?: 1 | -1; percent?: number };
  dummyInput?: Dummy;
  frames: number;
  /** Called every frame; return true to stop early with success. */
  done?: (m: Match, cpu: Fighter, dummy: Fighter, t: number) => boolean | void;
  /** Final check. */
  pass: (m: Match, cpu: Fighter, dummy: Fighter, t: number) => boolean;
  /** Extra setup after placement. */
  prep?: (m: Match, cpu: Fighter, dummy: Fighter) => void;
}

function place(f: Fighter, p: Setup['cpu'], m: Match): void {
  f.x = p.x;
  f.y = p.y ?? 0;
  f.vx = f.vy = f.kbx = f.kby = 0;
  f.facing = p.facing ?? (p.x < 0 ? 1 : -1);
  f.percent = p.percent ?? 0;
  if (p.air) {
    f.grounded = false;
    f.go('air');
  } else {
    f.grounded = true;
    f.groundId = 0;
    f.go('idle');
  }
  if (p.jumps !== undefined) f.jumpsLeft = p.jumps;
  void m;
}

function run(name: string, mk: (rng: Rng) => Setup): void {
  if (only && only !== name) return;
  let ok = 0;
  const rng = new Rng(4242);
  for (let i = 0; i < TRIALS; i++) {
    const s = mk(rng);
    const m = new Match({
      stage: stageById('proving'),
      players: [
        { char: charById(cpuChar), palette: 0, team: 0, cpu: LEVEL, name: 'CPU' },
        { char: charById('blaze'), palette: 1, team: 1, cpu: 0, name: 'Dummy' },
      ],
      stocks: 3, time: 0, teams: false, seed: 900 + i,
    });
    m.phase = 'play';
    m.countdown = 0;
    const [cf, df] = m.fighters;
    place(cf, s.cpu, m);
    place(df, s.dummy, m);
    s.prep?.(m, cf, df);
    const cpu = new Cpu(cf, LEVEL, 7000 + i * 13);
    let t = 0;
    let early = false;
    for (; t < s.frames; t++) {
      const di = { ...NEUTRAL_INPUT, ...(s.dummyInput?.(t, df, cf, m) ?? {}) };
      m.step([cpu.think(m), di]);
      if (s.done?.(m, cf, df, t)) {
        early = true;
        break;
      }
    }
    if (early || s.pass(m, cf, df, t)) ok++;
  }
  console.log(`${name.padEnd(22)} ${ok}/${TRIALS}`);
}

const [EL, ER] = stageById('proving').solids[0] ? [-80, 80] : [-80, 80];

// The dummy throws a forward smash at the CPU from close range. Pass = the CPU takes no damage.
run('shield-fsmash', (r) => {
  const d = 10 + r.next() * 6;
  return {
    cpu: { x: 0 },
    dummy: { x: d, facing: -1 },
    dummyInput: (t) => (t === 20 ? { cx: -1 } : {}),
    frames: 70,
    pass: (_m, c) => c.percent === 0,
  };
});

// The dummy whiffs a forward smash just out of range. Pass = the CPU hits it before it recovers.
run('punish-whiff', (r) => {
  const d = 24 + r.next() * 8;
  return {
    cpu: { x: 0 },
    dummy: { x: d, facing: -1 },
    dummyInput: (t) => (t === 20 ? { cx: -1 } : {}),
    frames: 75,
    done: (_m, _c, dd) => dd.percent > 0,
    pass: () => false,
  };
});

// The CPU starts off-stage in the air with its double jump. Pass = it gets back (stage or ledge).
run('recover-jump', (r) => {
  const side = r.chance(0.5) ? -1 : 1;
  const x = side * (80 + 15 + r.next() * 45);
  const y = -25 + r.next() * 55;
  return {
    cpu: { x, y, air: true, jumps: 1, facing: (r.chance(0.5) ? 1 : -1) as 1 | -1 },
    dummy: { x: -side * 40 },
    frames: 400,
    done: (_m, c) => c.state === 'ledgeHang' || (c.grounded && c.state !== 'dead'),
    pass: (_m, c) => c.stocks === 3 && c.state !== 'dead' && c.state !== 'respawn',
  };
});

// Same, but the double jump is already used.
run('recover-nojump', (r) => {
  const side = r.chance(0.5) ? -1 : 1;
  const x = side * (80 + 8 + r.next() * 20);
  const y = -20 + r.next() * 25;
  return {
    cpu: { x, y, air: true, jumps: 0, facing: (r.chance(0.5) ? 1 : -1) as 1 | -1 },
    dummy: { x: -side * 40 },
    frames: 400,
    done: (_m, c) => c.state === 'ledgeHang' || (c.grounded && c.state !== 'dead'),
    pass: (_m, c) => c.stocks === 3 && c.state !== 'dead' && c.state !== 'respawn',
  };
});

// Low and close to the stage, sometimes tucked under the lip. Pass = it gets back.
run('recover-low', (r) => {
  const side = r.chance(0.5) ? -1 : 1;
  const x = side * (80 - 4 + r.next() * 16);
  const y = -42 + r.next() * 22;
  return {
    cpu: { x, y, air: true, jumps: 1, facing: (r.chance(0.5) ? 1 : -1) as 1 | -1 },
    dummy: { x: -side * 40 },
    frames: 400,
    done: (_m, c) => c.state === 'ledgeHang' || (c.grounded && c.state !== 'dead'),
    pass: (_m, c) => c.stocks === 3 && c.state !== 'dead' && c.state !== 'respawn',
  };
});

// A medium hit near the ledge launches the CPU off-stage, the way most real stocks are lost. Pass = it gets back.
run('recover-launched', (r) => {
  const side = r.chance(0.5) ? -1 : 1;
  const kb = 100 + r.next() * 60;
  const ang = 30 + r.next() * 20;
  return {
    cpu: { x: side * (55 + r.next() * 20), percent: 40 + r.next() * 40 },
    dummy: { x: -side * 40 },
    prep: (_m, c) => {
      c.grounded = false;
      c.go('air');
      c.takeLaunch({ kb, ang: side > 0 ? ang : 180 - ang, hitstun: Match.hitstun(kb), tumble: true }, 0);
      c.tumbling = true;
    },
    frames: 600,
    done: (_m, c) => c.state === 'ledgeHang' || (c.grounded && c.state !== 'dead' && c.state !== 'respawn'),
    pass: (_m, c) => c.stocks === 3 && c.state !== 'dead' && c.state !== 'respawn',
  };
});

// The CPU hangs on the ledge with the dummy far away. Pass = it is back on stage within 3 seconds.
run('ledge-getup', (r) => {
  const side = r.chance(0.5) ? -1 : 1;
  return {
    cpu: { x: side * 85, y: -10, air: true, jumps: 1 },
    dummy: { x: -side * 50 },
    frames: 220,
    done: (_m, c) => c.grounded && c.state === 'idle' && Math.abs(c.x) < 80,
    pass: () => false,
  };
});

// The dummy pops up from a weak hit next to the CPU. Pass = the CPU hits it again before it lands.
run('juggle', (r) => {
  const d = 6 + r.next() * 8;
  return {
    cpu: { x: 0, percent: 0 },
    dummy: { x: d, percent: 40 },
    prep: (m, _c, dd) => {
      dd.takeLaunch({ kb: 70, ang: 85, hitstun: Match.hitstun(70), tumble: false }, 0);
      void m;
    },
    frames: 90,
    done: (_m, _c, dd) => dd.percent > 40,
    pass: () => false,
  };
});

// The dummy is knocked off-stage and recovers with its up special. Pass = the CPU hits it or it falls.
run('edgeguard', (r) => {
  const side = r.chance(0.5) ? -1 : 1;
  return {
    cpu: { x: side * 55 },
    dummy: { x: side * (80 + 25 + r.next() * 15), y: -5 + r.next() * 15, air: true, percent: 80 },
    dummyInput: (_t, me) => {
      const toward = -side;
      const below = 0 - me.y;
      if (me.state === 'air' && me.jumpsLeft > 0 && below > -5) return { jump: true, x: toward };
      if (me.state === 'air' && me.jumpsLeft === 0 && below > 18) return { special: true, y: 1, x: toward * 0.5 };
      return { x: toward };
    },
    frames: 260,
    done: (_m, _c, dd) => dd.percent > 80 || dd.stocks < 3,
    pass: () => false,
  };
});

// The CPU is spiked toward the floor. Pass = it techs.
run('tech', (r) => {
  return {
    cpu: { x: -20 + r.next() * 40, y: 12 + r.next() * 10, air: true, percent: 60 },
    dummy: { x: 60 },
    prep: (_m, c) => {
      c.takeLaunch({ kb: 70, ang: 260, hitstun: Match.hitstun(70), tumble: false }, 0);
      c.tumbling = true;
    },
    frames: 60,
    done: (_m, c) => c.state === 'tech' || c.state === 'techRoll',
    pass: () => false,
  };
});

void EL;
void ER;
