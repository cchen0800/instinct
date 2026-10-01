// The sound engine core: one audio context, the mixer, shared noise and distortion tables, and the
// Voice helper that every sound effect and music note is built from.
// Safe to import in Node: nothing here touches `window` or makes audio objects until asked.

export type VolumeKind = 'master' | 'sfx' | 'music' | 'voice';
export type BusKind = 'sfx' | 'music' | 'voice';
export type NoiseKind = 'white' | 'pink' | 'brown' | 'crackle' | 'grit';
export type CurveKind = 'soft' | 'hard' | 'fuzz' | 'knee';

/** A filter on one layer. Frequencies are in Hz and follow the voice pitch. */
export interface FilterOpts {
  type: BiquadFilterType;
  f: number;
  /** Later cutoff points as [seconds after the layer starts, Hz], reached by smooth (exponential) slides. */
  env?: readonly (readonly [number, number])[];
  /** Resonance. For lowpass and highpass this is the peak height in dB; for the other types it is the usual Q. */
  q?: number;
  /** Boost or cut in dB (peaking and shelf filters). */
  gain?: number;
  /** Wobble the cutoff: [rate in Hz, depth in Hz]. */
  lfo?: readonly [number, number];
}

/** One layer of a sound: a source, optional filters and distortion, and a rise-hold-fall envelope. */
export interface LayerOpts {
  /** Start offset in seconds. */
  at?: number;
  /** Rise time in seconds (a straight ramp up). */
  a?: number;
  /** Seconds held at the peak before the fall starts. */
  hold?: number;
  /** Fall speed: the level drops by about two thirds every `d` seconds. */
  d: number;
  /** Total length in seconds. By default the layer runs until the fall is inaudible. */
  len?: number;
  /** Output level of the layer. */
  peak: number;
  filter?: FilterOpts | readonly FilterOpts[];
  /** Distortion. With it, the envelope drives the shaper at level `drive` and `peak` sets the output level. */
  shape?: CurveKind;
  drive?: number;
  /** Filters after the distortion. */
  post?: FilterOpts | readonly FilterOpts[];
  /** Stereo position of this layer inside the voice (-1 left, 1 right). */
  pan?: number;
  /** Tremolo: [rate in Hz, depth 0..1]. */
  am?: readonly [number, number];
}

export interface ToneOpts extends LayerOpts {
  type?: OscillatorType;
  f: number;
  /** Slide to this frequency over `glide` seconds. */
  f1?: number;
  glide?: number;
  /** Straight slide instead of the default smooth (exponential) one. */
  lin?: boolean;
  /** Fixed detune in cents (100 cents = one semitone). */
  detune?: number;
  /** Vibrato: [rate in Hz, depth in cents, delay in seconds]. */
  vib?: readonly [number, number, number?];
  /** Frequency modulation: a second oscillator shakes this one's frequency by `depth` Hz. */
  fm?: { ratio?: number; f?: number; depth: number; d?: number; type?: OscillatorType };
}

export interface NoiseOpts extends LayerOpts {
  kind?: NoiseKind;
  /** Playback speed of the noise table (changes its colour). */
  rate?: number;
}

export interface VoiceInit {
  dest: AudioNode;
  /** Start time on the audio clock. Default: now. */
  t?: number;
  vol?: number;
  pan?: number;
  /** Frequency multiplier. Times are divided by it, like playing a recording faster. */
  pitch?: number;
  /** Extra outputs (reverb, echo) as [node, amount]. */
  sends?: readonly (readonly [AudioNode, number])[];
  /** Round off the summed peaks of all layers (clean below about 0.5, never above about 0.8). */
  sat?: boolean;
  /** Gain in front of the saturator (a level trim that the saturator then catches). */
  pre?: number;
}

export interface SfxVoiceOpts {
  vol: number;
  pan?: number;
  pitch?: number;
  /** Reverb amount. */
  wet?: number;
  bus?: BusKind;
  /** Skip the voice limit (announcer impacts). */
  force?: boolean;
  /** Round off summed peaks (see VoiceInit.sat). */
  sat?: boolean;
  pre?: number;
}

/** More sound effects than this at once and the quietest new ones are dropped. */
const MAX_SFX_VOICES = 24;

