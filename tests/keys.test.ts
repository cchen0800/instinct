// The default keyboard layout, from key press to move: real key events go through the game's own
// keyboard reader into a real match. W A S D aims, up is smash, down is special, left and right are
// tilts, Q shields, E grabs.
import { beforeEach, describe, expect, it } from 'vitest';
import { EVERYONE as ROSTER } from '../src/characters/index.ts';
import { Input } from '../src/game/input.ts';
import { keys } from '../src/game/keys.ts';
import { Match } from '../src/sim/match.ts';
import { TRAINING_STAGE, stageById } from '../src/sim/stage.ts';
import { NEUTRAL_INPUT } from '../src/sim/types.ts';

const CODE: Record<string, string> = { W: 'KeyW', A: 'KeyA', S: 'KeyS', D: 'KeyD', Q: 'KeyQ', E: 'KeyE', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', space: 'Space', shift: 'ShiftLeft' };

/** A keyboard in front of a match that is past its countdown. Fighter 0 faces right. */
function table(char = ROSTER[0], stage = TRAINING_STAGE) {
  const on: Record<string, ((e: object) => void)[]> = {};
  const input = new Input({ addEventListener: (t: string, f: (e: object) => void) => (on[t] ??= []).push(f) } as unknown as Window);
  const fire = (t: string, k: string) => on[t].forEach((f) => f({ code: CODE[k], repeat: false, preventDefault() {} }));
  const m = new Match({
    stage,
    players: [
      { char, palette: 0, team: 0, cpu: 0, name: 'A' },
      { char: ROSTER[0], palette: 1, team: 1, cpu: 0, name: 'B' },
    ],
    stocks: 2, time: 0, teams: false, seed: 1,
  });
  const f = m.fighters[0];
  /** Every move started, in order. */
  const moves: string[] = [];
  let use = f.moveUse;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      input.poll();
      m.step([input.frame('kb'), NEUTRAL_INPUT]);
      input.endFrame();
      if (f.moveUse !== use) moves.push(f.moveId);
      use = f.moveUse;
    }
  };
  step(200);
  m.fighters[1].x = 70;
  f.facing = 1;
  return { m, f, moves, step, input, press: (...k: string[]) => k.forEach((c) => fire('keydown', c)), release: (...k: string[]) => k.forEach((c) => fire('keyup', c)) };
}
/** Hold these keys together from standing, and return the first move. */
function stand(...k: string[]) {
  const t = table();
  t.press(...k);
  t.step(8);
  return { move: t.moves[0], facing: t.f.facing };
}
/** Jump with W, let go, then hold these keys in the air. */
function air(...k: string[]) {
  const t = table();
  t.press('W');
  t.step(9);
  t.release('W');
  t.step(1);
  expect(t.f.grounded).toBe(false);
  t.press(...k);
  t.step(4);
  return t.moves[0];
}

