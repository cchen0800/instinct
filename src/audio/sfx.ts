// Every sound effect, built from layers of tones and filtered noise. No audio files.
// Levels: a single sound peaks around 0.5 to 0.75 before the volume controls; the limiter catches stacks.
import type { HitEffect } from '../sim/types.ts';
import { clamp, type Engine, type ToneOpts, type Voice } from './engine.ts';

export interface SfxOpts {
  vol?: number;
  pitch?: number;
  pan?: number;
}

interface Recipe {
  fn: (v: Voice) => void;
  /** Reverb amount. */
  wet?: number;
  /** Random pitch spread (0.03 = up to 3% up or down) so repeats do not sound identical. */
  jit?: number;
  /** Level trim. */
  vol?: number;
  /** Lower the music: [amount 0..1, seconds]. */
  duck?: readonly [number, number];
  /** Round off the summed peaks (big layered sounds). */
  sat?: boolean;
}

const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

/** Metal and glass: sine partials at odd (inharmonic) ratios, the higher ones fading faster. */
function bell(v: Voice, f: number, ratios: readonly number[], amps: readonly number[], d: number, o: Partial<ToneOpts> = {}): void {
  for (let i = 0; i < ratios.length; i++) {
    v.tone({ type: 'sine', a: 0.001, ...o, f: f * ratios[i], d: d / (1 + i * 0.45), peak: amps[i] ?? 0.04 });
  }
}

/** A swing whoosh: band of noise that rises then falls in pitch, longer and lower for heavier swings. */
function whoosh(v: Voice, dur: number, f: number, peak: number): void {
  v.noise({
    kind: 'pink', a: dur * 0.45, d: dur * 0.22, peak,
    filter: { type: 'bandpass', f: f * 0.55, env: [[dur * 0.5, f * 1.5], [dur * 1.1, f * 0.7]], q: 1.6 },
  });
  v.noise({
    kind: 'white', a: dur * 0.5, d: dur * 0.15, peak: peak * 0.35,
    filter: { type: 'bandpass', f: f * 2.2, env: [[dur * 0.55, f * 4]], q: 2.5 },
  });
}

/** The big final-blow crack: sharp high snap, a whip, a meaty crunch and a deep falling boom. */
function koCrack(v: Voice, big: number): void {
  v.noise({ kind: 'white', a: 0.0004, d: 0.012, peak: 0.5, filter: { type: 'highpass', f: 2200, q: 0.7 } });
  v.noise({ kind: 'white', a: 0.0005, d: 0.03, peak: 0.3, filter: { type: 'bandpass', f: 7500, env: [[0.06, 1400]], q: 1.3 }, shape: 'hard', drive: 1.5 });
  v.tone({ type: 'square', f: 2900, f1: 700, glide: 0.05, a: 0.0005, d: 0.014, peak: 0.1, filter: { type: 'lowpass', f: 7000 } });
  // The smash: a saturated band of noise sliding down, the part you hear most.
  v.noise({ kind: 'white', a: 0.001, hold: 0.02, d: 0.06 + 0.03 * big, peak: 0.36, filter: { type: 'bandpass', f: 1500, env: [[0.18, 450]], q: 0.6 }, shape: 'hard', drive: 2 });
  v.noise({ kind: 'grit', a: 0.001, d: 0.05 + 0.02 * big, peak: 0.26, filter: { type: 'bandpass', f: 1100, q: 0.8 }, shape: 'hard', drive: 1.4 });
  v.tone({ type: 'triangle', f: 320, f1: 70, glide: 0.12, a: 0.001, d: 0.06, peak: 0.28, shape: 'soft', drive: 1 });
  v.tone({ type: 'sine', f: 125, f1: 28, glide: 0.55 + 0.3 * big, a: 0.002, hold: 0.04, d: 0.24 + 0.14 * big, peak: 0.42, shape: 'soft', drive: 0.95 });
  v.noise({ kind: 'brown', a: 0.004, d: 0.26 + 0.2 * big, peak: 0.32, filter: { type: 'lowpass', f: 1000, env: [[0.45 + 0.3 * big, 110]], q: 0.8 } });
}

