// The menu of the lifelike maps: real page elements over the live 3D picture. It only shows what it is
// given and reports what was chosen. The scene (src/game/scenes/lifelike.ts) decides what happens.
export type City = 'fantasy' | 'neon' | 'la';
export const MAPS: { id: City; name: string }[] = [
  { id: 'fantasy', name: 'Garden' },
  { id: 'neon', name: 'Neon city' },
  { id: 'la', name: 'Rooftop' },
];

/** Who stands in the map pictures: your fighter on the left, the opponent on the right. */
export type Pair = readonly [me: string, foe: string];

/**
 * One picture for each map and fighter, with that fighter on both sides (tools/rooftop/menu-pics.ts
 * takes them). A map picture is the left side of one and the right side of another.
 */
const PICTURES = import.meta.glob<string>('../assets/menu/*.webp', { eager: true, import: 'default' });
const picture = (map: City, fighter: string): string => PICTURES[`../assets/menu/${map}-${fighter}.webp`] ?? PICTURES[`../assets/menu/${map}-blaze.webp`];

export interface Row {
  label: string;
  /** Shown at the right, between two arrows when `step` is set. */
  value?: string;
  /** Change the value by one step. */
  step?: (d: number) => void;
  act?: () => void;
  /** The map row: three pictures to pick from. */
  maps?: { now: City; who: Pair; pick: (id: City) => void };
  /** The one large button. */
  main?: boolean;
}
export interface Table {
  title: string;
  head?: string[];
  rows: string[][];
}
/** The small panel of numbers in training. */
export interface Readout {
  title: string;
  cells: [string, string][];
  hints: [string, string][];
}
export interface Page {
  /** A new name plays the entrance again. */
  name: string;
  title?: string;
  note?: string;
  rows: Row[];
  table?: Table;
  /** Put the table in the menu's own column, so the fighters stay in view. */
  inside?: boolean;
  hints: [string, string][];
}

