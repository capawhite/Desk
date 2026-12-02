import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CachedAnalyzer } from "../../../lib/engine/client";
import type { Analysis, Analyzer } from "../../../lib/engine/types";
import { replyDelayMs } from "./delay";
import {
  applyDiscoveryReply,
  createDiscoverySession,
  giveUp,
  jumpToAttempt,
  playDiscoveryUserMove,
  tryDiscoveryAgain,
  undoDiscovery,
} from "./discovery";
import { judgeGoal } from "./goal";
import type { Puzzle } from "./types";

const seedPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../../../apps/puzzles/data/seed/puzzles.json");
const puzzles = JSON.parse(readFileSync(seedPath, "utf8")) as Puzzle[];

function byId(id: string): Puzzle {
  const puzzle = puzzles.find((item) => item.id === id);
  if (!puzzle) throw new Error(`Missing ${id}`);
  return puzzle;
}

function countingAnalyzer(bestMove: string): { analyzer: Analyzer; calls: () => number } {
  let calls = 0;
  const analyzer: Analyzer = {
    async analyze(fen): Promise<Analysis> {
      calls += 1;
      return { fen, bestMove, eval: { cp: 0, mate: null }, pv: bestMove ? [bestMove] : [] };
    },
  };
  return { analyzer, calls: () => calls };
}

describe("discovery replies", () => {
  it("plays the stored reply while the user stays on a branch", async () => {
    const { analyzer, calls } = countingAnalyzer("a8a7");
    const cached = new CachedAnalyzer(analyzer);
    const start = createDiscoverySession(byId("two-rook-mate-2"));
    const played = playDiscoveryUserMove(start, "e2e8");
    expect(played.replyNeeded).toBe("stored");
    expect(played.storedReply?.uci).toBe("c8e8");
    expect(calls()).toBe(0);
    const after = applyDiscoveryReply(played.session, played.storedReply!.uci);
    expect(after.session.history.map((ply) => ply.uci)).toEqual(["e2e8", "c8e8"]);
    expect(after.session.fen.split(" ")[1]).toBe("w");
    await cached.analyze(played.fenForReply!);
    expect(calls()).toBe(1);
  });

  it("asks for a search reply after a deviation", () => {
    const start = createDiscoverySession(byId("back-rank-mate"));
    const played = playDiscoveryUserMove(start, "e1e2");
    expect(played.result.ok).toBe(true);
    expect(played.result.kind).toBe("accepted");
    expect(played.replyNeeded).toBe("search");
    expect(played.session.leftBook).toBe(true);
    expect(played.session.status).toBe("solving");
  });

  it("reuses a cached search reply after take-back and replay", async () => {
    const { analyzer, calls } = countingAnalyzer("h7h6");
    const cached = new CachedAnalyzer(analyzer);
    const start = createDiscoverySession(byId("back-rank-mate"));
    const first = playDiscoveryUserMove(start, "e1e2");
    const replyFen = first.fenForReply!;
    const a1 = await cached.analyze(replyFen);
    const undone = undoDiscovery(first.session);
    const second = playDiscoveryUserMove(undone, "e1e2");
    const a2 = await cached.analyze(second.fenForReply!);
    expect(a2.bestMove).toBe(a1.bestMove);
    expect(calls()).toBe(1);
  });

  it("does not reject a legal deviation", () => {
    const start = createDiscoverySession(byId("hanging-queen"));
    const played = playDiscoveryUserMove(start, "e1e2");
    expect(played.result.ok).toBe(true);
    expect(played.result.kind).not.toBe("wrong");
  });
});

