import { Chess } from "chess.js";

/** Apply UCI moves from a starting FEN; returns resulting FEN or start on failure. */
export function fenAfterUci(startFen: string, uciMoves: string[]): string {
  const game = new Chess(startFen);
  for (const uci of uciMoves) {
    if (!uci || uci.length < 4) continue;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    const move = game.move({ from, to, promotion });
    if (!move) break;
  }
  return game.fen();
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

export function uciToArrow(uci: string, color = "rgba(165, 233, 246, 0.85)"): [string, string, string] | null {
  const sq = lastMoveSquares(uci);
  if (!sq) return null;
  return [sq.from, sq.to, color];
}
