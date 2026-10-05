// The keyboard layouts. W, A, S and D always move. A layout says what the four arrow keys do.
// Every screen that shows a key reads its label from here, so the text always matches the layout.

export type LayoutId = 'buttons' | 'aim';

/** What to print on a keycap for each action. */
export interface KeyLabels {
  attack: string;
  special: string;
  shield: string;
  /** The keys of a smash attack to the right. */
  smash: string[];
  /** The keys of an up smash. */
  smashUp: string[];
  grab: string[];
}

export interface Layout {
  id: LayoutId;
  name: string;
  /** One line on how the layout works. */
  blurb: string;
  labels: KeyLabels;
  /** Rows for the Controls screen: [action, keys]. */
  rows: [string, string][];
  /** What is harder or missing in this layout. */
  catch: string;
}

const SHARED: [string, string][] = [
  ['Jump', 'W   (tap for a short hop)'],
  ['Fall fast / drop through', 'S'],
  ['Walk slowly', 'hold Shift'],
  ['Taunt', 'T'],
  ['Pause', 'Enter or Esc'],
  ['Show hitboxes', 'H'],
  ['Fighter moves', 'M on fighter select, or pause'],
];

export const LAYOUTS: Record<LayoutId, Layout> = {
  buttons: {
    id: 'buttons',
    name: 'FOUR BUTTONS',
    blurb: 'Each arrow is one button, like a Smash controller. W, A, S and D aim it.',
    labels: { attack: '←', special: '↓', shield: '→', smash: ['D', '+', '↑'], smashUp: ['W', '+', '↑'], grab: ['→', '+', '←'] },
    rows: [
      ['Move', 'W A S D'],
      ['Attack', '←   (hold W, A, S or D to aim it)'],
      ['Special', '↓   (hold W, A, S or D for the other three)'],
      ['Shield / dodge', '→   (add A, D or S to roll or dodge)'],
      ['Smash attack', '↑   (hold W, A, S or D to aim, hold ↑ to charge)'],
      ['Grab', '→ + ←'],
      ...SHARED,
    ],
    catch: 'W also jumps. For an up attack, press W and ← at the same moment.',
  },
  aim: {
    id: 'aim',
    name: 'ARROWS AIM',
    blurb: 'Left and right arrows attack to that side. A pairs with ←, and D pairs with →.',
    labels: { attack: '← →', special: '↑', shield: '↓', smash: ['D', '+', '→'], smashUp: ['W', '+', '→'], grab: ['↓', '+', '←'] },
    rows: [
      ['Move', 'W A S D'],
      ['Quick attack', '← or →   (hits to that side)'],
      ['Running attack', 'hold A, then ←   (or hold D, then →)'],
      ['Low attack', 'hold S, then ← or →'],
      ['Smash attack', 'A + ← together   (or D + →, W + ←, S + ←)'],
      ['Air attack, all around', '← + → together'],
      ['Special', '↑   (hold W, A, S or D for the other three)'],
      ['Shield / dodge', '↓   (add A, D or S to roll or dodge)'],
      ['Grab', '↓ + ←'],
      ...SHARED,
    ],
    catch: 'Smash needs both keys within a blink. A late arrow gives the running attack. There is no up attack from the ground, only the up smash.',
  },
};

export const LAYOUT_IDS: LayoutId[] = ['buttons', 'aim'];

/** The layout in use. The app sets it from the saved settings. */
export const keys = { layout: 'buttons' as LayoutId };

export function layout(): Layout {
  return LAYOUTS[keys.layout];
}

export function labels(): KeyLabels {
  return LAYOUTS[keys.layout].labels;
}

/**
 * Fill a guide text with this layout's keys: "{attack}", "{special}" and "{shield}" turn into
 * the key labels.
 */
export function fillKeys(s: string): string {
  const k = labels();
  return s.replaceAll('{attack}', k.attack).replaceAll('{special}', k.special).replaceAll('{shield}', k.shield);
}
