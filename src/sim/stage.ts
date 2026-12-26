// Stage geometry: one solid main platform (with grabbable ledges), pass-through platforms, blast zones.

export interface SolidDef {
  x1: number;
  x2: number;
  top: number;
  bottom: number;
  ledges: boolean;
}

export interface PlatformDef {
  x1: number;
  x2: number;
  y: number;
  /** Optional motion: offset from the base position at frame t. */
  move?: { ax: number; ay: number; period: number };
}

export interface StageDef {
  id: string;
  name: string;
  subtitle: string;
  solids: SolidDef[];
  platforms: PlatformDef[];
  blast: { left: number; right: number; top: number; bottom: number };
  /** Camera may not show beyond this box. */
  cam: { left: number; right: number; top: number; bottom: number };
  spawns: [number, number][];
  respawn: [number, number][];
  theme: StageTheme;
}

export type StageTheme = 'dusk' | 'void' | 'city' | 'forge' | 'grid';

export interface Ledge {
  id: number;
  x: number;
  y: number;
  /** -1: the left edge of the stage (hang on its left side). 1: the right edge. */
  side: -1 | 1;
  occupant: number;
}

export interface PlatformState {
  id: number;
  x1: number;
  x2: number;
  y: number;
  dx: number;
  dy: number;
}

/** Surface a fighter can stand on. Solids use ids 0..99, platforms 100+. */
export interface Surface {
  id: number;
  x1: number;
  x2: number;
  y: number;
  solid: boolean;
}

export class Stage {
  readonly def: StageDef;
  readonly ledges: Ledge[] = [];
  readonly plats: PlatformState[];

  constructor(def: StageDef) {
    this.def = def;
    let id = 0;
    for (const s of def.solids) {
      if (!s.ledges) continue;
      this.ledges.push({ id: id++, x: s.x1, y: s.top, side: -1, occupant: -1 });
      this.ledges.push({ id: id++, x: s.x2, y: s.top, side: 1, occupant: -1 });
    }
    this.plats = def.platforms.map((p, i) => ({ id: 100 + i, x1: p.x1, x2: p.x2, y: p.y, dx: 0, dy: 0 }));
    this.update(0);
  }

  update(frame: number): void {
    this.def.platforms.forEach((p, i) => {
      const st = this.plats[i];
      let ox = 0;
      let oy = 0;
      if (p.move) {
        const ph = (frame / p.move.period) * Math.PI * 2;
        ox = Math.sin(ph) * p.move.ax;
        oy = Math.sin(ph * 2) * p.move.ay;
      }
      const nx1 = p.x1 + ox;
      const ny = p.y + oy;
      st.dx = nx1 - st.x1;
      st.dy = ny - st.y;
      st.x1 = nx1;
      st.x2 = p.x2 + ox;
      st.y = ny;
    });
  }

  surface(id: number): Surface | null {
    if (id >= 100) {
      const p = this.plats[id - 100];
      return p ? { id, x1: p.x1, x2: p.x2, y: p.y, solid: false } : null;
    }
    const s = this.def.solids[id];
    return s ? { id, x1: s.x1, x2: s.x2, y: s.top, solid: true } : null;
  }

  /** Horizontal center of the main stage. */
  centerX(): number {
    const s = this.def.solids[0];
    return (s.x1 + s.x2) / 2;
  }

  mainEdges(): [number, number] {
    const s = this.def.solids[0];
    return [s.x1, s.x2];
  }

  /** True if x is above the main stage's top surface. */
  overStage(x: number, margin = 0): boolean {
    for (const s of this.def.solids) if (x >= s.x1 - margin && x <= s.x2 + margin) return true;
    return false;
  }
}

// ---------------------------------------------------------------- stage list