const R: Record<string, Recipe> = {
  // ------------------------------------------------------------------ battle
  pause: {
    vol: 0.72, wet: 0.12, jit: 0,
    fn: (v) => {
      v.tone({ type: 'triangle', f: 987.8, a: 0.002, hold: 0.04, d: 0.05, peak: 0.24 });
      v.tone({ type: 'triangle', f: 740, at: 0.075, a: 0.002, hold: 0.05, d: 0.08, peak: 0.24 });
      v.tone({ type: 'sine', f: 1975.5, a: 0.001, d: 0.03, peak: 0.06 });
    },
  },
  unpause: {
    vol: 0.68, wet: 0.12, jit: 0,
    fn: (v) => {
      v.tone({ type: 'triangle', f: 740, a: 0.002, hold: 0.04, d: 0.05, peak: 0.24 });
      v.tone({ type: 'triangle', f: 987.8, at: 0.075, a: 0.002, hold: 0.05, d: 0.08, peak: 0.24 });
      v.tone({ type: 'sine', f: 1975.5, at: 0.075, a: 0.001, d: 0.04, peak: 0.06 });
    },
  },
  koHit: {
    vol: 0.82, sat: true, wet: 0.3, jit: 0.03, duck: [0.6, 0.45],
    fn: (v) => koCrack(v, 0),
  },
  koHitFinal: {
    vol: 0.85, sat: true, wet: 0.42, jit: 0.02, duck: [0.75, 1.1],
    fn: (v) => {
      koCrack(v, 1);
      // Second, lower boom just after, and a long ring that hangs over the slow motion.
      v.tone({ type: 'sine', f: 70, f1: 26, glide: 0.9, at: 0.03, a: 0.004, hold: 0.06, d: 0.42, peak: 0.42, shape: 'soft', drive: 0.9 });
      v.tone({ type: 'sine', f: 1480, a: 0.003, d: 0.75, peak: 0.1 });
      v.tone({ type: 'sine', f: 1487, a: 0.003, d: 0.85, peak: 0.08 });
      v.tone({ type: 'sine', f: 2967, a: 0.002, d: 0.45, peak: 0.05 });
      v.tone({ type: 'sine', f: 4090, a: 0.002, d: 0.25, peak: 0.035 });
      v.noise({ kind: 'white', a: 0.002, d: 0.5, peak: 0.08, filter: { type: 'bandpass', f: 6000, q: 3 } });
    },
  },
  shieldHit: {
    vol: 1.9, wet: 0.08, jit: 0.05,
    fn: (v) => {
      v.tone({ type: 'sine', f: 430, f1: 250, glide: 0.08, a: 0.001, d: 0.05, peak: 0.36 });
      v.tone({ type: 'triangle', f: 860, f1: 640, glide: 0.06, a: 0.001, d: 0.03, peak: 0.12 });
      v.noise({ kind: 'pink', a: 0.001, d: 0.028, peak: 0.26, filter: { type: 'bandpass', f: 1700, q: 1.4 } });
    },
  },
  parry: {
    vol: 0.84, wet: 0.3, jit: 0.01,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.0004, d: 0.006, peak: 0.3, filter: { type: 'highpass', f: 4000 } });
      bell(v, 1760, [1, 2.0, 2.76, 4.07, 5.4], [0.22, 0.1, 0.12, 0.06, 0.04], 0.32);
      v.tone({ type: 'sine', f: 1200, f1: 3600, glide: 0.08, a: 0.002, d: 0.04, peak: 0.08 });
    },
  },
  shieldBreak: {
    vol: 1.6, sat: true, wet: 0.35, jit: 0.02, duck: [0.35, 0.3],
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.001, d: 0.11, peak: 0.32, filter: { type: 'highpass', f: 3200 } });
      v.noise({ kind: 'crackle', a: 0.001, d: 0.16, peak: 0.42, filter: { type: 'highpass', f: 2500 } });
      for (let i = 0; i < 12; i++) {
        v.tone({ type: 'sine', f: rnd(2500, 7500), at: rnd(0, 0.32) * (i / 12), a: 0.001, d: rnd(0.025, 0.07), peak: 0.08 * (1 - i / 15) });
      }
      v.tone({ type: 'sine', f: 110, f1: 40, glide: 0.25, a: 0.002, d: 0.12, peak: 0.5, shape: 'soft', drive: 0.8 });
      // Rising tone as the fighter is thrown upward.
      v.tone({ type: 'triangle', f: 300, f1: 1200, glide: 0.55, at: 0.06, a: 0.06, hold: 0.25, d: 0.15, peak: 0.12, filter: { type: 'lowpass', f: 3000 } });
    },
  },
  ko: {
    vol: 0.87, sat: true, wet: 0.42, jit: 0.03, duck: [0.55, 0.7],
    fn: (v) => {
      v.noise({ kind: 'pink', a: 0.12, d: 0.035, peak: 0.6, filter: { type: 'bandpass', f: 450, env: [[0.14, 3500]], q: 1.2 } });
      const B = 0.13;
      v.noise({ kind: 'white', at: B, a: 0.001, d: 0.05, peak: 0.42, filter: { type: 'highpass', f: 1500 } });
      // The blast: saturated mid-range noise that darkens as it fades.
      v.noise({ kind: 'white', at: B, a: 0.002, hold: 0.05, d: 0.12, peak: 0.34, filter: { type: 'bandpass', f: 1600, env: [[0.5, 300]], q: 0.5 }, shape: 'hard', drive: 2 });
      v.noise({ kind: 'brown', at: B, a: 0.004, d: 0.38, peak: 0.4, filter: { type: 'lowpass', f: 1900, env: [[0.8, 150]], q: 0.7 }, shape: 'soft', drive: 0.9 });
      v.tone({ type: 'triangle', at: B, f: 240, f1: 60, glide: 0.15, a: 0.002, d: 0.08, peak: 0.28, shape: 'soft', drive: 1 });
      v.tone({ type: 'sine', at: B, f: 88, f1: 28, glide: 0.8, a: 0.003, hold: 0.03, d: 0.32, peak: 0.4, shape: 'soft', drive: 1 });
      v.noise({ kind: 'crackle', at: B + 0.02, a: 0.01, d: 0.28, peak: 0.3, filter: { type: 'bandpass', f: 2200, q: 0.6 } });
    },
  },
  // A body thrown far away: a whistle that falls and fades.
  flung: {
    vol: 1.1, wet: 0.35, jit: 0.03,
    fn: (v) => {
      v.tone({ type: 'sine', f: 1500, f1: 420, glide: 0.7, a: 0.02, hold: 0.2, d: 0.5, peak: 0.13 });
      v.noise({ kind: 'white', a: 0.03, d: 0.5, peak: 0.14, filter: { type: 'bandpass', f: 2600, env: [[0.6, 500]], q: 2 } });
    },
  },
  twinkle: {
    vol: 1.2, wet: 0.5, jit: 0.02,
    fn: (v) => {
      bell(v, 2637, [1, 2, 3.01], [0.16, 0.07, 0.04], 0.5);
      v.tone({ type: 'sine', f: 3951, at: 0.05, a: 0.002, d: 0.3, peak: 0.08 });
    },
  },
  // A body against the screen: a flat thud and glass.
  smack: {
    vol: 2, sat: true, wet: 0.15, jit: 0.03,
    fn: (v) => {
      v.tone({ type: 'sine', f: 190, f1: 48, glide: 0.09, a: 0.001, d: 0.2, peak: 0.5 });
      v.noise({ kind: 'brown', a: 0.001, d: 0.09, peak: 0.5, filter: { type: 'lowpass', f: 1400, q: 1 } });
      for (const [f, at] of [[3100, 0.01], [4300, 0.03], [5200, 0.06], [3700, 0.1]]) v.tone({ type: 'sine', f, at, a: 0.001, d: 0.07, peak: 0.07 });
      v.noise({ kind: 'white', at: 0.01, a: 0.001, d: 0.16, peak: 0.16, filter: { type: 'highpass', f: 4200 } });
    },
  },
  jump: {
    vol: 3.1, wet: 0.04, jit: 0.05,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.012, d: 0.035, peak: 0.24, filter: { type: 'bandpass', f: 1200, env: [[0.08, 3500]], q: 1.2 } });
      v.tone({ type: 'sine', f: 280, f1: 580, glide: 0.07, a: 0.002, d: 0.03, peak: 0.16 });
    },
  },
  jump2: {
    vol: 2.35, wet: 0.08, jit: 0.05,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.03, d: 0.06, peak: 0.28, filter: { type: 'bandpass', f: 900, env: [[0.16, 4200]], q: 1.6 } });
      v.tone({ type: 'sine', f: 440, f1: 1050, glide: 0.12, a: 0.006, d: 0.04, peak: 0.11 });
    },
  },
  land: {
    vol: 3, sat: true, jit: 0.07,
    fn: (v) => {
      v.tone({ type: 'sine', f: 160, f1: 60, glide: 0.06, at: 0.003, a: 0.001, d: 0.035, peak: 0.2 });
      v.tone({ type: 'triangle', f: 330, f1: 120, glide: 0.04, a: 0.001, d: 0.025, peak: 0.25, shape: 'soft', drive: 0.8 });
      v.noise({ kind: 'pink', a: 0.001, d: 0.03, peak: 0.6, filter: { type: 'lowpass', f: 1400 } });
      v.noise({ kind: 'white', a: 0.001, d: 0.012, peak: 0.2, filter: { type: 'bandpass', f: 3000, q: 1 } });
    },
  },
  dash: {
    vol: 4.5, jit: 0.07,
    fn: (v) => {
      v.noise({ kind: 'pink', a: 0.004, d: 0.035, peak: 0.38, filter: { type: 'bandpass', f: 1500, env: [[0.06, 900]], q: 0.9 } });
      v.noise({ kind: 'grit', a: 0.002, d: 0.03, peak: 0.18, filter: { type: 'highpass', f: 2200 } });
    },
  },
  ledge: {
    vol: 1.6, jit: 0.04,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.0004, d: 0.004, peak: 0.3, filter: { type: 'bandpass', f: 2500, q: 2 } });
      v.tone({ type: 'triangle', f: 900, f1: 700, glide: 0.03, a: 0.001, d: 0.025, peak: 0.25 });
      v.tone({ type: 'sine', f: 1900, at: 0.035, a: 0.001, d: 0.02, peak: 0.12 });
      v.noise({ kind: 'white', at: 0.035, a: 0.0004, d: 0.004, peak: 0.2, filter: { type: 'bandpass', f: 3500, q: 2 } });
    },
  },
  tech: {
    vol: 1.24, wet: 0.1, jit: 0.04,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.02, d: 0.025, peak: 0.26, filter: { type: 'bandpass', f: 2000, env: [[0.06, 6000]], q: 1.4 } });
      v.tone({ type: 'square', f: 2400, at: 0.06, a: 0.0005, d: 0.012, peak: 0.08, filter: { type: 'lowpass', f: 5000 } });
      v.tone({ type: 'sine', f: 1568, at: 0.06, a: 0.001, d: 0.08, peak: 0.12 });
    },
  },
  grab: {
    vol: 2.1, sat: true, jit: 0.05,
    fn: (v) => {
      v.noise({ kind: 'pink', a: 0.002, d: 0.04, peak: 0.7, filter: { type: 'bandpass', f: 900, q: 0.8 } });
      v.tone({ type: 'triangle', f: 300, f1: 140, glide: 0.05, a: 0.001, d: 0.035, peak: 0.3 });
      v.noise({ kind: 'white', at: 0.01, a: 0.001, d: 0.02, peak: 0.25, filter: { type: 'highpass', f: 3000 } });
    },
  },
  throw: {
    vol: 3.05, sat: true, wet: 0.1, jit: 0.05,
    fn: (v) => {
      v.noise({ kind: 'pink', a: 0.05, d: 0.06, peak: 0.36, filter: { type: 'bandpass', f: 2600, env: [[0.2, 600]], q: 1.4 } });
      v.tone({ type: 'sine', f: 160, f1: 70, glide: 0.1, at: 0.04, a: 0.002, d: 0.06, peak: 0.26 });
    },
  },
  swingLight: { vol: 3.5, jit: 0.08, fn: (v) => whoosh(v, 0.09, 1900, 0.3) },
  swing: { vol: 4.5, jit: 0.07, fn: (v) => whoosh(v, 0.15, 1350, 0.36) },
  swingHeavy: {
    vol: 3.4, sat: true, jit: 0.06,
    fn: (v) => {
      whoosh(v, 0.26, 900, 0.4);
      v.noise({ kind: 'brown', a: 0.1, d: 0.08, peak: 0.3, filter: { type: 'lowpass', f: 350, env: [[0.15, 700]], q: 2 } });
    },
  },
  reflect: {
    vol: 1.2, wet: 0.25, jit: 0.02,
    fn: (v) => {
      v.tone({ type: 'sawtooth', f: 500, f1: 2400, glide: 0.1, a: 0.003, d: 0.06, peak: 0.12, filter: { type: 'bandpass', f: 1500, env: [[0.1, 4000]], q: 2 } });
      bell(v, 2093, [1, 2.4, 3.9], [0.15, 0.08, 0.05], 0.25);
      v.noise({ kind: 'white', a: 0.002, d: 0.05, peak: 0.15, filter: { type: 'highpass', f: 5000 } });
    },
  },
  respawn: {
    vol: 1.17, wet: 0.35, jit: 0,
    fn: (v) => {
      const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 24];
      steps.forEach((s, i) => v.tone({ type: 'sine', f: 523.25 * Math.pow(2, s / 12), at: i * 0.055, a: 0.004, d: 0.12, peak: 0.11 }));
      v.noise({ kind: 'white', a: 0.4, d: 0.15, peak: 0.12, filter: { type: 'bandpass', f: 2000, env: [[0.5, 9000]], q: 2 } });
      v.tone({ type: 'triangle', f: 261.6, f1: 523.25, glide: 0.5, a: 0.2, hold: 0.1, d: 0.2, peak: 0.1 });
    },
  },
  charge: {
    vol: 1.43, wet: 0.2, jit: 0.06,
    fn: (v) => {
      v.tone({ type: 'sine', f: rnd(3000, 5200), a: 0.002, d: 0.022, peak: 0.13 });
      v.tone({ type: 'sine', f: rnd(3600, 6400), at: 0.035, a: 0.002, d: 0.02, peak: 0.1 });
      v.noise({ kind: 'white', a: 0.003, d: 0.02, peak: 0.08, filter: { type: 'highpass', f: 7000 } });
    },
  },
  dodge: {
    vol: 1.8, jit: 0.06,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.025, d: 0.04, peak: 0.3, filter: { type: 'bandpass', f: 2500, env: [[0.08, 6000]], q: 1.5 } });
      v.tone({ type: 'sine', f: 900, f1: 1800, glide: 0.06, a: 0.005, d: 0.03, peak: 0.06 });
    },
  },
  counter: {
    wet: 0.3, jit: 0.01,
    fn: (v) => {
      bell(v, 1318.5, [1, 2.0, 3.0, 4.2], [0.18, 0.12, 0.06, 0.04], 0.4);
      v.noise({ kind: 'white', a: 0.03, d: 0.06, peak: 0.25, filter: { type: 'bandpass', f: 1500, env: [[0.12, 5000]], q: 1.5 } });
      v.tone({ type: 'sine', f: 180, f1: 80, glide: 0.1, a: 0.001, d: 0.06, peak: 0.25 });
    },
  },
  game: {
    vol: 1.9, sat: true, wet: 0.36, jit: 0, duck: [0.5, 1.2],
    fn: (v) => {
      // A big chord hit with a closing filter, a crash, and a boom.
      for (const m of [48, 55, 60, 64, 67, 72]) {
        v.tone({ type: 'sawtooth', f: mtof(m), detune: rnd(-8, 8), a: 0.004, hold: 0.06, d: 0.35, peak: 0.065, filter: { type: 'lowpass', f: 5000, env: [[0.7, 600]], q: 1 } });
      }
      v.noise({ kind: 'white', a: 0.002, d: 0.55, peak: 0.2, filter: { type: 'highpass', f: 5000 } });
      v.tone({ type: 'sine', f: 70, f1: 35, glide: 0.4, at: 0.004, a: 0.003, d: 0.25, peak: 0.3, shape: 'soft', drive: 0.8 });
    },
  },

  // ------------------------------------------------------------------ projectiles
  shoot_fireball: {
    vol: 1.8, sat: true, wet: 0.12, jit: 0.06,
    fn: (v) => {
      v.noise({ kind: 'brown', a: 0.01, d: 0.09, peak: 0.42, filter: { type: 'lowpass', f: 400, env: [[0.08, 2400]], q: 2 }, shape: 'soft', drive: 0.8 });
      v.noise({ kind: 'crackle', a: 0.005, d: 0.08, peak: 0.26, filter: { type: 'highpass', f: 1500 } });
      v.tone({ type: 'sine', f: 240, f1: 120, glide: 0.12, a: 0.002, d: 0.06, peak: 0.24 });
    },
  },
  shoot_laser: {
    vol: 1.22, wet: 0.12, jit: 0.03,
    fn: (v) => {
      v.tone({ type: 'square', f: 1900, f1: 280, glide: 0.16, a: 0.001, hold: 0.03, d: 0.07, peak: 0.12, filter: { type: 'lowpass', f: 4000 } });
      v.tone({ type: 'sawtooth', f: 2850, f1: 420, glide: 0.16, a: 0.001, d: 0.06, peak: 0.06, filter: { type: 'lowpass', f: 5000 } });
      v.tone({ type: 'sine', f: 3800, f1: 600, glide: 0.1, a: 0.001, d: 0.03, peak: 0.08 });
    },
  },
  shoot_rock: {
    vol: 1.04, sat: true, jit: 0.06,
    fn: (v) => {
      v.tone({ type: 'sine', f: 160, f1: 60, glide: 0.1, a: 0.001, d: 0.07, peak: 0.3, shape: 'soft', drive: 0.8 });
      v.tone({ type: 'triangle', f: 300, f1: 110, glide: 0.06, a: 0.001, d: 0.04, peak: 0.22, shape: 'soft', drive: 0.9 });
      v.noise({ kind: 'grit', a: 0.002, d: 0.07, peak: 0.36, filter: { type: 'bandpass', f: 900, q: 0.8 }, shape: 'hard', drive: 1.2 });
      v.noise({ kind: 'pink', a: 0.01, d: 0.05, peak: 0.2, filter: { type: 'bandpass', f: 700, env: [[0.1, 2000]], q: 1 } });
    },
  },
  shoot_wave: {
    vol: 1.88, wet: 0.2, jit: 0.04,
    fn: (v) => {
      v.tone({ type: 'triangle', f: 220, f1: 440, glide: 0.18, a: 0.02, hold: 0.06, d: 0.1, peak: 0.25, vib: [18, 60] });
      v.noise({ kind: 'pink', a: 0.06, d: 0.08, peak: 0.25, filter: { type: 'bandpass', f: 600, env: [[0.2, 2400]], q: 2.5 } });
    },
  },
  shoot_spark: {
    vol: 2.85, sat: true, wet: 0.12, jit: 0.05,
    fn: (v) => {
      v.tone({ type: 'sawtooth', f: 900, f1: 500, glide: 0.1, a: 0.001, hold: 0.03, d: 0.05, peak: 0.14, fm: { f: 61, depth: 400, type: 'square' }, filter: { type: 'bandpass', f: 2200, q: 0.9 } });
      v.noise({ kind: 'crackle', a: 0.001, d: 0.06, peak: 0.3, filter: { type: 'highpass', f: 3000 } });
    },
  },
  // TWENTY's rifle: a hard crack, a short thump behind it, and the case that falls.
  shoot_bullet: {
    vol: 1.5, sat: true, wet: 0.16, jit: 0.06,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.0004, d: 0.018, peak: 0.42, filter: { type: 'bandpass', f: 2600, q: 0.7 }, shape: 'hard', drive: 1.4 });
      v.tone({ type: 'triangle', f: 420, f1: 80, glide: 0.04, a: 0.0006, d: 0.04, peak: 0.34, shape: 'soft', drive: 1 });
      v.noise({ kind: 'brown', at: 0.006, a: 0.002, d: 0.08, peak: 0.24, filter: { type: 'lowpass', f: 900, env: [[0.12, 200]], q: 0.9 } });
      bell(v, 4300, [1, 2.4], [0.03, 0.02], 0.05, { at: 0.13 });
    },
  },
  // GLYPH's letters: three dry strokes of a typewriter and a breath of air.
  shoot_letter: {
    vol: 1.9, wet: 0.1, jit: 0.08,
    fn: (v) => {
      for (let i = 0; i < 3; i++) {
        v.noise({ kind: 'white', at: i * 0.028, a: 0.0004, d: 0.012, peak: 0.34, filter: { type: 'bandpass', f: 3400 - i * 500, q: 1.6 } });
        v.tone({ type: 'triangle', at: i * 0.028, f: 520 - i * 70, f1: 210, glide: 0.02, a: 0.0006, d: 0.018, peak: 0.16 });
      }
      whoosh(v, 0.1, 1900, 0.14);
    },
  },
  // POCKET's antenna: a warm chirp between two stations, with a little static.
  shoot_radio: {
    vol: 1.15, wet: 0.18, jit: 0.03,
    fn: (v) => {
      v.tone({ type: 'sine', f: 620, f1: 1240, glide: 0.09, a: 0.004, hold: 0.05, d: 0.12, peak: 0.2, vib: [26, 70] });
      v.tone({ type: 'triangle', f: 310, f1: 620, glide: 0.09, a: 0.004, hold: 0.04, d: 0.09, peak: 0.14 });
      v.noise({ kind: 'pink', a: 0.004, d: 0.07, peak: 0.16, filter: { type: 'bandpass', f: 1800, env: [[0.12, 3200]], q: 3 } });
    },
  },
  // CIRRUS blows: air only.
  shoot_breath: {
    vol: 2.2, wet: 0.14, jit: 0.07,
    fn: (v) => {
      v.noise({ kind: 'pink', a: 0.012, d: 0.1, peak: 0.36, filter: { type: 'bandpass', f: 900, env: [[0.05, 2300], [0.2, 700]], q: 1.3 } });
      v.noise({ kind: 'white', a: 0.02, d: 0.05, peak: 0.08, filter: { type: 'highpass', f: 5200 } });
    },
  },
  shoot_blade: {
    vol: 1.48, wet: 0.2, jit: 0.04,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.02, d: 0.05, peak: 0.3, filter: { type: 'bandpass', f: 3000, env: [[0.08, 8000]], q: 2 } });
      bell(v, 2637, [1, 2.76, 5.4], [0.1, 0.05, 0.03], 0.2);
    },
  },

  // ------------------------------------------------------------------ move cues
  fire: {
    vol: 1.45, sat: true, wet: 0.15, jit: 0.06,
    fn: (v) => {
      v.noise({ kind: 'brown', a: 0.03, d: 0.12, peak: 0.42, filter: { type: 'lowpass', f: 300, env: [[0.12, 2600], [0.4, 900]], q: 3 }, shape: 'soft', drive: 0.85 });
      v.noise({ kind: 'crackle', a: 0.01, d: 0.12, peak: 0.3, filter: { type: 'highpass', f: 1400 } });
    },
  },
  whirl: {
    vol: 4.0, wet: 0.12, jit: 0.04,
    fn: (v) => {
      v.noise({ kind: 'pink', a: 0.08, hold: 0.18, d: 0.08, peak: 0.34, filter: { type: 'bandpass', f: 1300, q: 2.2, lfo: [9, 700] }, am: [9, 0.6] });
    },
  },
  elec: {
    vol: 1.29, wet: 0.12, jit: 0.04,
    fn: (v) => {
      v.tone({ type: 'sawtooth', f: 110, a: 0.005, hold: 0.18, d: 0.07, peak: 0.24, fm: { f: 47, depth: 300, type: 'square' }, filter: { type: 'bandpass', f: 1200, env: [[0.3, 2800]], q: 1 }, shape: 'hard', drive: 0.6 });
      v.noise({ kind: 'crackle', a: 0.002, hold: 0.12, d: 0.06, peak: 0.28, filter: { type: 'highpass', f: 3500 } });
    },
  },
  zap: {
    vol: 2.0, wet: 0.1, jit: 0.05,
    fn: (v) => {
      v.tone({ type: 'square', f: 3000, f1: 380, glide: 0.08, a: 0.001, d: 0.04, peak: 0.14, filter: { type: 'lowpass', f: 6000 } });
      v.noise({ kind: 'crackle', a: 0.001, d: 0.04, peak: 0.3, filter: { type: 'highpass', f: 2500 } });
    },
  },
  slash: {
    vol: 2.45, wet: 0.12, jit: 0.05,
    fn: (v) => {
      whoosh(v, 0.12, 2400, 0.3);
      bell(v, 2900, [1, 2.76], [0.06, 0.03], 0.12, { at: 0.05 });
    },
  },
  swordSwing: {
    vol: 1.72, wet: 0.15, jit: 0.04,
    fn: (v) => {
      whoosh(v, 0.16, 2000, 0.34);
      bell(v, 2350, [1, 2.76, 5.4], [0.09, 0.05, 0.025], 0.22, { at: 0.04 });
    },
  },
  tipper: {
    vol: 0.94, wet: 0.3, jit: 0.01,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.0004, d: 0.008, peak: 0.35, filter: { type: 'highpass', f: 3000 } });
      bell(v, 2637, [1, 2.0, 2.76, 4.07], [0.22, 0.1, 0.1, 0.05], 0.35);
    },
  },
  stomp: {
    vol: 1.17, sat: true, jit: 0.05,
    fn: (v) => {
      v.tone({ type: 'sine', f: 120, f1: 40, glide: 0.12, a: 0.001, d: 0.09, peak: 0.4, shape: 'soft', drive: 0.9 });
      v.tone({ type: 'triangle', f: 280, f1: 80, glide: 0.08, a: 0.001, d: 0.05, peak: 0.3, shape: 'soft', drive: 1 });
      v.noise({ kind: 'grit', a: 0.001, d: 0.06, peak: 0.35, filter: { type: 'lowpass', f: 2200 }, shape: 'hard', drive: 1.2 });
    },
  },
  quake: {
    vol: 1.38, sat: true, wet: 0.2, jit: 0.03, duck: [0.3, 0.6],
    fn: (v) => {
      v.noise({ kind: 'brown', a: 0.03, hold: 0.25, d: 0.25, peak: 0.45, filter: { type: 'lowpass', f: 260, q: 2, lfo: [7, 80] }, shape: 'soft', drive: 0.9 });
      v.tone({ type: 'sine', f: 55, f1: 38, glide: 0.8, a: 0.02, hold: 0.2, d: 0.2, peak: 0.3, am: [11, 0.5] });
      v.noise({ kind: 'grit', a: 0.03, hold: 0.25, d: 0.2, peak: 0.3, filter: { type: 'bandpass', f: 500, q: 0.8 }, shape: 'hard', drive: 1.2, am: [9, 0.6] });
      v.noise({ kind: 'crackle', a: 0.05, hold: 0.2, d: 0.15, peak: 0.3, filter: { type: 'bandpass', f: 1200, q: 0.7 } });
    },
  },
  boom: {
    vol: 1.5, sat: true, wet: 0.25, jit: 0.05, duck: [0.25, 0.5],
    fn: (v) => {
      v.tone({ type: 'sine', f: 90, f1: 32, glide: 0.35, a: 0.002, d: 0.3, peak: 0.45, shape: 'soft', drive: 0.9 });
      v.noise({ kind: 'brown', a: 0.005, hold: 0.06, d: 0.35, peak: 0.5, filter: { type: 'lowpass', f: 1800, env: [[0.3, 300]], q: 1 }, shape: 'soft', drive: 0.9 });
      v.noise({ kind: 'crackle', a: 0.01, d: 0.25, peak: 0.3, filter: { type: 'highpass', f: 1200 } });
    },
  },
  roar: {
    vol: 4.57, sat: true, wet: 0.2, jit: 0.04,
    fn: (v) => {
      // A growling buzz shaped by two vowel-like filters, with a throaty rasp.
      const o = { type: 'sawtooth' as const, f: 95, f1: 80, glide: 0.6, a: 0.05, hold: 0.3, d: 0.12, vib: [6, 40] as const, am: [23, 0.4] as const };
      v.tone({ ...o, peak: 0.3, filter: { type: 'bandpass', f: 700, q: 3 } });
      v.tone({ ...o, detune: 15, peak: 0.22, filter: { type: 'bandpass', f: 1150, q: 4 } });
      v.noise({ kind: 'pink', a: 0.06, hold: 0.25, d: 0.1, peak: 0.2, filter: { type: 'bandpass', f: 900, q: 1.5 }, am: [23, 0.5] });
    },
  },
  boost: {
    vol: 2.1, wet: 0.12, jit: 0.04,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.03, hold: 0.08, d: 0.08, peak: 0.32, filter: { type: 'bandpass', f: 500, env: [[0.25, 3200]], q: 1.4 } });
      v.tone({ type: 'sawtooth', f: 150, f1: 420, glide: 0.25, a: 0.01, hold: 0.06, d: 0.06, peak: 0.12, filter: { type: 'lowpass', f: 1800 } });
    },
  },
  spin: {
    vol: 5.6, wet: 0.1, jit: 0.05,
    fn: (v) => {
      v.noise({ kind: 'pink', a: 0.04, hold: 0.12, d: 0.05, peak: 0.32, filter: { type: 'bandpass', f: 1800, q: 2.5, lfo: [14, 900] }, am: [14, 0.6] });
    },
  },
  clang: {
    vol: 0.87, wet: 0.22, jit: 0.04,
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.0004, d: 0.008, peak: 0.35, filter: { type: 'bandpass', f: 3000, q: 1 } });
      bell(v, 620, [1, 2.31, 3.98, 5.43, 7.1], [0.2, 0.16, 0.12, 0.07, 0.04], 0.32);
    },
  },

  // ------------------------------------------------------------------ menus
  menuMove: {
    vol: 2.7, jit: 0,
    fn: (v) => {
      v.tone({ type: 'triangle', f: 1318.5, a: 0.001, d: 0.018, peak: 0.2 });
      v.tone({ type: 'sine', f: 2637, a: 0.001, d: 0.01, peak: 0.05 });
    },
  },
  menuSelect: {
    wet: 0.15, jit: 0,
    fn: (v) => {
      v.tone({ type: 'square', f: 880, a: 0.002, hold: 0.03, d: 0.04, peak: 0.1, filter: { type: 'lowpass', f: 3500 } });
      v.tone({ type: 'square', f: 1318.5, at: 0.06, a: 0.002, hold: 0.03, d: 0.08, peak: 0.1, filter: { type: 'lowpass', f: 4000 } });
      v.tone({ type: 'sine', f: 2637, at: 0.06, a: 0.001, d: 0.1, peak: 0.06 });
    },
  },
  menuBack: {
    vol: 1.05, wet: 0.08, jit: 0,
    fn: (v) => {
      v.tone({ type: 'triangle', f: 660, a: 0.002, hold: 0.02, d: 0.04, peak: 0.22 });
      v.tone({ type: 'triangle', f: 440, at: 0.05, a: 0.002, hold: 0.02, d: 0.06, peak: 0.22 });
    },
  },
  menuStart: {
    vol: 1.41, sat: true, wet: 0.35, jit: 0, duck: [0.4, 0.6],
    fn: (v) => {
      v.noise({ kind: 'white', a: 0.35, d: 0.1, peak: 0.28, filter: { type: 'bandpass', f: 300, env: [[0.4, 7000]], q: 1.2 } });
      for (const s of [0, 4, 7, 12]) {
        v.tone({ type: 'sawtooth', f: 293.66 * Math.pow(2, s / 12), detune: rnd(-6, 6), a: 0.3, hold: 0.08, d: 0.18, peak: 0.05, filter: { type: 'lowpass', f: 400, env: [[0.4, 6000]] } });
      }
      v.tone({ type: 'sine', f: 110, f1: 40, glide: 0.3, at: 0.38, a: 0.002, d: 0.18, peak: 0.48, shape: 'soft', drive: 0.8 });
      v.noise({ kind: 'white', at: 0.38, a: 0.001, d: 0.25, peak: 0.22, filter: { type: 'highpass', f: 4000 } });
    },
  },
  ready: {
    vol: 2.1, sat: true, wet: 0.3, jit: 0, duck: [0.45, 0.8],
    fn: (v) => {
      [0, 7, 12, 16].forEach((s, i) => v.tone({ type: 'square', f: 392 * Math.pow(2, s / 12), at: i * 0.06, a: 0.002, d: 0.05, peak: 0.08, filter: { type: 'lowpass', f: 4000 } }));
      const at = 0.26;
      for (const m of [43, 50, 55, 59, 62, 67]) {
        v.tone({ type: 'sawtooth', f: mtof(m), at, detune: rnd(-6, 6), a: 0.005, hold: 0.08, d: 0.3, peak: 0.06, filter: { type: 'lowpass', f: 4500, env: [[0.5, 900]] } });
      }
      v.tone({ type: 'sine', f: 98, f1: 49, glide: 0.2, at, a: 0.002, d: 0.15, peak: 0.4 });
      v.noise({ kind: 'white', at, a: 0.001, d: 0.3, peak: 0.16, filter: { type: 'highpass', f: 5000 } });
    },
  },
  cursor: {
    vol: 0.65, jit: 0,
    fn: (v) => v.tone({ type: 'triangle', f: 2400, a: 0.001, d: 0.018, peak: 0.25 }),
  },
};

