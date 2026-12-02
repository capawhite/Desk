import type { HistoryPly } from "./types";

/** Full-move number from a FEN (the last field). */
export function fullmoveFromFen(fen: string): number {
  const n = Number(fen.trim().split(/\s+/)[5]);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** Standard score: "1. Re7 Re8+ 2. h4". */
export function formatScore(history: HistoryPly[], startMove = 1): string {
  if (history.length === 0) return "";
  const chunks: string[] = [];
  for (let i = 0; i < history.length; i += 2) {
    const n = startMove + Math.floor(i / 2);
    const white = history[i]?.san ?? "";
    const black = history[i + 1]?.san;
    chunks.push(black ? `${n}. ${white} ${black}` : `${n}. ${white}`);
  }
  return chunks.join(" ");
}
