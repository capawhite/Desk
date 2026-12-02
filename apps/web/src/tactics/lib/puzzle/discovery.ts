import { Chess } from "chess.js";
import { classifyWinDrop } from "../chess/winprob";
import { isLegalUci } from "../chess/uci";
import { DEFAULT_PLY_CAP, rememberAttempt } from "./attempts";
import { isAlternateSolution, judgeGoal, solverColor, solverIsCheckmated } from "./goal";
import { applyMove, nodesAfterHistory } from "./session";
import { findChild, maxTreePlies } from "./tree";
import type {
  AttemptLine,
  EvalScore,
  HistoryPly,
  Outcome,
  PlayResult,
  Puzzle,
  ReplySource,
  SessionStatus,
} from "./types";

export type DiscoverySession = {
  puzzle: Puzzle;
  fen: string;
  nodes: ReturnType<typeof nodesAfterHistory>;
  history: HistoryPly[];
  missCount: number;
  takebackCount: number;
  tryAgainCount: number;
  status: SessionStatus;
  outcome: Outcome | null;
  lastWrongUci: string | null;
  leftBook: boolean;
  attempts: AttemptLine[];
  plyCap: number;
};

export type DiscoveryPlay = {
  session: DiscoverySession;
  result: PlayResult;
  replyNeeded: ReplySource;
  fenForReply?: string;
  storedReply?: { uci: string; san: string };
};

function emptyResult(
  session: DiscoverySession,
  kind: PlayResult["kind"],
  uci: string,
  ok = false,
): DiscoveryPlay {
  return {
    session,
    result: { ok, kind, uci, missCount: session.missCount },
    replyNeeded: "none",
  };
}

export function createDiscoverySession(
  puzzle: Puzzle,
  extras?: Partial<Pick<DiscoverySession, "missCount" | "takebackCount" | "tryAgainCount" | "attempts" | "plyCap">>,
): DiscoverySession {
  return {
    puzzle,
    fen: puzzle.start_fen,
    nodes: puzzle.tree,
    history: [],
    missCount: extras?.missCount ?? 0,
    takebackCount: extras?.takebackCount ?? 0,
    tryAgainCount: extras?.tryAgainCount ?? 0,
    status: "solving",
    outcome: null,
    lastWrongUci: null,
    leftBook: false,
    attempts: extras?.attempts ?? [],
    plyCap: extras?.plyCap ?? DEFAULT_PLY_CAP,
  };
}

function finish(
  session: DiscoverySession,
  status: SessionStatus,
  outcome: Outcome | null,
): DiscoverySession {
  return { ...session, status, outcome };
}

function outcomeForSolve(session: DiscoverySession, alternate: boolean): Outcome {
  if (session.tryAgainCount > 0 || session.takebackCount > 0 || session.missCount > 0) {
    return "after_retries";
  }
  if (alternate || session.leftBook) return "alternate_route";
  return "clean";
}

