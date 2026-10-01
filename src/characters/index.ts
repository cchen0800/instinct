import type { CharacterDef } from '../sim/types.ts';
import { BLAZE } from './blaze.ts';
import { GRANITE } from './granite.ts';
import { KESTREL } from './kestrel.ts';
import { VOLT } from './volt.ts';

export const ROSTER: CharacterDef[] = [BLAZE, VOLT, GRANITE, KESTREL];

export function charById(id: string): CharacterDef {
  return ROSTER.find((c) => c.id === id) ?? ROSTER[0];
}
