// How to play: a short book of pages, from the goal of a match to each fighter's special moves.
// A and D (or left and right) turn the pages. The keys shown are those of the layout in use.
import { audio } from '../../audio/index.ts';
import { ROSTER } from '../../characters/index.ts';
import { drawFighterGuide, keyCombo } from '../../render/guide-draw.ts';
import { cell, foot, head, lab, lines, num, page } from '../../render/menu.ts';
import { Puppet, UI, backdrop, hints, label, rule, setScreen, text } from '../../render/ui.ts';
import type { CharacterDef } from '../../sim/types.ts';
import type { App, Scene } from '../app.ts';
import { labels, layout } from '../keys.ts';
import { MainMenu } from './main-menu.ts';

interface Page {
  title: string;
  intro: string;
  rows?: [string[], string][];
  fighter?: CharacterDef;
}

/** The basics pages, written with the keys of the layout in use. */
function basePages(): Page[] {
  const k = labels();
  const aim = layout().id === 'aim';
  const direct = layout().id === 'direct';
  const stick = layout().id === 'stick';
  return [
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
        [['A', '/', 'D'], direct ? 'Run left or right.' : 'Run left or right. Hold Shift with it to walk slowly.'],
        [['W'], 'Jump. Tap it for a short hop, hold it for a full jump.'],
        [['W'], 'Press it again in the air for a second jump.'],
        [['S'], direct ? 'Crouch. In the air, hold it to fall faster.' : 'Crouch. In the air, press it to fall faster.'],
        [['S'], 'On a floating platform, hold it to drop through.'],
      ],
    },
    {
      title: 'ATTACKING',
      intro: direct
        ? 'Each arrow key attacks the way it points. Space is your special. Chain hits: an up attack lifts them, then jump and hit them again in the air.'
        : stick
        ? 'W, A, S and D aim every attack. The left and right arrows are tilts, the up arrow is a smash attack, and the down arrow is your special.'
        : aim
        ? 'The left and right arrows attack to that side, and the up arrow is your special. Hold W, A, S or D while you press them to get a different move.'
        : `${k.attack} is your normal attack and ${k.special} is your special. Hold W, A, S or D while you press them to get a different move.`,
      rows: direct
        ? [
            [['←', '/', '→'], 'Stand still for a quick jab, and press it again for a combo. Hold A or D toward it for a longer hit. Out of a run it is a running attack.'],
            [['↑', '/', '↓'], 'An attack up, or a low attack.'],
            [['←', '↑', '↓', '→'], 'In the air: an attack that way. Press W and an arrow together for a low, fast jump attack.'],
            [k.smash, 'Smash attack: the strongest hits. Hold Shift, then press an arrow. Keep the arrow down to charge.'],
            [[k.special], 'Special move. Each fighter has four: the key alone, and with W, S, or A/D.'],
          ]
        : stick
        ? [
            [['←', '/', '→'], 'Tilt: a quick, medium hit to that side. Add W for an up tilt or S for a low one. Both arrows together are a jab.'],
            [['↑'], 'Smash attack: the strongest hits. Add W, A, S or D to aim it. Hold the arrow to charge.'],
            [['←', '/', '→'], 'In the air: an attack forward or back.'],
            [['↑'], 'In the air: hits all around. Add W, A, S or D to aim it.'],
            [['↓'], 'Special move. Each fighter has four: the key alone, and with W, S, or A/D.'],
          ]
        : aim
        ? [
            [['←', '/', '→'], 'Quick attack to that side. Press it a few times for a combo.'],
            [['D', 'then', '→'], 'A running attack: hold the direction first, then press the arrow. Hold S first for a low hit.'],
            [k.smash, 'Smash attack: the strongest hits. Press both keys at the same moment. Hold the arrow to charge.'],
            [['←', '/', '→'], 'In the air: an attack to that side. Hold W or S for up or down. Both arrows hit all around.'],
            [[k.special], 'Special move. Each fighter has four: the key alone, and with W, S, or A/D.'],
          ]
        : [
            [[k.attack], 'Quick attack. Press it a few times for a combo.'],
            [['W', '/', 'S', '/', 'D', '+', k.attack], 'A stronger hit up, low, or forward. For up, press both keys at the same moment.'],
            [k.smash, 'Smash attack: the strongest hits. Hold a direction to aim it, and hold the key to charge.'],
            [[k.attack], 'In the air: an aerial attack. Hold a direction to pick which one.'],
            [[k.special], 'Special move. Each fighter has four: the key alone, and with W, S, or A/D.'],
          ],
    },
    {
      title: 'DEFENDING',
      intro: `Hold ${k.shield} to put up a shield. It blocks hits but shrinks while you hold it, and breaks if it gets too small.`,
      rows: [
        [[k.shield, '+', 'A', '/', 'D'], 'Roll away or behind the opponent.'],
        [[k.shield, '+', 'S'], 'Dodge in place.'],
        [[k.shield], 'In the air: air dodge. Add a direction to move while you dodge.'],
        [[k.shield], 'Let go of shield right as a hit lands to parry it and get a free hit back.'],
        [k.grab, 'Grab. A grab goes through a shield. Then press a direction to throw.'],
      ],
    },
    {
      title: 'GETTING BACK',
      intro: 'When you get knocked off the stage, use your jumps and your up special to get back. Do not jump too early.',
      rows: [
        [['W'], 'Use your second jump to get closer.'],
        [['W', '+', k.special], 'Up special: your best move to get back. Most fighters cannot act again until they land.'],
        [['A', '/', 'D'], 'Hold toward the stage to grab the ledge.'],
        [[k.attack, '/', k.shield, '/', 'W'], 'From the ledge: attack as you climb, roll onto the stage, or jump. Hold toward the stage to climb up.'],
        [[k.shield], 'Press it just as you hit the floor or a wall after a big hit, to land safely.'],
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
}

export class HowToScene implements Scene {
  private t = 0;
  private page = 0;
  private turnT = 0;
  private readonly back: number;
  private readonly pages: Page[];
  private puppet: Puppet | null = null;

  constructor(back = 0, page = 0) {
    this.back = back;
    this.pages = [...basePages(), ...ROSTER.map((c) => ({ title: c.name, intro: '', fighter: c }))];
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
    const { m, top, bottom, w } = page(W, H, s);
    const L = lab(s);
    const p = this.pages[this.page];
    const k = Math.min(1, this.turnT / 10);
    head(ctx, W, s, 'MAIN MENU / HOW TO PLAY', 'How to play');

    // The pages as a strip of numbered squares, top right. The open page is white.
    const tab = Math.round(34 * s);
    const tx = W - m - this.pages.length * tab;
    const ty = Math.round(96 * s) - tab;
    for (let i = 0; i < this.pages.length; i++) {
      const on = i === this.page;
      cell(ctx, tx + i * tab, ty, tab, tab, on ? 'white' : 'soft');
      label(ctx, num(i + 1), tx + i * tab + tab / 2, ty + tab / 2 + 0.5, L, on ? '#000000' : UI.faint, 'center');
    }

    // The page. A fighter's page leaves the right of the screen dark for the fighter.
    const pw = p.fighter ? Math.round(w * 0.64) : Math.min(w, Math.round(1000 * s));
    const ph = bottom - Math.round(16 * s) - top;
    ctx.save();
    cell(ctx, m, top, pw, ph);
    ctx.globalAlpha = k;
    const ix = m + 28 * s;
    const iw = pw - 56 * s;
    label(ctx, p.fighter ? `${num(this.page + 1)}  FIGHTER` : `${num(this.page + 1)}  THE BASICS`, ix, top + 30 * s, L, UI.faint);
    text(ctx, p.title, ix, top + 70 * s, { size: 32 * s });
    let y = top + 118 * s;
    if (p.intro) y += lines(ctx, p.intro, ix, y, Math.min(iw, 760 * s), 18 * s, UI.dim) + 22 * s;
    if (p.rows) {
      // One row for each thing to learn: the keys, then what they do. Thin lines between rows.
      const size = 17 * s;
      const labelX = 220 * s;
      for (const [keys, what] of p.rows) {
        rule(ctx, m, y - size * 1.2, m + pw, y - size * 1.2);
        keyCombo(ctx, keys, ix, y, size);
        y += Math.max(size * 2.4, lines(ctx, what, ix + labelX, y, iw - labelX, 16 * s, UI.ink) + size * 1.0);
      }
    }
    if (p.fighter) drawFighterGuide(ctx, p.fighter, ix, y - 8 * s, iw, 16 * s);
    ctx.restore();

    if (this.puppet) {
      this.puppet.draw(ctx, m + pw + (W - m - m - pw) / 2, H * 0.8, 17 * s, dpr, { time: this.t, alpha: k });
      setScreen(ctx, dpr);
    }

    foot(ctx, W, H, s);
    const last = this.page === this.pages.length - 1;
    hints(ctx, [['move', 'Turn page'], ['ok', last ? 'Done' : 'Next'], ['back', 'Back']], app.dev, W - m, H - 26);
    label(ctx, `PAGE ${num(this.page + 1)} / ${num(this.pages.length)}`, m, H - 26, L, UI.dim);
  }
}