function applyTerminal(
  session: DiscoverySession,
  fen: string,
  history: HistoryPly[],
  nodes: DiscoverySession["nodes"],
  leftBook: boolean,
  whiteEval?: EvalScore,
  moveWasMate = false,
): { session: DiscoverySession; kind: PlayResult["kind"] } | null {
  const solver = solverColor(session.puzzle);
  if (solverIsCheckmated(fen, solver) || (moveWasMate && new Chess(fen).turn() === solver)) {
    return {
      session: finish(
        {
          ...session,
          fen,
          history,
          nodes,
          leftBook,
          missCount: session.missCount + 1,
        },
        "checkmated",
        null,
      ),
      kind: "checkmated",
    };
  }
  const goal = judgeGoal(session.puzzle, fen, whiteEval);
  const plies = history.length;
  // Mate / terminal wins always finish. Material/eval "wins" must not cut a multi-move
  // book short — stay on the authored line until it runs out (or the user leaves it).
  const terminalMate =
    moveWasMate ||
    (() => {
      try {
        return new Chess(fen).isCheckmate();
      } catch {
        return false;
      }
    })();
  if (goal === "achieved") {
    const bookContinues = !leftBook && nodes.length > 0;
    if (!bookContinues || terminalMate) {
      const alternate = leftBook;
      const next = finish(
        { ...session, fen, history, nodes, leftBook },
        "solved",
        outcomeForSolve({ ...session, leftBook }, alternate),
      );
      return { session: next, kind: alternate ? "alternate_route" : "solved" };
    }
  }
  // Finished the stored book line (Morphy-style) without an eval mate/win signal.
  // Truncated side branches (much shorter than the deepest leaf) must not auto-complete —
  // e.g. Illescas Bone-Rico Bb2/Kxe5 vs the long Ba3 line.
  if (!leftBook && nodes.length === 0) {
    const deepest = maxTreePlies(session.puzzle.tree);
    const truncatedSideBranch = deepest > plies && goal !== "achieved" && !terminalMate;
    const mateWithoutMate =
      session.puzzle.goal === "mate" && !terminalMate && goal !== "achieved";
    if (!truncatedSideBranch && !mateWithoutMate) {
      const next = finish(
        { ...session, fen, history, nodes, leftBook },
        "solved",
        outcomeForSolve({ ...session, leftBook }, false),
      );
      return { session: next, kind: "solved" };
    }
    // Fall through: keep playing with an empty book (engine replies) instead of rubber-stamping.
  }
  const gameDraw = goal === "lost" && isDrawFen(fen) && session.puzzle.goal !== "draw";
  if (gameDraw) {
    return {
      session: finish({ ...session, fen, history, nodes, leftBook }, "drawn", "drew_instead"),
      kind: "drawn",
    };
  }
  if (plies >= session.plyCap) {
    return {
      session: finish({ ...session, fen, history, nodes, leftBook }, "capped", null),
      kind: "capped",
    };
  }
  if (goal === "lost") {
    return {
      session: {
        ...session,
        fen,
        history,
        nodes,
        leftBook,
        status: "off_track",
        missCount: session.missCount + 1,
      },
      kind: "off_track",
    };
  }
  return null;
}

function isDrawFen(fen: string): boolean {
  try {
    return new Chess(fen).isDraw();
  } catch {
    return false;
  }
}

export function playDiscoveryUserMove(
  session: DiscoverySession,
  uci: string,
  opts?: { whiteEvalBefore?: EvalScore; whiteEvalAfter?: EvalScore },
): DiscoveryPlay {
  if (session.status === "solved" || session.status === "abandoned" || session.status === "checkmated") {
    return emptyResult(session, "busy", uci);
  }
  if (!isLegalUci(session.fen, uci)) {
    return emptyResult(session, "illegal", uci);
  }

  const played = applyMove(session.fen, uci);
  if (!played) return emptyResult(session, "illegal", uci);

  const node = findChild(session.nodes, uci);
  const leftBook = session.leftBook || !node;
  const userPly: HistoryPly = {
    uci,
    san: played.san,
    fenBefore: session.fen,
    fenAfter: played.fen,
    by: "user",
  };
  const history = [...session.history, userPly];
  const afterUserNodes = node?.children ?? [];

  const band =
    opts?.whiteEvalBefore && opts.whiteEvalAfter
      ? classifyWinDrop(
          opts.whiteEvalBefore,
          opts.whiteEvalAfter,
          undefined,
          solverColor(session.puzzle),
        ).band
      : null;
  const goal = judgeGoal(session.puzzle, played.fen, opts?.whiteEvalAfter);
  const alternate = isAlternateSolution(Boolean(node), goal, band);

  const terminal = applyTerminal(
    { ...session, leftBook },
    played.fen,
    history,
    afterUserNodes,
    leftBook,
    opts?.whiteEvalAfter,
    played.checkmate,
  );
  if (terminal) {
    return {
      session: terminal.session,
      result: {
        ok: true,
        kind: alternate && terminal.kind === "solved" ? "alternate_route" : terminal.kind,
        uci,
        san: played.san,
        missCount: terminal.session.missCount,
      },
      replyNeeded: "none",
    };
  }

  const replyNode = node?.children[0];
  if (replyNode) {
    return {
      session: {
        ...session,
        fen: played.fen,
        history,
        nodes: afterUserNodes,
        leftBook,
        status: "solving",
        lastWrongUci: null,
      },
      result: { ok: true, kind: "accepted", uci, san: played.san, missCount: session.missCount },
      replyNeeded: "stored",
      fenForReply: played.fen,
      storedReply: { uci: replyNode.uci, san: replyNode.san },
    };
  }

  return {
    session: {
      ...session,
      fen: played.fen,
      history,
      nodes: [],
      leftBook,
      status: "solving",
      lastWrongUci: null,
    },
    result: { ok: true, kind: "accepted", uci, san: played.san, missCount: session.missCount },
    replyNeeded: "search",
    fenForReply: played.fen,
  };
}

