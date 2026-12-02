import { Chess } from "chess.js";
import { applyUci, deliversMate, isLegalUci } from "../chess/uci";
import { findChild } from "./tree";
import type { HistoryPly, PlayResult, Puzzle, StrictSession } from "./types";

export function applyMove(fen: string, uci: string) {
  const game = new Chess(fen);
  const move = applyUci(game, uci);
  if (!move) return null;
  return {
    fen: game.fen(),
    san: move.san,
    checkmate: game.isCheckmate(),
    draw: game.isDraw(),
    stale: game.isStalemate(),
    insufficient: game.isInsufficientMaterial(),
  };
}

export function nodesAfterHistory(puzzle: Puzzle, history: HistoryPly[]) {
  let nodes = puzzle.tree;
  for (const ply of history) {
    const node = findChild(nodes, ply.uci);
    nodes = node?.children ?? [];
  }
  return nodes;
}

export function createStrictSession(puzzle: Puzzle, missCount = 0): StrictSession {
  return {
    puzzle,
    fen: puzzle.start_fen,
    nodes: puzzle.tree,
    history: [],
    missCount,
    status: "solving",
    lastWrongUci: null,
  };
}

export function playStrict(session: StrictSession, uci: string): { session: StrictSession; result: PlayResult } {
  if (session.status === "solved") {
    return {
      session,
      result: { ok: false, kind: "busy", uci, missCount: session.missCount },
    };
  }

  if (!isLegalUci(session.fen, uci)) {
    return {
      session,
      result: { ok: false, kind: "illegal", uci, missCount: session.missCount },
    };
  }

  const node = findChild(session.nodes, uci);
  const mateAllowed = session.puzzle.goal === "mate" && deliversMate(session.fen, uci);
  if (!node && !mateAllowed) {
    const next: StrictSession = {
      ...session,
      missCount: session.missCount + 1,
      lastWrongUci: uci,
    };
    return {
      session: next,
      result: { ok: false, kind: "wrong", uci, missCount: next.missCount },
    };
  }

  const played = applyMove(session.fen, uci);
  if (!played) {
    return {
      session,
      result: { ok: false, kind: "illegal", uci, missCount: session.missCount },
    };
  }

  const userPly: HistoryPly = {
    uci,
    san: played.san,
    fenBefore: session.fen,
    fenAfter: played.fen,
    by: "user",
  };

  // Annotated sideline: show the try, stay unsolved (UI takes the move back).
  if (node && node.is_solution === false) {
    return {
      session: {
        ...session,
        fen: played.fen,
        nodes: session.nodes,
        history: [...session.history, userPly],
        status: "solving",
        lastWrongUci: null,
      },
      result: {
        ok: true,
        kind: "alternate_ok",
        uci,
        san: played.san,
        missCount: session.missCount,
        comment: node.comment,
      },
    };
  }

  const replyNode = node?.children[0];
  const solvedNow =
    played.checkmate ||
    (!replyNode && (node?.is_solution !== false || mateAllowed));

  if (solvedNow) {
    return {
      session: {
        ...session,
        fen: played.fen,
        nodes: [],
        history: [...session.history, userPly],
        status: "solved",
        lastWrongUci: null,
      },
      result: {
        ok: true,
        kind: node ? "solved" : "alternate_mate",
        uci,
        san: played.san,
        missCount: session.missCount,
        comment: node?.comment,
      },
    };
  }

  if (!replyNode) {
    return {
      session: {
        ...session,
        fen: played.fen,
        nodes: node?.children ?? [],
        history: [...session.history, userPly],
        lastWrongUci: null,
      },
      result: {
        ok: true,
        kind: "accepted",
        uci,
        san: played.san,
        missCount: session.missCount,
        comment: node?.comment,
      },
    };
  }

  const reply = applyMove(played.fen, replyNode.uci);
  if (!reply) {
    throw new Error(`Stored reply ${replyNode.uci} is illegal after ${uci}`);
  }

  const oppPly: HistoryPly = {
    uci: replyNode.uci,
    san: reply.san,
    fenBefore: played.fen,
    fenAfter: reply.fen,
    by: "opponent",
  };

  const bookDone = replyNode.children.length === 0;
  return {
    session: {
      ...session,
      fen: reply.fen,
      nodes: replyNode.children,
      history: [...session.history, userPly, oppPly],
      lastWrongUci: null,
      // Lines that end on the opponent ply (common for GRC best_line) must resolve here.
      status: bookDone ? "solved" : session.status,
    },
    result: {
      ok: true,
      kind: bookDone ? "solved" : "accepted",
      uci,
      san: played.san,
      reply: { uci: replyNode.uci, san: reply.san },
      missCount: session.missCount,
      comment: node?.comment,
    },
  };
}

export function undoLastUserMove(session: StrictSession): StrictSession {
  const lastUserIndex = [...session.history]
    .map((ply, index) => ({ ply, index }))
    .reverse()
    .find(({ ply }) => ply.by === "user")?.index;

  if (lastUserIndex === undefined) return session;
  return restoreHistory(session, session.history.slice(0, lastUserIndex));
}

/** Jump to the position just before the user's Nth move (0-based). */
export function undoToUserMove(session: StrictSession, userMoveIndex: number): StrictSession {
  let seen = -1;
  let cut = 0;
  for (let i = 0; i < session.history.length; i += 1) {
    if (session.history[i].by === "user") {
      seen += 1;
      if (seen === userMoveIndex) {
        cut = i;
        break;
      }
    }
  }
  if (seen < userMoveIndex) return session;
  return restoreHistory(session, session.history.slice(0, cut));
}

export function tryAgain(session: StrictSession): StrictSession {
  return createStrictSession(session.puzzle, session.missCount);
}

function restoreHistory(session: StrictSession, history: HistoryPly[]): StrictSession {
  const fen = history.length === 0 ? session.puzzle.start_fen : history[history.length - 1].fenAfter;
  return {
    ...session,
    fen,
    nodes: nodesAfterHistory(session.puzzle, history),
    history,
    status: "solving",
    lastWrongUci: null,
  };
}

export function userPlies(session: StrictSession): HistoryPly[] {
  return session.history.filter((ply) => ply.by === "user");
}
