import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { isLegalFen } from "../chess/fen";
import { applyUci, deliversMate } from "../chess/uci";
import { classifyWinDrop, winProbabilityWhite } from "../chess/winprob";
import { createStrictSession, playStrict, tryAgain, undoLastUserMove, undoToUserMove } from "./session";
import { mainLineUcis, nodesAfterUcis } from "./tree";
import type { MoveNode, Puzzle } from "./types";

const seedPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../../../apps/puzzles/data/seed/puzzles.json");
const puzzles = JSON.parse(readFileSync(seedPath, "utf8")) as Puzzle[];

function byId(id: string): Puzzle {
  const puzzle = puzzles.find((item) => item.id === id);
  if (!puzzle) throw new Error(`Missing seed puzzle ${id}`);
  return puzzle;
}

function walkLegal(fen: string, nodes: MoveNode[]) {
  for (const node of nodes) {
    const game = new Chess(fen);
    const move = applyUci(game, node.uci);
    expect(move, `illegal ${node.uci} in ${fen}`).toBeTruthy();
    expect(move?.san).toBe(node.san);
    walkLegal(game.fen(), node.children);
  }
}

function playLine(puzzle: Puzzle, ucis: string[]) {
  let session = createStrictSession(puzzle);
  let last = playStrict(session, ucis[0]);
  session = last.session;
  for (const uci of ucis.slice(1)) {
    last = playStrict(session, uci);
    session = last.session;
  }
  return { session, last };
}

describe("seed puzzles", () => {
  it("has at least 15 white-to-move puzzles with legal trees", () => {
    expect(puzzles.length).toBeGreaterThanOrEqual(15);
    for (const puzzle of puzzles) {
      expect(puzzle.start_fen.split(" ")[1]).toBe("w");
      expect(isLegalFen(puzzle.start_fen)).toBe(true);
      if (puzzle.original_fen) expect(isLegalFen(puzzle.original_fen)).toBe(true);
      walkLegal(puzzle.start_fen, puzzle.tree);
      if (puzzle.lead_in_move) {
        const before = new Chess(puzzle.original_fen);
        expect(applyUci(before, puzzle.lead_in_move.uci)).toBeTruthy();
        expect(before.fen()).toBe(puzzle.start_fen);
      }
    }
  });
});

describe("move tree", () => {
  it("walks the main line and finds branches", () => {
    const puzzle = byId("two-rook-mate-2");
    expect(mainLineUcis(puzzle.tree)).toEqual(["e2e8", "c8e8", "e1e8"]);
    expect(nodesAfterUcis(puzzle.tree, ["e2e8"])?.[0]?.uci).toBe("c8e8");

    const branched = byId("two-mate-branch");
    expect(branched.tree.map((node) => node.uci)).toEqual(["h7h8", "h7a7"]);
    expect(nodesAfterUcis(branched.tree, ["h7a7"])).toEqual([]);
  });
});

