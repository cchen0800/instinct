// Which game opens. Since 2026-12-25 (Chris: "make this now the original game") it is the lifelike one:
// Blaze against a CPU Blaze on a lifelike map, with its own menus (src/game/scenes/lifelike.ts).
//   ?classic                      the game as it was before: seven fighters, Gauntlet, Training, five stages.
//                                 It never loads or runs any of the lifelike code.
//   ?quick                        a classic fight at once, for tests
// For the lifelike game (the old ?rooftop still works and changes nothing):
//   &level=1..9                   CPU level (default 5)
//   &foe=vesper  &char=wraith     other fighters   &stage=forge   another stage (original look)
//   &quality=ultra|high|balanced|light  drawing detail (default balanced, for speed)   &view=original  start in the original look
//   &city=la                      the first version: a downtown LA roof at sunset
//   &city=neon                    a futuristic city at night
//   &city=fantasy                 a cliff-top ruin over a green valley, in daylight (the default)
//   &play                         skip the start menu (any set match, such as &level or &seed, skips it too)
//   &auto=7                       a CPU of this level plays both sides (captures and speed tests)
//   &seed=7                       the same match every time   &step  no clock: a test moves the game by hand
// While playing: V switches between the rooftop and the original look, R restarts the match.
const q = new URLSearchParams(globalThis.location?.search ?? '');

export type Quality = 'ultra' | 'high' | 'balanced' | 'light';

export interface Preset {
  /** The tallest 3D picture drawn, in pixels. The screen shows it scaled up; the HUD stays sharp. */
  lines: number;
  shadow: number;
  density: number;
  particles: number;
}

export const PRESETS: Record<Quality, Preset> = {
  ultra: { lines: 1800, shadow: 4096, density: 1, particles: 1 },
  high: { lines: 1440, shadow: 4096, density: 1, particles: 1 },
  balanced: { lines: 1080, shadow: 3072, density: 1, particles: 1 },
  light: { lines: 810, shadow: 1536, density: 0.6, particles: 0.6 },
};

const asked = q.get('quality');
/** The map in the address, or the one last picked in the menu. */
function lastMap(): string | null {
  try {
    return JSON.parse(globalThis.localStorage?.getItem('instinct.lifelike') ?? '{}')?.city ?? null;
  } catch {
    return null;
  }
}
const wanted = q.get('city') ?? lastMap();
export const rooftop = {
  on: !!globalThis.location && !q.has('classic') && !q.has('quick'),
  view: (q.get('view') === 'original' ? 'original' : 'rooftop') as 'rooftop' | 'original',
  /** Set by the R key. The battle reads it once and starts over. */
  restart: false,
  /** Go straight into the fight: the menu opened the page again to load another map. */
  play: q.has('play'),
  training: q.get('play') === 'training',
  /** True while a menu is up, when V and R do nothing. */
  menu: false,
  /** ?seed=7 replays the same match every time, for before-and-after checks. */
  fixedSeed: q.has('seed'),
  city: (wanted === 'la' || wanted === 'neon' ? wanted : 'fantasy') as 'la' | 'neon' | 'fantasy',
  quality: (asked === 'ultra' || asked === 'high' || asked === 'light' ? asked : 'balanced') as Quality,
};

/** True when this stage should be drawn as the roof right now. */
export function showsRooftop(stageId: string): boolean {
  return rooftop.on && rooftop.view === 'rooftop' && stageId === 'skyline';
}