// The motion of every page, from the same set of timings as the other apps: nothing over 0.3 s, only fading and moving.
const CSS = `
#menu { --u: min(calc(100vw / 1280), calc(100vh / 720)); --ease: cubic-bezier(0.23, 1, 0.32, 1); position: fixed; inset: 0; z-index: 5; overflow: hidden;
  font: 400 calc(16 * var(--u))/1.4 Geist, 'Helvetica Neue', Arial, sans-serif; color: #fff; user-select: none; -webkit-user-select: none; opacity: 0; visibility: hidden; transition: opacity .2s var(--ease), visibility 0s .2s; }
#menu.on { opacity: 1; visibility: visible; transition: opacity .24s var(--ease); }
#menu .still { position: absolute; left: 50%; top: 50%; width: max(100vw, 177.78vh); aspect-ratio: 16 / 9; transform: translate(-50%, -50%); opacity: 0; transition: opacity .28s ease; }
#menu .still img { position: absolute; inset: 0; width: 100%; height: 100%; }
/* The two fighters stand on either side of 68% across, where the pictures are joined. */
#menu .right { -webkit-mask-image: linear-gradient(90deg, transparent 66%, #000 70%); mask-image: linear-gradient(90deg, transparent 66%, #000 70%); }
#menu .still.on { opacity: 1; }
#menu .shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(9,11,13,.9) 0%, rgba(9,11,13,.8) 28%, rgba(9,11,13,.32) 47%, rgba(9,11,13,0) 62%), linear-gradient(0deg, rgba(9,11,13,.6), rgba(9,11,13,0) 16%); }
#menu.wide .shade { background: rgba(9,11,13,.72); }
#menu .page { position: absolute; left: calc(56 * var(--u)); top: 0; bottom: calc(64 * var(--u)); width: calc(430 * var(--u)); display: flex; flex-direction: column; justify-content: center; }
#menu .side { position: absolute; left: calc(556 * var(--u)); right: calc(56 * var(--u)); top: 0; bottom: calc(64 * var(--u)); display: flex; flex-direction: column; justify-content: center; }
#menu .in { animation: menu-rise .28s var(--ease) both; }
@keyframes menu-rise { from { opacity: 0; transform: translateY(calc(10 * var(--u))); } }
#menu h1 { margin: 0 0 calc(24 * var(--u)); font-size: calc(46 * var(--u)); line-height: 1.05; font-weight: 600; letter-spacing: -.03em; }
#menu h1.logo { font-size: calc(68 * var(--u)); margin-bottom: calc(28 * var(--u)); letter-spacing: -.045em; }
#menu .note { margin: calc(-14 * var(--u)) 0 calc(22 * var(--u)); color: rgba(255,255,255,.72); }
#menu .row { position: relative; box-sizing: border-box; min-height: calc(48 * var(--u)); padding: 0 calc(16 * var(--u)); margin: 0 calc(-16 * var(--u)); display: flex; align-items: center; justify-content: space-between; cursor: pointer; border-radius: calc(6 * var(--u)); font-size: calc(18 * var(--u)); color: rgba(255,255,255,.86); transition: background .1s ease, color .1s ease; }
#menu .row.sel { background: #fff; color: #0e0e0e; }
#menu .row.main { margin: 0 0 calc(12 * var(--u)); min-height: calc(62 * var(--u)); padding: 0 calc(22 * var(--u)); font-size: calc(24 * var(--u)); font-weight: 600; background: rgba(255,255,255,.16); }
#menu .row.main.sel { background: #fff; }
#menu .many .row:not(.main):not(.maps) { min-height: calc(36 * var(--u)); }
#menu .many .row { flex: none; }
#menu .many .row.main { min-height: calc(54 * var(--u)); margin-bottom: calc(6 * var(--u)); }
#menu .many .maps { padding-top: calc(8 * var(--u)); padding-bottom: calc(8 * var(--u)); gap: calc(5 * var(--u)); }
#menu .many .card i { aspect-ratio: 16 / 8; margin-bottom: calc(3 * var(--u)); }
#menu .many h1.logo { font-size: calc(56 * var(--u)); margin-bottom: calc(14 * var(--u)); }
#menu .row:active { transform: scale(.985); }
#menu .val { display: flex; align-items: center; font-weight: 500; }
#menu .val b { font-weight: 500; min-width: calc(104 * var(--u)); text-align: center; }
#menu .arrow { width: calc(32 * var(--u)); height: calc(32 * var(--u)); display: grid; place-items: center; border-radius: calc(4 * var(--u)); opacity: .65; }
#menu .arrow:hover { opacity: 1; background: rgba(128,128,128,.25); }
#menu .arrow svg { width: calc(14 * var(--u)); height: calc(14 * var(--u)); }
#menu .maps { cursor: default; flex-direction: column; align-items: stretch; padding-top: calc(12 * var(--u)); padding-bottom: calc(14 * var(--u)); gap: calc(8 * var(--u)); }
#menu .maps.sel { background: rgba(255,255,255,.14); color: #fff; }
#menu .maps:active { transform: none; }
#menu .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: calc(10 * var(--u)); }
#menu .card { cursor: pointer; font-size: calc(14 * var(--u)); color: rgba(255,255,255,.78); }
#menu .card i { position: relative; overflow: hidden; display: block; aspect-ratio: 16 / 10; margin-bottom: calc(6 * var(--u)); border-radius: calc(5 * var(--u)); outline: 1px solid rgba(255,255,255,.22); opacity: .72; transition: opacity .15s ease; }
#menu .card i img { position: absolute; left: 50%; top: 0; height: 100%; aspect-ratio: 16 / 9; transform: translateX(-50%); }
#menu .many .card i img { width: 100%; height: auto; left: 0; top: 50%; transform: translateY(-50%); }
#menu .card:hover i { opacity: 1; }
#menu .card.now { color: #fff; font-weight: 600; }
#menu .card.now i { opacity: 1; outline: calc(2.5 * var(--u)) solid #fff; outline-offset: calc(2 * var(--u)); }
#menu .side h2 { margin: 0 0 calc(12 * var(--u)); font-size: calc(22 * var(--u)); font-weight: 600; letter-spacing: -.01em; }
#menu table { width: 100%; border-collapse: collapse; font-size: calc(15 * var(--u)); }
#menu th { text-align: left; font-weight: 500; color: rgba(255,255,255,.66); padding: 0 calc(16 * var(--u)) calc(8 * var(--u)) 0; }
#menu td { padding: calc(8.5 * var(--u)) calc(16 * var(--u)) calc(8.5 * var(--u)) 0; border-top: 1px solid rgba(255,255,255,.16); vertical-align: baseline; color: rgba(255,255,255,.86); }
#menu td:first-child { white-space: nowrap; font-weight: 500; color: #fff; }
#menu .long td { padding-top: calc(5 * var(--u)); padding-bottom: calc(5 * var(--u)); font-size: calc(14 * var(--u)); }
#menu .page table { margin-bottom: calc(22 * var(--u)); }
#menu .hints { position: absolute; left: calc(56 * var(--u)); bottom: calc(26 * var(--u)); display: flex; gap: calc(22 * var(--u)); font-size: calc(14 * var(--u)); color: rgba(255,255,255,.8); }
#drill { --u: min(calc(100vw / 1280), calc(100vh / 720)); position: fixed; left: calc(24 * var(--u)); top: calc(24 * var(--u)); z-index: 4; pointer-events: none; padding: calc(14 * var(--u)) calc(18 * var(--u)); border-radius: calc(8 * var(--u)); background: rgba(9,11,13,.72);
  font: 400 calc(14 * var(--u))/1.4 Geist, 'Helvetica Neue', Arial, sans-serif; color: #fff; opacity: 0; transition: opacity .2s ease; }
#drill.on { opacity: 1; }
#drill h2 { margin: 0 0 calc(8 * var(--u)); font-size: calc(18 * var(--u)); font-weight: 600; }
#drill .cells { display: flex; gap: calc(22 * var(--u)); }
#drill .cells div { min-width: calc(72 * var(--u)); }
#drill .cells span { display: block; font-size: calc(12 * var(--u)); color: rgba(255,255,255,.72); }
#drill .cells b { font-weight: 500; font-size: calc(16 * var(--u)); font-variant-numeric: tabular-nums; white-space: nowrap; }
#drill .cells div:last-child { min-width: calc(112 * var(--u)); }
#drill .keys { margin-top: calc(10 * var(--u)); display: flex; gap: calc(18 * var(--u)); font-size: calc(12.5 * var(--u)); color: rgba(255,255,255,.8); }
#menu kbd, #drill kbd { font: 500 calc(12.5 * var(--u))/1 Geist, sans-serif; color: #fff; padding: calc(4 * var(--u)) calc(8 * var(--u)); margin-right: calc(8 * var(--u)); border: 1px solid rgba(255,255,255,.4); border-radius: calc(4 * var(--u)); }
#menu .load { position: absolute; left: calc(56 * var(--u)); bottom: calc(48 * var(--u)); font-size: calc(24 * var(--u)); font-weight: 600; }
#menu.loading .page, #menu.loading .side, #menu.loading .hints, #menu:not(.loading) .load { display: none; }
@media (prefers-reduced-motion: reduce) { #menu .in { animation: none; } #menu .row:active { transform: none; } }
`;

