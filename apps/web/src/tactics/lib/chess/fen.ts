import { Chess, SQUARES, validateFen, type Square } from "chess.js";

/** True only for a playable FEN: parses, and the side not to move is not in check. */
export function isLegalFen(fen: string): boolean {
  if (!validateFen(fen).ok) return false;
  try {
    const game = new Chess(fen);
    const attacker = game.turn();
    const defender = attacker === "w" ? "b" : "w";
    for (const square of SQUARES) {
      const piece = game.get(square as Square);
      if (piece?.type === "k" && piece.color === defender && game.isAttacked(square as Square, attacker)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function isLegalPuzzle(puzzle: { start_fen: string; original_fen?: string }): boolean {
  if (!isLegalFen(puzzle.start_fen)) return false;
  if (puzzle.original_fen && !isLegalFen(puzzle.original_fen)) return false;
  return true;
}

/** Square of the side-to-move king when that side is in check; otherwise null. */
export function checkedKingSquare(fen: string): string | null {
  try {
    const game = new Chess(fen);
    if (!game.isCheck()) return null;
    const side = game.turn();
    for (const square of SQUARES) {
      const piece = game.get(square as Square);
      if (piece?.type === "k" && piece.color === side) return square;
    }
    return null;
  } catch {
    return null;
  }
}
