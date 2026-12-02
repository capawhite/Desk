import { Chess } from "chess.js";
import { applyUci, parseUci } from "../chess/uci";
import type { MoveNode } from "../puzzle/types";

export type ChessPiece = "p" | "n" | "b" | "r" | "q" | "k";

export type HintTarget = {
  uci: string;
  from: string;
  to: string;
  san?: string;
  piece: ChessPiece;
};

export type HintView = {
  highlightFrom?: string;
  arrows?: [string, string, string][];
};

/** Prefer a marked solution child; otherwise the main-line first child. */
export function storedHintUci(nodes: MoveNode[]): string | null {
  const preferred = nodes.find((node) => node.is_solution) ?? nodes[0];
  return preferred?.uci ?? null;
}

export function hintFromUci(fen: string, uci: string): HintTarget | null {
  const parts = parseUci(uci);
  if (!parts) return null;
  try {
    const game = new Chess(fen);
    const piece = game.get(parts.from as never);
    if (!piece) return null;
    const san = applyUci(new Chess(fen), uci)?.san;
    return {
      uci,
      from: parts.from,
      to: parts.to,
      san,
      piece: piece.type as ChessPiece,
    };
  } catch {
    return null;
  }
}

/** Highlight the piece that should move. */
export function moveHint(target: HintTarget): HintView {
  return { highlightFrom: target.from };
}