const el = (tag: string, cls = '', text = ''): HTMLElement => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
/** The two layers of a map picture: the whole of the first, and the right side of the second over it. */
const halves = (): HTMLImageElement[] => ['', 'right'].map((c) => {
  const i = new Image();
  i.alt = '';
  i.className = c;
  return i;
});
/** The picture each place showed last. It stays until the next one is ready, so changing fighters never leaves an empty box. */
const shown = new Map<string, string>();
const dress = (sides: HTMLImageElement[], map: City, who: Pair): void =>
  sides.forEach((i, k) => {
    const place = map + k, to = picture(map, who[k]), last = shown.get(place);
    i.dataset.to = to;
    i.src = last ?? to;
    if (last === to) return;
    if (!last) return void shown.set(place, to);
    const next = new Image();
    next.src = to;
    const swap = (): void => {
      if (i.dataset.to !== to) return;
      i.src = to;
      shown.set(place, to);
    };
    next.decode().then(swap, swap);
  });
const ARROW = (d: number) => `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d < 0 ? 'M9 2 4 7l5 5' : 'M5 2l5 5-5 5'}"/></svg>`;

export class Menu {
  private root = el('div');
  private stills = new Map<City, { box: HTMLElement; sides: HTMLImageElement[] }>();
  private pairWas = '';
  private left = el('div', 'page');
  private right = el('div', 'side');
  private foot = el('div', 'hints');
  private drill = el('div');
  private drillWas = '';
  private load = el('div', 'load', 'Loading');
  private rows: Row[] = [];
  private nodes: HTMLElement[] = [];
  private name = '';
  private was = '';
  /** The row last used on each page, to return to. */
  private last = new Map<string, number>();
  sel = 0;
  /** Called when the mouse moves to another row, for the sound. */
  onHover: () => void = () => {};
  /** Called after a click changed or started something. */
  onClick: () => void = () => {};

