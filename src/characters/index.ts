import type { CharacterDef } from '../sim/types.ts';
import { BLAZE } from './blaze.ts';
import { GRANITE } from './granite.ts';
import { HARRIER } from './harrier.ts';
import { KESTREL } from './kestrel.ts';
import { OPAL } from './opal.ts';
import { TALOS } from './talos.ts';
import { TANGO } from './tango.ts';
import { VESPER } from './vesper.ts';
import { WRAITH } from './wraith.ts';

// GRANITE and TALOS are the heavy fighters (Chris, 2026-12-22: "add heavys like bowser").
// GRANITE is the heaviest, with Bowser's numbers. TALOS is tall and heavy, with R.O.B.'s.
export const ROSTER: CharacterDef[] = [BLAZE, WRAITH, HARRIER, KESTREL, GRANITE, TALOS, VESPER, OPAL, TANGO];

export function charById(id: string): CharacterDef {
  return ROSTER.find((c) => c.id === id) ?? ROSTER[0];
}
