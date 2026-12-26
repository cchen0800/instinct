// Settings and records, kept in this browser's local storage. Every read and write is guarded:
// a private window or blocked storage just means nothing is remembered.

import { LAYOUT_IDS, type LayoutId } from './keys.ts';

export interface Settings {
  /** Settings format. 2 = W jumps on the keyboard and the arrow keys are the buttons. 3 = the "arrows hit" layout is the default. 4 = the Letters look is the default. 6 = the "WASD aims" layout is the default. */
  v: number;
  /** What the arrow keys do (see keys.ts). */
  layout: LayoutId;
  stocks: number;
  /** Minutes; 0 = no time limit. */
  time: number;
  sfx: number;
  voice: number;
  rumble: boolean;
  tapJumpPad: boolean;
  tapJumpKb: boolean;
  /** Screen shake strength, 0..1. */
  shake: number;
  showHitboxes: boolean;
  /** How matches are drawn: 'ascii' is rows of letters on black, 'real' is lit like a physical scene, 'flat' is solid bands of color. */
  look: 'ascii' | 'real' | 'flat';
  /** Game speed next to real Smash speed: 1 is the same, 0.9 is a tenth slower. */
  speed: number;
}

export interface SlotSave {
  kind: 'human' | 'cpu' | 'off';
  char: string;
  palette: number;
  level: number;
}

export interface Records {
  matches: number;
  wins: number;
  losses: number;
  kos: number;
  /** Highest CPU level beaten in a 1-on-1. */
  bestLevelBeaten: number;
  gauntletBest: number;
  /** Gauntlet clears per character id. */
  gauntletClears: Record<string, number>;
  lastSlots: SlotSave[] | null;
  lastStage: string;
}

const DEFAULT_SETTINGS: Settings = {
  v: 6,
  layout: 'stick',
  stocks: 3,
  time: 0,
  sfx: 0.8,
  voice: 0.9,
  rumble: true,
  tapJumpPad: true,
  tapJumpKb: true,
  shake: 1,
  showHitboxes: false,
  look: 'real',
  speed: 1,
};

const DEFAULT_RECORDS: Records = {
  matches: 0,
  wins: 0,
  losses: 0,
  kos: 0,
  bestLevelBeaten: 0,
  gauntletBest: 0,
  gauntletClears: {},
  lastSlots: null,
  lastStage: 'proving',
};

function read<T>(key: string, def: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return structuredClone(def);
    return { ...structuredClone(def), ...JSON.parse(raw) };
  } catch {
    return structuredClone(def);
  }
}

function write(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // Storage blocked: settings last only for this session.
  }
}

export function loadSettings(): Settings {
  const s = read<Settings & { v?: number }>('instinct.settings', { ...DEFAULT_SETTINGS, v: 0 });
  // Settings saved before the arrow-key layouts had W jump turned off. W is now the jump key.
  if ((s.v ?? 0) < 2) {
    s.v = 2;
    s.tapJumpKb = true;
  }
  // "Arrows hit" arrived on 2026-12-21 as the new default: move every older save to it once.
  if ((s.v ?? 0) < 3) {
    s.v = 3;
    s.layout = 'direct';
  }
  // The Letters look arrived on 2026-12-21 as the new default: move every older save to it once.
  if ((s.v ?? 0) < 4) {
    s.v = 4;
    s.look = 'ascii';
  }
  // 2026-12-22: Chris found everything in letters "too intense". The 3D look is the default again,
  // with one fighter (WRAITH) drawn in letters. Move every older save to it once.
  if ((s.v ?? 0) < 5) {
    s.v = 5;
    s.look = 'real';
  }
  // "WASD aims" arrived on 2026-12-25 as the new default: move every older save to it once.
  if ((s.v ?? 0) < 6) {
    s.v = 6;
    s.layout = 'stick';
  }
  if (!LAYOUT_IDS.includes(s.layout)) s.layout = 'stick';
  if (s.look !== 'flat' && s.look !== 'ascii') s.look = 'real';
  if (![1, 0.95, 0.9, 0.85, 0.8].includes(s.speed)) s.speed = 1;
  return s as Settings;
}

export function saveSettings(s: Settings): void {
  write('instinct.settings', s);
}

export function loadRecords(): Records {
  return read('instinct.records', DEFAULT_RECORDS);
}

export function saveRecords(r: Records): void {
  write('instinct.records', r);
}
