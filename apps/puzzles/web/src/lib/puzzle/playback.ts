import { Chess } from "chess.js";
import { applyUci } from "../chess/uci";
import type { HistoryPly } from "./types";

/** Apply a UCI line from `startFen`, alternating user / opponent plies. */
export function historyFromLine(startFen: string, ucis: string[]): HistoryPly[] {
  const history: HistoryPly[] = [];
  let fen = startFen;
  let by: HistoryPly["by"] = "user";
  for (const uci of ucis) {
    try {
      const game = new Chess(fen);
      const move = applyUci(game, uci);
      if (!move) break;
      const fenAfter = game.fen();
      history.push({ uci, san: move.san, fenBefore: fen, fenAfter, by });
      fen = fenAfter;
      by = by === "user" ? "opponent" : "user";
    } catch {
      break;
    }
  }
  return history;
}
