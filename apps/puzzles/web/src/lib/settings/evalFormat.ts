import { winProbabilityWhite } from "../chess/winprob";
import type { EvalScore } from "../puzzle/types";

/** Compact White-POV eval. Mate uses M / -M. */
export function formatEval(score: EvalScore): string {
  if (score.mate !== null) {
    return score.mate > 0 ? `M${score.mate}` : `-M${Math.abs(score.mate)}`;
  }
  const pawns = (score.cp ?? 0) / 100;
  const body = Math.abs(pawns).toFixed(1);
  if (pawns > 0) return `+${body}`;
  if (pawns < 0) return `-${body}`;
  return "0.0";
}

export function formatWinPercent(score: EvalScore): string {
  return `${Math.round(winProbabilityWhite(score) * 100)}%`;
}

/** White winning chances in [0, 1] for the eval bar. */
export function evalBarRatio(score: EvalScore): number {
  return winProbabilityWhite(score);
}