/** Clamp to [lo, hi]; NaN becomes lo, so bad input can never reach an AudioParam (which would throw). */
export const clamp = (x: number, lo: number, hi: number): number => (x > hi ? hi : x >= lo ? x : lo);

/** Freeze an automated value where it is now, so a new ramp can start from it. */
export function holdParam(p: AudioParam, now: number): void {
  if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(now);
  else {
    const v = p.value;
    p.cancelScheduledValues(now);
    p.setValueAtTime(v, now);
  }
}

/**
 * Update a parameter once per 128-sample block instead of every sample. A moving filter cutoff
 * otherwise recomputes the filter on every sample, which is most of the CPU cost of the music.
 */
function blockRate(p: AudioParam): void {
  try {
    p.automationRate = 'k-rate';
  } catch {
    // Older browsers: stay per-sample.
  }
}

function list<T>(x: T | readonly T[] | undefined): readonly T[] {
  if (x === undefined) return [];
  return Array.isArray(x) ? (x as readonly T[]) : [x as T];
}

function makeCurve(fn: (x: number) => number, n = 2048): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = fn((i / (n - 1)) * 2 - 1);
  return c;
}

/** Final safety: straight up to 0.8, then rounds off so the output never passes about 0.95. */
function clipCurve(): Float32Array<ArrayBuffer> {
  return makeCurve((x) => {
    const a = Math.abs(x);
    const y = a <= 0.8 ? a : 0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2);
    return x < 0 ? -y : y;
  }, 4096);
}

function makeNoise(c: BaseAudioContext): Record<NoiseKind, AudioBuffer> {
  const sr = c.sampleRate;
  const n = Math.floor(sr * 2);
  const make = (fill: (d: Float32Array) => void): AudioBuffer => {
    const b = c.createBuffer(1, n, sr);
    const d = b.getChannelData(0);
    fill(d);
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < n; i++) d[i] /= peak;
    return b;
  };
  return {
    white: make((d) => {
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }),
    // Pink noise (Paul Kellet's filter): less hiss, more body.
    pink: make((d) => {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
        b6 = w * 0.115926;
      }
    }),
    // Brown noise: a deep rumble.
    brown: make((d) => {
      let last = 0;
      for (let i = 0; i < n; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = last;
      }
    }),
    // Sparse pops, like fire or electric sparks.
    crackle: make((d) => {
      let amp = 0, k = 0;
      for (let i = 0; i < n; i++) {
        if (Math.random() < 650 / sr) {
          amp = 0.3 + 0.7 * Math.random();
          k = Math.exp(-1 / (sr * (0.0003 + Math.random() * 0.0012)));
        }
        d[i] = amp * (Math.random() * 2 - 1);
        amp *= k;
      }
    }),
    // Dense small pops over a little hiss, like gravel.
    grit: make((d) => {
      let amp = 0, k = 0;
      for (let i = 0; i < n; i++) {
        if (Math.random() < 2600 / sr) {
          amp = 0.4 + 0.6 * Math.random();
          k = Math.exp(-1 / (sr * (0.0002 + Math.random() * 0.0006)));
        }
        d[i] = amp * (Math.random() * 2 - 1) + 0.12 * (Math.random() * 2 - 1);
        amp *= k;
      }
    }),
  };
}

/** A generated room echo: decaying stereo noise that gets darker as it fades. */
function makeImpulse(c: BaseAudioContext, seconds: number): AudioBuffer {
  const sr = c.sampleRate;
  const n = Math.floor(sr * seconds);
  const buf = c.createBuffer(2, n, sr);
  const pre = Math.floor(sr * 0.01);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const k = 0.9 - 0.75 * Math.min(1, t / seconds);
      lp += k * (Math.random() * 2 - 1 - lp);
      d[i] = lp * Math.exp(-t * 3.6);
    }
    // A few early reflections give the room a shape.
    for (let r = 0; r < 7; r++) {
      const at = pre + Math.floor(sr * (0.004 + Math.random() * 0.06));
      if (at < n) d[at] += (Math.random() < 0.5 ? -1 : 1) * (0.6 - r * 0.07);
    }
  }
  return buf;
}

interface Timing {
  t0: number;
  a: number;
  hold: number;
  d: number;
  len: number;
}

/**
 * One sound: a gain stage (volume), an optional panner and sends, and any number of layers.
 * Layers schedule themselves on the audio clock and disconnect when they end.
 */
