/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import {
  clearImportedPuzzle,
  decodePuzzlePayload,
  PRACTICE_HANDOFF_ERROR,
  takeImportedPuzzle,
} from "./payload";
import type { Puzzle } from "./types";

const QUEEN_MATE_FEN = "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1";
const BLACK_STM_FEN = "7k/5K2/8/8/8/8/8/6Q1 b - - 0 1";

function encode(puzzle: Puzzle): string {
  const json = JSON.stringify(puzzle);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function basePuzzle(overrides: Partial<Puzzle> = {}): Puzzle {
  return {
    id: "grc-demo",
    start_fen: QUEEN_MATE_FEN,
    original_fen: QUEEN_MATE_FEN,
    was_flipped: false,
    goal: "mate",
    themes: ["mate"],
    tree: [{ uci: "g1g8", san: "Qg8#", is_solution: true, children: [] }],
    ...overrides,
  };
}

afterEach(() => {
  clearImportedPuzzle();
  window.history.replaceState(null, "", "/");
});

describe("decodePuzzlePayload", () => {
  it("accepts a valid mate-in-1 payload", () => {
    const puzzle = decodePuzzlePayload(encode(basePuzzle()));
    expect(puzzle?.id).toBe("grc-demo");
    expect(puzzle?.tree[0]?.uci).toBe("g1g8");
  });

  it("rejects Black to move", () => {
    expect(
      decodePuzzlePayload(
        encode(
          basePuzzle({
            start_fen: BLACK_STM_FEN,
            original_fen: BLACK_STM_FEN,
          }),
        ),
      ),
    ).toBeNull();
  });

  it("rejects illegal tree UCIs", () => {
    expect(
      decodePuzzlePayload(
        encode(
          basePuzzle({
            tree: [{ uci: "a2a8", san: "??", is_solution: true, children: [] }],
          }),
        ),
      ),
    ).toBeNull();
  });

  it("rejects oversized payloads", () => {
    expect(decodePuzzlePayload("a".repeat(100_001))).toBeNull();
  });

  it("rejects missing id", () => {
    const raw = encode(basePuzzle({ id: "" }));
    expect(decodePuzzlePayload(raw)).toBeNull();
  });
});

describe("takeImportedPuzzle", () => {
  it("clears a bad hash and returns an error", () => {
    window.history.replaceState(null, "", "/#p=not-valid");
    const result = takeImportedPuzzle();
    expect(result).toEqual({
      ok: false,
      error: PRACTICE_HANDOFF_ERROR,
    });
    expect(window.location.hash).toBe("");
  });

  it("returns missing when there is no p= hash", () => {
    expect(takeImportedPuzzle()).toEqual({ ok: false, missing: true });
  });

  it("returns the puzzle and clears the hash", () => {
    window.history.replaceState(null, "", `/#p=${encode(basePuzzle())}`);
    const result = takeImportedPuzzle();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.puzzle.id).toBe("grc-demo");
    expect(window.location.hash).toBe("");
  });

  it("reuses the imported puzzle after StrictMode remount clears the hash", () => {
    window.history.replaceState(null, "", `/#p=${encode(basePuzzle())}`);
    const first = takeImportedPuzzle();
    expect(first.ok).toBe(true);
    expect(window.location.hash).toBe("");
    const second = takeImportedPuzzle();
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.puzzle.id).toBe("grc-demo");
  });
});