describe('default keys', () => {
  beforeEach(() => { keys.layout = 'stick'; });

  it('left and right arrows are tilts', () => {
    expect(stand('right')).toEqual({ move: 'ftilt', facing: 1 });
    expect(stand('left')).toEqual({ move: 'ftilt', facing: -1 });
    expect(stand('D', 'right').move).toBe('ftilt');
    expect(stand('A', 'left')).toEqual({ move: 'ftilt', facing: -1 });
    expect(stand('W', 'right').move).toBe('utilt');
    expect(stand('W', 'left')).toEqual({ move: 'utilt', facing: -1 });
    expect(stand('S', 'right').move).toBe('dtilt');
    expect(stand('left', 'right').move).toBe('jab1');
  });
  it('the up arrow is the smash attack, aimed by W A S D', () => {
    expect(stand('up')).toEqual({ move: 'fsmash', facing: 1 });
    expect(stand('D', 'up')).toEqual({ move: 'fsmash', facing: 1 });
    expect(stand('A', 'up')).toEqual({ move: 'fsmash', facing: -1 });
    expect(stand('W', 'up').move).toBe('usmash');
    expect(stand('S', 'up').move).toBe('dsmash');
  });
  it('the down arrow is the special, aimed by W A S D', () => {
    expect(stand('down').move).toBe('nspecial');
    expect(stand('D', 'down').move).toBe('sspecial');
    expect(stand('A', 'down')).toEqual({ move: 'sspecial', facing: -1 });
    expect(stand('W', 'down').move).toBe('uspecial');
    expect(stand('S', 'down').move).toBe('dspecial');
  });
  it('Q shields and E grabs', () => {
    const t = table();
    t.press('Q');
    t.step(6);
    expect(t.f.state).toBe('shield');
    expect(stand('E').move).toBe('grab');
  });
  it('a key pressed a moment apart still aims the attack', () => {
    for (const [first, second, move] of [['W', 'right', 'utilt'], ['right', 'W', 'utilt'], ['W', 'up', 'usmash'], ['up', 'W', 'usmash'], ['up', 'S', 'dsmash'], ['down', 'W', 'uspecial'], ['W', 'down', 'uspecial'], ['left', 'right', 'jab1'], ['up', 'A', 'fsmash'], ['down', 'D', 'sspecial'], ['down', 'S', 'dspecial']] as const) {
      // W first is a jump: by the third step he has left the ground.
      for (const gap of first === 'W' ? [0, 1, 2] : [0, 1, 2, 3]) {
        const t = table();
        t.press(first);
        t.step(gap);
        t.press(second);
        t.step(4);
        expect(t.moves.at(-1), `${first} then ${second}, ${gap} frames apart`).toBe(move);
        if (second === 'A') expect(t.f.facing).toBe(-1);
      }
    }
  });
  it('every key acts on the very next step', () => {
    for (const char of ROSTER) for (const [k, move] of [['left', 'ftilt'], ['right', 'ftilt'], ['up', 'fsmash'], ['down', 'nspecial'], ['E', 'grab']]) {
      const t = table(char);
      t.press(k);
      // These two pull something out on the first step, so they give the aim key one step.
      t.step(k === 'down' && char.moves.nspecial.instant ? 2 : 1);
      expect(t.moves[0], `${char.id} ${k}`).toBe(move);
    }
    const t = table();
    t.press('W');
    t.step(1);
    expect(t.f.state).toBe('jumpSquat');
  });
  it('a direction key pressed well after an attack leaves the attack alone', () => {
    for (const k of ['up', 'right', 'down']) for (const aim of ['W', 'S', 'A']) {
      const t = table();
      t.press(k);
      t.step(6);
      t.press(aim);
      t.step(3);
      expect(t.moves.length, `${k} then ${aim}`).toBe(1);
      expect(t.f.facing).toBe(1);
    }
  });
  it('an attack in the air can be aimed a moment late too, and it does not use the double jump', () => {
    for (const [k, aim, move] of [['up', 'S', 'dair'], ['up', 'D', 'fair'], ['up', 'W', 'uair'], ['right', 'S', 'dair'], ['down', 'D', 'sspecial']]) {
      const t = table();
      t.press('W');
      t.step(9);
      t.release('W');
      t.step(1);
      const jumps = t.f.jumpsLeft;
      t.press(k);
      t.step(2);
      t.press(aim);
      t.step(3);
      expect(t.moves.at(-1), `${k} then ${aim}`).toBe(move);
      expect(t.f.jumpsLeft).toBe(jumps);
    }
  });
  it('air attacks match the tilts and smashes', () => {
    expect(air('right')).toBe('fair');
    expect(air('left')).toBe('bair');
    expect(air('S', 'right')).toBe('dair');
    expect(air('up')).toBe('nair');
    expect(air('S', 'up')).toBe('dair');
    expect(air('D', 'up')).toBe('fair');
    expect(air('A', 'up')).toBe('bair');
    expect(air('left', 'right')).toBe('nair');
    expect(air('down')).toMatch(/^nspecial/);
    expect(air('S', 'down')).toMatch(/^dspecial/);
  });
  it('with W still down from the jump, up is the up air and a side arrow keeps its side', () => {
    for (const [k, move] of [['up', 'uair'], ['right', 'fair'], ['left', 'bair']]) {
      const t = table();
      t.press('W');
      t.step(12);
      t.press(k);
      t.step(3);
      expect(t.moves[0], k).toBe(move);
    }
  });
  it('out of a run: the arrow on that side is the dash attack, and up is the smash', () => {
    for (const [k, move, facing] of [['right', 'dashAttack', 1], ['left', 'ftilt', -1], ['up', 'fsmash', 1], ['E', 'dashGrab', 1]] as const) {
      const t = table();
      t.press('D');
      t.step(30);
      expect(t.f.state).toBe('run');
      t.press(k);
      t.step(4);
      expect([t.moves[0], t.f.facing], k).toEqual([move, facing]);
    }
  });
  it('holding the up arrow charges the smash, and letting go swings it', () => {
    const t = table();
    t.press('up');
    t.step(45);
    expect(t.f.charging).toBe(true);
    t.release('up');
    t.step(2);
    expect(t.f.charging).toBe(false);
    expect(t.moves).toEqual(['fsmash']);
  });
  it('one press is one attack, and letting go of one of two arrows is not a press', () => {
    const t = table();
    t.press('right');
    t.step(80);
    expect(t.moves).toEqual(['ftilt']);
    t.press('left');
    t.step(80);
    expect(t.moves).toEqual(['ftilt', 'ftilt']);
    t.release('left');
    t.step(80);
    expect(t.moves).toEqual(['ftilt', 'ftilt']);
  });
  it('W and Space jump: a tap is a short hop, a hold is a full hop', () => {
    const peak = (k: string, hold: number) => {
      const t = table();
      t.press(k);
      let top = 0;
      for (let i = 0; i < 70; i++) {
        if (i === hold) t.release(k);
        t.step();
        top = Math.max(top, t.f.y);
      }
      return top / t.f.attrs.fullHop;
    };
    for (const k of ['W', 'space']) {
      expect(peak(k, 4), k).toBeLessThan(0.6);
      expect(peak(k, 20), k).toBeGreaterThan(0.95);
    }
  });
  it('a tap shorter than one frame still counts, for moving and for attacks', () => {
    for (const k of ['W', 'up', 'down', 'right', 'E']) {
      const t = table();
      t.press(k);
      t.release(k);
      t.step(8);
      expect(k === 'W' ? !t.f.grounded : t.moves.length === 1, k).toBe(true);
    }
  });
  it('S with an attack on a platform does not drop through it, and S held alone does', () => {
    const stage = stageById('proving');
    const plat = stage.platforms[0];
    for (const [k, move] of [['up', 'dsmash'], ['left', 'dtilt'], ['', '']]) {
      const t = table(ROSTER[0], stage);
      t.f.x = (plat.x1 + plat.x2) / 2;
      t.f.y = plat.y + 1;
      t.f.grounded = false;
      t.f.go('air');
      t.step(20);
      expect(t.f.grounded && t.f.y > 5).toBe(true);
      t.press('S');
      t.step(5);
      if (k) t.press(k);
      t.step(8);
      if (k) expect(t.moves[0], k).toBe(move);
      else expect(t.f.grounded).toBe(false);
    }
  });
  it('after a grab, W A S D throws and an arrow hits the held opponent', () => {
    for (const [k, move] of [['D', 'fthrow'], ['A', 'bthrow'], ['W', 'uthrow'], ['S', 'dthrow'], ['right', 'pummel']]) {
      const t = table();
      t.m.fighters[1].x = t.f.x + 9;
      t.press('E');
      t.step(5);
      t.release('E');
      t.step(25);
      expect(t.f.state, k).toBe('grabHold');
      t.press(k);
      t.step(6);
      expect(t.moves[1], k).toBe(move);
    }
  });
  it('a key still down from a menu does nothing until it is pressed again', () => {
    const t = table();
    t.press('down', 'W');
    t.input.release();
    t.step(20);
    expect([t.moves, t.f.grounded]).toEqual([[], true]);
    t.release('down', 'W');
    t.step(5);
    expect(t.moves).toEqual([]);
    t.press('down');
    t.step(5);
    expect(t.moves).toEqual(['nspecial']);
  });
});
