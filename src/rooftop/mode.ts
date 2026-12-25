// The one switch for the rooftop experiment. Off unless the address has ?rooftop, so the normal game
// never loads or runs any of it.
//   ?rooftop                      Blaze against a CPU Blaze on the roof
//   &level=1..9                   CPU level (default 5)
//   &foe=kestrel  &char=wraith    other fighters   &stage=forge   another stage (original look)
//   &quality=ultra|high|balanced|light  drawing detail (default high)   &view=original  start in the original look
//   &city=la                      the first version: a downtown LA roof at sunset (default: neon, the futuristic city)
//   &city=fantasy                 a cliff-top ruin over a green valley, in daylight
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
export const rooftop = {
  on: q.has('rooftop'),
  view: (q.get('view') === 'original' ? 'original' : 'rooftop') as 'rooftop' | 'original',
  /** Set by the R key. The battle reads it once and starts over. */
  restart: false,
  /** ?seed=7 replays the same match every time, for before-and-after checks. */
  fixedSeed: q.has('seed'),
  city: (q.get('city') === 'la' ? 'la' : q.get('city') === 'fantasy' ? 'fantasy' : 'neon') as 'la' | 'neon' | 'fantasy',
  quality: (asked === 'ultra' || asked === 'balanced' || asked === 'light' ? asked : 'high') as Quality,
};

/** True when this stage should be drawn as the roof right now. */
export function showsRooftop(stageId: string): boolean {
  return rooftop.on && rooftop.view === 'rooftop' && stageId === 'skyline';
}