export class Voice {
  readonly e: Engine;
  readonly ctx: BaseAudioContext;
  readonly t: number;
  readonly p: number;
  readonly vol: number;
  readonly out: GainNode;
  /** Where layers connect: the output, or the saturator in front of it. */
  private readonly mix: AudioNode;
  /** Latest end time of any layer. */
  end: number;
  /** Counts toward the sound effect voice limit. */
  tracked = false;
  private readonly extra: AudioNode[] = [];
  private live = 0;

  constructor(e: Engine, o: VoiceInit) {
    this.e = e;
    this.ctx = e.ctx;
    const c = this.ctx;
    this.t = o.t ?? c.currentTime;
    this.p = clamp(o.pitch ?? 1, 0.25, 4);
    this.vol = o.vol ?? 1;
    this.end = this.t;
    this.out = c.createGain();
    this.out.gain.value = this.vol;
    if (o.sat) {
      const pre = c.createGain();
      pre.gain.value = o.pre ?? 1;
      const ws = c.createWaveShaper();
      ws.curve = e.curves.knee;
      pre.connect(ws);
      ws.connect(this.out);
      this.mix = pre;
      this.extra.push(pre, ws);
    } else this.mix = this.out;
    let tail: AudioNode = this.out;
    if (o.pan && typeof c.createStereoPanner === 'function') {
      const pn = c.createStereoPanner();
      pn.pan.value = clamp(o.pan, -1, 1);
      this.out.connect(pn);
      tail = pn;
      this.extra.push(pn);
    }
    tail.connect(o.dest);
    if (o.sends) {
      for (const [node, amt] of o.sends) {
        if (!(amt > 0)) continue;
        const g = c.createGain();
        g.gain.value = amt;
        tail.connect(g);
        g.connect(node);
        this.extra.push(g);
      }
    }
  }

  /** An oscillator layer. */
  tone(o: ToneOpts): void {
    const c = this.ctx;
    const tm = this.time(o);
    const osc = c.createOscillator();
    osc.type = o.type ?? 'sine';
    // FM needs the frequency read every sample; everything else is fine per block.
    if (!o.fm) blockRate(osc.frequency);
    blockRate(osc.detune);
    const p = this.p;
    // Set the base value too: with per-block updates, the block a note starts in reads the value
    // from before the note's first event, which would otherwise be the 440 Hz default.
    const f0 = this.hz(o.f * p);
    osc.frequency.value = f0;
    osc.frequency.setValueAtTime(f0, tm.t0);
    if (o.f1 !== undefined) {
      const t1 = tm.t0 + (o.glide ?? 0.1) / p;
      const f1 = this.hz(o.f1 * p);
      if (o.lin) osc.frequency.linearRampToValueAtTime(f1, t1);
      else osc.frequency.exponentialRampToValueAtTime(f1, t1);
    }
    if (o.detune) osc.detune.value = o.detune;
    const aux: AudioNode[] = [];
    if (o.vib) {
      const [rate, cents, delay = 0] = o.vib;
      const l = c.createOscillator();
      l.frequency.value = rate;
      const g = c.createGain();
      const t1 = tm.t0 + delay / p;
      g.gain.setValueAtTime(0, tm.t0);
      g.gain.setValueAtTime(0, t1);
      g.gain.linearRampToValueAtTime(cents, t1 + 0.15);
      l.connect(g);
      g.connect(osc.detune);
      l.start(tm.t0);
      l.stop(tm.t0 + tm.len);
      aux.push(l, g);
    }
    if (o.fm) {
      const fm = o.fm;
      const m = c.createOscillator();
      m.type = fm.type ?? 'sine';
      m.frequency.value = this.hz((fm.f ?? o.f * (fm.ratio ?? 1)) * p);
      const g = c.createGain();
      const depth = fm.depth * p;
      if (fm.d) {
        g.gain.setValueAtTime(depth, tm.t0);
        g.gain.setTargetAtTime(depth * 0.12, tm.t0, fm.d / p);
      } else g.gain.value = depth;
      m.connect(g);
      g.connect(osc.frequency);
      m.start(tm.t0);
      m.stop(tm.t0 + tm.len);
      aux.push(m, g);
    }
    this.chain([osc], o, tm, aux, (t) => osc.start(t));
  }

