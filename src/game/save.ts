// Settings and records, kept in this browser's local storage. Every read and write is guarded:
// a private window or blocked storage just means nothing is remembered.

export interface Settings {
  stocks: number;
  /** Minutes; 0 = no time limit. */
  time: number;
  music: number;
  sfx: number;
  voice: number;
  rumble: boolean;
  tapJumpPad: boolean;
  tapJumpKb: boolean;
  /** Screen shake strength, 0..1. */
  shake: number;
  showHitboxes: boolean;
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
  stocks: 3,
  time: 0,
  music: 0.5,
  sfx: 0.8,
  voice: 0.9,
  rumble: true,
  tapJumpPad: true,
  tapJumpKb: false,
  shake: 1,
  showHitboxes: false,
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
  return read('instinct.settings', DEFAULT_SETTINGS);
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
