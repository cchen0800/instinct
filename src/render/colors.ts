// Color helpers. Colors are '#rrggbb' strings.

const cache = new Map<string, [number, number, number]>();

export function rgb(hex: string): [number, number, number] {
  let c = cache.get(hex);
  if (!c) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    cache.set(hex, c);
  }
  return c;
}

export function rgba(hex: string, a: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Darken (k < 1) or lighten toward white (k > 1). */
export function shade(hex: string, k: number): string {
  const [r, g, b] = rgb(hex);
  if (k <= 1) return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
  const t = Math.min(1, k - 1);
  return `rgb(${Math.round(r + (255 - r) * t)},${Math.round(g + (255 - g) * t)},${Math.round(b + (255 - b) * t)})`;
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return `rgb(${Math.round(r1 + (r2 - r1) * t)},${Math.round(g1 + (g2 - g1) * t)},${Math.round(b1 + (b2 - b1) * t)})`;
}

/** Damage percent color: white, then yellow, orange, red, deep red. */
export function percentColor(p: number): string {
  const stops: [number, string][] = [
    [0, '#ffffff'],
    [35, '#fff2a8'],
    [70, '#ffb347'],
    [110, '#ff5a36'],
    [160, '#d61f2c'],
    [220, '#8a0f1e'],
  ];
  for (let i = 1; i < stops.length; i++) {
    if (p <= stops[i][0]) {
      const [p0, c0] = stops[i - 1];
      const [p1, c1] = stops[i];
      return mix(c0, c1, (p - p0) / (p1 - p0));
    }
  }
  return stops[stops.length - 1][1];
}

export const OUTLINE = '#0c0910';

/** Player colors, muted to sit with the pastel stages: coral, sky teal, gold, sage. */
export const PORT_COLORS = ['#e2806f', '#78b8c8', '#d9b26a', '#9cc49a'];
/** Red, blue and green teams. */
export const TEAM_COLORS = ['#ff3b4e', '#3b8bff', '#33d17a'];

/** The color that marks a fighter: its team's in a team battle, else its player slot's. */
export function fighterColor(m: { cfg: { teams: boolean } }, f: { id: number; team: number }): string {
  return m.cfg.teams ? TEAM_COLORS[f.team % TEAM_COLORS.length] : PORT_COLORS[f.id % PORT_COLORS.length];
}

/** Each fighter's own light: the streak when they send someone flying, their burst, their way back in. */
export const LIGHT: Record<string, string> = { blaze: '#ff8038', wraith: '#4a9cff', vesper: '#ffc25a', talos: '#ff6a4a', granite: '#a45cff', nova: '#8fd0ff', twenty: '#ffb050', glyph: '#e4ecff', pocket: '#4fe0ae', cirrus: '#ff9ccb' };
