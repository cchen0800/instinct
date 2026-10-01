import type { CharacterDef } from '../sim/types.ts';
import { BLAZE } from './blaze.ts';
import { KESTREL } from './kestrel.ts';
import { TALOS } from './talos.ts';
import { WRAITH } from './wraith.ts';

export const ROSTER: CharacterDef[] = [BLAZE, WRAITH, TALOS, KESTREL];

export function charById(id: string): CharacterDef {
  return ROSTER.find((c) => c.id === id) ?? ROSTER[0];
}
