// Music instruments. Each one turns a note event into a few oscillators or noise layers.
// Every instrument takes (start time, MIDI notes, length in seconds, velocity 0..1).
import { Voice, type Engine, type FilterOpts } from './engine.ts';

/** Where a track's notes go: the dry mix, the reverb send, and the echo send. */
export interface TrackOut {
  dry: AudioNode;
  rev: AudioNode;
  dly: AudioNode;
}

export type Inst = (t: number, n: readonly number[], dur: number, vel: number) => void;

export const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export class Kit {
  private readonly e: Engine;
  private readonly o: TrackOut;

  constructor(e: Engine, o: TrackOut) {
    this.e = e;
    this.o = o;
  }

  private voice(t: number, vol: number, rev = 0, dly = 0, pan = 0): Voice {
    const sends: [AudioNode, number][] = [];
    if (rev > 0) sends.push([this.o.rev, rev]);
    if (dly > 0) sends.push([this.o.dly, dly]);
    return new Voice(this.e, { dest: this.o.dry, t, vol, pan, sends });
  }

  /** Kick drum: a sine that drops fast in pitch, a short knock, and a beater click. */
  kick(c: { f0?: number; f1?: number; d?: number; click?: number; drive?: number; lvl?: number } = {}): Inst {
    const f0 = c.f0 ?? 150, f1 = c.f1 ?? 48, d = c.d ?? 0.11, click = c.click ?? 0.2, lvl = c.lvl ?? 0.9;
    return (t, _n, _dur, vel) => {
      const v = this.voice(t, lvl * vel);
      v.tone({ type: 'sine', f: f0, f1, glide: 0.055, a: 0.001, hold: 0.01, d, peak: 1, shape: c.drive ? 'soft' : undefined, drive: c.drive });
      v.tone({ type: 'triangle', f: f0 * 2, f1: f1 * 2, glide: 0.03, a: 0.001, d: 0.015, peak: 0.22 });
      if (click > 0) v.noise({ kind: 'white', a: 0.0004, d: 0.003, peak: click, filter: { type: 'highpass', f: 2200 } });
      v.done();
    };
  }

  /** Snare: bright noise for the wires plus a short falling tone for the drum head. */
  snare(c: { tone?: number; d?: number; lvl?: number; rev?: number } = {}): Inst {
    const tone = c.tone ?? 190, d = c.d ?? 0.055, lvl = c.lvl ?? 0.6, rev = c.rev ?? 0.18;
    return (t, _n, _dur, vel) => {
      const v = this.voice(t, lvl * vel, rev * vel);
      v.noise({ kind: 'white', a: 0.0008, d, peak: 0.7, filter: [{ type: 'highpass', f: 1100, q: 0.5 }, { type: 'peaking', f: 5000, q: 0.7, gain: 3 }] });
      v.tone({ type: 'triangle', f: tone, f1: tone * 0.78, glide: 0.05, a: 0.001, d: 0.04, peak: 0.6 });
      v.tone({ type: 'sine', f: tone * 1.65, f1: tone * 1.3, glide: 0.03, a: 0.001, d: 0.02, peak: 0.25 });
      v.done();
    };
  }

  /** Hand clap: three fast noise bursts and a short tail. */
  clap(c: { lvl?: number; rev?: number } = {}): Inst {
    const lvl = c.lvl ?? 0.4, rev = c.rev ?? 0.2;
    return (t, _n, _dur, vel) => {
      const v = this.voice(t, lvl * vel, rev);
      const f: FilterOpts = { type: 'bandpass', f: 1250, q: 1.1 };
      for (let i = 0; i < 3; i++) v.noise({ kind: 'white', at: i * 0.009, a: 0.0005, d: 0.004, peak: 0.7, filter: f });
      v.noise({ kind: 'white', at: 0.026, a: 0.001, d: 0.055, peak: 0.75, filter: f });
      v.done();
    };
  }

  /** Hi-hat or cymbal tick: high noise. Longer `d` gives an open hat. */
  hat(c: { d?: number; f?: number; lvl?: number; pan?: number } = {}): Inst {
    const d = c.d ?? 0.02, lvl = c.lvl ?? 0.15, pan = c.pan ?? 0.2, f = c.f ?? 7000;
    return (t, _n, _dur, vel) => {
      const v = this.voice(t, lvl * vel, 0.03, 0, pan);
      v.noise({ kind: 'white', a: 0.0005, d, peak: 0.8, filter: [{ type: 'highpass', f, q: 0.6 }, { type: 'peaking', f: 10500, q: 1, gain: 4 }] });
      v.done();
    };
  }

  crash(c: { lvl?: number; d?: number } = {}): Inst {
    const lvl = c.lvl ?? 0.2, d = c.d ?? 0.45;
    return (t, _n, _dur, vel) => {
      const v = this.voice(t, lvl * vel, 0.22, 0, -0.25);
      v.noise({ kind: 'white', a: 0.002, d, peak: 0.7, filter: { type: 'highpass', f: 3800, q: 0.5 } });
      v.noise({ kind: 'white', a: 0.001, d: 0.15, peak: 0.35, filter: { type: 'bandpass', f: 6500, q: 1.2 } });
      v.done();
    };
  }

  /** Tom (or timpani with a long `d`). Pitched events set the drum's note. */
  tom(c: { f?: number; lvl?: number; d?: number } = {}): Inst {
    const lvl = c.lvl ?? 0.5, d = c.d ?? 0.12;
    return (t, n, _dur, vel) => {
      const f = n[0] > 0 ? mtof(n[0]) : c.f ?? 140;
      const v = this.voice(t, lvl * vel, 0.15);
      v.tone({ type: 'sine', f: f * 1.4, f1: f, glide: 0.05, a: 0.001, hold: 0.01, d, peak: 0.9, shape: 'soft', drive: 0.6 });
      v.noise({ kind: 'pink', a: 0.001, d: 0.02, peak: 0.25, filter: { type: 'lowpass', f: 1500 } });
      v.done();
    };
  }

  /** Anvil: a struck metal bar (inharmonic partials) for the forge track. */
  anvil(c: { f?: number; lvl?: number } = {}): Inst {
    const f = c.f ?? 1150, lvl = c.lvl ?? 0.25;
    const ratio = [1, 2.31, 3.98, 5.43], amp = [0.4, 0.28, 0.18, 0.1];
    return (t, _n, _dur, vel) => {
      const v = this.voice(t, lvl * vel, 0.22, 0, 0.3);
      for (let i = 0; i < 4; i++) v.tone({ type: 'sine', f: f * ratio[i], a: 0.0008, d: 0.22 / (1 + i * 0.7), peak: amp[i] });
      v.noise({ kind: 'white', a: 0.0005, d: 0.006, peak: 0.45, filter: { type: 'bandpass', f: 3500, q: 1 } });
      v.done();
    };
  }

  /** Noise sweep that rises over the note length (build-ups into a new section). */
  riser(c: { lvl?: number } = {}): Inst {
    const lvl = c.lvl ?? 0.12;
    return (t, _n, dur, vel) => {
      const v = this.voice(t, lvl * vel, 0.3);
      v.noise({ kind: 'white', a: dur * 0.95, d: 0.04, peak: 0.6, filter: { type: 'bandpass', f: 400, env: [[dur, 7000]], q: 2.5 } });
      v.done();
    };
  }

  /** Bass: a buzzy wave through a resonant filter that snaps shut, plus a clean sine under it. */
  bass(c: { wave?: OscillatorType; cut?: number; env?: number; fd?: number; q?: number; sub?: number; drive?: number; lvl?: number; rel?: number } = {}): Inst {
    const wave = c.wave ?? 'sawtooth', cut = c.cut ?? 500, env = c.env ?? 1500, fd = c.fd ?? 0.1, q = c.q ?? 4;
    const sub = c.sub ?? 0.3, lvl = c.lvl ?? 0.5, rel = c.rel ?? 0.03;
    return (t, n, dur, vel) => {
      const f = mtof(n[0]);
      const v = this.voice(t, lvl * vel);
      const hold = Math.max(0.005, dur - 0.012);
      const filt: FilterOpts = { type: 'lowpass', f: cut + env * vel, env: [[fd, cut]], q };
      if (c.drive) v.tone({ type: wave, f, a: 0.003, hold, d: rel, peak: 0.8, filter: { type: 'lowpass', f: 2500 }, shape: 'fuzz', drive: c.drive, post: filt });
      else v.tone({ type: wave, f, a: 0.003, hold, d: rel, peak: 0.8, filter: filt });
      if (sub > 0) v.tone({ type: 'sine', f, a: 0.004, hold, d: rel, peak: sub });
      v.done();
    };
  }

  /** Pad: a chord of detuned waves, spread left and right, fading in slowly. */
  pad(c: { wave?: OscillatorType; cut?: number; q?: number; a?: number; r?: number; det?: number; lvl?: number; rev?: number; dly?: number; width?: number; lfo?: number } = {}): Inst {
    const wave = c.wave ?? 'sawtooth', cut = c.cut ?? 1600, q = c.q ?? 0.7, a = c.a ?? 0.3, r = c.r ?? 0.5;
    const det = c.det ?? 8, lvl = c.lvl ?? 0.06, rev = c.rev ?? 0.35, dly = c.dly ?? 0, width = c.width ?? 0.6;
    return (t, n, dur, vel) => {
      const v = this.voice(t, lvl * vel, rev, dly);
      const fs = n.map(mtof);
      const hold = Math.max(0, dur - a);
      const each = 1 / Math.sqrt(fs.length);
      for (const side of [-1, 1]) {
        v.chord(fs, {
          type: wave, detune: side * det, a, hold, d: r, len: a + hold + r * 4, peak: each,
          filter: { type: 'lowpass', f: cut, q, lfo: c.lfo ? [0.25 + side * 0.04, c.lfo] : undefined }, pan: side * width,
        });
      }
      v.done();
    };
  }

  /** Lead synth: one or two waves, a little pitch scoop into each note, vibrato on long notes. */
  lead(c: { wave?: OscillatorType; wave2?: OscillatorType; det?: number; cut?: number; q?: number; a?: number; r?: number; vib?: number; lvl?: number; rev?: number; dly?: number; drive?: number } = {}): Inst {
    const wave = c.wave ?? 'square', cut = c.cut ?? 3500, q = c.q ?? 1, a = c.a ?? 0.008, r = c.r ?? 0.07;
    const lvl = c.lvl ?? 0.15, rev = c.rev ?? 0.15, dly = c.dly ?? 0.2;
    return (t, n, dur, vel) => {
      const f = mtof(n[0]);
      const v = this.voice(t, lvl * vel, rev, dly);
      const hold = Math.max(0.02, dur - 0.02);
      const vib = dur > 0.28 ? ([5.6, c.vib ?? 14, 0.16] as const) : undefined;
      const filter: FilterOpts = { type: 'lowpass', f: cut, q };
      v.tone({ type: wave, f: f * 0.985, f1: f, glide: 0.035, a, hold, d: r, peak: 0.6, filter, vib, shape: c.drive ? 'soft' : undefined, drive: c.drive });
      if (c.wave2) v.tone({ type: c.wave2, f: f * 0.985, f1: f, glide: 0.035, detune: c.det ?? 7, a, hold, d: r, peak: 0.4, filter, vib });
      v.done();
    };
  }

  /** Short plucked note for arpeggios; bounces left and right. */
  pluck(c: { wave?: OscillatorType; cut?: number; d?: number; lvl?: number; dly?: number; rev?: number; pan?: number } = {}): Inst {
    const wave = c.wave ?? 'square', cut = c.cut ?? 3000, d = c.d ?? 0.08, lvl = c.lvl ?? 0.1;
    const dly = c.dly ?? 0.3, rev = c.rev ?? 0.1, pan = c.pan ?? 0.3;
    let flip = 1;
    return (t, n, _dur, vel) => {
      flip = -flip;
      const v = this.voice(t, lvl * vel, rev, dly, pan * flip);
      v.tone({ type: wave, f: mtof(n[0]), a: 0.002, d, peak: 0.7, filter: { type: 'lowpass', f: cut, env: [[d * 2.5, cut * 0.35]], q: 3 } });
      v.done();
    };
  }

  /** Electric piano: each note is a sine shaken by a second sine (FM), bright at first then mellow. */
  keys(c: { lvl?: number; rev?: number; dly?: number; bright?: number; d?: number } = {}): Inst {
    const lvl = c.lvl ?? 0.2, rev = c.rev ?? 0.2, dly = c.dly ?? 0.1, bright = c.bright ?? 1.2, d = c.d ?? 0.12;
    return (t, n, dur, vel) => {
      const v = this.voice(t, lvl * vel, rev, dly);
      const each = 0.55 / Math.sqrt(n.length);
      for (const m of n) {
        const f = mtof(m);
        v.tone({ type: 'sine', f, a: 0.002, hold: Math.max(0, dur - 0.04), d, peak: each, fm: { ratio: 1, depth: f * bright * (0.6 + 0.4 * vel), d: 0.18 } });
      }
      v.done();
    };
  }

  /** Brass section: detuned saw chords with a filter that opens on the attack. */
  brass(c: { lvl?: number; rev?: number; cut?: number } = {}): Inst {
    const lvl = c.lvl ?? 0.18, rev = c.rev ?? 0.25, cut = c.cut ?? 3000;
    return (t, n, dur, vel) => {
      const v = this.voice(t, lvl * vel, rev);
      const fs = n.map(mtof);
      const hold = Math.max(0, dur - 0.025);
      const each = 0.8 / Math.sqrt(fs.length * 2);
      for (const side of [-1, 1]) {
        v.chord(fs, { type: 'sawtooth', detune: side * 8, a: 0.025, hold, d: 0.14, peak: each, filter: { type: 'lowpass', f: 500, env: [[0.06, cut], [0.35, cut * 0.55]], q: 2 }, pan: side * 0.45 });
      }
      v.done();
    };
  }

  /** Distorted power-chord guitar (root, fifth, octave), double tracked left and right. */
  gtr(c: { lvl?: number; cut?: number; mute?: boolean } = {}): Inst {
    const lvl = c.lvl ?? 0.15, cut = c.cut ?? 2600, mute = c.mute ?? false;
    return (t, n, dur, vel) => {
      const r = n[0];
      const fs = [mtof(r), mtof(r + 7), mtof(r + 12)];
      const v = this.voice(t, lvl * vel, mute ? 0.04 : 0.12);
      for (const side of [-1, 1]) {
        v.chord(fs, {
          type: 'sawtooth', detune: side * 9, a: 0.002, hold: Math.max(0, dur - 0.01), d: mute ? 0.025 : 0.1, peak: 0.5,
          shape: 'fuzz', drive: 0.5, filter: { type: 'highpass', f: 100 },
          post: [{ type: 'lowpass', f: mute ? 1500 : cut, q: 1.5 }, { type: 'peaking', f: 700, q: 1, gain: -5 }],
          pan: side * 0.7,
        });
      }
      v.done();
    };
  }

  /** Glassy FM bell. */
  bell(c: { lvl?: number; rev?: number; dly?: number; d?: number } = {}): Inst {
    const lvl = c.lvl ?? 0.08, rev = c.rev ?? 0.25, dly = c.dly ?? 0.2, d = c.d ?? 0.3;
    return (t, n, _dur, vel) => {
      const v = this.voice(t, lvl * vel, rev, dly);
      const f = mtof(n[0]);
      v.tone({ type: 'sine', f, a: 0.002, d, peak: 0.6, fm: { ratio: 3.5, depth: f * 1.5, d: 0.12 } });
      v.done();
    };
  }
}