  /** Several oscillators (a chord) sharing one filter and envelope. */
  chord(fs: readonly number[], o: Omit<ToneOpts, 'f'>): void {
    if (!fs.length) return;
    const c = this.ctx;
    const tm = this.time(o);
    const oscs = fs.map((f) => {
      const osc = c.createOscillator();
      osc.type = o.type ?? 'sawtooth';
      osc.frequency.value = this.hz(f * this.p);
      osc.detune.value = (o.detune ?? 0) + (Math.random() - 0.5) * 4;
      return osc;
    });
    this.chain(oscs, o, tm, [], (t) => {
      for (const x of oscs) x.start(t);
    });
  }

  /** A noise layer, read from a random spot of a shared table. */
  noise(o: NoiseOpts): void {
    const c = this.ctx;
    const tm = this.time(o);
    const src = c.createBufferSource();
    const buf = this.e.noise[o.kind ?? 'white'];
    src.buffer = buf;
    const rate = o.rate ?? 1;
    if (rate !== 1) src.playbackRate.value = rate;
    const need = tm.len * rate;
    let off: number;
    if (need < buf.duration - 0.05) off = Math.random() * (buf.duration - need - 0.02);
    else {
      src.loop = true;
      off = Math.random() * buf.duration * 0.9;
    }
    this.chain([src], o, tm, [], (t) => src.start(t, off));
  }

  /** Call after the last layer. Frees the voice at once if nothing was added. */
  done(): void {
    if (this.live === 0) {
      this.release();
      return;
    }
    if (this.tracked) this.e.track(this);
  }

  private hz(f: number): number {
    return clamp(f, 1, this.ctx.sampleRate * 0.48);
  }

  private time(o: LayerOpts): Timing {
    const p = this.p;
    const t0 = this.t + (o.at ?? 0) / p;
    const a = Math.max(0.0004, (o.a ?? 0.001) / p);
    const hold = Math.max(0, (o.hold ?? 0) / p);
    const d = Math.max(0.0015, o.d / p);
    const len = o.len !== undefined ? o.len / p : a + hold + d * 6.5;
    return { t0, a, hold, d, len: Math.max(len, a + 0.002) };
  }

  private biquad(fo: FilterOpts, tm: Timing, aux: AudioNode[]): BiquadFilterNode {
    const c = this.ctx;
    const p = this.p;
    const bq = c.createBiquadFilter();
    bq.type = fo.type;
    blockRate(bq.frequency);
    // Base value first, for the same reason as in tone().
    const f0 = this.hz(fo.f * p);
    bq.frequency.value = f0;
    bq.frequency.setValueAtTime(f0, tm.t0);
    if (fo.env) for (const [dt, f] of fo.env) bq.frequency.exponentialRampToValueAtTime(this.hz(f * p), tm.t0 + dt / p);
    if (fo.q !== undefined) bq.Q.value = fo.q;
    if (fo.gain !== undefined) bq.gain.value = fo.gain;
    if (fo.lfo) {
      const l = c.createOscillator();
      l.frequency.value = fo.lfo[0];
      const lg = c.createGain();
      lg.gain.value = fo.lfo[1] * p;
      l.connect(lg);
      lg.connect(bq.frequency);
      l.start(tm.t0);
      l.stop(tm.t0 + tm.len);
      aux.push(l, lg);
    }
    return bq;
  }

