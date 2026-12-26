// The shiver of a hit. While both fighters stand frozen, the one who was struck shakes and the one who
// struck barely does. On the ground the shake is from side to side, in the air it is up and down, and it
// fades as the freeze runs out. It moves only the picture, never the place where a hit can land.
import type { Fighter } from '../sim/fighter.ts';

/** How far to draw the body from its true place, in game units. k: the share of the way to the last step. */
export function freezeShake(f: Fighter, k = 1): [number, number] {
  if (f.hitlag <= 0) return [0, 0];
  const size = f.pending ? Math.min(1.5, 0.55 + f.pending.kb / 110) : f.state === 'attack' ? 0.14 : 0.3;
  const at = (n: number) => size * Math.min(1, n / 5) * (n % 2 ? 1 : -1);
  const d = at(f.hitlag + 1) + (at(f.hitlag) - at(f.hitlag + 1)) * k;
  return f.grounded ? [d, 0] : [d * 0.25, d];
}
