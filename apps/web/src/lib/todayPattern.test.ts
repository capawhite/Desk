import { describe, expect, it } from "vitest";
import type { Stats } from "./api";
import { practiceDeckTitle } from "./practiceDecks";
import { patternMeta, resolveTodayPattern } from "./todayPattern";

function stats(partial: Partial<Stats>): Stats {
  return {
    total_cards: 0,
    due_review: 0,
    due_improve: 0,
    by_severity: {},
    by_mode: {},
    by_tag: [],
    weak_tags: [],
    repeated_mistakes: [],
    total_repeated_mistake_events: 0,
    ...partial,
  };
}

describe("resolveTodayPattern", () => {
  it("returns null with no cards", () => {
    expect(resolveTodayPattern(stats({ total_cards: 0 }))).toBeNull();
    expect(resolveTodayPattern(null)).toBeNull();
  });

  it("prefers first allowlisted weak_tag", () => {
    const pattern = resolveTodayPattern(
      stats({
        total_cards: 12,
        weak_tags: [{ tag: "fork", cards: 4, repeated_mistakes: 2, lapses: 1, reps: 3 }],
        by_tag: [{ tag: "pin", cards: 9, repeated_mistakes: 0, lapses: 0, reps: 1 }],
      }),
    );
    expect(pattern?.tag).toBe("fork");
    expect(pattern?.title).toBe("Fork");
    expect(patternMeta(pattern!)).toBe("Shows up in 4 of your saved positions");
  });

  it("skips only_move_ish and phase tags", () => {
    const pattern = resolveTodayPattern(
      stats({
        total_cards: 75,
        weak_tags: [
          { tag: "only_move_ish", cards: 54, repeated_mistakes: 0, lapses: 0, reps: 0 },
          { tag: "middlegame", cards: 75, repeated_mistakes: 0, lapses: 0, reps: 0 },
          { tag: "capture", cards: 20, repeated_mistakes: 0, lapses: 0, reps: 0 },
        ],
        by_tag: [
          { tag: "only_move_ish", cards: 54, repeated_mistakes: 0, lapses: 0, reps: 0 },
          { tag: "pin", cards: 2, repeated_mistakes: 0, lapses: 0, reps: 0 },
        ],
      }),
    );
    expect(pattern?.tag).toBe("pin");
    expect(pattern?.title).toBe("Pin");
  });

  it("falls back to by_tag when weak has no themes", () => {
    const pattern = resolveTodayPattern(
      stats({
        total_cards: 5,
        weak_tags: [{ tag: "mistake", cards: 5, repeated_mistakes: 0, lapses: 0, reps: 0 }],
        by_tag: [
          { tag: "check", cards: 3, repeated_mistakes: 0, lapses: 0, reps: 0 },
          { tag: "hangingPiece", cards: 2, repeated_mistakes: 0, lapses: 0, reps: 0 },
        ],
      }),
    );
    expect(pattern?.tag).toBe("hangingPiece");
    expect(pattern?.title).toBe("Hanging piece");
  });

  it("returns null when only stubs/phases exist", () => {
    const pattern = resolveTodayPattern(
      stats({
        total_cards: 10,
        weak_tags: [
          { tag: "only_move_ish", cards: 8, repeated_mistakes: 0, lapses: 0, reps: 0 },
          { tag: "middlegame", cards: 10, repeated_mistakes: 0, lapses: 0, reps: 0 },
        ],
        by_tag: [
          { tag: "missed_win", cards: 3, repeated_mistakes: 0, lapses: 0, reps: 0 },
          { tag: "opening", cards: 10, repeated_mistakes: 0, lapses: 0, reps: 0 },
        ],
      }),
    );
    expect(pattern).toBeNull();
  });
});

describe("practiceDeckTitle", () => {
  it("uses readable labels for trainable tags", () => {
    expect(practiceDeckTitle("mateIn1")).toBe("Mate in 1");
    expect(practiceDeckTitle("backRankMate")).toBe("Back-rank mate");
    expect(practiceDeckTitle("xRayAttack")).toBe("X-ray attack");
  });
});
