// Music notation helpers: note names, chord symbols, and a Score (a grid of 16th-note steps that
// holds which instrument plays which notes on each step).

/** One note event. `n` holds MIDI note numbers (60 = middle C); drums use [0]. `d` is the length in steps. */
export interface Ev {
  i: string;
  n: readonly number[];
  d: number;
  v: number;
}

/** Drum pattern letters: X accent, x normal, o soft, g ghost (very soft). */
const VEL: Readonly<Record<string, number>> = { X: 1, x: 0.8, o: 0.5, g: 0.3 };

const LETTER: Readonly<Record<string, number>> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "c4" -> 60, "f#5" -> 78, "bb4" -> 70. */
export function note(name: string): number {
  const s = name.toLowerCase();
  let pc = LETTER[s[0]] ?? 0;
  let i = 1;
  if (s[i] === '#') {
    pc++;
    i++;
  } else if (s[i] === 'b' && i + 1 < s.length) {
    pc--;
    i++;
  }
  return (Number(s.slice(i)) + 1) * 12 + pc;
}

const QUALITY: Readonly<Record<string, readonly number[]>> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  '7': [0, 4, 7, 10],
  '9': [0, 4, 7, 10, 14],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  maj7: [0, 4, 7, 11],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  add9: [0, 4, 7, 14],
  dim: [0, 3, 6],
};

/** "F#m7" -> { root: 6, iv: [0, 3, 7, 10] }. Root is a pitch class (0 = C). */
export function chord(sym: string): { root: number; iv: readonly number[] } {
  const m = /^([A-G])([#b]?)(.*)$/.exec(sym);
  if (!m) return { root: 0, iv: QUALITY[''] };
  const root = (LETTER[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  return { root, iv: QUALITY[m[3]] ?? QUALITY[''] };
}

const up = (x: number, lo: number): number => lo + ((((x - lo) % 12) + 12) % 12);

/** The chord's root in the octave starting at `lo`. */
export function bassOf(sym: string, lo = 36): number {
  return up(chord(sym).root, lo);
}

/** Chord notes stacked up from `lo`, with anything at or above `hi` dropped an octave. */
export function voicing(sym: string, lo: number, hi = lo + 19, rootless = false): number[] {
  const c = chord(sym);
  const base = up(c.root, lo);
  let ns = c.iv.map((i) => base + i);
  if (rootless && ns.length >= 4) ns = ns.slice(1);
  ns = ns.map((n) => (n >= hi && n - 12 >= lo ? n - 12 : n));
  return [...new Set(ns)].sort((a, b) => a - b);
}

/** Four notes for arpeggios: root, two more chord notes, root an octave up (and the third above that). */
export function arpTones(sym: string, lo: number): number[] {
  const c = chord(sym);
  const base = up(c.root, lo);
  const third = c.iv[1] ?? 4;
  return [base, base + third, base + (c.iv[2] ?? 7), base + 12, base + 12 + third];
}

const SCALES: Readonly<Record<string, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

/** Pitch classes of a scale. */
export function scale(root: number, kind: 'major' | 'minor' | 'harmonic'): number[] {
  return SCALES[kind].map((i) => (root + i) % 12);
}

/** The note two scale steps below (a third below, in key): the classic twin-guitar harmony. */
export function thirdBelow(m: number, sc: readonly number[]): number {
  let x = m;
  let steps = 0;
  for (let guard = 0; steps < 2 && guard < 12; guard++) {
    x--;
    if (sc.includes(((x % 12) + 12) % 12)) steps++;
  }
  return x;
}

export interface LineOpts {
  vel?: number;
  /** Transpose by semitones. */
  tr?: number;
  /** Tokens are semitone offsets from this note instead of note names. */
  rel?: number;
  /** Note length as a share of the written length (below 1 = shorter, choppier notes). */
  legato?: number;
  /** Change each note; gets the note and its bar. */
  map?: (m: number, bar: number) => number;
}

/**
 * A loop of bars, 16 steps each, plus an optional intro that plays once.
 * Bar numbers count from the start of the intro.
 */
export class Score {
  /** Intro length in steps. */
  readonly intro: number;
  /** Loop length in steps. */
  readonly loop: number;
  readonly steps: Ev[][];

  constructor(introBars: number, loopBars: number) {
    this.intro = introBars * 16;
    this.loop = loopBars * 16;
    this.steps = [];
    for (let i = 0; i < this.intro + this.loop; i++) this.steps.push([]);
  }

  add(bar: number, step: number, i: string, n: number | readonly number[], d: number, v = 1): void {
    const row = this.steps[bar * 16 + step];
    if (!row || !(v > 0)) return;
    row.push({ i, n: typeof n === 'number' ? [n] : n, d, v });
  }

  /** Drum patterns for one bar: { kick: 'x...x...x...x...' }. */
  drums(bar: number, pats: Readonly<Record<string, string>>, vel = 1): void {
    for (const inst in pats) {
      const p = pats[inst];
      for (let s = 0; s < 16 && s < p.length; s++) {
        const v = VEL[p[s]];
        if (v) this.add(bar, s, inst, 0, 1, v * vel);
      }
    }
  }

  /** A run of notes from `bar`: "e5:2 r:2 g5:4" (name:length[:velocity], r = rest). */
  line(bar: number, i: string, tokens: string | readonly string[], o: LineOpts = {}): void {
    const text = typeof tokens === 'string' ? tokens : tokens.join(' ');
    let pos = bar * 16;
    for (const tok of text.trim().split(/\s+/)) {
      if (!tok) continue;
      const [name, ds, vs] = tok.split(':');
      const d = Number(ds) || 1;
      if (name !== 'r') {
        let m = (o.rel !== undefined ? o.rel + Number(name) : note(name)) + (o.tr ?? 0);
        if (o.map) m = o.map(m, Math.floor(pos / 16));
        this.add(0, pos, i, m, d * (o.legato ?? 1), (vs ? Number(vs) : 1) * (o.vel ?? 1));
      }
      pos += d;
    }
  }

  /** Arpeggio over one bar: `pat` indexes into `tones`, one note every `every` steps. */
  arp(bar: number, i: string, tones: readonly number[], pat: readonly number[], every = 1, vel = 1, len = 1): void {
    for (let s = 0, k = 0; s < 16; s += every, k++) {
      this.add(bar, s, i, tones[pat[k % pat.length] % tones.length], len, vel * (s % 4 === 0 ? 1 : 0.72));
    }
  }

  /** A drum roll that gets louder: hits every `every` steps from `from` to `to`. */
  roll(bar: number, i: string, from: number, to: number, every: number, v0: number, v1: number): void {
    const n = Math.max(1, Math.floor((to - from) / every));
    for (let k = 0, s = from; s < to; s += every, k++) this.add(bar, s, i, 0, 1, v0 + ((v1 - v0) * k) / n);
  }
}