  constructor() {
    const css = el('style');
    css.textContent = CSS;
    document.head.append(css);
    this.root.id = 'menu';
    this.left.setAttribute('role', 'menu');
    for (const m of MAPS) {
      const box = el('div', 'still');
      const sides = halves();
      box.append(...sides);
      this.stills.set(m.id, { box, sides });
      this.root.append(box);
    }
    this.root.append(el('div', 'shade'), this.left, this.right, this.foot, this.load);
    // A click must not take the keyboard away from the game.
    this.root.addEventListener('mousedown', (e) => e.preventDefault());
    this.drill.id = 'drill';
    document.body.append(this.root, this.drill);
  }

  /** Cover the live picture with the still of a map and the two fighters, or uncover it (null). */
  still(id: City | null, who: Pair): void {
    if (String(who) !== this.pairWas) {
      this.pairWas = String(who);
      // All three at once, so the next map picture is ready before it is asked for.
      for (const [k, s] of this.stills) dress(s.sides, k, who);
    }
    for (const [k, s] of this.stills) s.box.classList.toggle('on', k === id);
  }

  loading(on: boolean): void {
    this.root.classList.toggle('loading', on);
    if (on) this.open();
  }

  private open(): void {
    this.root.classList.add('on');
    document.documentElement.style.cursor = '';
  }

  hide(): void {
    this.root.classList.remove('on', 'loading');
    this.name = this.was = '';
    document.documentElement.style.cursor = 'none';
  }

  /** Show a page. Safe to call every step: nothing is rebuilt unless something changed. */
  show(p: Page): void {
    const fresh = p.name !== this.name;
    if (fresh) {
      this.last.set(this.name, this.sel);
      this.name = p.name;
      this.sel = 0;
    }
    this.open();
    this.rows = p.rows;
    const now = JSON.stringify([p, p.rows.map((r) => [r.maps?.now, r.maps?.who])]);
    if (now === this.was) return;
    this.was = now;
    this.root.classList.toggle('wide', !!p.table && !p.inside);
    this.left.replaceChildren();
    if (p.title) this.left.append(el('h1', p.name === 'start' ? 'logo' : '', p.title));
    if (p.note) this.left.append(el('p', 'note', p.note));
    this.nodes = p.rows.map((r, i) => this.row(r, i));
    this.left.append(...this.nodes);
    this.right.replaceChildren();
    this.left.classList.toggle('many', p.rows.length > 7);
    if (p.table && p.inside) this.nodes[0].before(this.table(p.table));
    else if (p.table) this.right.append(el('h2', '', p.table.title), this.table(p.table));
    this.foot.replaceChildren(...p.hints.map(([k, t]) => {
      const s = el('span');
      s.append(el('kbd', '', k), t);
      return s;
    }));
    if (fresh) for (const e of [this.left, this.right]) {
      e.classList.remove('in');
      void e.offsetWidth;
      e.classList.add('in');
    }
    this.mark();
  }

