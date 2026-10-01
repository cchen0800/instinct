// The announcer: the browser's built-in speech voice, pitched down, with a synthesized impact
// (a low boom and a burst of filtered noise) under each call so "3, 2, 1, GO!" lands hard.
import type { Engine } from './engine.ts';

/** Voice names to look for, best first: deep male or neutral English voices on Mac, Chrome and Windows. */
const PREFER = [
  'Daniel', 'Alex', 'Google UK English Male', 'Microsoft Guy', 'Microsoft Ryan', 'Microsoft Davis',
  'Microsoft David', 'Microsoft Mark', 'Arthur', 'Aaron', 'Ralph', 'Reed', 'Fred', 'Google US English',
];

function speech(): SpeechSynthesis | null {
  try {
    if (typeof window === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return null;
    return window.speechSynthesis ?? null;
  } catch {
    return null;
  }
}

export class Announcer {
  private voice: SpeechSynthesisVoice | null = null;
  private started = false;

  /** Load the voice list and wake the speech engine (call from a key press or click). */
  init(): void {
    if (this.started) return;
    const s = speech();
    if (!s) return;
    this.started = true;
    this.pick();
    try {
      s.addEventListener('voiceschanged', () => this.pick());
    } catch {
      // Older browsers: the voice is picked again on the first call instead.
    }
    try {
      // A silent utterance makes the first real call start sooner.
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      s.speak(u);
    } catch {
      // Speech is optional.
    }
  }

  /** Speak `text`. Returns false when the browser has no speech. */
  say(text: string, volume: number): boolean {
    const s = speech();
    if (!s) return false;
    try {
      if (!this.voice) this.pick();
      // Drop anything still queued so the countdown never lags behind the screen.
      if (s.speaking || s.pending) s.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (this.voice) {
        u.voice = this.voice;
        u.lang = this.voice.lang;
      } else u.lang = 'en-US';
      u.pitch = 0.6;
      u.rate = 0.95;
      u.volume = Math.max(0, Math.min(1, volume));
      s.speak(u);
      return true;
    } catch {
      return false;
    }
  }

  private pick(): void {
    const s = speech();
    if (!s) return;
    let all: SpeechSynthesisVoice[];
    try {
      all = s.getVoices().filter((v) => /^en/i.test(v.lang));
    } catch {
      return;
    }
    let best: SpeechSynthesisVoice | null = null;
    let bestScore = -Infinity;
    for (const v of all) {
      const i = PREFER.findIndex((n) => v.name.includes(n));
      let score = i >= 0 ? 100 - i * 3 : 0;
      if (v.localService) score += 6;
      if (/female|woman|samantha|victoria|karen|moira|tessa|zira|susan|hazel/i.test(v.name)) score -= 20;
      // macOS novelty voices (singing, whispering, robots) are never right for an announcer.
      if (/bad news|good news|bahh|bells|boing|bubbles|cellos|jester|organ|trinoids|whisper|zarvox|wobble|superstar|hysterical|grandma|grandpa|junior|albert/i.test(v.name)) score -= 60;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    if (best) this.voice = best;
  }
}

/** The hit under each announcer call. GO and GAME get the biggest one; countdown numbers rise in pitch. */
export function playImpact(e: Engine, text: string): void {
  const key = text.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const size = key === 'go' || key === 'game' ? 1 : /^\d+$/.test(key) ? 0.5 : 0.75;
  const pitch = key === '3' ? 0.94 : key === '1' ? 1.07 : 1;
  const v = e.sfxVoice({ bus: 'voice', vol: 1, pitch, wet: 0.22 + 0.18 * size, force: true, sat: true });
  if (!v) return;
  // Low boom, a low-mid thud that small speakers can play, a saturated noise burst, and a crack on top.
  v.tone({ type: 'sine', at: 0.004, f: 100, f1: 32, glide: 0.45, a: 0.003, hold: 0.03, d: 0.15 + 0.2 * size, peak: 0.34 + 0.12 * size, shape: 'soft', drive: 0.9 });
  v.tone({ type: 'triangle', at: 0.002, f: 260, f1: 70, glide: 0.15, a: 0.002, d: 0.06 + 0.03 * size, peak: 0.25 + 0.1 * size, shape: 'soft', drive: 1 });
  v.noise({ kind: 'white', a: 0.002, hold: 0.01, d: 0.05 + 0.08 * size, peak: 0.25 + 0.1 * size, filter: { type: 'bandpass', f: 1500, env: [[0.35, 250]], q: 0.7 }, shape: 'hard', drive: 1.6 });
  v.noise({ kind: 'white', a: 0.0005, d: 0.015, peak: 0.3, filter: { type: 'highpass', f: 3000 } });
  if (size >= 1) {
    v.noise({ kind: 'white', a: 0.003, d: 0.4, peak: 0.16, filter: { type: 'highpass', f: 6000 } });
    v.tone({ type: 'sine', f: 55, f1: 30, glide: 0.6, at: 0.03, a: 0.004, hold: 0.05, d: 0.3, peak: 0.22 });
  }
  v.done();
  e.duck(0.55, size >= 1 ? 1.1 : 0.7);
}
