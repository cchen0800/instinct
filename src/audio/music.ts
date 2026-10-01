// The music player: a look-ahead scheduler that reads a track's score and books notes on the audio
// clock a little ahead of time, so timing stays tight even when the game loop stutters.
import type { TrackId } from './index.ts';
import { holdParam, type Engine } from './engine.ts';
import { Kit, type Inst } from './instruments.ts';
import type { Score } from './score.ts';
import { TRACKS } from './tracks.ts';

/** How far ahead notes are booked, in seconds. */
const LOOKAHEAD = 0.12;
/** How often the scheduler wakes up, in milliseconds. */
const TICK_MS = 25;

/** One playing copy of a track, with its own fader, echo and reverb send. */
class Song {
  readonly id: TrackId;
  private readonly sd: number;
  private readonly swing: number;
  private readonly fade: GainNode;
  private readonly revFade: GainNode;
  private readonly nodes: AudioNode[];
  private readonly score: Score;
  private readonly inst: Record<string, Inst>;
  private step = 0;
  private next: number;
  private stopAt = Infinity;

  constructor(e: Engine, id: TrackId, start: number, fadeIn: number) {
    const def = TRACKS[id];
    const c = e.ctx;
    this.id = id;
    this.sd = 60 / def.bpm / 4;
    this.swing = (def.swing ?? 0) * this.sd;
    const fade = (to: AudioNode): GainNode => {
      const g = c.createGain();
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(def.gain, start + Math.max(0.01, fadeIn));
      g.connect(to);
      return g;
    };
    this.fade = fade(e.musicIn);
    this.revFade = fade(e.wet.music);
    const dry = c.createGain();
    const rev = c.createGain();
    const dly = c.createGain();
    dry.connect(this.fade);
    rev.connect(this.revFade);
    // Tempo-synced echo with darker repeats.
    const dl = c.createDelay(2);
    dl.delayTime.value = Math.min(1.9, ((def.delay?.beats ?? 0.75) * 60) / def.bpm);
    const fb = c.createGain();
    fb.gain.value = def.delay?.fb ?? 0.3;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = def.delay?.lp ?? 3000;
    dly.connect(dl);
    dl.connect(lp);
    lp.connect(fb);
    fb.connect(dl);
    lp.connect(this.fade);
    this.nodes = [this.fade, this.revFade, dry, rev, dly, dl, fb, lp];
    this.inst = def.kit(new Kit(e, { dry, rev, dly }));
    this.score = def.build();
    this.next = start;
  }

  /** Book every step that starts before `until`. Skips ahead if the timer fell far behind. */
  pump(now: number, until: number): void {
    if (this.next < now - 0.03) {
      const skip = Math.ceil((now - this.next) / this.sd);
      this.step += skip;
      this.next += skip * this.sd;
    }
    const end = Math.min(until, this.stopAt);
    while (this.next < end) {
      this.play(this.step, this.next + (this.step % 2 === 1 ? this.swing : 0));
      this.step++;
      this.next += this.sd;
    }
  }

  fadeOut(now: number, dur: number): void {
    for (const g of [this.fade.gain, this.revFade.gain]) {
      holdParam(g, now);
      g.linearRampToValueAtTime(0, now + dur);
    }
    this.stopAt = Math.min(this.stopAt, now + dur);
  }

  /** Done fading and the echo tails have died out. */
  finished(now: number): boolean {
    return now > this.stopAt + 3;
  }

  dispose(): void {
    for (const n of this.nodes) n.disconnect();
  }

  private play(abs: number, t: number): void {
    const sc = this.score;
    const idx = abs < sc.intro ? abs : sc.intro + ((abs - sc.intro) % sc.loop);
    const row = sc.steps[idx];
    if (!row) return;
    for (const ev of row) {
      const f = this.inst[ev.i];
      if (!f) continue;
      try {
        f(t, ev.n, ev.d * this.sd, ev.v);
      } catch {
        // One broken note must not stop the music.
      }
    }
  }
}

export class MusicPlayer {
  current: TrackId | null = null;
  private readonly e: Engine;
  private songs: Song[] = [];
  private cur: Song | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(e: Engine) {
    this.e = e;
  }

  /** Crossfade to a track, or fade out with null. Asking for the track already playing does nothing. */
  play(id: TrackId | null): void {
    if (id === this.current) return;
    const now = this.e.ctx.currentTime;
    const prev = this.cur;
    if (prev) prev.fadeOut(now, id ? 0.9 : 1.4);
    this.cur = null;
    this.current = id;
    if (id) {
      const def = TRACKS[id];
      const s = new Song(this.e, id, now + (prev ? 0.2 : 0.05), prev ? 0.7 : def.fadeIn ?? 0.05);
      this.songs.push(s);
      this.cur = s;
    }
    if (this.timer === null) this.tick();
  }

  /** Book all notes up to `until` at once (offline rendering in tests). */
  pump(until: number): void {
    const now = this.e.ctx.currentTime;
    for (const s of this.songs) s.pump(now, until);
  }

  private readonly tick = (): void => {
    this.timer = null;
    const now = this.e.ctx.currentTime;
    const keep: Song[] = [];
    for (const s of this.songs) {
      s.pump(now, now + LOOKAHEAD);
      if (s.finished(now)) s.dispose();
      else keep.push(s);
    }
    this.songs = keep;
    if (keep.length) this.timer = setTimeout(this.tick, TICK_MS);
  };
}