  /** The training numbers, or null to take them away. */
  readout(r: Readout | null): void {
    this.drill.classList.toggle('on', !!r);
    const now = JSON.stringify(r);
    if (!r || now === this.drillWas) return;
    this.drillWas = now;
    const cells = el('div', 'cells');
    for (const [k, v] of r.cells) {
      const c = el('div');
      c.append(el('span', '', k), el('b', '', v));
      cells.append(c);
    }
    const keys = el('div', 'keys');
    for (const [k, v] of r.hints) {
      const s = el('span');
      s.append(el('kbd', '', k), v);
      keys.append(s);
    }
    this.drill.replaceChildren(el('h2', '', r.title), cells, keys);
  }

  private table(t: Table): HTMLElement {
    const e = el('table', t.rows.length > 12 ? 'long' : '');
    const line = (cells: string[], tag: string) => {
      const tr = el('tr');
      tr.append(...cells.map((c) => el(tag, '', c)));
      return tr;
    };
    if (t.head) e.append(line(t.head, 'th'));
    e.append(...t.rows.map((r) => line(r, 'td')));
    return e;
  }

  private row(r: Row, i: number): HTMLElement {
    const e = el('div', `row${r.main ? ' main' : ''}${r.maps ? ' maps' : ''}`);
    e.setAttribute('role', 'menuitem');
    e.append(el('span', '', r.label));
    e.addEventListener('mousemove', () => {
      if (this.sel === i) return;
      this.sel = i;
      this.mark();
      this.onHover();
    });
    // The row may have been given new work since it was built, so look it up when clicked.
    const click = (f: (r: Row) => void) => (ev: Event) => {
      ev.stopPropagation();
      this.sel = i;
      this.mark();
      f(this.rows[i]);
      this.onClick();
    };
    if (r.maps) {
      const cards = el('div', 'cards');
      for (const m of MAPS) {
        const c = el('div', `card${m.id === r.maps.now ? ' now' : ''}`);
        const pic = el('i');
        const sides = halves();
        dress(sides, m.id, r.maps.who);
        pic.append(...sides);
        c.append(pic, m.name);
        c.addEventListener('click', click((q) => q.maps?.pick(m.id)));
        cards.append(c);
      }
      e.append(cards);
      return e;
    }
    if (r.value !== undefined) {
      const v = el('span', 'val');
      const arrow = (d: number) => {
        const a = el('span', 'arrow');
        a.innerHTML = ARROW(d);
        a.addEventListener('click', click((q) => q.step?.(d)));
        return a;
      };
      v.append(arrow(-1), el('b', '', r.value), arrow(1));
      e.append(v);
    }
    e.addEventListener('click', click((q) => (q.act ? q.act() : q.step?.(1))));
    return e;
  }

  /** Go back to the row this page was left at. */
  recall(name: string): void {
    this.sel = Math.min(this.last.get(name) ?? 0, this.rows.length - 1);
    this.mark();
  }

  /** Move the highlight by d rows, around the ends. */
  move(d: number): void {
    this.sel = (this.sel + d + this.rows.length) % this.rows.length;
    this.mark();
  }
  get current(): Row | undefined {
    return this.rows[this.sel];
  }

  private mark(): void {
    this.nodes.forEach((n, i) => {
      n.classList.toggle('sel', i === this.sel);
      if (i === this.sel) n.setAttribute('aria-current', 'true');
      else n.removeAttribute('aria-current');
    });
  }
}