export function applyDiscoveryReply(
  session: DiscoverySession,
  uci: string,
  whiteEval?: EvalScore,
): DiscoveryPlay {
  const played = applyMove(session.fen, uci);
  if (!played) {
    return emptyResult(session, "illegal", uci);
  }
  const node = findChild(session.nodes, uci);
  const oppPly: HistoryPly = {
    uci,
    san: played.san,
    fenBefore: session.fen,
    fenAfter: played.fen,
    by: "opponent",
  };
  const history = [...session.history, oppPly];
  const nodes = node?.children ?? [];
  const terminal = applyTerminal(
    session,
    played.fen,
    history,
    nodes,
    session.leftBook,
    whiteEval,
    played.checkmate,
  );
  if (terminal) {
    return {
      session: terminal.session,
      result: {
        ok: true,
        kind: terminal.kind,
        uci,
        san: played.san,
        reply: { uci, san: played.san },
        missCount: terminal.session.missCount,
      },
      replyNeeded: "none",
    };
  }
  return {
    session: {
      ...session,
      fen: played.fen,
      history,
      nodes,
      status: "solving",
    },
    result: {
      ok: true,
      kind: "accepted",
      uci,
      san: played.san,
      reply: { uci, san: played.san },
      missCount: session.missCount,
    },
    replyNeeded: "none",
  };
}

export function undoDiscovery(session: DiscoverySession): DiscoverySession {
  const lastUserIndex = [...session.history]
    .map((ply, index) => ({ ply, index }))
    .reverse()
    .find(({ ply }) => ply.by === "user")?.index;
  if (lastUserIndex === undefined) return session;
  const attempts = rememberAttempt(session.attempts, session.history);
  const history = session.history.slice(0, lastUserIndex);
  const fen = history.length === 0 ? session.puzzle.start_fen : history[history.length - 1].fenAfter;
  return {
    ...session,
    fen,
    history,
    nodes: nodesAfterHistory(session.puzzle, history),
    attempts,
    takebackCount: session.takebackCount + 1,
    status: "solving",
    outcome: null,
    lastWrongUci: null,
    leftBook: history.some((ply, i) => {
      if (ply.by !== "user") return false;
      const prefix = history.slice(0, i);
      const choices = nodesAfterHistory(session.puzzle, prefix);
      return !findChild(choices, ply.uci);
    }),
  };
}

export function tryDiscoveryAgain(session: DiscoverySession): DiscoverySession {
  return createDiscoverySession(session.puzzle, {
    missCount: session.missCount,
    takebackCount: session.takebackCount,
    tryAgainCount: session.tryAgainCount + 1,
    attempts: rememberAttempt(session.attempts, session.history),
    plyCap: session.plyCap,
  });
}

export function giveUp(session: DiscoverySession): DiscoverySession {
  return {
    ...session,
    status: "abandoned",
    outcome: "gave_up",
    attempts: rememberAttempt(session.attempts, session.history),
  };
}

export function jumpToAttempt(session: DiscoverySession, attempt: AttemptLine): DiscoverySession {
  const history = attempt.history;
  const fen = history.length === 0 ? session.puzzle.start_fen : history[history.length - 1].fenAfter;
  return {
    ...session,
    fen,
    history,
    nodes: nodesAfterHistory(session.puzzle, history),
    status: "solving",
    outcome: null,
    lastWrongUci: null,
  };
}
