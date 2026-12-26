// How quick the fight is. The character files hold Smash Ultimate's own timings. This file is the one place
// that shortens them (Chris, 2026-12-26: "hits have too much of a delay"). With both settings at 1 every
// attack and every hit takes exactly as long as in Ultimate.
import type { Attributes, MoveDef } from './types.ts';

export const TEMPO = {
  /** The freeze on a hit: the share of Ultimate's freeze that is kept. */
  freeze: 0.45,
  /** Wind-ups: the share kept of what comes after the first three frames. */
  windup: 0.5,
  /** A smash is a big swing that must be seen coming, so it is shortened by only this share of the usual cut. */
  smash: 0.7,
  /** No wind-up loses more steps than this, so a slow, heavy blow is still a slow, heavy blow. */
  most: 9,
};

/**
 * How much of Ultimate's ground speed a fighter keeps. Bowser is one of the fastest runners in Ultimate, and
 * Chris found GRANITE "way too sensitive, he moves too much". GRANITE is the slowest on his feet here.
 */
const FEET: Record<string, { ground: number; air: number }> = { granite: { ground: 0.68, air: 0.86 } };

export function paced(id: string, a: Attributes): Attributes {
  const k = FEET[id];
  return k ? { ...a, walk: a.walk * k.ground, dashInit: a.dashInit * k.ground, run: a.run * k.ground, airSpeed: a.airSpeed * k.air } : a;
}

/**
 * How hard a fighter's blows count, next to Ultimate's numbers (1). With the shorter wind-ups some fighters gain
 * more than others. This evens out the wins between CPU fighters (tools/round-robin.sh, 35% to 65% for each).
 */
export const POWER: Record<string, number> = { kestrel: 0.84, nova: 0.8, harrier: 1.14, wraith: 1.1, talos: 1.08, pocket: 1.1, cirrus: 1.24 };

/**
 * Keys have no half-way: a stick can be nudged for a short walk, a key cannot. So with keys a tap is a short
 * step that stops when the key comes up, and only a hold runs. Heavy fighters take a little longer to stop
 * and turn. Sticks keep Ultimate's dash.
 */
export const KEY_STEP = {
  /** Speed lost on each step once no direction is held. */
  brake: (weight: number): number => 0.36 - Math.max(0, weight - 80) * 0.0018,
  /** Steps from a full run one way to the start of the dash the other way. */
  turn: (weight: number): number => 4 + Math.round(Math.max(0, weight - 80) / 16),
  /** Below this speed a press the other way dashes at once. */
  quick: 0.9,
  /** A direction still held after a landing or an attack walks for this many steps, then runs. */
  walk: 7,
  /** Speed lost in the air on each step with no direction held. */
  air: 0.035,
};

/** Steps both fighters stand frozen, from Ultimate's number. */
export function freezeSteps(ultimate: number): number {
  return ultimate <= 0 ? 0 : Math.max(1, Math.floor(ultimate * TEMPO.freeze));
}

/**
 * How a move's own frames are played. The move still runs through every frame of its timeline, so its
 * drawing, sounds, pushes and scripts all happen, but some steps of the fight play two frames at once.
 */
export interface Clock {
  /** Frames to play on the step that leaves this frame. */
  next: number[];
  /** The step on which each frame is reached. Frame 1 is step 1. */
  step: number[];
  /** The last frame reached on each step. */
  frame: number[];
}

const clocks = new WeakMap<MoveDef, Clock>();

export function clockOf(mv: MoveDef): Clock {
  let c = clocks.get(mv);
  if (!c) clocks.set(mv, (c = build(mv)));
  return c;
}

/** The step of the move on which a frame is reached. Frames after the end count one step each. */
export function stepOf(mv: MoveDef, frame: number): number {
  const { step } = clockOf(mv);
  return frame < step.length ? step[Math.max(0, frame)] : step[step.length - 1] + frame - step.length + 1;
}

/** Drop `cut` steps evenly from the frames after `from` up to `to`. */
function hurry(next: number[], from: number, to: number, cut: number): void {
  const steps = to - from - cut;
  if (cut <= 0 || steps <= 0) return;
  for (let i = 0, f = from; i < steps; i++) {
    const n = Math.floor(((i + 1) * (to - from)) / steps) - Math.floor((i * (to - from)) / steps);
    next[f] = n;
    f += n;
  }
}

function build(mv: MoveDef): Clock {
  const len = Math.max(mv.len, mv.faf ?? 0) + 1;
  const next = new Array<number>(len + 1).fill(1);
  const acts = [...mv.hit.map((h) => h.f[0]), ...(mv.shoot ?? []).map((s) => s[0])];
  // Flights, throws and counters keep their own timing: their first frames are the move.
  if (acts.length && !mv.throw && !mv.helpless && !mv.heldFlight && !mv.counter) {
    const act = Math.min(...acts);
    const cut = Math.min(TEMPO.most, Math.round((act - 3) * (1 - TEMPO.windup) * (mv.charge ? TEMPO.smash : 1)));
    if (cut > 0) {
      hurry(next, 1, act, cut);
      // The same steps come off the way back to standing, so what follows a hit still follows it.
      if (!mv.script && !mv.special) {
        const done = Math.max(...mv.hit.map((h) => h.f[1]), ...(mv.shoot ?? []).map((s) => s[0]), ...(mv.vel ?? []).map((v) => v.until ?? v.f));
        const faf = mv.faf ?? mv.len + 1;
        hurry(next, done, faf, Math.min(cut, Math.floor((faf - done) / 4)));
      }
    }
  }
  const step = [0];
  const frame = [0];
  for (let f = 1, s = 1; f <= len; s++) {
    frame[s] = f;
    step[f] = s;
    const n = next[f];
    for (let k = 1; k < n; k++) step[f + k] = s + 1;
    f += n;
  }
  return { next, step: step.slice(0, len + 1), frame };
}