export const STAGES: StageDef[] = [
  {
    // Battlefield layout (Ultimate measurements).
    id: 'proving',
    name: 'Proving Grounds',
    subtitle: 'Three platforms. The classic.',
    solids: [{ x1: -80, x2: 80, top: 0, bottom: -36, ledges: true }],
    platforms: [
      { x1: -59.4, x2: -24.8, y: 24.1 },
      { x1: 24.8, x2: 59.4, y: 24.1 },
      { x1: -17.3, x2: 17.3, y: 47.2 },
    ],
    blast: { left: -240, right: 240, top: 192, bottom: -140 },
    cam: { left: -170, right: 170, top: 130, bottom: -80 },
    spawns: [[-40, 0], [40, 0], [-14, 0], [14, 0]],
    respawn: [[0, 70], [-28, 70], [28, 70], [0, 88]],
    theme: 'dusk',
  },
  {
    // Final Destination layout.
    id: 'final',
    name: 'Final Horizon',
    subtitle: 'Flat. No platforms. No excuses.',
    solids: [{ x1: -80, x2: 80, top: 0, bottom: -34, ledges: true }],
    platforms: [],
    blast: { left: -240, right: 240, top: 180, bottom: -140 },
    cam: { left: -180, right: 180, top: 130, bottom: -60 },
    spawns: [[-45, 0], [45, 0], [-16, 0], [16, 0]],
    respawn: [[0, 50], [-30, 50], [30, 50], [0, 68]],
    theme: 'void',
  },
  {
    // Smashville layout: one platform drifting side to side.
    id: 'skyline',
    name: 'Skyline',
    subtitle: 'One platform that drifts back and forth.',
    solids: [{ x1: -69.6, x2: 69.6, top: 0, bottom: -28, ledges: true }],
    platforms: [{ x1: -23.8, x2: 23.8, y: 28.8, move: { ax: 48, ay: 0, period: 960 } }],
    blast: { left: -230, right: 230, top: 190, bottom: -115 },
    cam: { left: -160, right: 160, top: 140, bottom: -50 },
    spawns: [[-38, 0], [38, 0], [-13, 0], [13, 0]],
    // Lower than on the other stages: the camera stays closer here.
    respawn: [[0, 54], [-28, 54], [28, 54], [0, 72]],
    theme: 'city',
  },
  {
    // Pokemon Stadium 2 layout: wide floor, two low platforms.
    id: 'forge',
    name: 'The Forge',
    subtitle: 'Wide floor, two low platforms.',
    solids: [{ x1: -93.8, x2: 93.8, top: 0, bottom: -30, ledges: true }],
    platforms: [
      { x1: -56.1, x2: -25.2, y: 27.1 },
      { x1: 25.2, x2: 56.1, y: 27.1 },
    ],
    blast: { left: -250, right: 250, top: 180, bottom: -125 },
    cam: { left: -180, right: 180, top: 130, bottom: -50 },
    spawns: [[-45, 0], [45, 0], [-16, 0], [16, 0]],
    respawn: [[0, 70], [-30, 70], [30, 70], [0, 88]],
    theme: 'forge',
  },
];

/**
 * The Training Arena: a long flat floor with a measuring grid behind it (one square is 10 units),
 * and one platform on each side. It is only used by Training, so it is not in STAGES.
 */
export const TRAINING_STAGE: StageDef = {
  id: 'arena',
  name: 'Training Arena',
  subtitle: 'A long flat floor and a measuring grid.',
  solids: [{ x1: -110, x2: 110, top: 0, bottom: -32, ledges: true }],
  platforms: [
    { x1: -98, x2: -64, y: 24.1 },
    { x1: 64, x2: 98, y: 24.1 },
  ],
  blast: { left: -270, right: 270, top: 190, bottom: -140 },
  cam: { left: -200, right: 200, top: 130, bottom: -60 },
  spawns: [[-20, 0], [20, 0], [-45, 0], [45, 0]],
  respawn: [[0, 60], [-30, 60], [30, 60], [0, 78]],
  theme: 'grid',
};

export function stageById(id: string): StageDef {
  if (id === TRAINING_STAGE.id) return TRAINING_STAGE;
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}
