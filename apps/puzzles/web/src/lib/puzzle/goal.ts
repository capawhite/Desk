import { Chess } from "chess.js";
import { winProbabilityWhite } from "../chess/winprob";
import type { EvalScore, Goal, Puzzle } from "./types";
import { materialBalance } from "./material";

export type GoalState = "achieved" | "lost" | "ongoing";

const WINNING = 0.9;
const LOST = 0.4;
const MATERIAL_GAIN = 3;

/**
 * Goal check from the White solver's point of view.
 * Eval is optional; without it we only use terminal rules and material.
 */
export function judgeGoal(
  puzzle: Puzzle,
  fen: string,
  whiteEval?: EvalScore,
): GoalState {
  const game = new Chess(fen);
  if (whiteIsCheckmated(fen, game)) return "lost";
  if (game.isCheckmate()) {
    return game.turn() === "b" ? "achieved" : "lost";
  }
  if (game.isDraw()) {
    return puzzle.goal === "draw" ? "achieved" : "lost";
  }
  return byGoal(puzzle.goal, puzzle.start_fen, fen, whiteEval);
}

function byGoal(goal: Goal, startFen: string, fen: string, whiteEval?: EvalScore): GoalState {
  const win = whiteEval ? winProbabilityWhite(whiteEval) : null;
  const matDelta = materialBalance(fen) - materialBalance(startFen);

  if (goal === "mate") {
    if (win !== null && win < LOST) return "lost";
    return "ongoing";
  }
  if (goal === "win_material") {
    if (matDelta >= MATERIAL_GAIN) return "achieved";
    if (matDelta < 0) return "lost";
    if (win !== null && win < LOST) return "lost";
    return "ongoing";
  }
  if (goal === "win") {
    if (win !== null && win >= WINNING) return "achieved";
    if (win !== null && win < LOST) return "lost";
    if (matDelta >= MATERIAL_GAIN) return "achieved";
    return "ongoing";
  }
  // draw
  if (win !== null && (win < 0.25 || win > 0.75)) return "lost";
  return "ongoing";
}

/** White to move and no legal escape — the solver has been mated. */
export function whiteIsCheckmated(fen: string, game = new Chess(fen)): boolean {
  return game.turn() === "w" && game.isCheckmate();
}

export function isAlternateSolution(
  inTree: boolean,
  goal: GoalState,
  winDropBand: "fine" | "inaccuracy" | "mistake" | null,
): boolean {
  if (inTree) return false;
  if (goal === "achieved") return true;
  return goal === "ongoing" && winDropBand === "fine";
}
