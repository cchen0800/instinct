// What POCKET's rules and his body share: where his antenna points, how far his hand is out on its hose, how he turns,
// and when his jets burn. All in his own space: x forward, y up, angles in degrees (0 = forward, 90 = up).
import type { Fighter } from '../sim/fighter.ts';
import type { Pt } from '../sim/rig.ts';

/** His body is drawn at this size. Everything about the antenna is measured before it. */
export const SIZE = 0.9;
type Track = readonly (readonly [number, ...number[]])[];
/** Values between key frames, eased. Null outside them. */
function at(track: Track, f: number): number[] | null {
  if (f < track[0][0] || f > track[track.length - 1][0]) return null;
  for (let i = 1; i < track.length; i++) {
    const [a, ...p] = track[i - 1], [b, ...q] = track[i];
    if (f <= b) {
      const k = (f - a) / (b - a || 1);
      return p.map((v, n) => v + (q[n] - v) * k);
    }
  }
  return null;
}

/** Where the antenna is fixed on the backpack, from the hips. */
export const MAST: Pt = { x: -4.4, y: 6.9 };
/** Move, then [frame, angle, length]. The rod is 8.6 long at rest and pulls out for a whip. */
const WHIP: Record<string, Track> = {
  utilt: [[0, 94, 8.6], [3, 12, 11], [4, 22, 13.5], [6, 62, 14.5], [8, 100, 15], [10, 138, 14.5], [13, 156, 12], [22, 94, 8.6]],
  uair: [[0, 94, 8.6], [5, 158, 12], [7, 140, 14.5], [10, 90, 15], [12, 52, 14.5], [16, 34, 12], [34, 94, 8.6]],
  nspecial: [[0, 94, 8.6], [8, 72, 11.5], [13, 66, 12], [16, 78, 11.5], [38, 94, 8.6]],
};
export const whip = (f: Fighter): { ang: number; len: number } | null => {
  const v = f.state === 'attack' && WHIP[f.moveId] ? at(WHIP[f.moveId], f.mf) : null;
  return v && { ang: v[0], len: v[1] };
};
/** The point `k` of the way along the antenna on frame `mf` of a move, from the feet of a standing POCKET. */
export function mastAt(move: string, mf: number, k: number, hip: number): Pt {
  const [a, l] = at(WHIP[move], mf) ?? [94, 8.6], r = (a * Math.PI) / 180;
  return { x: (MAST.x + Math.cos(r) * l * k) * SIZE, y: hip + (MAST.y + Math.sin(r) * l * k) * SIZE };
}

/** The near hand on its hose: [frame, forward, up]. */
export const HOSE: Record<string, Track> = {
  fsmash: [[11, 3, 6.4], [13, 14.5, 7], [16, 15.5, 7], [20, 14, 6.6], [30, 6, 5.4]],
  sspecial: [[11, 3, 6.6], [13, 10, 7], [16, 18, 7], [19, 24, 7], [22, 22, 7], [32, 6, 6]],
};
export const hose = (f: Fighter): Pt | null => {
  const id = f.moveId === 'sspecialAir' ? 'sspecial' : f.moveId, v = f.state === 'attack' && HOSE[id] ? at(HOSE[id], f.mf) : null;
  return v && { x: v[0], y: v[1] };
};

/** Turns about his own axis: move, then [frame, turns]. */
const TURNS: Record<string, Track> = { dsmash: [[5, 0], [19, 2.5], [28, 3]], nair: [[5, 0], [18, 2], [30, 3]] };
export const turned = (f: Fighter): number => (f.state === 'attack' && TURNS[f.moveId] ? (at(TURNS[f.moveId], f.mf)?.[0] ?? 0) : 0) * Math.PI * 2;

/** The jets under his backpack: how long the flame is. */
export function jet(f: Fighter): number {
  if (f.state === 'attack') {
    if (/^uspecial/.test(f.moveId)) return f.mf < 9 ? 0 : f.mf <= 10 ? 2.4 : f.mf <= 28 ? 7.5 : 0;
    if (f.moveId === 'bair') return f.mf >= 6 && f.mf <= 13 ? 8 : 0;
    if (f.moveId === 'dashAttack') return f.mf >= 6 && f.mf <= 18 ? 4 : 0;
    return 0;
  }
  if (f.state === 'entrance') return f.entering && f.y > f.home.y + 0.5 ? 5 : 0;
  return f.state === 'air' && f.jumpsLeft < f.attrs.jumps && f.vy > 1 ? 3 : 0;
}
/** How bright the glass face is, 0 to 1. */
export const bright = (f: Fighter): number => (f.state === 'attack' && f.moveId === 'dspecial' ? Math.max(0, f.mf < 9 ? (f.mf - 4) / 12 : 1 - (f.mf - 9) / 12) : 0);
