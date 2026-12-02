import { describe, expect, it } from "vitest";
import { judgeGoal, solverColor } from "./goal";
import type { Puzzle } from "./types";

const blackWin: Puzzle = {
  id: "black-win",
  start_fen: "8/8/8/4p3/4Kp2/2k5/3p4/2bB4 b - - 0 1",
  original_fen: "8/8/8/4p3/4Kp2/2k5/3p4/2bB4 b - - 0 1",
  goal: "win",
  themes: [],
  was_flipped: false,
  tree: [],
};

const whiteWin: Puzzle = {
  id: "white-win",
  start_fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  original_fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  goal: "win",
  themes: [],
  was_flipped: false,
  tree: [],
};

describe("judgeGoal solver POV", () => {
  it("reads solver color from start_fen", () => {
    expect(solverColor(blackWin)).toBe("b");
    expect(solverColor(whiteWin)).toBe("w");
  });

  it("does not credit Black when White's eval is winning", () => {
    expect(judgeGoal(blackWin, blackWin.start_fen, { cp: 600, mate: null })).toBe("lost");
  });

  it("credits Black when White's eval is losing", () => {
    expect(judgeGoal(blackWin, blackWin.start_fen, { cp: -600, mate: null })).toBe("achieved");
  });
});