/** Unknown names: a soft blip, so a typo is audible but never breaks anything. */
const FALLBACK: Recipe = {
  jit: 0,
  fn: (v) => v.tone({ type: 'sine', f: 660, a: 0.002, d: 0.04, peak: 0.12 }),
};

export const SFX_NAMES: readonly string[] = Object.keys(R);

export function playSfx(e: Engine, name: string, o: SfxOpts = {}): void {
  const r = R[name] ?? FALLBACK;
  const jit = r.jit ?? 0.03;
  const pitch = clamp(o.pitch ?? 1, 0.25, 4) * (1 + (Math.random() * 2 - 1) * jit);
  // A saturated sound takes its trim in front of the saturator; the caller's volume always comes after.
  const trim = r.vol ?? 1;
  const vol = (o.vol ?? 1) * (r.sat ? 1 : trim);
  if (!(vol > 0)) return;
  const v = e.sfxVoice({ vol, pan: o.pan, pitch, wet: r.wet ?? 0.05, sat: r.sat, pre: r.sat ? trim : 1 });
  if (!v) return;
  r.fn(v);
  v.done();
  if (r.duck) e.duck(r.duck[0], r.duck[1]);
}

/**
 * The hit sound. Light hits are a tight snap and a small thump; at 15% and up the thump gets lower
 * and longer and a distorted crunch joins in. `strong` (a big launch) adds a deep boom. The element
 * adds its own layer, and a small random pitch change keeps repeated hits from sounding the same.
 */
