import type { EvalScore } from "../puzzle/types";

const MULTIPLIER = -0.00368208;
const CP_CEILING = 1000;

/**
 * winprob-v1 — logistic over clamped centipawns (Lichess-style constant).
 * Mate maps to ±1000 by sign only. Scores are White / solver POV.
 */
export function effectiveCp(score: EvalScore): number {
  if (score.mate !== null) {
    return score.mate > 0 ? CP_CEILING : -CP_CEILING;
  }
  const cp = score.cp ?? 0;
  return Math.max(-CP_CEILING, Math.min(CP_CEILING, cp));
}

/** winningChances in [-1, +1] */
export function winningChances(score: EvalScore): number {
  const cp = effectiveCp(score);
  const wc = 2 / (1 + Math.exp(MULTIPLIER * cp)) - 1;
  return Math.max(-1, Math.min(1, wc));
}

/** Win probability in [0, 1] for the White solver given a White-POV score. */
export function winProbabilityWhite(whitePov: EvalScore): number {
  return 0.5 + 0.5 * winningChances(whitePov);
}

export type DeviationBand = "fine" | "inaccuracy" | "mistake";

export const DEFAULT_WIN_THRESHOLDS = {
  fine: 0.05,
  inaccuracy: 0.15,
} as const;

/** Drop in solver win probability → coarse band. Scores are White-POV. */
export function classifyWinDrop(
  before: EvalScore,
  after: EvalScore,
  thresholds = DEFAULT_WIN_THRESHOLDS,
  solver: "w" | "b" = "w",
): { drop: number; band: DeviationBand } {
  const beforeWin =
    solver === "w" ? winProbabilityWhite(before) : 1 - winProbabilityWhite(before);
  const afterWin =
    solver === "w" ? winProbabilityWhite(after) : 1 - winProbabilityWhite(after);
  const drop = Math.max(0, beforeWin - afterWin);
  let band: DeviationBand = "fine";
  if (drop > thresholds.inaccuracy) band = "mistake";
  else if (drop > thresholds.fine) band = "inaccuracy";
  return { drop, band };
}

export const WINPROB_MODEL = "winprob-v1";
