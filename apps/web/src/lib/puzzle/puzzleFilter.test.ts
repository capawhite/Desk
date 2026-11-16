import { describe, expect, it } from "vitest";
import { isPuzzleWorthy } from "./puzzleFilter";

describe("isPuzzleWorthy", () => {
  it("rejects soft mistakes and short hangers", () => {
    expect(
      isPuzzleWorthy({
        severity: "mistake",
        best_line: ["e2e4"],
        tags: ["hangingPiece"],
        winpct_loss: 5,
      }),
    ).toBe(false);
  });

  it("accepts a multi-move blunder with findability", () => {
    expect(
      isPuzzleWorthy({
        severity: "blunder",
        best_line: ["e2e4", "e7e5", "g1f3"],
        tags: ["fork"],
        findability_score: 0.6,
        winpct_loss: 40,
      }),
    ).toBe(true);
  });

  it("accepts mate themes even on shorter lines", () => {
    expect(
      isPuzzleWorthy({
        severity: "blunder",
        best_line: ["e2e4", "e7e5"],
        tags: ["mateIn1"],
        findability_score: 0.5,
        winpct_loss: 80,
      }),
    ).toBe(true);
  });
});
