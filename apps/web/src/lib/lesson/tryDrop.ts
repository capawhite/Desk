import { Chess } from "chess.js";

export function tryDropUci(
  fen: string,
  source: string,
  target: string,
  piece: string,
): { uci: string; fenAfter: string } | null {
  const game = new Chess(fen);
  const isPromo =
    piece[1] === "P" && ((piece[0] === "w" && target[1] === "8") || (piece[0] === "b" && target[1] === "1"));
  try {
    const move = game.move({
      from: source,
      to: target,
      promotion: isPromo ? "q" : undefined,
    });
    if (!move) return null;
    return { uci: move.from + move.to + (move.promotion ?? ""), fenAfter: game.fen() };
  } catch {
    return null;
  }
}
