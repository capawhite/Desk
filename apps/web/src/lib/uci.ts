import { Chess } from "chess.js";

/** Normalize / validate a FEN; null if chess.js cannot load it. */
export function safeFen(fen: string | null | undefined): string | null {
  const raw = fen?.trim();
  if (!raw) return null;
  try {
    const game = new Chess(raw);
    return game.fen();
  } catch {
    try {
      const parts = raw.split(/\s+/);
      const padded = parts.length >= 4 ? raw : `${parts[0]} w - - 0 1`;
      const game = new Chess(padded);
      return game.fen();
    } catch {
      return null;
    }
  }
}

export function parseUciLine(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return [];
  return raw.trim().split(/\s+/).filter(Boolean);
}

/** Keep only a prefix of UCI moves that are legal from startFen. */
export function validUciLine(startFen: string, uciMoves: string[]): string[] {
  const fen = safeFen(startFen);
  if (!fen) return [];
  try {
    const game = new Chess(fen);
    const out: string[] = [];
    for (const uci of uciMoves) {
      if (!uci || uci.length < 4) break;
      try {
        const move = game.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (!move) break;
        out.push(uci);
      } catch {
        break;
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * If `fenAfter` is the position after `uci`, return a FEN before that move (quiet moves /
 * non-captures). Captures can't be reconstructed without the captured piece — returns null.
 */
export function fenBeforeUci(fenAfter: string, uci: string | null | undefined): string | null {
  if (!uci || uci.length < 4) return null;
  const after = safeFen(fenAfter);
  if (!after) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.length > 4 ? uci[4] : undefined;
  try {
    const board = new Chess(after);
    const piece = board.get(to as "a1");
    if (!piece) return null;
    const mover = board.turn() === "w" ? "b" : "w";
    if (piece.color !== mover) return null;
    board.remove(to as "a1");
    const restored = promotion ? ({ type: "p", color: mover } as const) : piece;
    if (!board.put(restored, from as "a1")) return null;
    const parts = board.fen().split(" ");
    parts[1] = mover;
    parts[3] = "-";
    const candidate = safeFen(parts.join(" "));
    if (!candidate) return null;
    const test = new Chess(candidate);
    const move = test.move({ from, to, promotion });
    if (!move) return null;
    if (test.fen().split(" ")[0] !== after.split(" ")[0]) return null;
    return candidate;
  } catch {
    return null;
  }
}

/** Apply UCI moves from a starting FEN; returns resulting FEN or start on failure. */
export function fenAfterUci(startFen: string, uciMoves: string[]): string {
  const fen = safeFen(startFen);
  if (!fen) return startFen;
  try {
    const game = new Chess(fen);
    for (const uci of uciMoves) {
      if (!uci || uci.length < 4) continue;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      const move = game.move({ from, to, promotion });
      if (!move) break;
    }
    return game.fen();
  } catch {
    return fen;
  }
}

export function lastMoveSquares(uci: string | undefined): { from: string; to: string } | null {
  if (!uci || uci.length < 4) return null;
  return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

export function uciToSan(fen: string, uci: string | undefined): string {
  if (!uci || uci.length < 4) return "—";
  try {
    const game = new Chess(fen);
    const move = game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return move?.san ?? uci;
  } catch {
    return uci;
  }
}
export function uciLineToSan(fen: string, uciMoves: string[]): string {
  try {
    const game = new Chess(fen);
    const sans: string[] = [];
    for (const uci of uciMoves) {
      if (!uci || uci.length < 4) continue;
      const move = game.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!move) break;
      sans.push(move.san);
    }
    return sans.join(" ");
  } catch {
    return "";
  }
}

export type NumberedSanPly = {
  /** 0-based index in the UCI line. */
  ply: number;
  /** Token including move number when needed (`36.Nc6+`, `Kd7`, or `36...Kd7`). */
  text: string;
};

/**
 * Standard score-sheet tokens: number each White/Black pair, e.g.
 * `36.Nc6+` / `Kd7` / `37.Nd8`, or `36...Kd7` when Black moves first.
 */
export function uciLineToNumberedParts(fen: string, uciMoves: string[]): NumberedSanPly[] {
  try {
    const game = new Chess(fen);
    const parts: NumberedSanPly[] = [];
    let ply = 0;
    for (const uci of uciMoves) {
      if (!uci || uci.length < 4) continue;
      const whiteToMove = game.turn() === "w";
      const moveNumber = game.moveNumber();
      const move = game.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!move) break;
      let text: string;
      if (whiteToMove) {
        text = `${moveNumber}.${move.san}`;
      } else if (parts.length === 0) {
        text = `${moveNumber}...${move.san}`;
      } else {
        text = move.san;
      }
      parts.push({ ply, text });
      ply += 1;
    }
    return parts;
  } catch {
    return [];
  }
}

/** Score-sheet string: `36.Nc6+ Kd7 37.Nd8`. */
export function uciLineToNumberedSan(fen: string, uciMoves: string[]): string {
  return uciLineToNumberedParts(fen, uciMoves)
    .map((p) => p.text)
    .join(" ");
}

export function uciToArrow(uci: string, color = "rgba(212, 168, 92, 0.85)"): [string, string, string] | null {
  const sq = lastMoveSquares(uci);
  if (!sq) return null;
  return [sq.from, sq.to, color];
}

/** Flags after applying UCI — for board SFX (capture / check, not mate). */
export function plyFlags(
  fenBefore: string,
  uci: string,
): { capture: boolean; check: boolean; mate: boolean } {
  const fen = safeFen(fenBefore);
  if (!fen || !uci || uci.length < 4) return { capture: false, check: false, mate: false };
  try {
    const game = new Chess(fen);
    const move = game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    if (!move) return { capture: false, check: false, mate: false };
    const mate = game.isCheckmate();
    return {
      capture: Boolean(move.captured),
      check: game.isCheck() && !mate,
      mate,
    };
  } catch {
    return { capture: false, check: false, mate: false };
  }
}

export const PLAYED_ARROW_COLOR = "rgba(255, 143, 122, 0.95)";
export const BEST_ARROW_COLOR = "rgba(212, 168, 92, 0.95)";

/** First-move arrows for the answer face: played (coral) + best (gold). Same square-pair → best only. */
export function answerArrows(
  playedUci: string | null | undefined,
  bestUci: string | null | undefined,
): [string, string, string][] {
  const played = playedUci ? uciToArrow(playedUci, PLAYED_ARROW_COLOR) : null;
  const best = bestUci ? uciToArrow(bestUci, BEST_ARROW_COLOR) : null;
  if (played && best && played[0] === best[0] && played[1] === best[1]) return [best];
  const out: [string, string, string][] = [];
  if (played) out.push(played);
  if (best) out.push(best);
  return out;
}
