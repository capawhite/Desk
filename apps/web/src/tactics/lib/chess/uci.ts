import { Chess } from "chess.js";

export type UciParts = {
  from: string;
  to: string;
  promotion?: string;
};

export function parseUci(uci: string): UciParts | null {
  if (!uci || uci.length < 4) return null;
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

export function applyUci(game: Chess, uci: string) {
  const parts = parseUci(uci);
  if (!parts) return null;
  return game.move({
    from: parts.from,
    to: parts.to,
    promotion: parts.promotion,
  });
}

/** Apply UCI moves from a starting FEN; returns the last successful FEN. */
export function fenAfterUci(startFen: string, uciMoves: string[]): string {
  const game = new Chess(startFen);
  for (const uci of uciMoves) {
    if (!applyUci(game, uci)) break;
  }
  return game.fen();
}

export function lastMoveSquares(uci: string | undefined): { from: string; to: string } | null {
  const parts = parseUci(uci ?? "");
  if (!parts) return null;
  return { from: parts.from, to: parts.to };
}

export function uciToSan(fen: string, uci: string | undefined): string {
  if (!uci) return "—";
  try {
    const game = new Chess(fen);
    return applyUci(game, uci)?.san ?? uci;
  } catch {
    return uci;
  }
}

export function uciLineToSan(fen: string, uciMoves: string[]): string {
  try {
    const game = new Chess(fen);
    const sans: string[] = [];
    for (const uci of uciMoves) {
      const move = applyUci(game, uci);
      if (!move) break;
      sans.push(move.san);
    }
    return sans.join(" ");
  } catch {
    return "";
  }
}

export function isLegalUci(fen: string, uci: string): boolean {
  try {
    const game = new Chess(fen);
    return applyUci(game, uci) !== null;
  } catch {
    return false;
  }
}

export function deliversMate(fen: string, uci: string): boolean {
  try {
    const game = new Chess(fen);
    if (!applyUci(game, uci)) return false;
    return game.isCheckmate();
  } catch {
    return false;
  }
}

/** Flags after applying UCI — for board SFX (capture / check, not mate). */
export function plyFlags(
  fenBefore: string,
  uci: string,
): { capture: boolean; check: boolean; mate: boolean } {
  try {
    const game = new Chess(fenBefore);
    const move = applyUci(game, uci);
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

export function legalMovesFrom(fen: string, from: string): string[] {
  try {
    const game = new Chess(fen);
    return game
      .moves({ square: from as never, verbose: true })
      .map((move) => move.to);
  } catch {
    return [];
  }
}

export function uciToArrow(
  uci: string,
  color = "rgba(61, 107, 90, 0.85)",
): [string, string, string] | null {
  const sq = lastMoveSquares(uci);
  if (!sq) return null;
  return [sq.from, sq.to, color];
}
