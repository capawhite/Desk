import { describe, expect, it } from "vitest";
import { allMatingUcis, nextSolutionUcis } from "./solutions";
import type { Puzzle } from "./types";

const QUEEN_MATE_FEN = "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1";

function puzzle(partial: Partial<Puzzle> & Pick<Puzzle, "start_fen" | "goal" | "tree">): Puzzle {
  return {
    id: "t",
    original_fen: partial.start_fen,
    themes: [],
    was_flipped: false,
    ...partial,
  };
}

describe("solution moves", () => {
  it("finds every mate-in-1, not only the stored one", () => {
    const mates = allMatingUcis(QUEEN_MATE_FEN);
    expect(mates.sort()).toEqual(["g1g7", "g1g8", "g1h1", "g1h2"].sort());

    const onlyOneStored = puzzle({
      start_fen: QUEEN_MATE_FEN,
      goal: "mate",
      tree: [{ uci: "g1g8", san: "Qg8#", is_solution: true, children: [] }],
    });
    expect(nextSolutionUcis(QUEEN_MATE_FEN, onlyOneStored, onlyOneStored.tree).sort()).toEqual(
      ["g1g7", "g1g8", "g1h1", "g1h2"].sort(),
    );
  });

  it("uses the stored first move when mate is not immediate", () => {
    const fen = "2r3k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1";
    const twoMove = puzzle({
      start_fen: fen,
      goal: "mate",
      tree: [{ uci: "e2e8", san: "Re8+", is_solution: true, children: [] }],
    });
    expect(allMatingUcis(fen)).toEqual([]);
    expect(nextSolutionUcis(fen, twoMove, twoMove.tree)).toEqual(["e2e8"]);
  });

  it("does not invent mates for a material puzzle", () => {
    const fen = "4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1";
    const win = puzzle({
      start_fen: fen,
      goal: "win_material",
      tree: [{ uci: "d1d5", san: "Qxd5", is_solution: true, children: [] }],
    });
    expect(nextSolutionUcis(fen, win, win.tree)).toEqual(["d1d5"]);
  });
});
