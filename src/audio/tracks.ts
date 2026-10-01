// The six music tracks, written as scores. Each track is a loop of 32 bars (results: a 2-bar fanfare
// that plays once, then an 8-bar loop) with sections, drum fills and a lead melody, so it does not
// sound like a short repeating loop.
import type { TrackId } from './index.ts';
import type { Inst, Kit } from './instruments.ts';
import { Score, arpTones, bassOf, scale, thirdBelow, voicing } from './score.ts';

export interface TrackDef {
  bpm: number;
  /** Push every second 16th note late by this share of a step (swing feel). */
  swing?: number;
  /** Level of the whole track, set so every track peaks at about the same level. */
  gain: number;
  /** Fade-in seconds when nothing else was playing. */
  fadeIn?: number;
  /** Echo: time in beats, feedback amount, and how dark the repeats get (lowpass Hz). */
  delay?: { beats: number; fb: number; lp?: number };
  kit(k: Kit): Record<string, Inst>;
  build(): Score;
}

/** Hits for each 8th note of a bar. */
function eighths(s: Score, bar: number, i: string, n: number, len: number, accent = 1, off = 0.75): void {
  for (let st = 0; st < 16; st += 2) s.add(bar, st, i, n, len, st % 4 === 0 ? accent : off);
}

// ---------------------------------------------------------------------------------------- menu
// Upbeat and catchy, D major, 128 BPM: four-on-the-floor drums, bouncing octave bass, bright arps.

const MENU_A = [
  'f#5:3 e5:1 d5:2 e5:2 f#5:4 a5:4',
  'e5:3 d5:1 c#5:2 d5:2 e5:4 r:4',
  'd5:3 c#5:1 b4:2 c#5:2 d5:4 f#5:4',
  'g5:4 f#5:2 e5:2 d5:4 b4:4',
  'f#5:3 e5:1 d5:2 e5:2 f#5:4 a5:4',
  'b5:3 a5:1 g5:2 f#5:2 e5:4 c#5:4',
  'd5:2 e5:2 f#5:2 g5:2 b5:4 a5:2 g5:2',
  'a5:6 g5:2 f#5:2 e5:2 c#5:2 e5:2',
];
const MENU_B = [
  'b5:4 a5:2 b5:2 d6:4 b5:4',
  'a5:4 g5:2 a5:2 b5:4 g5:4',
  'f#5:4 e5:2 f#5:2 a5:4 f#5:4',
  'e5:6 f#5:2 e5:4 c#5:4',
  'b5:4 a5:2 b5:2 d6:4 e6:4',
  'd6:4 b5:2 a5:2 g5:4 b5:4',
  'a5:2 g5:2 f#5:2 e5:2 g5:4 f#5:2 e5:2',
  'e5:8 r:2 a4:2 c#5:2 e5:2',
];