export function playHit(e: Engine, dmg: number, fx: HitEffect, strong: boolean, pan: number, volMul = 1): void {
  const k = clamp((dmg - 2) / 16, 0, 1);
  const L = (a: number, b: number) => a + (b - a) * k;
  const v = e.sfxVoice({
    vol: L(0.75, 1) * volMul,
    pan,
    pitch: 1 + (Math.random() * 2 - 1) * 0.05,
    wet: L(0.03, 0.12) + (strong ? 0.1 : 0),
    sat: true,
  });
  if (!v) return;
  // Snap: the very first instant of the hit.
  v.noise({ kind: 'white', a: 0.0003, d: L(0.005, 0.01), peak: L(0.36, 0.34), filter: { type: 'highpass', f: L(3200, 2000), q: 0.7 } });
  // Smack: a saturated band of noise, the "pak" that carries the hit on any speaker.
  v.noise({ kind: 'white', a: 0.0005, d: L(0.02, 0.035), peak: L(0.42, 0.38), filter: { type: 'bandpass', f: L(2000, 1100), q: 0.9 }, shape: 'hard', drive: L(1.6, 2) });
  // Punch: a tone dropping fast through the low mids. The lower layers start a few
  // milliseconds late (too short to hear) so their peaks do not pile up on the snap.
  v.tone({ type: 'triangle', at: 0.002, f: L(620, 360), f1: L(170, 85), glide: L(0.03, 0.06), a: 0.0006, d: L(0.024, 0.045), peak: 0.36, shape: 'soft', drive: 0.9 });
  // Body: the low thump, longer and deeper as damage goes up.
  v.tone({ type: 'sine', at: 0.004, f: L(170, 120), f1: L(75, 42), glide: L(0.05, 0.12), a: 0.001, hold: L(0, 0.015), d: L(0.03, 0.085), peak: L(0.18, 0.3), shape: 'soft', drive: 0.8 });
  // Crunch: heavier hits get a distorted, gritty middle.
  if (k > 0.25) v.noise({ kind: 'grit', at: 0.003, a: 0.001, d: L(0.025, 0.07), peak: (k - 0.25) * 0.45, filter: { type: 'bandpass', f: L(1300, 750), q: 0.7 }, shape: 'hard', drive: 1.5 });
  if (strong) {
    // Big launch: a deep boom, a low-mid thud you can hear on small speakers, rumble, and an air crack.
    v.tone({ type: 'sine', at: 0.008, f: 110, f1: 32, glide: 0.4, a: 0.003, hold: 0.02, d: 0.2, peak: 0.34, shape: 'soft', drive: 1 });
    v.tone({ type: 'triangle', at: 0.005, f: 260, f1: 70, glide: 0.12, a: 0.002, d: 0.06, peak: 0.22, shape: 'soft', drive: 1 });
    v.noise({ kind: 'brown', at: 0.006, a: 0.004, d: 0.17, peak: 0.24, filter: { type: 'lowpass', f: 1200, env: [[0.3, 120]], q: 1 } });
    v.noise({ kind: 'white', at: 0.012, a: 0.001, d: 0.035, peak: 0.16, filter: { type: 'highpass', f: 4500 } });
  }
  switch (fx) {
    case 'fire':
      v.noise({ kind: 'crackle', a: 0.004, d: L(0.07, 0.15), peak: L(0.3, 0.4), filter: { type: 'highpass', f: 1200 } });
      v.noise({ kind: 'brown', a: 0.01, d: L(0.05, 0.12), peak: L(0.18, 0.3), filter: { type: 'lowpass', f: 500, env: [[0.08, 2600], [0.3, 700]], q: 3 }, shape: 'soft', drive: 0.7 });
      break;
    case 'elec':
      v.tone({ type: 'sawtooth', f: L(140, 95), a: 0.001, hold: L(0.03, 0.08), d: L(0.04, 0.08), peak: L(0.2, 0.28), fm: { f: 53, depth: 260, type: 'square' }, filter: { type: 'bandpass', f: 2200, q: 0.8 }, shape: 'hard', drive: 0.7 });
      v.noise({ kind: 'crackle', a: 0.001, d: L(0.05, 0.1), peak: 0.28, filter: { type: 'highpass', f: 3500 } });
      break;
    case 'slash':
      v.noise({ kind: 'white', a: 0.001, d: 0.03, peak: 0.24, filter: { type: 'bandpass', f: 7000, env: [[0.06, 3000]], q: 1.5 } });
      bell(v, L(2300, 1500), [1, 2.76, 5.4, 8.93], [0.12, 0.08, 0.05, 0.03], L(0.12, 0.3));
      break;
    case 'dark':
      v.tone({ type: 'sawtooth', f: 58, a: 0.004, hold: 0.04, d: L(0.08, 0.16), peak: L(0.18, 0.28), filter: { type: 'lowpass', f: 900, env: [[0.2, 200]], q: 6 }, shape: 'soft', drive: 0.8 });
      v.tone({ type: 'sawtooth', f: 61.5, a: 0.004, hold: 0.04, d: L(0.08, 0.16), peak: L(0.14, 0.2), filter: { type: 'lowpass', f: 700, env: [[0.2, 180]], q: 4 } });
      v.noise({ kind: 'pink', a: 0.02, d: 0.08, peak: 0.16, filter: { type: 'bandpass', f: 500, env: [[0.2, 150]], q: 3 } });
      break;
    case 'ice':
      for (let i = 0; i < 4; i++) v.tone({ type: 'sine', f: rnd(2400, 6000), at: i * 0.018 + rnd(0, 0.01), a: 0.001, d: rnd(0.035, 0.08), peak: 0.1 });
      v.noise({ kind: 'white', a: 0.001, d: 0.04, peak: 0.15, filter: { type: 'highpass', f: 7500 } });
      break;
    case 'rock':
      v.noise({ kind: 'grit', a: 0.001, d: L(0.05, 0.1), peak: L(0.28, 0.4), filter: { type: 'bandpass', f: 800, q: 0.7 }, shape: 'hard', drive: 0.9 });
      v.tone({ type: 'sine', f: 85, f1: 40, glide: 0.1, a: 0.001, d: 0.07, peak: 0.28, shape: 'soft', drive: 0.8 });
      break;
    case 'wind':
      v.noise({ kind: 'pink', a: 0.02, d: L(0.07, 0.13), peak: L(0.28, 0.36), filter: { type: 'bandpass', f: 2600, env: [[0.25, 600]], q: 1.4 } });
      break;
    default:
      break;
  }
  v.done();
  // Dip the music under medium and heavy hits so they cut through; light jabs leave it alone.
  if (strong) e.duck(0.35, 0.25);
  else if (k > 0.3) e.duck(0.08 + 0.2 * k, 0.06 + 0.1 * k);
}
