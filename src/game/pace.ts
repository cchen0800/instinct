/**
 * How the screen's pictures fall between the game's 60 steps a second. The loop in main.ts writes it and
 * the lifelike maps read it, to draw things partway between two steps on screens that are not 60 Hz.
 * The fight itself never reads it.
 */
export const pace = {
  /** True when pictures and steps do not match one to one. */
  between: false,
  /** Time since the last step, as a share of one step: 0 just after it, almost 1 just before the next. */
  part: 1,
  /** Counts game steps. */
  step: 0,
  /** Pictures shown for each step. */
  perStep: 1,
};