const menu: TrackDef = {
  bpm: 128,
  gain: 0.5,
  delay: { beats: 0.75, fb: 0.3 },
  kit: (k) => ({
    kick: k.kick({ f0: 145, f1: 50, d: 0.1, click: 0.18, lvl: 0.85 }),
    clap: k.clap({ lvl: 0.4, rev: 0.22 }),
    snare: k.snare({ lvl: 0.4, rev: 0.15 }),
    hat: k.hat({ d: 0.016, lvl: 0.12, pan: 0.2 }),
    ohat: k.hat({ d: 0.08, lvl: 0.1, pan: 0.2 }),
    crash: k.crash({ lvl: 0.18 }),
    bass: k.bass({ wave: 'sawtooth', cut: 380, env: 1600, fd: 0.09, q: 5, sub: 0.35, lvl: 0.42 }),
    arp: k.pluck({ wave: 'square', cut: 2600, d: 0.07, lvl: 0.09, dly: 0.3, pan: 0.35 }),
    pad: k.pad({ wave: 'sawtooth', cut: 2000, a: 0.1, r: 0.35, lvl: 0.06, rev: 0.3 }),
    lead: k.lead({ wave: 'square', wave2: 'sawtooth', cut: 3800, lvl: 0.15, rev: 0.12, dly: 0.2 }),
    bell: k.bell({ lvl: 0.07, dly: 0.25, rev: 0.2 }),
    riser: k.riser({ lvl: 0.12 }),
  }),
  build() {
    const s = new Score(0, 32);
    const A = ['D', 'A', 'Bm', 'G', 'D', 'A', 'G', 'A'];
    const B = ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'Em7', 'A'];
    const prog = [...A, ...B, ...A, ...B];
    const bounce = '0:1 r:1 12:1 r:1 0:1 r:1 12:1 r:1 0:1 r:1 12:1 r:1 0:1 r:1 12:1 12:1';
    const arpPat = [0, 1, 2, 3, 1, 2, 3, 2];
    for (let b = 0; b < 32; b++) {
      const ch = prog[b];
      const sec = b >> 3;
      const end = (b & 7) === 7;
      const root = bassOf(ch);
      const tones = arpTones(ch, 62);
      if (sec === 0 || sec === 2) {
        s.drums(b, { kick: 'x...x...x...x...', clap: end ? '....x.......x.xx' : '....x.......x...', hat: 'xo.oxo.oxo.oxo.o', ohat: '..x...x...x...x.' });
        s.line(b, 'bass', bounce, { rel: root });
        s.arp(b, 'arp', tones, arpPat);
        if (sec === 2) s.add(b, 0, 'pad', voicing(ch, 57, 74), 16, 0.6);
      } else if (sec === 1) {
        s.drums(b, { kick: 'x...x...x...x...', clap: end ? '....x.......xxXX' : '....x.......x...', hat: 'xoxoxoxoxoxoxoxo', ohat: '..x...x...x...x.' });
        s.line(b, 'bass', '0:2 r:1 0:1 r:2 0:2 r:2 7:2 r:1 12:1 r:2', { rel: root });
        s.arp(b, 'arp', tones, [0, 2, 1, 3], 2, 0.9, 2);
        s.add(b, 0, 'pad', voicing(ch, 57, 74), 16, 1);
      } else if (b < 28) {
        // Breakdown: no kick, the pad and arp carry it.
        if (b >= 26) s.drums(b, { hat: 'x.x.x.x.x.x.x.x.' });
        s.add(b, 0, 'bass', root, 14, 0.8);
        s.arp(b, 'arp', tones, arpPat, 1, 0.8);
        s.add(b, 0, 'pad', voicing(ch, 57, 74), 16, 1);
      } else {
        // Build back up into the top of the loop.
        s.drums(b, { kick: 'x...x...x...x...', hat: 'x.x.x.x.x.x.x.x.' });
        if (b === 30) s.roll(b, 'snare', 0, 16, 4, 0.4, 0.6);
        if (b === 31) {
          s.roll(b, 'snare', 0, 8, 2, 0.45, 0.65);
          s.roll(b, 'snare', 8, 16, 1, 0.65, 1);
        }
        eighths(s, b, 'bass', root, 1.6, 1, 0.8);
        s.arp(b, 'arp', tones, arpPat);
        s.add(b, 0, 'pad', voicing(ch, 57, 74), 16, 1);
      }
      if ((b & 7) === 0 && b !== 24) s.add(b, 0, 'crash', 0, 1, 1);
    }
    s.line(0, 'lead', MENU_A);
    s.line(8, 'lead', MENU_B);
    s.line(16, 'lead', MENU_A);
    s.line(16, 'bell', MENU_A, { tr: 12, vel: 0.8 });
    s.line(24, 'bell', MENU_B.slice(0, 4));
    s.line(28, 'lead', MENU_B.slice(4));
    s.add(30, 0, 'riser', 0, 32, 1);
    return s;
  },
};

// ---------------------------------------------------------------------------------------- dusk
// Heroic rock battle theme, E minor, 150 BPM: palm-muted power chords, driving bass, a soaring lead
// that comes back with a twin harmony.

const DUSK_A = [
  'e5:6 b4:2 e5:2 f#5:2 g5:4',
  'g5:6 a5:2 g5:2 e5:2 c5:4',
  'd5:6 e5:2 f#5:4 a5:4',
  'b5:8 a5:2 g5:2 f#5:2 e5:2',
  'e5:6 b4:2 e5:2 f#5:2 g5:4',
  'g5:4 c6:4 b5:2 a5:2 g5:2 e5:2',
  'f#5:4 g5:4 a5:4 b5:4',
  'b5:8 a5:2 f#5:2 d#5:4',
];
const DUSK_B = [
  'e5:4 g5:4 c6:8',
  'b5:4 a5:4 f#5:8',
  'g5:4 f#5:2 e5:2 b4:4 e5:4',
  'e5:2 f#5:2 g5:2 a5:2 b5:8',
  'c6:6 b5:2 a5:2 g5:2 e5:4',
  'd6:6 c6:2 b5:2 a5:2 f#5:4',
  'f#5:4 b5:4 d#6:8',
  'b5:4 a5:2 f#5:2 d#5:4 f#5:4',
];

