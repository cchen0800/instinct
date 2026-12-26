// How quick the fight is. The character files hold Smash Ultimate's own timings. This file is the one place
// that shortens them (Chris, 2026-12-26: "hits have too much of a delay"). With both settings at 1 every
// attack and every hit takes exactly as long as in Ultimate.
import type { MoveDef } from './types.ts';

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
