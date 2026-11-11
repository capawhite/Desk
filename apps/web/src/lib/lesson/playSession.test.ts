import { describe, expect, it } from "vitest";
import { applyPlayUci, createPlaySession, humanToMove, takeBackPlay } from "./playSession";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("playSession", () => {
  it("tracks human then engine and take-back restores start", () => {
    let s = createPlaySession(START, "white");
    expect(humanToMove(s)).toBe(true);
    s = applyPlayUci(s, "e2e4", "human")!;
    expect(humanToMove(s)).toBe(false);
    s = applyPlayUci(s, "e7e5", "engine")!;
    expect(humanToMove(s)).toBe(true);
    expect(s.history).toHaveLength(2);
    s = takeBackPlay(s);
    expect(s.fen).toBe(START);
    expect(s.history).toHaveLength(0);
    expect(humanToMove(s)).toBe(true);
  });

  it("take-back after human-only move undoes one ply", () => {
    let s = createPlaySession(START, "white");
    s = applyPlayUci(s, "e2e4", "human")!;
    s = takeBackPlay(s);
    expect(s.fen).toBe(START);
  });
});
