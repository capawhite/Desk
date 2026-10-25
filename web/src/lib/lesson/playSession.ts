import { Chess } from "chess.js";

export type PlayColor = "white" | "black";

export type PlayPly = {
  uci: string;
  by: "human" | "engine";
  fenAfter: string;
};

export type PlaySession = {
  startFen: string;
  humanColor: PlayColor;
  fen: string;
  history: PlayPly[];
  status: "playing" | "checkmate" | "stalemate" | "ended";
};

export function createPlaySession(startFen: string, humanColor: PlayColor): PlaySession {
  return {
    startFen,
    humanColor,
    fen: startFen,
    history: [],
    status: "playing",
  };
}

export function humanToMove(session: PlaySession): boolean {
  if (session.status !== "playing") return false;
  const stm = session.fen.split(" ")[1] === "b" ? "black" : "white";
  return stm === session.humanColor;
}

export function applyPlayUci(session: PlaySession, uci: string, by: "human" | "engine"): PlaySession | null {
  if (session.status !== "playing") return null;
  const game = new Chess(session.fen);
  try {
    const move = game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    if (!move) return null;
  } catch {
    return null;
  }
  const fenAfter = game.fen();
  let status: PlaySession["status"] = "playing";
  if (game.isCheckmate()) status = "checkmate";
  else if (game.isStalemate() || game.isDraw()) status = "stalemate";
  return {
    ...session,
    fen: fenAfter,
    history: [...session.history, { uci, by, fenAfter }],
    status,
  };
}

/** Undo last human move and the engine reply that followed it (if any). */
export function takeBackPlay(session: PlaySession): PlaySession {
  if (session.history.length === 0) return session;
  const hist = [...session.history];
  if (hist[hist.length - 1]?.by === "engine") hist.pop();
  if (hist[hist.length - 1]?.by === "human") hist.pop();
  const fen = hist.length ? hist[hist.length - 1]!.fenAfter : session.startFen;
  return {
    ...session,
    fen,
    history: hist,
    status: "playing",
  };
}
