import { Chess } from "chess.js";
import { applyUci, legalMovesFrom } from "./uci";

export function pieceOn(fen: string, square: string): string | null {
  try {
    const game = new Chess(fen);
    return game.get(square as never)?.color ?? null;
  } catch {
    return null;
  }
}

export function destsFrom(fen: string, from: string): string[] {
  return legalMovesFrom(fen, from);
}

export function isPromotion(fen: string, from: string, to: string): boolean {
  try {
    const piece = new Chess(fen).get(from as never);
    if (piece?.type !== "p") return false;
    const rank = to[1];
    return rank === "8" || rank === "1";
  } catch {
    return false;
  }
}

export function composeUci(
  from: string,
  to: string,
  fen: string,
  autoQueen = true,
  promotion?: string,
): string {
  const piece = new Chess(fen).get(from as never);
  const isPawn = piece?.type === "p";
  const toRank = to[1];
  const promotes = isPawn && (toRank === "8" || toRank === "1");
  if (!promotes) return `${from}${to}`;
  const promo = (promotion ?? (autoQueen ? "q" : "")).toLowerCase();
  return `${from}${to}${promo}`;
}

export function isOurPiece(fen: string, square: string): boolean {
  try {
    const game = new Chess(fen);
    const piece = game.get(square as never);
    return piece?.color === "w" && game.turn() === "w";
  } catch {
    return false;
  }
}

export function wouldBeLegal(fen: string, uci: string): boolean {
  try {
    const game = new Chess(fen);
    return applyUci(game, uci) !== null;
  } catch {
    return false;
  }
}
