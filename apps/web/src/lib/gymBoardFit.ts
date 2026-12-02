import type { FitBoardOpts } from "./fitBoardWidth";

/**
 * Shared Gym practice board cap (Review / Test / Tactics).
 * 420 = Test Yourself's proven two-column study max.
 */
export const GYM_BOARD_MAX = 420;
export const GYM_BOARD_MIN = 260;

export const GYM_BOARD_WIDTH_PAD = 48;

/** Review: grades + flip chrome need more vertical reserve. */
export const GYM_REVIEW_BOARD_FIT: FitBoardOpts = {
  max: GYM_BOARD_MAX,
  min: GYM_BOARD_MIN,
  widthPad: 72,
  heightChrome: 520,
};

/** Test Yourself: board + side panel; less chrome under the board. */
export const GYM_TEST_BOARD_FIT: FitBoardOpts = {
  max: GYM_BOARD_MAX,
  min: GYM_BOARD_MIN,
  widthPad: GYM_BOARD_WIDTH_PAD,
  heightChrome: 360,
};
