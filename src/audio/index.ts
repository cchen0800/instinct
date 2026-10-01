// Audio API used by the game. Placeholder until the synth module lands.
import type { HitEffect } from '../sim/types.ts';

export type TrackId = 'menu' | 'dusk' | 'void' | 'city' | 'forge' | 'results';

export const audio = {
  unlock(): void {},
  sfx(_name: string, _opts?: { vol?: number; pitch?: number; pan?: number }): void {},
  hit(_dmg: number, _fx: HitEffect, _strong: boolean, _pan: number): void {},
  music(_track: TrackId | null): void {},
  announce(_text: string): void {},
  setVolume(_kind: 'master' | 'sfx' | 'music' | 'voice', _v: number): void {},
};
