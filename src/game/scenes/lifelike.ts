// The lifelike maps as a whole: start menu, fight, pause and result, with one menu for all of them.
// The fight is the normal BattleScene. What is picked here is kept apart from the original game's settings.
import { audio } from '../../audio/index.ts';
import { charById } from '../../characters/index.ts';
import { GUIDES } from '../../characters/guides.ts';
import { rooftop } from '../../rooftop/mode.ts';
import { MAPS, Menu, type City, type Page, type Pair, type Readout, type Row, type Table } from '../../rooftop/menu.ts';
import { warmWords } from '../../render/hud.ts';
import { stageById } from '../../sim/stage.ts';
import type { App, Scene } from '../app.ts';
import { Battle } from '../battle.ts';
import { exitGame, exitLabel } from '../exit.ts';
import { LAYOUTS, LAYOUT_IDS, fillKeys, type LayoutId } from '../keys.ts';
import { BattleScene } from './battle-scene.ts';
import { PAD } from './controls.ts';

const KEY = 'instinct.lifelike';
/** The fighters with a lifelike-map body. */
export const FIGHTERS = ['blaze', 'vesper', 'wraith', 'talos', 'granite', 'nova', 'twenty', 'glyph', 'pocket', 'cirrus'] as const;
type Who = (typeof FIGHTERS)[number];
const who = (v: unknown): Who => (FIGHTERS.includes(v as Who) ? (v as Who) : 'blaze');
type Make = (level: number | null, mode: 'battle' | 'training', me?: string, foe?: string) => BattleScene;
interface Picks {
  me: Who;
  foe: Who;
  city: City;
  level: number;
  stocks: number;
  layout: LayoutId;
  /** Format of the saved picks. 2 = the "WASD aims" keys are the default. */
  v: number;
  sfx: number;
  voice: number;
  shake: number;
  rumble: boolean;
}

type At = 'start' | 'fight' | 'pause' | 'over';
const between = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : or);
/** Lines about screens this version does not have. */
const here = ([what]: [string, string]) => !/^(Fighter moves|Reset)/.test(what);
const sentence = (s: string) => (s[0].toUpperCase() + s.slice(1).toLowerCase()).replace('Wasd', 'WASD');

export class LifelikeScene implements Scene {
  private menu = new Menu();
  private at: At = 'start';
  private sub: '' | 'controls' | 'settings' = '';
  private fight: BattleScene;
  /** Two fighters who only stand there, behind the start menu and the result. */
  private lobby: Battle | null = null;
  private picks: Picks;
  /** The address asked for a set match: play exactly that. */
  private readonly direct: boolean;
  private readonly make: Make;
  private training = false;
  private result: Table | null = null;
  private title = '';
  private waited = 0;
  /** Steps that a menu has been up. */
  private shown = 0;

  constructor(app: App, direct: boolean, make: Make) {
    this.direct = direct;
    this.make = make;
    const s = app.settings;
    let old: Partial<Picks> = {};
    try {
      old = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
    } catch {
      // Nothing saved, or storage is blocked.
    }
    this.picks = {
      me: who(old.me),
      foe: who(old.foe),
      city: rooftop.city,
      level: between(old.level, 1, 9, 5),
      stocks: between(old.stocks, 1, 5, s.stocks),
      // Picks saved before the "WASD aims" keys move to them once.
      v: 2,
      layout: old.v === 2 && LAYOUT_IDS.includes(old.layout as LayoutId) ? (old.layout as LayoutId) : 'stick',
      sfx: between(old.sfx, 0, 1, s.sfx),
      voice: between(old.voice, 0, 1, s.voice),
      shake: between(old.shake, 0, 1, s.shake),
      rumble: typeof old.rumble === 'boolean' ? old.rumble : s.rumble,
    };
    this.fight = direct ? make(null, 'battle') : make(this.picks.level, 'battle', this.picks.me, this.picks.foe);
  }

  /** The two fighters picked, for the map pictures. */
  private get pair(): Pair {
    return [this.picks.me, this.picks.foe];
  }

  /** The match in play. */
  get battle(): Battle {
    return this.fight.battle;
  }

  /** How to play the fighter in your hands. */
  private get guide(): (typeof GUIDES)[string] {
    return GUIDES[this.battle.m.fighters[0].char.id] ?? GUIDES.blaze;
  }

  enter(app: App): void {
    this.menu.onHover = () => audio.sfx('cursor');
    this.menu.onClick = () => audio.sfx('menuSelect');
    if (!this.direct) this.use(app);
    if (this.direct || rooftop.play) this.begin(app, rooftop.training);
    else this.home(app);
  }

