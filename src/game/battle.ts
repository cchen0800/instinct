// The fight itself: steps the match at 60 fps, feeds inputs (people and CPUs), and adds the drama
// (hit freeze on KO blows, slow motion on the last KO, rumble, sound).
import { AWAY, SMACK, flungWay } from '../rooftop/flung.ts';
import { showsRooftop } from '../rooftop/mode.ts';
import { audio } from '../audio/index.ts';
import { Cpu } from '../sim/ai/cpu.ts';
import type { Fighter } from '../sim/fighter.ts';
import { Match, type MatchConfig } from '../sim/match.ts';
import { NEUTRAL_INPUT, type InputFrame } from '../sim/types.ts';
import type { Renderer } from '../render/renderer.ts';
import { bigText } from '../render/hud.ts';
import { fighterColor } from '../render/colors.ts';
import type { DeviceId, Input } from './input.ts';

export class Battle {
  readonly m: Match;
  readonly devices: (DeviceId | null)[];
  /** One CPU brain per fighter, or null. Training swaps these while the match runs. */
  readonly cpus: (Cpu | null)[];
  /** Training: a fixed script for a fighter (jump, shield). It wins over the CPU brain and the device. */
  readonly scripts: (((f: Fighter, m: Match) => InputFrame) | null)[];
  /** Training: 1 is full speed, 2 is half speed, 4 is quarter speed. */
  speed = 1;
  /** Training starts at once, with no countdown and no "Go!". */
  private noIntro = false;
  /** Whole-game freeze frames (dramatic KO hits). */
  freeze = 0;
  /** Slow motion: frames remaining, stepping every other frame. */
  slow = 0;
  private slowTick = 0;
  /**
   * For drawing only. In slow motion the fight steps once every few ticks. These say where between two of its
   * steps the picture is, so the lifelike maps can show true slow motion instead of holding each step.
   */
  readonly show = { step: 0, wait: 0, stretch: 1, freeze: 0 };
  done = false;
  private gameText = 0;
  t = 0;

  constructor(cfg: MatchConfig, devices: (DeviceId | null)[]) {
    this.m = new Match(cfg);
    this.devices = devices;
    this.cpus = cfg.players.map((p, i) => (p.cpu > 0 ? new Cpu(this.m.fighters[i], p.cpu, cfg.seed * 31 + i * 7919) : null));
    this.scripts = cfg.players.map(() => null);
  }

  /** Skip the countdown: everyone stands ready and the match is live. */
  skipIntro(): void {
    this.noIntro = true;
    this.m.phase = 'play';
    this.m.countdown = 0;
    for (const f of this.m.fighters) f.ready();
  }

  /** Give fighter i a CPU brain of this level, or take it away with level 0. */
  setCpu(i: number, level: number): void {
    this.cpus[i] = level > 0 ? new Cpu(this.m.fighters[i], level, this.m.cfg.seed * 31 + i * 7919 + this.m.frame) : null;
  }

  /** Advance one display tick (60 Hz). Pausing is handled by the scene that owns the battle. */
  tick(input: Input, r: Renderer): void {
    this.t++;
    if (this.freeze > 0) {
      this.freeze--;
      this.show.freeze++;
      this.show.wait++;
      r.cam.update(this.m, r.W, r.H);
      return;
    }
    if (this.slow > 0) {
      this.slow--;
      if (++this.slowTick % 3 !== 0) {
        this.show.wait++;
        return;
      }
    }
    if (this.speed > 1 && this.t % this.speed !== 0) {
      this.show.wait++;
      return;
    }
    const inputs: InputFrame[] = this.m.fighters.map((f, i) => {
      const script = this.scripts[i];
      if (script) return script(f, this.m);
      const cpu = this.cpus[i];
      if (cpu) return cpu.think(this.m);
      const d = this.devices[i];
      return d ? input.frame(d) : NEUTRAL_INPUT;
    });
    this.m.step(inputs);
    this.react(input, r);
    Object.assign(this.show, { step: this.show.step + 1, wait: 0, stretch: this.slow > 0 ? 3 : this.speed, freeze: 0 });
    r.consume(this.m, this.m.events);
    r.tick(this.m);
    if (this.m.phase === 'end') {
      this.gameText++;
      if (this.gameText > 135) this.done = true;
    }
  }

