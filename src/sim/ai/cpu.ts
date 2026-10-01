// CPU player. (Temporary simple version: walks toward the target and attacks.)
import type { Fighter } from '../fighter.ts';
import type { Match } from '../match.ts';
import { Rng } from '../rng.ts';
import { NEUTRAL_INPUT, type InputFrame } from '../types.ts';

export class Cpu {
  readonly f: Fighter;
  readonly level: number;
  private rng: Rng;
  constructor(f: Fighter, level: number, seed: number) {
    this.f = f;
    this.level = level;
    this.rng = new Rng(seed);
  }
  think(m: Match): InputFrame {
    const f = this.f;
    const o = m.fighters.find((x) => x !== f && x.stocks > 0 && x.state !== 'dead');
    const inp: InputFrame = { ...NEUTRAL_INPUT };
    if (!o) return inp;
    const dx = o.x - f.x;
    if (Math.abs(dx) > 14) inp.x = Math.sign(dx) * 0.6;
    else if (this.rng.chance(0.05)) inp.attack = true;
    return inp;
  }
}
