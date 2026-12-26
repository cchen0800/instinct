import type { CharacterDef } from '../sim/types.ts';
import { BLAZE } from './blaze.ts';
import { CIRRUS } from './cirrus.ts';
import { GLYPH } from './glyph.ts';
import { GRANITE } from './granite.ts';
import { HARRIER } from './harrier.ts';
import { KESTREL } from './kestrel.ts';
import { NOVA } from './nova.ts';
import { POCKET } from './pocket.ts';
import { TALOS } from './talos.ts';
import { TWENTY } from './twenty.ts';
import { VESPER } from './vesper.ts';
import { WRAITH } from './wraith.ts';

// GRANITE and TALOS are the heavy fighters (Chris, 2026-12-22: "add heavys like bowser").
// GRANITE is the heaviest, with Bowser's numbers. TALOS is tall and heavy, with R.O.B.'s.
/** The fighters of the classic game. */
export const ROSTER: CharacterDef[] = [BLAZE, WRAITH, HARRIER, KESTREL, GRANITE, TALOS, VESPER];
/** Fighters made for the lifelike maps, from Chris's pictures (2026-12-26). */
export const NEW: CharacterDef[] = [NOVA, TWENTY, GLYPH, POCKET, CIRRUS];
/** Not finished: they load by name, for the tools, and stay out of the menus and the scorecard. */
const DRAFTS: CharacterDef[] = [];
/** Everyone who can be picked somewhere. Tests and tools go through this list. */
export const EVERYONE: CharacterDef[] = [...ROSTER, ...NEW];

export function charById(id: string): CharacterDef {
  return EVERYONE.find((c) => c.id === id) ?? DRAFTS.find((c) => c.id === id) ?? ROSTER[0];
}