  /** Sounds that come some steps after what caused them. */
  private later: { n: number; name: string }[] = [];
  private react(input: Input, r: Renderer): void {
    const m = this.m;
    for (const s of this.later) if (--s.n === 0) audio.sfx(s.name);
    this.later = this.later.filter((s) => s.n > 0);
    for (const e of m.events) {
      const pan = (x: number) => Math.max(-1, Math.min(1, (x - r.cam.x) / 120));
      switch (e.t) {
        case 'hit': {
          audio.hit(e.dmg, e.fx, e.kb > 90, pan(e.x));
          const victimDev = this.devices[e.v];
          const atkDev = this.devices[e.a];
          if (victimDev) input.rumble(victimDev, Math.min(1, e.kb / 140), Math.min(1, e.dmg / 15), 80 + Math.min(200, e.kb));
          if (atkDev) input.rumble(atkDev, Math.min(0.6, e.dmg / 25), Math.min(0.8, e.dmg / 18), 60);
          if (e.ko && e.kb > 100) {
            // Ultimate-style dramatic zoom on a blow that will KO.
            const v = m.fighters[e.v];
            const lastStock = v.stocks <= 1 && m.fighters.filter((f) => f.stocks > 0).length <= 2;
            this.freeze = lastStock ? 18 : 9;
            r.koZoom = this.freeze + 4;
            r.koColor = fighterColor(m, m.fighters[e.a]);
            r.cam.focus = { x: e.x, y: e.y, zoom: lastStock ? 2.2 : 1.7, t: this.freeze };
            r.flash = 3;
            audio.sfx(lastStock ? 'koHitFinal' : 'koHit', { pan: pan(e.x) });
          }
          break;
        }
        case 'shieldHit': audio.sfx('shieldHit', { pan: pan(e.x) }); break;
        case 'parry': audio.sfx('parry', { pan: pan(e.x) }); break;
        case 'shieldBreak': audio.sfx('shieldBreak', { pan: pan(e.x) }); break;
        case 'clank': audio.sfx('clang', { pan: pan(e.x) }); break;
        case 'ko': {
          const way = showsRooftop(m.stage.def.id) ? flungWay(m, e) : null;
          audio.sfx('ko', { pan: pan(e.x), vol: way ? 0.45 : 1 });
          if (way) {
            audio.sfx('flung', { vol: way === 'sky' ? 1 : 0.6 });
            this.later.push(way === 'sky' ? { n: AWAY, name: 'twinkle' } : { n: SMACK, name: 'smack' });
          }
          const d = this.devices[e.v];
          if (d) input.rumble(d, 1, 1, 400);
          const alive = m.fighters.filter((f) => f.stocks > 0).length;
          if (alive <= 1 || m.phase === 'end') {
            this.slow = 48;
            this.slowTick = 0;
          }
          break;
        }
        case 'jump': audio.sfx(e.air ? 'jump2' : 'jump', { pan: pan(e.x), vol: 0.6 }); break;
        case 'land': if (e.hard) audio.sfx('land', { pan: pan(e.x), vol: 0.5 }); break;
        case 'dash': audio.sfx('dash', { pan: pan(e.x), vol: 0.5 }); break;
        case 'ledge': audio.sfx('ledge', { pan: pan(e.x), vol: 0.6 }); break;
        case 'tech': audio.sfx('tech', { pan: pan(e.x) }); break;
        case 'grab': audio.sfx('grab', { pan: pan(e.x) }); break;
        case 'throw': audio.sfx('throw', { pan: pan(e.x) }); break;
        case 'swing': audio.sfx(e.weight === 2 ? 'swingHeavy' : e.weight === 1 ? 'swing' : 'swingLight', { pan: pan(e.x), vol: 0.55 }); break;
        case 'shoot': audio.sfx('shoot_' + e.kind, { pan: pan(e.x) }); break;
        case 'reflect': audio.sfx('reflect', { pan: pan(e.x) }); break;
        case 'respawn': audio.sfx('respawn', { pan: pan(e.x), vol: 0.6 }); break;
        case 'charge': audio.sfx('charge', { pan: pan(e.x), vol: 0.35 }); break;
        case 'airdodge': audio.sfx('dodge', { pan: pan(e.x), vol: 0.4 }); break;
        case 'sfx': audio.sfx(e.name, { pan: pan(e.x) }); break;
        case 'gameEnd':
          audio.announce('Game!');
          audio.sfx('game');
          break;
      }
    }
    if (m.phase === 'countdown') {
      const c = m.countdown;
      if (c === 149) audio.announce('3');
      if (c === 99) audio.announce('2');
      if (c === 49) audio.announce('1');
    }
    if (m.phase === 'play' && m.frame === 151 && !this.noIntro) audio.announce('Go!');
  }

  draw(r: Renderer): void {
    r.frame(this.m, this.t, this.show);
    const { ctx, W, H, dpr } = r;
    if (this.m.phase === 'end') {
      const k = Math.min(1, this.gameText / 12);
      bigText(ctx, 'GAME!', W / 2, H * (r.cam.portrait ? 0.2 : 0.42 - 0.22 * Math.max(0, Math.min(1, (this.gameText - 14) / 20))), Math.min(W, H) * (0.3 - 0.08 * k), '#ffd447', dpr, Math.min(1, this.gameText / 6));
    }
  }
}
