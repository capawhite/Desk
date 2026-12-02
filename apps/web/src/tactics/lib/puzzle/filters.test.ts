import { describe, expect, it, vi } from "vitest";
import {
  collectThemes,
  filterPuzzles,
  formatThemeLabel,
  nextUnseenIndex,
  previousIndex,
  shufflePuzzles,
} from "./filters";
import type { Puzzle } from "./types";

function puzzle(partial: Partial<Puzzle> & Pick<Puzzle, "id">): Puzzle {
  return {
    start_fen: "8/8/8/8/8/8/8/8 w - - 0 1",
    original_fen: "8/8/8/8/8/8/8/8 w - - 0 1",
    goal: "mate",
    themes: [],
    was_flipped: false,
    tree: [],
    ...partial,
  };
}

const corpus = [
  puzzle({ id: "a", rating: 600, themes: ["mate", "backRankMate"] }),
  puzzle({ id: "b", rating: 800, themes: ["hangingPiece"] }),
  puzzle({ id: "c", rating: 1100, themes: ["mate", "skewer"] }),
];

describe("filters", () => {
  it("collects sorted unique themes", () => {
    expect(collectThemes(corpus)).toEqual(["backRankMate", "hangingPiece", "mate", "skewer"]);
  });

  it("hides pipeline tags like cook and lcc from theme filters", () => {
    const withCook = [
      ...corpus,
      puzzle({ id: "d", rating: 900, themes: ["cook", "fork"] }),
      puzzle({ id: "e", rating: 950, themes: ["illescas", "lcc"] }),
    ];
    expect(collectThemes(withCook)).toEqual([
      "backRankMate",
      "fork",
      "hangingPiece",
      "illescas",
      "mate",
      "skewer",
    ]);
  });

  it("labels Illescas theme for players", () => {
    expect(formatThemeLabel("illescas")).toBe("Illescas puzzles");
    expect(formatThemeLabel("mate")).toBe("mate");
  });

  it("filters by theme and rating band", () => {
    expect(filterPuzzles(corpus, "mate", "all").map((item) => item.id)).toEqual(["a", "c"]);
    expect(filterPuzzles(corpus, "", "gentle").map((item) => item.id)).toEqual(["a"]);
    expect(filterPuzzles(corpus, "", "steady").map((item) => item.id)).toEqual(["b"]);
    expect(filterPuzzles(corpus, "mate", "firm").map((item) => item.id)).toEqual(["c"]);
    expect(filterPuzzles(corpus, "skewer", "gentle")).toEqual([]);
  });

  it("walks unseen puzzles and stops when the set is done", () => {
    const seen = new Set<string>(["a"]);
    expect(nextUnseenIndex(corpus, 0, seen)).toBe(1);
    seen.add("b");
    seen.add("c");
    expect(nextUnseenIndex(corpus, 1, seen)).toBe(-1);
    expect(previousIndex(2)).toBe(1);
    expect(previousIndex(0)).toBe(0);
  });

  it("shuffles without dropping or duplicating puzzles", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.99);
    const shuffled = shufflePuzzles(corpus);
    expect(shuffled.map((p) => p.id).sort()).toEqual(["a", "b", "c"]);
    expect(shuffled).not.toBe(corpus);
    vi.restoreAllMocks();
  });
});
