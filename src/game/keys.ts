// The keyboard layouts. W, A, S and D always move. A layout says what the four arrow keys do.
// "Arrows hit" is the default: an arrow attacks the way it points, so no key means two things.
// Every screen that shows a key reads its label from here, so the text always matches the layout.

export type LayoutId = 'direct' | 'buttons' | 'aim';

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
  /** The keys of a down attack in the air. */
  dair: string;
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

const WALK: [string, string] = ['Walk slowly', 'hold Shift'];
const SHARED: [string, string][] = [
  ['Jump', 'W   (tap for a short hop)'],
  ['Fall fast / drop through', 'S'],
  ['Taunt', 'T'],
  ['Pause', 'Enter or Esc'],
  ['Show hitboxes', 'H'],
  ['Fighter moves', 'M on fighter select, or pause'],
];

export const LAYOUTS: Record<LayoutId, Layout> = {
  direct: {
    id: 'direct',
    name: 'ARROWS HIT',
    blurb: 'Each arrow hits the way it points. Space is your special, Shift is your shield.',
    labels: { attack: 'Arrow', special: 'Space', shield: 'Shift', smash: ['E', '+', '→'], smashUp: ['E', '+', '↑'], grab: ['Shift', '+', '→'], dair: '↓' },
    rows: [
      ['Move', 'A D   (S crouches)'],
      ['Attack', '← ↑ ↓ →   (hits the way the arrow points)'],
      ['Quick jab', '← or →   while you stand still'],
      ['Running attack', 'run with A or D, then the same arrow'],
      ['Smash attack', 'hold E, then an arrow   (hold the arrow to charge)'],
      ['Air attack', 'any arrow in the air   (E alone spins)'],
      ['Short hop', 'Q, or a quick tap of W'],
      ['Short hop attack', 'W and an arrow together'],
      ['Special', 'Space   (hold W, A, S or D for the other three)'],
      ['Shield / dodge', 'Shift   (add A, D or S to roll or dodge)'],
      ['Grab', 'Shift + an arrow'],
      ...SHARED,
    ],
    catch: 'Hold S in the air to fall fast as soon as you start to drop. There is no slow walk in this layout.',
  },
  buttons: {
    id: 'buttons',
    name: 'FOUR BUTTONS',
    blurb: 'Each arrow is one button, like a Smash controller. W, A, S and D aim it.',
    labels: { attack: '←', special: '↓', shield: '→', smash: ['D', '+', '↑'], smashUp: ['W', '+', '↑'], grab: ['→', '+', '←'], dair: 'S + ←' },
    rows: [
      ['Move', 'W A S D'],
      ['Attack', '←   (hold W, A, S or D to aim it)'],
      ['Special', '↓   (hold W, A, S or D for the other three)'],
      ['Shield / dodge', '→   (add A, D or S to roll or dodge)'],
      ['Smash attack', '↑   (hold W, A, S or D to aim, hold ↑ to charge)'],
      ['Grab', '→ + ←'],
      WALK,
      ...SHARED,
    ],
    catch: 'W also jumps. For an up attack, press W and ← at the same moment.',
  },
  aim: {
    id: 'aim',
    name: 'ARROWS AIM',
    blurb: 'Left and right arrows attack to that side. A pairs with ←, and D pairs with →.',
    labels: { attack: '← →', special: '↑', shield: '↓', smash: ['D', '+', '→'], smashUp: ['W', '+', '→'], grab: ['↓', '+', '←'], dair: 'S + ←' },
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
      WALK,
      ...SHARED,
    ],
    catch: 'Smash needs both keys within a blink. A late arrow gives the running attack. There is no up attack from the ground, only the up smash.',
  },
};

export const LAYOUT_IDS: LayoutId[] = ['direct', 'buttons', 'aim'];

/** The layout in use. The app sets it from the saved settings. */
export const keys = { layout: 'direct' as LayoutId };

export function layout(): Layout {
  return LAYOUTS[keys.layout];
}

export function labels(): KeyLabels {
  return LAYOUTS[keys.layout].labels;
}

/**
 * Fill a guide text with this layout's keys: "{attack}", "{special}", "{shield}" and "{dair}"
 * (a down attack in the air) turn into the key labels.
 */
export function fillKeys(s: string): string {
  const k = labels();
  return s.replaceAll('{attack}', k.attack).replaceAll('{special}', k.special).replaceAll('{shield}', k.shield).replaceAll('{dair}', k.dair);
}