  private chain(srcs: AudioScheduledSourceNode[], o: LayerOpts, tm: Timing, aux: AudioNode[], start: (t: number) => void): void {
    const c = this.ctx;
    const { t0, a, hold, d, len } = tm;
    const path: AudioNode[] = [];
    for (const fo of list(o.filter)) path.push(this.biquad(fo, tm, aux));
    if (o.am) {
      const g = c.createGain();
      g.gain.value = 1 - o.am[1] / 2;
      const l = c.createOscillator();
      l.frequency.value = o.am[0];
      const lg = c.createGain();
      lg.gain.value = o.am[1] / 2;
      l.connect(lg);
      lg.connect(g.gain);
      l.start(t0);
      l.stop(t0 + len);
      aux.push(l, lg);
      path.push(g);
    }
    const env = c.createGain();
    const top = o.shape ? (o.drive ?? 1) : o.peak;
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(top, t0 + a);
    if (hold > 0) env.gain.setValueAtTime(top, t0 + a + hold);
    env.gain.setTargetAtTime(0, t0 + a + hold, d);
    path.push(env);
    if (o.shape) {
      const ws = c.createWaveShaper();
      ws.curve = this.e.curves[o.shape];
      path.push(ws);
    }
    for (const fo of list(o.post)) path.push(this.biquad(fo, tm, aux));
    if (o.shape) {
      const g = c.createGain();
      g.gain.value = o.peak;
      path.push(g);
    }
    if (o.pan !== undefined && typeof c.createStereoPanner === 'function') {
      const pn = c.createStereoPanner();
      pn.pan.value = clamp(o.pan, -1, 1);
      path.push(pn);
    }
    for (const s of srcs) s.connect(path[0]);
    for (let i = 0; i < path.length - 1; i++) path[i].connect(path[i + 1]);
    path[path.length - 1].connect(this.mix);
    start(t0);
    for (const s of srcs) s.stop(t0 + len);
    this.live++;
    srcs[0].onended = () => {
      for (const s of srcs) s.disconnect();
      for (const n of path) n.disconnect();
      for (const n of aux) n.disconnect();
      if (--this.live === 0) this.release();
    };
    this.end = Math.max(this.end, t0 + len);
  }

  private release(): void {
    this.out.disconnect();
    for (const n of this.extra) n.disconnect();
  }
}

export interface EngineOpts {
  /** Leave out the limiter and clipper (for level tests). */
  raw?: boolean;
  /** Leave out the shared reverb (saves CPU). */
  noReverb?: boolean;
}

/**
 * The mixer. Sound effects, music and the announcer each have a bus with its own volume and a
 * matching reverb send. All of it meets in the master volume, then a fast compressor that works as a
 * limiter, then a soft clipper, then the speakers.
 */
export class Engine {
  readonly ctx: BaseAudioContext;
  readonly master: GainNode;
  readonly bus: Record<BusKind, GainNode>;
  readonly wet: Record<BusKind, GainNode>;
  /** Music tracks connect here: a gentle compressor that glues the mix, ahead of the music volume. */
  readonly musicIn: AudioNode;
  readonly noise: Record<NoiseKind, AudioBuffer>;
  readonly curves: Record<CurveKind, Float32Array<ArrayBuffer>>;
  readonly limiter: DynamicsCompressorNode | null;
  private readonly duckers: GainNode[];
  private readonly vols: Record<VolumeKind, number>;
  private active: { end: number; vol: number; out: GainNode }[] = [];
  private duckUntil = 0;
  private duckDepth = 0;
  private musicBase = 1;