  /** Put the picks to work for this visit only. The original game's saved settings are not written. */
  private use(app: App): void {
    const { layout, sfx, voice, shake, rumble, stocks } = this.picks;
    // The classic game's time limit and hit circles have no switch here, so they stay off.
    Object.assign(app.settings, { layout, sfx, voice, shake, rumble, stocks, time: 0, showHitboxes: false });
    const boxes = app.r.showBoxes;
    app.applySettings();
    app.r.showBoxes = boxes;
  }

  private save(app: App): void {
    this.use(app);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.picks));
    } catch {
      // Not saved. The picks still hold until the page closes.
    }
  }

  private home(app: App): void {
    this.fight.leave(app);
    this.menu.readout(null);
    this.at = 'start';
    this.sub = '';
    this.stand(-1);
  }

  /** Two fighters side by side on the stage, seen up close. */
  private stand(winner: number): void {
    rooftop.view = 'rooftop';
    const ids = this.at === 'over' ? this.battle.m.fighters.map((f) => f.char) : [this.picks.me, this.picks.foe].map(charById);
    const b = new Battle(
      { stage: stageById('skyline'), players: [0, 1].map((i) => ({ char: ids[i], palette: i, team: i, cpu: 0, name: '' })), stocks: 1, time: 0, teams: false, seed: 1 },
      [null, null],
    );
    b.skipIntro();
    b.m.fighters.forEach((f, i) => {
      f.x = i ? 9 : -9;
      if (winner >= 0) f.go(i === winner ? 'victory' : 'defeat');
    });
    this.lobby = b;
  }

  private begin(app: App, training = this.training): void {
    if (!this.direct && this.picks.city !== rooftop.city) {
      // Another map means loading another world, so the page opens again, straight into the fight.
      this.save(app);
      this.menu.still(this.picks.city, this.pair);
      this.menu.loading(true);
      const u = new URL(location.href);
      u.searchParams.set('city', this.picks.city);
      u.searchParams.set('play', training ? 'training' : '');
      location.replace(u);
      return;
    }
    this.fight.leave(app);
    this.training = training;
    const [me, foe] = this.direct ? [] : [this.picks.me, this.picks.foe];
    this.fight = this.make(training ? 0 : this.direct ? null : this.picks.level, training ? 'training' : 'battle', me, foe);
    this.fight.hooks.plain = true;
    this.fight.hooks.onPause = () => {
      this.at = 'pause';
      this.sub = '';
    };
    this.fight.hooks.onEnd = (_, b) => this.over(b);
    this.fight.enter(app);
    // The hit circles belong to the drawn fighters. Here they start switched off.
    app.r.showBoxes = app.settings.showHitboxes;
    this.lobby = null;
    this.result = null;
    this.at = 'fight';
    this.sub = '';
    this.waited = 0;
    rooftop.restart = false;
    this.menu.hide();
  }

  /** Read the numbers at the last blow. The fighters move on for a moment after it, and one may still fall. */
  private count(b: Battle): void {
    const [me, foe] = b.m.fighters;
    this.title = b.m.winner === me.id ? 'You win' : b.m.winner === foe.id ? 'You lose' : 'Draw';
    const line = (name: string, f: (x: typeof me) => string | number) => [name, String(f(me)), String(f(foe))];
    this.result = {
      title: '',
      head: ['', 'You', 'Opponent'],
      rows: [
        line('Knockouts', (f) => f.stats.kos),
        line('Lives left', (f) => Math.max(0, f.stocks)),
        line('Damage dealt', (f) => `${Math.round(f.stats.dmgDealt)}%`),
        line('Hits landed', (f) => f.stats.hits),
        line('Longest combo', (f) => f.stats.bestCombo),
      ],
    };
  }

  private over(b: Battle): void {
    if (!this.result) this.count(b);
    this.at = 'over';
    this.sub = '';
    this.stand(b.m.winner);
  }

  private page(app: App): Page {
    const pad = app.dev.startsWith('pad');
    const p = this.picks;
    const hints: [string, string][] = pad ? [['D-pad', 'Move'], ['✕', 'Select']] : [['W A S D', 'Move'], ['Enter', 'Select']];
    const back: [string, string] = [pad ? '○' : 'Esc', this.at === 'pause' && !this.sub ? 'Resume' : 'Back'];
    const change = (f: () => void) => {
      f();
      this.save(app);
    };
    const turn = <T,>(all: readonly T[], now: T, d: number) => all[(all.indexOf(now) + d + all.length) % all.length];
    const limit = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const goBack: Row = { label: 'Back', act: () => this.back(app) };

    if (this.sub === 'settings') {
      const vol = (label: string, k: 'sfx' | 'voice'): Row => ({ label, value: p[k] ? `${Math.round(p[k] * 10)}` : 'Off', step: (d) => change(() => (p[k] = limit(Math.round(p[k] * 10 + d) / 10, 0, 1))) });
      return {
        name: 'settings',
        title: 'Settings',
        rows: [
          vol('Sound effects', 'sfx'),
          vol('Announcer', 'voice'),
          { label: 'Screen shake', value: p.shake === 0 ? 'Off' : p.shake < 1 ? 'Low' : 'Full', step: (d) => change(() => (p.shake = turn([0, 0.5, 1], p.shake, d))) },
          { label: 'Vibration', value: p.rumble ? 'On' : 'Off', step: () => change(() => (p.rumble = !p.rumble)) },
          { label: 'Full screen', value: document.fullscreenElement ? 'On' : 'Off', step: () => app.input.onFullscreen?.() },
          goBack,
        ],
        hints: [...hints, back],
      };
    }
    if (this.sub === 'controls') {
      const l = LAYOUTS[p.layout];
      return {
        name: 'controls',
        title: 'Controls',
        rows: [{ label: 'Keyboard', value: sentence(l.name), step: (d) => change(() => (p.layout = turn(LAYOUT_IDS, p.layout, d))) }, goBack],
        table: pad ? { title: 'Controller', rows: PAD.filter(here) } : { title: 'Keyboard', rows: l.rows.filter(here) },
        hints: [...hints, back],
      };
    }
    const controls: Row = { label: 'Controls', act: () => (this.sub = 'controls') };
    const settings: Row = { label: 'Settings', act: () => (this.sub = 'settings') };
    const exit: Row = { label: exitLabel(), act: exitGame };
    if (this.at === 'pause' && this.training) {
      const names: Record<string, string> = { CPU: 'Opponent', 'CPU DAMAGE': 'Opponent damage', SPEED: 'Speed', HITBOXES: 'Hit circles' };
      const own = this.fight.menuRows(app).filter((r) => names[r.label]).map((r): Row => ({ label: names[r.label], value: r.value && sentence(r.value), step: r.step }));
      return {
        name: 'training',
        title: 'Training',
        rows: [{ label: 'Resume', main: true, act: () => this.resume(app) }, { label: 'Reset', act: () => this.reset(app) }, ...own, controls, settings, { label: 'Main menu', act: () => this.home(app) }, exit],
        table: { title: 'Special moves', rows: this.guide.specials.map(([k, n, what]) => [fillKeys(k), n, fillKeys(what)]) },
        hints: [...hints, back],
      };
    }
    if (this.at === 'pause') {
      return {
        name: 'pause',
        title: 'Paused',
        rows: [{ label: 'Resume', main: true, act: () => this.resume(app) }, { label: 'Restart', act: () => this.begin(app) }, controls, settings, { label: 'Main menu', act: () => this.home(app) }, exit],
        table: { title: 'Special moves', rows: this.guide.specials.map(([k, n, what]) => [fillKeys(k), n, fillKeys(what)]) },
        hints: [...hints, back],
      };
    }
    const level: Row = { label: 'Opponent level', value: `${p.level}`, step: (d) => change(() => (p.level = limit(p.level + d, 1, 9))) };
    if (this.at === 'over') {
      return {
        name: 'over',
        title: this.title,
        rows: [{ label: 'Rematch', main: true, act: () => this.begin(app) }, level, { label: 'Main menu', act: () => this.home(app) }, exit],
        table: this.result ?? undefined,
        inside: true,
        hints: [...hints, back],
      };
    }
    const pick = (label: string, k: 'me' | 'foe'): Row => ({ label, value: sentence(charById(p[k]).name), step: (d) => change(() => {
      p[k] = turn(FIGHTERS, p[k], d);
      this.stand(-1);
    }) });
    return {
      name: 'start',
      title: 'Instinct',
      rows: [
        { label: 'Fight', main: true, act: () => this.begin(app, false) },
        { label: 'Training', act: () => this.begin(app, true) },
        pick('Fighter', 'me'),
        pick('Opponent', 'foe'),
        { label: 'Map', maps: { now: p.city, who: this.pair, pick: (id) => change(() => (p.city = id)) }, step: (d) => change(() => (p.city = turn(MAPS.map((m) => m.id), p.city, d))) },
        level,
        { label: 'Lives', value: `${p.stocks}`, step: (d) => change(() => (p.stocks = limit(p.stocks + d, 1, 5))) },
        controls,
        settings,
        { label: 'Classic game', act: () => location.replace(`${location.pathname}?classic`) },
        exit,
      ],
      hints,
    };
  }

  /** What training shows while you play: the last move, and what it did. */
  private numbers(app: App): Readout {
    const r = this.fight.readout;
    const pad = app.dev.startsWith('pad');
    return {
      title: r?.move ?? 'Training',
      cells: [
        ['Hits on frame', r ? (r.to > r.from ? `${r.from} to ${r.to}` : `${r.from}`) : '-'],
        ['Free on frame', r ? `${r.free}` : '-'],
        ['Landing delay', r?.land != null ? `${r.land}` : '-'],
        ['Damage', r?.dmg ? `${r.dmg.toFixed(1)}%` : '-'],
        ['Combo', r?.combo ? `${r.combo} ${r.combo === 1 ? 'hit' : 'hits'}, ${r.total.toFixed(1)}%` : '-'],
      ],
      hints: pad ? [['L3', 'Reset'], ['Options', 'Settings']] : [['R', 'Reset'], ['Esc', 'Settings']],
    };
  }

  private resume(app: App): void {
    this.at = 'fight';
    rooftop.restart = false;
    app.input.release();
    this.menu.hide();
  }

  /** Training: start over with the partner, damage and speed that are set, the same as the R key. */
  private reset(app: App): void {
    this.resume(app);
    rooftop.restart = true;
  }

  private back(app: App): void {
    if (this.sub) {
      this.sub = '';
      this.menu.show(this.page(app));
      this.menu.recall(this.at === 'pause' && this.training ? 'training' : this.at);
    }
    else if (this.at === 'pause') this.resume(app);
    else if (this.at === 'over') this.home(app);
  }

  /** The 3D world is on screen, or has had long enough and the original look stands in. */
  private ready(app: App): boolean {
    return !!app.r.roof?.ready || this.waited > 900;
  }

  tick(app: App): void {
    rooftop.menu = this.at !== 'fight';
    if (this.at === 'fight') {
      if (!this.direct && !this.ready(app)) {
        this.waited++;
        this.menu.still(rooftop.city, this.pair);
        this.menu.loading(true);
        return;
      }
      if (this.waited) {
        this.waited = 0;
        this.menu.hide();
      }
      // R: a new match through the front door, so nothing of the old result is kept.
      if (rooftop.restart && !this.training) this.begin(app);
      this.fight.tick(app);
      if (this.training && this.at === 'fight') this.menu.readout(this.numbers(app));
      if (this.at === 'fight' && !this.result && this.battle.m.phase === 'end') this.count(this.battle);
      return;
    }
    // Switching the sound on takes a tenth of a second. Here it does not hold up the first key press.
    if (++this.shown === 25) {
      audio.unlock();
      warmWords(app.r.dpr);
    }
    this.menu.readout(null);
    this.lobby?.tick(app.input, app.r);
    const m = app.menu;
    this.menu.show(this.page(app));
    if (this.at === 'start' && !this.ready(app)) this.waited++;
    // The still stands in for a map that is not loaded, and lifts off when the live one is ready.
    this.menu.still(this.at === 'start' && (this.picks.city !== rooftop.city || !this.ready(app)) ? this.picks.city : null, this.pair);
    const row = this.menu.current;
    if (m.up || m.down) {
      this.menu.move(m.down ? 1 : -1);
      audio.sfx('cursor');
    } else if (m.back || (m.start && app.dev.startsWith('pad') && this.at === 'pause')) {
      if (this.sub || this.at !== 'start') audio.sfx(this.at === 'pause' && !this.sub ? 'unpause' : 'menuBack');
      this.back(app);
    } else if (row?.step && (m.left || m.right)) {
      row.step(m.left ? -1 : 1);
      audio.sfx('menuMove');
    } else if (m.ok || m.start) {
      audio.sfx(row?.main ? 'menuStart' : 'menuSelect');
      if (row?.act) row.act();
      else row?.step?.(1);
    }
  }

  private held = 0;
  private heldSize = '';
  /** Paused: a few pictures to let everything settle, then the last one stays until something changes. */
  still(app: App): boolean {
    const size = `${app.r.W} ${app.r.H} ${app.r.dpr} ${app.r.showBoxes}`;
    if (this.at !== 'pause' || size !== this.heldSize) this.held = 0;
    this.heldSize = size;
    return ++this.held > 12;
  }

  draw(app: App): void {
    const cam = app.r.cam;
    app.r.hudOff = this.at !== 'fight';
    if (!this.lobby) {
      cam.hold = null;
      this.fight.draw(app);
      return;
    }
    // Close on the two fighters, who stand to the right of the menu.
    const high = 30;
    cam.hold = { x: (-0.18 * high * app.r.W) / app.r.H, y: high * 0.367, high };
    this.lobby.draw(app.r);
  }
}
