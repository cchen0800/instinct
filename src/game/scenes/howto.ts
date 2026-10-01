// How to play: a short book of pages, from the goal of a match to each fighter's special moves.
// A and D (or left and right) turn the pages. The keys shown are the keyboard defaults.
import { audio } from '../../audio/index.ts';
import { ROSTER } from '../../characters/index.ts';
import { rgba } from '../../render/colors.ts';
import { drawFighterGuide, keyCombo, para } from '../../render/guide-draw.ts';
import { Puppet, UI, backdrop, hints, setScreen, slant, text } from '../../render/ui.ts';
import type { CharacterDef } from '../../sim/types.ts';
import type { App, Scene } from '../app.ts';
import { MainMenu } from './main-menu.ts';

interface Page {
  title: string;
  intro: string;
  rows?: [string[], string][];
  fighter?: CharacterDef;
}

const BASE: Page[] = [
  {
    title: 'THE GOAL',
    intro: 'Knock the other fighters off the stage. Each hit adds to the percent under their portrait. The higher the percent, the farther the next hit launches them.',
    rows: [
      [['%'], 'Low percent: hits barely move them. Over 100%: a strong hit can send them off the screen.'],
      [['KO'], 'A fighter who flies past the edge of the screen loses a stock (one life).'],
      [['★'], 'The last fighter with stocks left wins.'],
    ],
  },
  {
    title: 'MOVING',
    intro: 'Move with W, A, S and D. Tap a direction for a quick dash, and keep holding it to run.',
    rows: [
      [['A', '/', 'D'], 'Run left or right. Hold Shift with it to walk slowly.'],
      [['Space'], 'Jump. Tap it for a short hop, hold it for a full jump.'],
      [['Space'], 'Press it again in the air for a second jump.'],
      [['S'], 'Crouch. In the air, press it to fall faster.'],
      [['S'], 'On a floating platform, press it to drop through.'],
    ],
  },
  {
    title: 'ATTACKING',
    intro: 'J is your normal attack and K is your special. Hold a direction while you press them to get a different move.',
    rows: [
      [['J'], 'Quick attack. Press it a few times for a combo.'],
      [['W', '/', 'S', '/', 'D', '+', 'J'], 'A stronger hit up, low, or forward.'],
      [['I', '+', 'D'], 'Smash attack: the strongest hits. Hold I to charge. The arrow keys also smash.'],
      [['J'], 'In the air: an aerial attack. Hold a direction to pick which one.'],
      [['K'], 'Special move. Each fighter has four: K alone, and K with W, S, or A/D.'],
    ],
  },
  {
    title: 'DEFENDING',
    intro: 'Hold L to put up a shield. It blocks hits but shrinks while you hold it, and breaks if it gets too small.',
    rows: [
      [['L', '+', 'A', '/', 'D'], 'Roll away or behind the opponent.'],
      [['L', '+', 'S'], 'Dodge in place.'],
      [['L'], 'In the air: air dodge. Add a direction to move while you dodge.'],
      [['L'], 'Let go of shield right as a hit lands to parry it and get a free hit back.'],
      [['U'], 'Grab. A grab goes through a shield. Then press a direction to throw.'],
    ],
  },
  {
    title: 'GETTING BACK',
    intro: 'When you get knocked off the stage, use your jumps and your up special to get back. Do not jump too early.',
    rows: [
      [['Space'], 'Use your second jump to get closer.'],
      [['W', '+', 'K'], 'Up special: your best move to get back. Most fighters cannot act again until they land.'],
      [['A', '/', 'D'], 'Hold toward the stage to grab the ledge.'],
      [['W', '/', 'J', '/', 'L'], 'From the ledge: climb up, attack as you climb, or roll onto the stage. Space jumps.'],
      [['L'], 'Press it just as you hit the floor or a wall after a big hit, to land safely.'],
    ],
  },
  {
    title: 'BEATING THE CPU',
    intro: 'The CPU gets smarter as its level goes up, from 1 to 9. Start around level 3, then climb.',
    rows: [
      [['1'], 'Most attacks leave you open for a moment if they miss. Shield, then hit back.'],
      [['2'], 'Throw the CPU off the stage, then wait at the ledge and hit it as it comes back.'],
      [['3'], 'Use Training to try moves on a CPU that stands still.'],
      [['H'], 'Press H in any match to see the hit circles of every attack.'],
      [['Enter'], 'Pause shows your fighter\'s special moves at any time.'],
    ],
  },
];