describe("discovery goals and outcomes", () => {
  it("treats a stored mate as a clean solve", () => {
    const start = createDiscoverySession(byId("back-rank-mate"));
    const played = playDiscoveryUserMove(start, "e1e8");
    expect(played.result.kind).toBe("solved");
    expect(played.session.status).toBe("solved");
    expect(played.session.outcome).toBe("clean");
    expect(played.replyNeeded).toBe("none");
  });

  it("treats another mate as an alternate route", () => {
    const start = createDiscoverySession(byId("two-mate-branch"));
    const played = playDiscoveryUserMove(start, "h7g8");
    expect(played.result.kind).toBe("alternate_route");
    expect(played.session.outcome).toBe("alternate_route");
  });

  it("marks a winning capture as achieving a material goal", () => {
    const start = createDiscoverySession(byId("hanging-queen"));
    const played = playDiscoveryUserMove(start, "d1d5");
    expect(judgeGoal(start.puzzle, played.session.fen)).toBe("achieved");
    expect(played.session.status).toBe("solved");
  });

  it("keeps a multi-move material line going after the first check", () => {
    const puzzle = byId("skewer-queen");
    const first = playDiscoveryUserMove(createDiscoverySession(puzzle), "h1h8");
    expect(first.replyNeeded).toBe("stored");
    expect(first.session.status).toBe("solving");
    const reply = first.storedReply!.uci;
    const after = applyDiscoveryReply(first.session, reply);
    expect(after.session.status).toBe("solving");
    const finish = playDiscoveryUserMove(after.session, "h8a8");
    expect(finish.session.status).toBe("solved");
  });

  it("does not end a multi-move win line after the opening capture", () => {
    // Real GRC shape: Nxc8+ already wins material, but Rd1 is still required.
    const puzzle: Puzzle = {
      id: "grc-cook_002-shaped",
      start_fen: "r1bn1q1r/pp2kp2/1b1N1p1p/1p2p3/1P2P3/2PQ4/P4PPP/RN3RK1 w - - 0 16",
      original_fen: "r1bn1q1r/pp2kp2/1b1N1p1p/1p2p3/1P2P3/2PQ4/P4PPP/RN3RK1 w - - 0 16",
      goal: "win",
      themes: ["advantage"],
      was_flipped: false,
      tree: [
        {
          uci: "d6c8",
          san: "Nxc8+",
          is_solution: true,
          children: [
            {
              uci: "a8c8",
              san: "Rxc8",
              is_solution: true,
              children: [
                {
                  uci: "f1d1",
                  san: "Rd1",
                  is_solution: true,
                  children: [],
                },
              ],
            },
          ],
        },
      ],
    };
    const first = playDiscoveryUserMove(createDiscoverySession(puzzle), "d6c8");
    expect(judgeGoal(puzzle, first.session.fen)).toBe("achieved");
    expect(first.replyNeeded).toBe("stored");
    expect(first.session.status).toBe("solving");
    const after = applyDiscoveryReply(first.session, "a8c8");
    expect(after.session.status).toBe("solving");
    const finish = playDiscoveryUserMove(after.session, "f1d1");
    expect(finish.session.status).toBe("solved");
  });

  it("marks solved when the stored book ends on the opponent reply", () => {
    const puzzle: Puzzle = {
      id: "discovery-ends-on-reply",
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
    const first = playDiscoveryUserMove(createDiscoverySession(puzzle), "e2e4");
    expect(first.replyNeeded).toBe("stored");
    const after = applyDiscoveryReply(first.session, "e7e5");
    expect(after.session.status).toBe("solved");
    expect(after.result.kind).toBe("solved");
  });

  it("does not complete a truncated side branch while a deeper solution exists", () => {
    // Bone-Rico shape: Bb2/Kxe5 leaf vs a much longer Ba3 win line.
    const puzzle: Puzzle = {
      id: "truncated-side-branch",
      start_fen: "8/8/8/4p3/4Kp2/2k5/3p4/2bB4 b - - 0 1",
      original_fen: "8/8/8/4p3/4Kp2/2k5/3p4/2bB4 b - - 0 1",
      goal: "win",
      themes: ["illescas"],
      was_flipped: false,
      tree: [
        {
          uci: "c1a3",
          san: "Ba3",
          is_solution: true,
          children: [
            {
              uci: "e4e5",
              san: "Kxe5",
              is_solution: true,
              children: [
                {
                  uci: "a3d6",
                  san: "Bd6+",
                  is_solution: true,
                  children: [
                    {
                      uci: "e5d6",
                      san: "Kxd6",
                      is_solution: true,
                      children: [
                        {
                          uci: "c3d4",
                          san: "Kd4",
                          is_solution: true,
                          children: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          uci: "c1b2",
          san: "Bb2",
          is_solution: true,
          children: [{ uci: "e4e5", san: "Kxe5", is_solution: true, children: [] }],
        },
      ],
    };
    const first = playDiscoveryUserMove(createDiscoverySession(puzzle), "c1b2");
    expect(first.replyNeeded).toBe("stored");
    const after = applyDiscoveryReply(first.session, "e4e5");
    expect(after.session.status).toBe("solving");
    expect(after.result.kind).not.toBe("solved");
  });

  it("does not treat White winning after a Black blunder as a Black-solver win", () => {
    const puzzle: Puzzle = {
      id: "black-solver-blunder",
      start_fen: "8/8/8/4p3/4Kp2/2k5/3p4/2bB4 b - - 0 1",
      original_fen: "8/8/8/4p3/4Kp2/2k5/3p4/2bB4 b - - 0 1",
      goal: "win",
      themes: [],
      was_flipped: false,
      tree: [
        {
          uci: "c1a3",
          san: "Ba3",
          is_solution: true,
          children: [{ uci: "e4e5", san: "Kxe5", is_solution: true, children: [] }],
        },
      ],
    };
    // Off-book king move, then White captures — White-POV eval is winning for White.
    const first = playDiscoveryUserMove(createDiscoverySession(puzzle), "c3b4", {
      whiteEvalAfter: { cp: 450, mate: null },
    });
    expect(first.session.leftBook).toBe(true);
    expect(first.session.status).not.toBe("solved");
    const after = applyDiscoveryReply(first.session, "e4e5", { cp: 550, mate: null });
    expect(after.session.status).not.toBe("solved");
  });

  it("ends the session when the opponent checkmates White", () => {
    const puzzle: Puzzle = {
      id: "get-mated",
      start_fen: "6k1/8/8/8/8/4r3/5PPP/6K1 w - - 0 1",
      goal: "mate",
      themes: ["mate"],
      was_flipped: false,
      original_fen: "6k1/8/8/8/8/4r3/5PPP/6K1 w - - 0 1",
      tree: [{ uci: "g2g3", san: "g3", is_solution: true, children: [] }],
    };
    const first = playDiscoveryUserMove(createDiscoverySession(puzzle), "g1h1");
    expect(first.replyNeeded).toBe("search");
    const mated = applyDiscoveryReply(first.session, "e3e1");
    expect(mated.session.status).toBe("checkmated");
    expect(mated.result.kind).toBe("checkmated");
    expect(mated.session.history.at(-1)?.san).toMatch(/#$/);
    const blocked = playDiscoveryUserMove(mated.session, "h1g1");
    expect(blocked.result.kind).toBe("busy");
  });

  it("stops at the ply cap without a harsh failure", () => {
    const start = createDiscoverySession(byId("back-rank-mate"), { plyCap: 1 });
    const played = playDiscoveryUserMove(start, "e1e2");
    expect(played.session.status).toBe("capped");
    expect(played.result.kind).toBe("capped");
    expect(played.session.outcome).toBeNull();
  });

  it("records gave_up and after_retries", () => {
    const missed = playDiscoveryUserMove(createDiscoverySession(byId("back-rank-mate")), "e1e2");
    const reset = tryDiscoveryAgain(missed.session);
    expect(reset.tryAgainCount).toBe(1);
    const solved = playDiscoveryUserMove(reset, "e1e8");
    expect(solved.session.outcome).toBe("after_retries");
    const quit = giveUp(missed.session);
    expect(quit.outcome).toBe("gave_up");
    expect(quit.status).toBe("abandoned");
  });

  it("can jump back to a remembered attempt", () => {
    const first = playDiscoveryUserMove(createDiscoverySession(byId("back-rank-mate")), "e1e2");
    const reset = tryDiscoveryAgain(first.session);
    expect(reset.attempts).toHaveLength(1);
    const jumped = jumpToAttempt(reset, reset.attempts[0]);
    expect(jumped.history.map((ply) => ply.uci)).toEqual(["e1e2"]);
  });
});

describe("reply delay", () => {
  it("stays in the 300–700ms band", () => {
    const samples = [0, 0.25, 0.5, 0.75, 0.999].map((n) => replyDelayMs(() => n));
    expect(Math.min(...samples)).toBe(300);
    expect(Math.max(...samples)).toBe(700);
  });

  it("honors short and slow bands", () => {
    expect(replyDelayMs("short", () => 0)).toBe(150);
    expect(replyDelayMs("short", () => 0.999)).toBe(300);
    expect(replyDelayMs("slow", () => 0)).toBe(700);
    expect(replyDelayMs("slow", () => 0.999)).toBe(1100);
  });
});
