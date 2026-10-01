import type { CharacterDef } from '../sim/types.ts';
import { BLAZE } from './blaze.ts';
import { HARRIER } from './harrier.ts';
import { KESTREL } from './kestrel.ts';
import { WRAITH } from './wraith.ts';

export const ROSTER: CharacterDef[] = [BLAZE, WRAITH, HARRIER, KESTREL];

export function charById(id: string): CharacterDef {
  return ROSTER.find((c) => c.id === id) ?? ROSTER[0];
}
