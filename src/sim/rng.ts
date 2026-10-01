// Seeded random numbers, so a match with the same seed and inputs plays out the same way.

export class Rng {
  private s: number;

  constructor(seed = 1) {
    this.s = seed >>> 0 || 1;
  }

  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Pick a key from a weight table. */
  weighted<K extends string>(table: Partial<Record<K, number>>): K {
    let total = 0;
    for (const k in table) total += Math.max(0, table[k] ?? 0);
    let r = this.next() * total;
    let last: K | undefined;
    for (const k in table) {
      const w = Math.max(0, table[k] ?? 0);
      last = k;
      if (r < w) return k;
      r -= w;
    }
    return last as K;
  }
}