const dusk: TrackDef = {
  bpm: 150,
  gain: 0.56,
  delay: { beats: 0.75, fb: 0.25, lp: 2500 },
  kit: (k) => ({
    kick: k.kick({ f0: 130, f1: 50, d: 0.1, click: 0.3, lvl: 0.85 }),
    snare: k.snare({ tone: 185, d: 0.07, lvl: 0.6, rev: 0.25 }),
    hat: k.hat({ d: 0.025, lvl: 0.13, pan: 0.3 }),
    ride: k.hat({ d: 0.09, f: 5200, lvl: 0.1, pan: -0.3 }),
    crash: k.crash({ lvl: 0.22 }),
    tom: k.tom({ lvl: 0.5 }),
    bass: k.bass({ wave: 'sawtooth', cut: 420, env: 900, fd: 0.08, q: 3, sub: 0.35, lvl: 0.45 }),
    gtr: k.gtr({ lvl: 0.16, cut: 2800 }),
    mute: k.gtr({ lvl: 0.17, mute: true }),
    lead: k.lead({ wave: 'sawtooth', wave2: 'square', cut: 3200, q: 2, lvl: 0.16, rev: 0.18, dly: 0.12, vib: 18, drive: 0.6 }),
    harm: k.lead({ wave: 'sawtooth', cut: 2600, lvl: 0.09, rev: 0.18, dly: 0.1, vib: 14 }),
    pad: k.pad({ wave: 'sawtooth', cut: 1500, a: 0.25, r: 0.4, lvl: 0.05, rev: 0.35 }),
  }),
  build() {
    const s = new Score(0, 32);
    const A = ['Em', 'C', 'D', 'Em', 'Em', 'C', 'D', 'B'];
    const B = ['C', 'D', 'Em', 'Em', 'C', 'D', 'B', 'B'];
    const prog = [...A, ...B, ...A, ...B];
    const NAT = scale(4, 'minor');
    const HAR = scale(4, 'harmonic');
    const harmony = (m: number, bar: number) => thirdBelow(m, prog[bar] === 'B' ? HAR : NAT);
    for (let b = 0; b < 32; b++) {
      const ch = prog[b];
      const sec = b >> 3;
      const root = bassOf(ch, 36);
      const gr = bassOf(ch, 40);
      if (sec === 0 || sec === 2) {
        if ((b & 7) === 3) {
          s.drums(b, { kick: 'x.......x.......', snare: '....x...........', hat: 'x.o.x.o.x.o.....' });
          [52, 52, 47, 47, 43, 43].forEach((n, i) => s.add(b, 10 + i, 'tom', n, 1, 0.9 - (i % 2) * 0.12));
        } else if ((b & 7) === 7) {
          s.drums(b, { kick: 'x.......x.x.....', snare: '....x...', hat: 'x.o.x.o.' });
          s.roll(b, 'snare', 8, 16, 1, 0.45, 1);
        } else {
          s.drums(b, { kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.o.x.o.x.o.x.o.' });
        }
        eighths(s, b, 'mute', gr, 1, 1, 0.8);
        eighths(s, b, 'bass', root, 1.7, 1, 0.85);
        if (sec === 2) s.add(b, 0, 'pad', voicing(ch, 55, 72), 16, 0.6);
      } else if (sec === 1) {
        s.drums(b, { kick: 'x..x..x.x..x..x.', snare: '....X.......X...', ride: 'x.o.x.o.x.o.x.o.' });
        if (b === 15) s.roll(b, 'snare', 12, 16, 1, 0.6, 1);
        s.add(b, 0, 'gtr', gr, 10, 1);
        s.add(b, 10, 'gtr', gr, 6, 0.85);
        s.line(b, 'bass', '0:3 0:3 0:2 0:3 0:3 0:2', { rel: root, legato: 0.9 });
        s.add(b, 0, 'pad', voicing(ch, 55, 72), 16, 1);
      } else if (b < 28) {
        // Half-time bridge.
        s.drums(b, { kick: 'x.........x.....', snare: '........X.......', hat: 'x.o.x.o.x.o.x.o.' });
        s.add(b, 0, 'gtr', gr, 16, 0.9);
        s.line(b, 'bass', '0:6 0:2 0:8', { rel: root, legato: 0.95 });
        s.add(b, 0, 'pad', voicing(ch, 55, 72), 16, 1);
      } else {
        // Build: chugs get faster, the snare rolls into the top of the loop.
        s.drums(b, { kick: b === 30 ? 'x.x.x.x.x.x.x.x.' : 'x...x...x...x...', snare: b === 31 ? '' : '....x.......x...', hat: 'x.o.x.o.x.o.x.o.' });
        if (b === 31) s.roll(b, 'snare', 0, 16, 1, 0.35, 1);
        if (b < 30) eighths(s, b, 'mute', gr, 1, 1, 0.8);
        else for (let st = 0; st < 16; st++) s.add(b, st, 'mute', gr, 0.8, st % 4 === 0 ? 1 : 0.7);
        eighths(s, b, 'bass', root, 1.7, 1, 0.85);
        s.add(b, 0, 'pad', voicing(ch, 55, 72), 16, 1);
      }
      if ((b & 7) === 0 || b === 28) s.add(b, 0, 'crash', 0, 1, b === 24 ? 0.6 : 1);
    }
    s.line(0, 'lead', DUSK_A);
    s.line(8, 'lead', DUSK_B);
    s.line(16, 'lead', DUSK_A);
    s.line(16, 'harm', DUSK_A, { map: harmony });
    s.line(24, 'lead', DUSK_B.slice(0, 4), { vel: 0.85 });
    s.line(28, 'lead', DUSK_B.slice(4));
    s.line(28, 'harm', DUSK_B.slice(4), { map: harmony });
    return s;
  },
};

// ---------------------------------------------------------------------------------------- void
// Tense, spacey synthwave, D minor, 120 BPM: pulsing 16th bass, echoing arps, slow wide pads,
// a gated-reverb snare and a lonely lead.

const VOID_A = [
  'r:4 a4:4 d5:4 e5:4',
  'f5:12 e5:2 d5:2',
  'd5:8 f5:4 bb5:4',
  'a5:12 r:4',
  'g5:4 bb5:4 d6:8',
  'c6:8 bb5:4 a5:4',
  'e5:4 a5:4 c#6:8',
  'a5:12 r:4',
];
const VOID_B = [
  'f5:4 d5:4 f5:4 bb5:4',
  'g5:6 e5:2 c5:8',
  'a5:6 f5:2 d5:8',
  'e5:4 f5:4 a5:8',
  'd6:8 c6:4 bb5:4',
  'c6:8 g5:8',
  'c#6:8 e6:4 c#6:4',
  'a5:16',
];

const voidTrack: TrackDef = {
  bpm: 120,
  gain: 0.7,
  fadeIn: 0.6,
  delay: { beats: 0.75, fb: 0.42, lp: 2200 },
  kit: (k) => ({
    kick: k.kick({ f0: 120, f1: 45, d: 0.15, click: 0.12, lvl: 0.85 }),
    snare: k.snare({ tone: 175, d: 0.09, lvl: 0.5, rev: 0.55 }),
    hat: k.hat({ d: 0.014, lvl: 0.09, pan: 0.25 }),
    ohat: k.hat({ d: 0.1, lvl: 0.08, pan: 0.25 }),
    crash: k.crash({ lvl: 0.18, d: 0.6 }),
    bass: k.bass({ wave: 'sawtooth', cut: 260, env: 1400, fd: 0.07, q: 7, sub: 0.3, lvl: 0.42 }),
    arp: k.pluck({ wave: 'square', cut: 2400, d: 0.09, lvl: 0.08, dly: 0.45, rev: 0.15, pan: 0.4 }),
    pad: k.pad({ wave: 'sawtooth', cut: 1300, a: 0.6, r: 1, lvl: 0.07, rev: 0.5, det: 10, lfo: 300 }),
    lead: k.lead({ wave: 'sawtooth', wave2: 'sawtooth', det: 12, cut: 2600, lvl: 0.14, rev: 0.3, dly: 0.35, vib: 16, a: 0.03 }),
    riser: k.riser({ lvl: 0.12 }),
  }),
  build() {
    const s = new Score(0, 32);
    const A = ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'A', 'A'];
    const B = ['Bb', 'C', 'Dm', 'Dm', 'Bb', 'C', 'A', 'A'];
    const prog = [...A, ...B, ...A, ...B];
    const arpPat = [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 1, 3, 2, 4, 3, 2];
    for (let b = 0; b < 32; b++) {
      const ch = prog[b];
      const sec = b >> 3;
      const root = bassOf(ch, 36);
      const pulse = (vel: number) => {
        for (let st = 0; st < 16; st++) s.add(b, st, 'bass', root + (st % 4 === 2 ? 12 : 0), 0.8, vel * (st % 4 === 0 ? 1 : 0.62));
      };
      s.arp(b, 'arp', arpTones(ch, 62), arpPat, 1, sec === 3 && b < 28 ? 1 : 0.85);
      if (b % 2 === 0) s.add(b, 0, 'pad', voicing(ch, 57, 74), 32, 1);
      if (sec === 0) {
        s.drums(b, { kick: 'x.......x.......', snare: b >= 4 ? '....x.......x...' : '', hat: 'o.o.o.o.o.o.o.o.' });
        pulse(0.9);
      } else if (sec === 1 || sec === 2) {
        s.drums(b, { kick: 'x...x...x...x...', snare: (b & 7) === 7 ? '....x.......x.xx' : '....x.......x...', hat: 'xoxoxoxoxoxoxoxo', ohat: '..x...x...x...x.' });
        pulse(1);
      } else if (b < 28) {
        s.drums(b, { hat: 'o.o.o.o.o.o.o.o.' });
        eighths(s, b, 'bass', root, 1.5, 0.6, 0.45);
      } else {
        s.drums(b, { kick: 'x...x...x...x...', snare: b === 31 ? '' : '....x.......x...', hat: 'xoxoxoxoxoxoxoxo' });
        if (b === 31) s.roll(b, 'snare', 0, 16, 1, 0.3, 1);
        pulse(1);
      }
      if (b === 8 || b === 16 || b === 28) s.add(b, 0, 'crash', 0, 1, 1);
    }
    s.line(8, 'lead', VOID_B);
    s.line(16, 'lead', VOID_A);
    s.line(24, 'lead', VOID_B.slice(0, 4), { vel: 0.8 });
    s.line(28, 'lead', VOID_B.slice(4));
    s.add(30, 0, 'riser', 0, 32, 1);
    return s;
  },
};

// ---------------------------------------------------------------------------------------- city
// Funky night groove, C minor, 110 BPM with a little swing: syncopated bass, electric piano stabs,
// ghost-note snare, a smooth lead, brass answers.

const CITY_A = [
  'r:2 g5:2 bb5:2 c6:2 r:2 bb5:1 g5:1 f5:2 g5:2',
  'a5:4 g5:2 f5:2 eb5:2 f5:6',
  'r:2 g5:2 bb5:2 c6:2 r:2 d6:2 c6:2 bb5:2',
  'a5:6 c6:2 a5:2 g5:2 f5:4',
  'g5:4 eb5:2 c5:2 eb5:4 g5:4',
  'f5:4 d5:2 bb4:2 d5:4 f5:4',
  'ab5:4 g5:2 f5:2 eb5:2 c5:2 eb5:4',
  'd5:4 f5:4 b5:4 g5:4',
];
const CITY_B = [
  'c6:6 bb5:2 g5:4 eb5:4',
  'd6:6 c6:2 ab5:4 f5:4',
  'bb5:4 a5:2 g5:2 f5:4 d5:4',
  'eb5:2 f5:2 g5:4 r:8',
  'ab5:4 c6:4 eb6:4 c6:4',
  'd6:4 bb5:4 ab5:4 f5:4',
  'g5:6 bb5:2 d6:8',
  'f5:4 d5:4 b4:4 g4:4',
];

const city: TrackDef = {
  bpm: 110,
  swing: 0.12,
  gain: 0.5,
  delay: { beats: 0.75, fb: 0.28, lp: 2400 },
  kit: (k) => ({
    kick: k.kick({ f0: 115, f1: 48, d: 0.12, click: 0.12, lvl: 0.8 }),
    snare: k.snare({ tone: 210, d: 0.045, lvl: 0.5, rev: 0.15 }),
    hat: k.hat({ d: 0.016, lvl: 0.11, pan: 0.25 }),
    ohat: k.hat({ d: 0.1, lvl: 0.09, pan: 0.25 }),
    crash: k.crash({ lvl: 0.14 }),
    bass: k.bass({ wave: 'sawtooth', cut: 300, env: 2400, fd: 0.06, q: 9, sub: 0.4, lvl: 0.45 }),
    keys: k.keys({ lvl: 0.2, rev: 0.2, dly: 0.12, bright: 1.3 }),
    lead: k.lead({ wave: 'square', wave2: 'triangle', cut: 2200, lvl: 0.14, rev: 0.22, dly: 0.25, vib: 20, a: 0.02 }),
    pad: k.pad({ wave: 'sawtooth', cut: 900, a: 0.4, r: 0.6, lvl: 0.06, rev: 0.4 }),
    brass: k.brass({ lvl: 0.12, rev: 0.15, cut: 2600 }),
  }),
  build() {
    const s = new Score(0, 32);
    const A = ['Cm9', 'F9', 'Cm9', 'F9', 'Abmaj7', 'Gm7', 'Fm9', 'G7'];
    const B = ['Abmaj7', 'Bb7', 'Gm7', 'Cm9', 'Fm9', 'Bb7', 'Ebmaj7', 'G7'];
    const prog = [...A, ...B, ...A, ...B];
    const minorLine = '0:2 r:1 0:1 12:1 r:1 10:1 12:1 r:2 7:1 r:1 0:1 r:1 3:1 5:1';
    const majorLine = '0:2 r:2 7:2 r:1 12:1 r:2 7:2 4:2 5:2';
    const comp: readonly (readonly [number, number, number])[] = [[2, 1, 0.8], [6, 2, 0.9], [10, 1, 0.75], [11, 1, 0.8], [14, 2, 0.85]];
    const busy: readonly (readonly [number, number, number])[] = [[0, 1, 0.7], [2, 1, 0.8], [5, 1, 0.7], [6, 2, 0.9], [10, 1, 0.75], [11, 1, 0.8], [13, 1, 0.7], [14, 2, 0.85]];
    for (let b = 0; b < 32; b++) {
      const ch = prog[b];
      const sec = b >> 3;
      const root = bassOf(ch, 36);
      const keys = voicing(ch, 55, 76, true);
      const groove = { kick: 'x..x......x.x...', snare: (b & 7) === 7 ? '....X..g.g..X.XX' : '....X..g.g..X..g', hat: 'xoxoxoxoxoxoxoxo', ohat: b & 1 ? '..............x.' : '' };
      if (sec === 0 || sec === 2) s.drums(b, groove);
      else if (sec === 1) s.drums(b, { kick: 'x.....x...x.x...', snare: (b & 7) === 7 ? '....X..g.g..XXXX' : '....X..g.g..X.gg', hat: 'xoxoxoxoxoxoxoxo', ohat: '......x.......x.' });
      else if (b < 26) s.drums(b, { hat: 'xoxoxoxoxoxoxoxo' });
      else if (b < 28) s.drums(b, { kick: 'x..x......x.x...', hat: 'xoxoxoxoxoxoxoxo' });
      else s.drums(b, b === 31 ? { ...groove, snare: '....X..g.g..XXXX' } : groove);
      s.line(b, 'bass', ch.includes('maj7') ? majorLine : minorLine, { rel: root });
      for (const [st, len, vel] of sec === 2 ? busy : comp) s.add(b, st, 'keys', keys, len, vel);
      if (sec === 1 || sec === 3) s.add(b, 0, 'pad', voicing(ch, 55, 72), 16, 0.8);
      if (sec === 2 && b & 1) {
        s.add(b, 10, 'brass', voicing(ch, 60, 80), 1, 0.85);
        s.add(b, 12, 'brass', voicing(ch, 60, 80), 3, 1);
      }
      if (b === 0 || b === 8 || b === 16 || b === 28) s.add(b, 0, 'crash', 0, 1, 1);
    }
    s.line(0, 'lead', CITY_A);
    s.line(8, 'lead', CITY_B);
    s.line(28, 'lead', CITY_B.slice(4));
    return s;
  },
};

// ---------------------------------------------------------------------------------------- forge
// Heavy, driving industrial theme, E minor with a dark flat second, 140 BPM: pounding kick,
// distorted 16th-note bass, anvil strikes, a grinding riff.

const R1 = 'e4:2 e4:1 f4:1 e4:2 d4:2 e4:4 g4:2 f4:2';
const R2 = 'e4:6 b3:2 d4:4 c4:2 b3:2';
const R3 = 'g4:2 g4:1 a4:1 g4:2 f4:2 g4:4 b4:2 a4:2';
const R4 = 'f4:6 c4:2 e4:4 f4:2 e4:2';
const FORGE_B = [
  'g5:4 e5:2 g5:2 c6:4 b5:4',
  'a5:4 f5:2 a5:2 d6:4 c6:4',
  'b5:8 g5:4 e5:4',
  'f5:4 e5:4 d5:4 b4:4',
  'e5:2 g5:2 c6:4 e6:4 c6:4',
  'd6:4 c6:2 a5:2 f5:4 a5:4',
  'c6:8 a5:4 f5:4',
  'f5:2 e5:2 f5:2 g5:2 a5:2 g5:2 f5:2 e5:2',
];

const forge: TrackDef = {
  bpm: 140,
  gain: 0.68,
  delay: { beats: 0.5, fb: 0.22, lp: 2000 },
  kit: (k) => ({
    kick: k.kick({ f0: 165, f1: 46, d: 0.11, click: 0.35, drive: 0.85, lvl: 0.75 }),
    snare: k.snare({ tone: 170, d: 0.085, lvl: 0.55, rev: 0.35 }),
    clap: k.clap({ lvl: 0.3, rev: 0.3 }),
    hat: k.hat({ d: 0.02, f: 6000, lvl: 0.12, pan: -0.25 }),
    anvil: k.anvil({ f: 1180, lvl: 0.22 }),
    crash: k.crash({ lvl: 0.2 }),
    tom: k.tom({ lvl: 0.5 }),
    bass: k.bass({ wave: 'sawtooth', cut: 900, env: 1600, fd: 0.06, q: 5, sub: 0.2, drive: 0.9, lvl: 0.32 }),
    gtr: k.gtr({ lvl: 0.15, cut: 2400 }),
    lead: k.lead({ wave: 'sawtooth', wave2: 'square', det: 10, cut: 2800, q: 3, lvl: 0.14, rev: 0.2, dly: 0.15, vib: 10, drive: 0.8 }),
    pad: k.pad({ wave: 'sawtooth', cut: 800, a: 0.5, r: 0.8, lvl: 0.06, rev: 0.45 }),
    riser: k.riser({ lvl: 0.14 }),
  }),
  build() {
    const s = new Score(0, 32);
    const A = ['Em', 'Em', 'F', 'Em', 'Em', 'Em', 'G', 'F'];
    const B = ['C', 'Dm', 'Em', 'Em', 'C', 'Dm', 'F', 'F'];
    const prog = [...A, ...B, ...A, ...B];
    for (let b = 0; b < 32; b++) {
      const ch = prog[b];
      const sec = b >> 3;
      const root = bassOf(ch, 36);
      const chug = () => {
        for (let st = 0; st < 16; st++) {
          const turn = (b & 3) === 3 && st >= 14;
          s.add(b, st, 'bass', turn && st === 14 ? root + 1 : root, 0.75, st % 4 === 0 ? 1 : st % 2 === 0 ? 0.7 : 0.55);
        }
      };
      if (sec === 0 || sec === 2) {
        if ((b & 7) === 7) {
          // Tom fill into the next section.
          s.drums(b, { kick: 'x...x...x...x...', snare: '....x...', clap: '....x...', hat: 'x.x.x.x.', anvil: '......x.' });
          [50, 50, 47, 47, 43, 43, 40, 40].forEach((n, i) => s.add(b, 8 + i, 'tom', n, 1, 0.75 + (i % 2) * 0.1));
        } else {
          s.drums(b, { kick: 'x...x...x...x...', snare: '....x.......x...', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', anvil: b & 1 ? '......x.......x.' : '......x....x..x.' });
        }
        chug();
        if (sec === 0 && b < 4) s.add(b, 0, 'gtr', bassOf(ch, 40), 2, 1);
        else {
          s.add(b, 0, 'gtr', bassOf(ch, 40), 3, 1);
          s.add(b, 6, 'gtr', bassOf(ch, 40), 2, 0.8);
          s.add(b, 12, 'gtr', bassOf(ch, 40), 2, 0.85);
        }
      } else if (sec === 1) {
        s.drums(b, { kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...', hat: 'xoxoxoxoxoxoxoxo', anvil: '..x...x...x...x.' });
        if (b === 15) s.roll(b, 'snare', 12, 16, 1, 0.6, 1);
        chug();
        s.add(b, 0, 'gtr', bassOf(ch, 40), 16, 1);
        s.add(b, 0, 'pad', voicing(ch, 52, 70), 16, 1);
      } else if (b < 28) {
        // Heavy half-time breakdown.
        s.drums(b, { kick: 'x.........x.....', snare: '........X.......', anvil: '....x.......x...' });
        s.add(b, 0, 'bass', root, 15, 0.9);
        s.add(b, 0, 'gtr', bassOf(ch, 40), 16, 0.9);
        s.add(b, 0, 'pad', voicing(ch, 52, 70), 16, 1);
      } else {
        s.drums(b, { kick: b === 31 ? 'xxxxxxxxxxxxxxxx' : b === 30 ? 'x.x.x.x.x.x.x.x.' : 'x...x...x...x...', snare: b === 31 ? '' : '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', anvil: '......x.......x.' }, b === 31 ? 0.8 : 1);
        if (b === 31) s.roll(b, 'snare', 0, 16, 1, 0.3, 1);
        chug();
        s.add(b, 0, 'pad', voicing(ch, 52, 70), 16, 1);
      }
      if (b === 0 || b === 8 || b === 16 || b === 24 || b === 28) s.add(b, 0, 'crash', 0, 1, 1);
    }
    s.line(4, 'lead', [R1, R2, R3, R4]);
    s.line(8, 'lead', FORGE_B);
    s.line(16, 'lead', [R1, R2, R4, R2, R1, R2, R3, R4]);
    s.line(28, 'lead', FORGE_B.slice(4));
    s.add(30, 0, 'riser', 0, 32, 1);
    return s;
  },
};

// ---------------------------------------------------------------------------------------- results
// A short brass fanfare (plays once), then a calm loop: soft pads, a gentle arp and a few bell notes.

const results: TrackDef = {
  bpm: 100,
  gain: 0.94,
  fadeIn: 0.01,
  delay: { beats: 0.75, fb: 0.3 },
  kit: (k) => ({
    brass: k.brass({ lvl: 0.2, rev: 0.3, cut: 3200 }),
    timp: k.tom({ lvl: 0.6, d: 0.35 }),
    snare: k.snare({ tone: 200, d: 0.05, lvl: 0.35, rev: 0.3 }),
    crash: k.crash({ lvl: 0.25, d: 0.7 }),
    bass: k.bass({ wave: 'triangle', cut: 900, env: 400, fd: 0.1, q: 1, sub: 0.12, lvl: 0.3 }),
    pad: k.pad({ wave: 'sawtooth', cut: 1100, a: 0.5, r: 0.8, lvl: 0.06, rev: 0.45 }),
    arp: k.pluck({ wave: 'triangle', cut: 3200, d: 0.12, lvl: 0.15, dly: 0.3, rev: 0.2, pan: 0.3 }),
    bell: k.bell({ lvl: 0.1, rev: 0.35, dly: 0.25, d: 0.5 }),
    hat: k.hat({ d: 0.02, lvl: 0.07, pan: 0.2 }),
    kick: k.kick({ f0: 110, f1: 50, d: 0.09, click: 0.08, lvl: 0.4 }),
  }),
  build() {
    const s = new Score(2, 8);
    // Fanfare: "ta, ta-ta, TAA" up a C major chord, then a held chord with timpani and a crash.
    const C = [60, 64, 67];
    const hits: readonly (readonly [number, readonly number[], number, number])[] = [
      [0, C, 2, 0.9], [2, C, 1, 0.75], [3, C, 1, 0.8], [4, [64, 67, 72], 4, 1],
      [8, [67, 72, 76], 2, 0.9], [10, [67, 71, 74], 1, 0.8], [11, [67, 72, 76], 1, 0.85], [12, [72, 76, 79], 4, 1],
    ];
    for (const [st, ns, len, vel] of hits) s.add(0, st, 'brass', ns, len, vel);
    s.add(1, 0, 'brass', [60, 67, 72, 76, 79, 84], 14, 1);
    s.line(0, 'bass', 'c3:4 c3:4 g2:4 g2:4 c2:14');
    s.add(0, 0, 'timp', 36, 1, 0.9);
    s.add(0, 4, 'timp', 36, 1, 0.8);
    s.roll(0, 'snare', 8, 16, 1, 0.3, 0.9);
    for (let st = 12; st < 16; st++) s.add(0, st, 'timp', 43, 1, 0.5 + (st - 12) * 0.12);
    s.add(1, 0, 'timp', 36, 1, 1);
    s.add(1, 0, 'crash', 0, 1, 1);
    // Calm loop.
    const prog = ['Cmaj7', 'Am7', 'Fmaj7', 'G', 'Cmaj7', 'Em7', 'Fmaj7', 'Gsus4'];
    for (let i = 0; i < 8; i++) {
      const b = 2 + i;
      const ch = prog[i];
      const root = bassOf(ch, 36);
      s.add(b, 0, 'pad', voicing(ch, 55, 72), 16, 0.9);
      s.add(b, 0, 'bass', root, 7, 0.7);
      s.add(b, 8, 'bass', i % 2 ? root + 7 : root, 7, 0.6);
      s.arp(b, 'arp', arpTones(ch, 60), [0, 1, 2, 3, 2, 1, 2, 3], 2, 0.8);
      if (i >= 4) s.drums(b, { hat: 'o.o.o.o.o.o.o.o.', kick: 'o.......o.......' });
      else s.drums(b, { hat: '..o...o...o...o.' });
    }
    s.line(2, 'bell', ['e5:8 g5:8', 'e5:8 c5:8', 'a4:8 c5:8', 'b4:8 d5:8', 'e5:8 g5:8', 'b5:8 g5:8', 'a5:8 f5:8', 'd5:16']);
    return s;
  },
};

export const TRACKS: Readonly<Record<TrackId, TrackDef>> = { menu, dusk, void: voidTrack, city, forge, results };