describe("strict session", () => {
  it("accepts the stored mate and solves", () => {
    const { session, last } = playLine(byId("back-rank-mate"), ["e1e8"]);
    expect(last.result.ok).toBe(true);
    expect(last.result.kind).toBe("solved");
    expect(session.status).toBe("solved");
    expect(session.missCount).toBe(0);
  });

  it("rejects a legal non-solution and counts a miss without moving", () => {
    const puzzle = byId("back-rank-mate");
    const start = createStrictSession(puzzle);
    const { session, result } = playStrict(start, "e1e2");
    expect(result.ok).toBe(false);
    expect(result.kind).toBe("wrong");
    expect(session.fen).toBe(puzzle.start_fen);
    expect(session.missCount).toBe(1);
    expect(session.lastWrongUci).toBe("e1e2");
  });

  it("rejects illegal moves without counting a miss", () => {
    const start = createStrictSession(byId("back-rank-mate"));
    const { session, result } = playStrict(start, "a1a8");
    expect(result.kind).toBe("illegal");
    expect(session.missCount).toBe(0);
  });

  it("accepts any mating move on a mate puzzle (alternate mate)", () => {
    const puzzle = byId("two-mate-branch");
    const stored = new Set(puzzle.tree.map((node) => node.uci));
    const game = new Chess(puzzle.start_fen);
    const alternate = game.moves({ verbose: true }).find((move) => {
      const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
      return !stored.has(uci) && deliversMate(puzzle.start_fen, uci);
    });
    expect(alternate, "expected a mate outside the stored tree").toBeTruthy();
    const uci = `${alternate!.from}${alternate!.to}${alternate!.promotion ?? ""}`;
    const { session, result } = playStrict(createStrictSession(puzzle), uci);
    expect(result.ok).toBe(true);
    expect(result.kind).toBe("alternate_mate");
    expect(session.status).toBe("solved");
  });

  it("does not accept a random mate-looking capture on a material puzzle", () => {
    const puzzle = byId("hanging-queen");
    const start = createStrictSession(puzzle);
    const { result } = playStrict(start, "e1e2");
    expect(result.kind).toBe("wrong");
  });

  it("plays the stored reply on a two-move line, then solves", () => {
    const { session, last } = playLine(byId("two-rook-mate-2"), ["e2e8", "e1e8"]);
    expect(last.result.kind).toBe("solved");
    expect(session.history.map((ply) => ply.uci)).toEqual(["e2e8", "c8e8", "e1e8"]);
    expect(session.history[1].by).toBe("opponent");
  });

  it("marks solved when the book ends on the opponent reply", () => {
    const puzzle: Puzzle = {
      id: "ends-on-reply",
      start_fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      original_fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      goal: "win",
      themes: [],
      was_flipped: false,
      tree: [
        {
          uci: "e2e4",
          san: "e4",
          is_solution: true,
          children: [{ uci: "e7e5", san: "e5", is_solution: true, children: [] }],
        },
      ],
    };
    const { session, result } = playStrict(createStrictSession(puzzle), "e2e4");
    expect(result.kind).toBe("solved");
    expect(result.reply?.uci).toBe("e7e5");
    expect(session.status).toBe("solved");
    expect(session.history.map((ply) => ply.uci)).toEqual(["e2e4", "e7e5"]);
  });

  it("accepts either branch on a dual-mate puzzle", () => {
    const puzzle = byId("two-mate-branch");
    const a = playStrict(createStrictSession(puzzle), "h7h8");
    const b = playStrict(createStrictSession(puzzle), "h7a7");
    expect(a.result.kind).toBe("solved");
    expect(b.result.kind).toBe("solved");
  });

  it("undoes the last user move and its reply", () => {
    const puzzle = byId("two-rook-mate-2");
    const afterFirst = playStrict(createStrictSession(puzzle), "e2e8");
    expect(afterFirst.session.history).toHaveLength(2);
    const undone = undoLastUserMove(afterFirst.session);
    expect(undone.fen).toBe(puzzle.start_fen);
    expect(undone.history).toHaveLength(0);
    expect(undone.status).toBe("solving");
    expect(undone.nodes[0].uci).toBe("e2e8");
  });

  it("can undo to the first user move of a longer line", () => {
    const puzzle = byId("skewer-queen");
    const first = playStrict(createStrictSession(puzzle), "h1h8");
    expect(first.result.reply).toBeTruthy();
    const take = playStrict(first.session, "h8a8");
    expect(take.result.kind).toBe("solved");
    const back = undoToUserMove(take.session, 0);
    expect(back.fen).toBe(puzzle.start_fen);
    expect(back.status).toBe("solving");
  });

  it("try again restarts the position and keeps the miss count", () => {
    const puzzle = byId("back-rank-mate");
    const missed = playStrict(createStrictSession(puzzle), "e1e2");
    const solved = playStrict(missed.session, "e1e8");
    const reset = tryAgain(solved.session);
    expect(reset.fen).toBe(puzzle.start_fen);
    expect(reset.status).toBe("solving");
    expect(reset.missCount).toBe(1);
    expect(reset.history).toHaveLength(0);
  });

  it("does not treat a non-mate extra move as success", () => {
    const puzzle = byId("hanging-queen");
    const { result } = playStrict(createStrictSession(puzzle), "d1d2");
    expect(result.kind).toBe("wrong");
  });

  it("flags annotated sidelines as alternate_ok without solving", () => {
    const puzzle: Puzzle = {
      id: "alt-ok",
      start_fen: "8/5p1p/2R5/1P1r1kp1/2pp4/3K4/P4PPP/8 w - - 0 34",
      original_fen: "8/5p1p/2R5/1P1r1kp1/2pp4/3K4/P4PPP/8 w - - 0 34",
      goal: "win",
      themes: ["lcc"],
      was_flipped: false,
      tree: [
        {
          uci: "d3c4",
          san: "Kxc4",
          is_solution: true,
          children: [{ uci: "d4d3", san: "d3", is_solution: true, children: [] }],
        },
        {
          uci: "c6c4",
          san: "Rxc4",
          is_solution: false,
          comment: "also possible",
          children: [{ uci: "d5b5", san: "Rxb5", is_solution: false, children: [] }],
        },
      ],
    };
    const { session, result } = playStrict(createStrictSession(puzzle), "c6c4");
    expect(result.ok).toBe(true);
    expect(result.kind).toBe("alternate_ok");
    expect(result.comment).toBe("also possible");
    expect(session.status).toBe("solving");
    expect(session.missCount).toBe(0);
    expect(session.fen).not.toBe(puzzle.start_fen);

    const main = playStrict(createStrictSession(puzzle), "d3c4");
    expect(main.result.kind).toBe("solved");
    expect(main.result.reply?.uci).toBe("d4d3");
    expect(main.session.status).toBe("solved");
  });
});

describe("win probability", () => {
  it("maps mate to a near-certain win and 0cp to 50%", () => {
    expect(winProbabilityWhite({ cp: 0, mate: null })).toBeCloseTo(0.5, 5);
    expect(winProbabilityWhite({ cp: null, mate: 1 })).toBeGreaterThan(0.95);
    expect(winProbabilityWhite({ cp: null, mate: -1 })).toBeLessThan(0.05);
  });

  it("bands win% drop as fine / inaccuracy / mistake", () => {
    expect(classifyWinDrop({ cp: 200, mate: null }, { cp: 180, mate: null }).band).toBe("fine");
    expect(classifyWinDrop({ cp: 200, mate: null }, { cp: 50, mate: null }).band).toBe("inaccuracy");
    expect(classifyWinDrop({ cp: 500, mate: null }, { cp: -200, mate: null }).band).toBe("mistake");
  });
});
