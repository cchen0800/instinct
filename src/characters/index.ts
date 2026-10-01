import type { CharacterDef } from '../sim/types.ts';
import { BLAZE } from './blaze.ts';

export const ROSTER: CharacterDef[] = [BLAZE];

export function charById(id: string): CharacterDef {
  return ROSTER.find((c) => c.id === id) ?? ROSTER[0];
}