export class HowToScene implements Scene {
  music = 'menu' as const;
  private t = 0;
  private page = 0;
  private turnT = 0;
  private readonly back: number;
  private readonly pages: Page[];
  private puppet: Puppet | null = null;

  constructor(back = 0, page = 0) {
    this.back = back;
    this.pages = [...BASE, ...ROSTER.map((c) => ({ title: c.name, intro: '', fighter: c }))];
    this.page = page;
  }

  enter(): void {
    this.t = 0;
    this.setPage(this.page);
  }

  private setPage(i: number): void {
    this.page = (i + this.pages.length) % this.pages.length;
    this.turnT = 0;
    const f = this.pages[this.page].fighter;
    this.puppet = f ? new Puppet(f, 0, -1) : null;
  }

  tick(app: App): void {
    this.t++;
    this.turnT++;
    this.puppet?.tick();
    const m = app.menu;
    if (m.left || m.right || m.l || m.r) {
      this.setPage(this.page + (m.right || m.r ? 1 : -1));
      audio.sfx('menuMove');
    } else if (m.ok) {
      if (this.page === this.pages.length - 1) {
        audio.sfx('menuBack');
        app.go(new MainMenu(this.back), true);
      } else {
        this.setPage(this.page + 1);
        audio.sfx('menuMove');
      }
    } else if (m.back || m.start) {
      audio.sfx('menuBack');
      app.go(new MainMenu(this.back), true);
    }
  }

  draw(app: App): void {
    const { ctx, W, H, dpr } = app.r;
    setScreen(ctx, dpr);
    backdrop(ctx, W, H, this.t);
    const s = Math.min(W / 1280, H / 720);
    const p = this.pages[this.page];
    const k = Math.min(1, this.turnT / 10);

    text(ctx, 'HOW TO PLAY', 48 * s, 52 * s, { size: 26 * s, color: UI.dim });
    // Page dots.
    const dotGap = 16 * s;
    const dx = W - 48 * s - (this.pages.length - 1) * dotGap;
    for (let i = 0; i < this.pages.length; i++) {
      ctx.beginPath();
      ctx.arc(dx + i * dotGap, 52 * s, i === this.page ? 4.5 * s : 3 * s, 0, Math.PI * 2);
      ctx.fillStyle = i === this.page ? UI.gold : 'rgba(246,239,228,0.35)';
      ctx.fill();
    }

    // The page panel. Fighter pages leave room on the right for the fighter.
    const px = 48 * s;
    const py = 90 * s;
    const pw = p.fighter ? W * 0.6 : Math.min(W - 96 * s, 980 * s);
    const ph = H - py - 70 * s;
    ctx.save();
    ctx.globalAlpha = k;
    slant(ctx, px, py, pw, ph, 0, rgba('#000000', 0.4));
    const ix = px + 36 * s;
    const iw = pw - 72 * s;
    text(ctx, p.title, ix, py + 52 * s, { size: 40 * s, color: UI.ink });
    let y = py + 110 * s;
    if (p.intro) y += para(ctx, p.intro, ix, y, iw, 23 * s, UI.ink) + 34 * s;
    if (p.rows) {
      const size = 22 * s;
      const labelX = 250 * s;
      for (const [keys, label] of p.rows) {
        keyCombo(ctx, keys, ix, y, size);
        y += Math.max(size * 2.6, para(ctx, label, ix + labelX, y, iw - labelX, size * 0.95) + size * 1.2);
      }
    }
    if (p.fighter) drawFighterGuide(ctx, p.fighter, ix, y, iw, 19 * s);
    ctx.restore();

    if (this.puppet) {
      this.puppet.draw(ctx, W * 0.82, H * 0.82, 22 * s, dpr, { time: this.t, alpha: k });
      setScreen(ctx, dpr);
    }

    const last = this.page === this.pages.length - 1;
    hints(ctx, [['move', 'Turn page'], ['ok', last ? 'Done' : 'Next'], ['back', 'Back']], app.dev, W - 24, H - 26);
    text(ctx, `${this.page + 1} / ${this.pages.length}`, 48 * s, H - 26, { size: 14 * s, color: UI.dim });
  }
}
