import { Chess } from "chess.js";
import { winProbabilityWhite } from "../chess/winprob";
import type { EvalScore, Goal, Puzzle } from "./types";
import { materialBalance } from "./material";

export type GoalState = "achieved" | "lost" | "ongoing";

const WINNING = 0.9;
const LOST = 0.4;
const MATERIAL_GAIN = 3;

/** Side the solver plays — STM on the solving FEN. */
export function solverColor(puzzle: Pick<Puzzle, "start_fen">): "w" | "b" {
  return puzzle.start_fen.split(/\s+/)[1] === "b" ? "b" : "w";
}

/**
 * Goal check from the solver's point of view (STM of start_fen).
 * `whiteEval` is always White-POV; it is flipped when Black is solving.
 */
export function judgeGoal(
  puzzle: Puzzle,
  fen: string,
  whiteEval?: EvalScore,
): GoalState {
  const solver = solverColor(puzzle);
  const game = new Chess(fen);
  if (solverIsCheckmated(fen, solver, game)) return "lost";
  if (game.isCheckmate()) {
    // Side to move is mated → the other side delivered mate.
    return game.turn() === solver ? "lost" : "achieved";
  }
  if (game.isDraw()) {
    return puzzle.goal === "draw" ? "achieved" : "lost";
  }
  return byGoal(puzzle.goal, puzzle.start_fen, fen, whiteEval, solver);
}

function byGoal(
  goal: Goal,
  startFen: string,
  fen: string,
  whiteEval: EvalScore | undefined,
  solver: "w" | "b",
): GoalState {
  const whiteWin = whiteEval ? winProbabilityWhite(whiteEval) : null;
  const win = whiteWin === null ? null : solver === "w" ? whiteWin : 1 - whiteWin;
  const whiteMatDelta = materialBalance(fen) - materialBalance(startFen);
  const matDelta = solver === "w" ? whiteMatDelta : -whiteMatDelta;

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

/** Solver to move and no legal escape — they have been mated. */
export function solverIsCheckmated(
  fen: string,
  solver: "w" | "b",
  game = new Chess(fen),
): boolean {
  return game.turn() === solver && game.isCheckmate();
}

/** @deprecated Prefer solverIsCheckmated — kept for White-solver call sites. */
export function whiteIsCheckmated(fen: string, game = new Chess(fen)): boolean {
  return solverIsCheckmated(fen, "w", game);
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