  constructor(ctx: BaseAudioContext, vols: Readonly<Record<VolumeKind, number>>, opts: EngineOpts = {}) {
    this.ctx = ctx;
    this.vols = { ...vols };
    const c = ctx;
    this.master = c.createGain();
    this.master.gain.value = this.vols.master;
    if (opts.raw) {
      this.limiter = null;
      this.master.connect(c.destination);
    } else {
      const lim = c.createDynamicsCompressor();
      lim.threshold.value = -6;
      lim.knee.value = 3;
      lim.ratio.value = 20;
      lim.attack.value = 0.001;
      lim.release.value = 0.14;
      const clip = c.createWaveShaper();
      clip.curve = clipCurve();
      this.master.connect(lim);
      lim.connect(clip);
      clip.connect(c.destination);
      this.limiter = lim;
    }
    const reverbIn = c.createGain();
    if (!opts.noReverb) {
      const conv = c.createConvolver();
      conv.buffer = makeImpulse(c, 2);
      const reverbOut = c.createGain();
      reverbOut.gain.value = 0.9;
      reverbIn.connect(conv);
      conv.connect(reverbOut);
      reverbOut.connect(this.master);
    }
    const gain = (v: number, to: AudioNode): GainNode => {
      const g = c.createGain();
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    const musicDuck = gain(1, this.master);
    const musicWetDuck = gain(1, reverbIn);
    this.duckers = [musicDuck, musicWetDuck];
    this.bus = {
      sfx: gain(this.vols.sfx, this.master),
      music: gain(this.vols.music, musicDuck),
      voice: gain(this.vols.voice, this.master),
    };
    this.wet = {
      sfx: gain(this.vols.sfx, reverbIn),
      music: gain(this.vols.music, musicWetDuck),
      voice: gain(this.vols.voice, reverbIn),
    };
    const glue = c.createDynamicsCompressor();
    glue.threshold.value = -18;
    glue.knee.value = 10;
    glue.ratio.value = 2.5;
    glue.attack.value = 0.01;
    glue.release.value = 0.25;
    glue.connect(this.bus.music);
    this.musicIn = glue;
    this.noise = makeNoise(c);
    this.curves = {
      soft: makeCurve((x) => Math.tanh(2.5 * x) / Math.tanh(2.5)),
      hard: makeCurve((x) => Math.tanh(7 * x) / Math.tanh(7)),
      fuzz: makeCurve((x) => Math.sign(x) * (1 - Math.exp(-14 * Math.abs(x))) / (1 - Math.exp(-14))),
      knee: makeCurve((x) => {
        const a = Math.abs(x);
        const y = a <= 0.5 ? a : 0.5 + 0.32 * Math.tanh((a - 0.5) / 0.32);
        return x < 0 ? -y : y;
      }, 4096),
    };
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  setVolume(kind: VolumeKind, v: number): void {
    this.vols[kind] = v;
    const now = this.ctx.currentTime;
    const set = (g: GainNode) => {
      holdParam(g.gain, now);
      g.gain.setTargetAtTime(v, now, 0.03);
    };
    if (kind === 'master') set(this.master);
    else {
      set(this.bus[kind]);
      set(this.wet[kind]);
    }
  }

  /**
   * A new sound effect voice, or null when too many are playing and this one is the quietest.
   * When the limit is hit by a louder sound, the quietest playing sound fades out to make room.
   */
  sfxVoice(o: SfxVoiceOpts): Voice | null {
    const now = this.ctx.currentTime;
    const bus = o.bus ?? 'sfx';
    if (!o.force) {
      this.active = this.active.filter((a) => a.end > now);
      if (this.active.length >= MAX_SFX_VOICES) {
        let q = 0;
        for (let i = 1; i < this.active.length; i++) if (this.active[i].vol < this.active[q].vol) q = i;
        if (o.vol <= this.active[q].vol) return null;
        const g = this.active[q].out.gain;
        holdParam(g, now);
        g.linearRampToValueAtTime(0, now + 0.025);
        this.active.splice(q, 1);
      }
    }
    const sends: [AudioNode, number][] = [];
    if (o.wet && o.wet > 0) sends.push([this.wet[bus], o.wet]);
    const v = new Voice(this, { dest: this.bus[bus], t: now, vol: o.vol, pan: o.pan, pitch: o.pitch, sends, sat: o.sat, pre: o.pre });
    v.tracked = !o.force;
    return v;
  }

  /** Called by Voice.done() for counted voices. */
  track(v: Voice): void {
    this.active.push({ end: v.end, vol: v.vol, out: v.out });
  }

  /** Number of sound effects still sounding (for tests and debugging). */
  get voices(): number {
    const now = this.ctx.currentTime;
    return this.active.filter((a) => a.end > now).length;
  }

  /** Lower the music by `amount` (0..1) for `seconds`, then let it swell back. Overlapping ducks merge. */
  duck(amount: number, seconds: number): void {
    const now = this.ctx.currentTime;
    const live = now < this.duckUntil;
    this.duckDepth = Math.max(clamp(amount, 0, 1), live ? this.duckDepth : 0);
    this.duckUntil = Math.max(live ? this.duckUntil : 0, now + Math.max(0, seconds));
    this.applyDuck(now);
  }

  /** Hold the music quieter while the game is paused. */
  setPaused(paused: boolean): void {
    const base = paused ? 0.35 : 1;
    if (base === this.musicBase) return;
    this.musicBase = base;
    this.applyDuck(this.ctx.currentTime);
  }

  private applyDuck(now: number): void {
    const ducking = now < this.duckUntil;
    const low = this.musicBase * (1 - (ducking ? this.duckDepth : 0));
    for (const n of this.duckers) {
      const g = n.gain;
      holdParam(g, now);
      g.setTargetAtTime(low, now, 0.015);
      if (ducking) g.setTargetAtTime(this.musicBase, this.duckUntil, 0.22);
    }
  }
}
