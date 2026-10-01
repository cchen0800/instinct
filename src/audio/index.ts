// Sound for Instinct: sound effects, hit sounds, music and the announcer, all synthesized live with
// the Web Audio API (no audio files).
// Safe to import anywhere, including Node: browser features are checked before use, nothing starts
// until unlock() runs from a key press or click, and no call here ever throws.
import type { HitEffect } from '../sim/types.ts';
import { Announcer, playImpact } from './announcer.ts';
import { Engine, type VolumeKind } from './engine.ts';
import { MusicPlayer } from './music.ts';
import { SFX_NAMES, playHit, playSfx, type SfxOpts } from './sfx.ts';

export type TrackId = 'menu' | 'dusk' | 'void' | 'city' | 'forge' | 'results';
export type { VolumeKind } from './engine.ts';

const vols: Record<VolumeKind, number> = { master: 0.8, sfx: 0.8, music: 0.5, voice: 0.9 };
let eng: Engine | null = null;
let player: MusicPlayer | null = null;
let wanted: TrackId | null = null;
const announcer = new Announcer();
/** Last time each sound started, to soften exact repeats in the same instant. */
const lastPlayed = new Map<string, number>();
let chargeStep = 0;
let chargeAt = -1;

function contextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/** The engine, if audio is unlocked and running. Before that, every sound is a silent no-op. */
function live(): Engine | null {
  if (!eng) return null;
  const st = (eng.ctx as AudioContext).state;
  return st === 'running' ? eng : null;
}

/** Volume factor for a repeat of the same sound: 0 skips an exact double, 0.55 softens a fast repeat. */
function repeatGate(key: string, now: number, canSkip: boolean): number {
  const prev = lastPlayed.get(key);
  lastPlayed.set(key, now);
  if (prev === undefined) return 1;
  const dt = now - prev;
  if (dt < 0.012) return canSkip ? 0 : 0.6;
  return dt < 0.035 ? 0.55 : 1;
}

export const audio = {
  /** Call on the first key press or click (every press is fine). Creates or resumes the audio context. */
  unlock(): void {
    try {
      if (!eng) {
        const AC = contextClass();
        if (!AC) return;
        let ctx: AudioContext;
        try {
          ctx = new AC({ latencyHint: 'interactive' });
        } catch {
          ctx = new AC();
        }
        eng = new Engine(ctx, vols);
        player = new MusicPlayer(eng);
        if (wanted) player.play(wanted);
      }
      const ctx = eng.ctx as AudioContext;
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') void ctx.resume().catch(() => {});
      announcer.init();
    } catch {
      // Sound is optional; the game runs without it.
    }
  },

  /** Play a named sound effect. Unknown names play a soft blip. */
  sfx(name: string, opts?: { vol?: number; pitch?: number; pan?: number }): void {
    const e = live();
    if (!e) return;
    try {
      const now = e.now;
      const o: SfxOpts = { ...opts };
      if (name === 'pause') e.setPaused(true);
      else if (name === 'unpause') e.setPaused(false);
      else if (name === 'charge') {
        // Each charge sparkle in a row sits a little higher, so holding a smash attack builds up.
        chargeStep = now - chargeAt < 0.4 ? Math.min(chargeStep + 1, 8) : 0;
        chargeAt = now;
        o.pitch = (o.pitch ?? 1) * (1 + chargeStep * 0.05);
      }
      const g = repeatGate(name, now, true);
      if (g <= 0) return;
      o.vol = (o.vol ?? 1) * g;
      playSfx(e, name, o);
    } catch {
      // Never let a sound break the game.
    }
  },

  /** The hit sound. `dmg` in percent, `strong` for big launches, `pan` from -1 (left) to 1 (right). */
  hit(dmg: number, fx: HitEffect, strong: boolean, pan: number): void {
    const e = live();
    if (!e) return;
    try {
      const g = repeatGate('hit', e.now, false);
      playHit(e, Number.isFinite(dmg) ? dmg : 5, fx, strong, Number.isFinite(pan) ? pan : 0, g);
    } catch {
      // Never let a sound break the game.
    }
  },

  /** Crossfade to a looping track; null fades the music out. Safe to call before unlock (it starts then). */
  music(track: TrackId | null): void {
    wanted = track;
    if (!player || !eng) return;
    try {
      eng.setPaused(false);
      player.play(track);
    } catch {
      // Never let music break the game.
    }
  },

  /** The announcer voice with a big impact under it. Ducks the music while it speaks. */
  announce(text: string): void {
    const e = live();
    if (!e) return;
    try {
      playImpact(e, text);
      announcer.say(text, vols.master * vols.voice * 1.1);
    } catch {
      // Speech is optional.
    }
  },

  /** Set a volume from 0 to 1. */
  setVolume(kind: 'master' | 'sfx' | 'music' | 'voice', v: number): void {
    const x = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : vols[kind];
    vols[kind] = x;
    try {
      eng?.setVolume(kind, x);
    } catch {
      // Ignore.
    }
  },

  getVolume(kind: 'master' | 'sfx' | 'music' | 'voice'): number {
    return vols[kind];
  },

  /** Lower the music by `amount` (0..1) for `frames` game frames (60 per second), then bring it back. */
  duck(amount: number, frames: number): void {
    const e = live();
    if (!e) return;
    try {
      e.duck(amount, Math.max(0, frames) / 60);
    } catch {
      // Ignore.
    }
  },

  /** The track that is playing or asked for (null when silent). */
  track(): TrackId | null {
    return wanted;
  },

  /** True once the audio context is running. */
  ready(): boolean {
    return live() !== null;
  },

  /** Every named sound effect, for a sound test screen. */
  sfxNames: SFX_NAMES,
};
