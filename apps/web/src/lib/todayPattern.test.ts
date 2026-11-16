import { describe, expect, it } from "vitest";
import { createTranslator } from "../i18n";
import type { Stats, TagStat } from "./api";
import { practiceDeckTitle } from "./practiceDecks";
import {
  patternMeta,
  resolveFocusShortlist,
  resolveTodayPattern,
  sortTagStats,
  suggestionScore,
} from "./todayPattern";

const t = createTranslator("en");

function row(partial: Partial<TagStat> & Pick<TagStat, "tag">): TagStat {
  return {
    cards: 0,
    repeated_mistakes: 0,
    lapses: 0,
    reps: 0,
    avg_winpct_loss: 0,
    max_winpct_loss: 0,
    due_review: 0,
    ...partial,
  };
}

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

describe("resolveFocusShortlist", () => {
  it("returns empty with no cards", () => {
    expect(resolveFocusShortlist(stats({ total_cards: 0 }))).toEqual([]);
    expect(resolveFocusShortlist(null)).toEqual([]);
  });

  it("ranks high-blunder high-volume tags ahead of tiny piles", () => {
    const list = resolveFocusShortlist(
      stats({
        total_cards: 50,
        by_tag: [
          row({ tag: "pin", cards: 3, avg_winpct_loss: 5 }),
          row({ tag: "fork", cards: 40, avg_winpct_loss: 35, repeated_mistakes: 4 }),
          row({ tag: "skewer", cards: 8, avg_winpct_loss: 12 }),
        ],
      }),
      5,
    );
    expect(list.map((p) => p.tag)).toEqual(["fork", "skewer", "pin"]);
    expect(list[0].title).toBe("Fork");
  });

  it("skips only_move_ish and phase tags", () => {
    const list = resolveFocusShortlist(
      stats({
        total_cards: 75,
        by_tag: [
          row({ tag: "only_move_ish", cards: 54 }),
          row({ tag: "middlegame", cards: 75 }),
          row({ tag: "pin", cards: 2 }),
        ],
      }),
    );
    expect(list.map((p) => p.tag)).toEqual(["pin"]);
  });

  it("resolveTodayPattern returns the top shortlist entry", () => {
    const pattern = resolveTodayPattern(
      stats({
        total_cards: 12,
        by_tag: [
          row({ tag: "fork", cards: 4, repeated_mistakes: 2, lapses: 1, reps: 3 }),
          row({ tag: "pin", cards: 2, reps: 10 }),
        ],
      }),
    );
    expect(pattern?.tag).toBe("fork");
    expect(patternMeta(pattern!, t).startsWith("4 cards with this tactic")).toBe(true);
  });
});

describe("sortTagStats", () => {
  const rows = [
    row({ tag: "a", cards: 10, reps: 5, avg_winpct_loss: 10, repeated_mistakes: 1 }),
    row({ tag: "b", cards: 3, reps: 0, avg_winpct_loss: 40, repeated_mistakes: 0 }),
    row({ tag: "c", cards: 8, reps: 2, avg_winpct_loss: 5, repeated_mistakes: 9, lapses: 2 }),
  ];

  it("sorts by most cards", () => {
    expect(sortTagStats(rows, "most_cards").map((r) => r.tag)).toEqual(["a", "c", "b"]);
  });

  it("sorts by biggest blunders", () => {
    expect(sortTagStats(rows, "biggest_blunders").map((r) => r.tag)).toEqual(["b", "a", "c"]);
  });

  it("sorts by least practiced", () => {
    expect(sortTagStats(rows, "least_practiced").map((r) => r.tag)).toEqual(["b", "c", "a"]);
  });

  it("suggestionScore prefers blunders and volume", () => {
    expect(suggestionScore(rows[1])).toBeGreaterThan(suggestionScore(rows[0]));
  });
});

describe("practiceDeckTitle", () => {
  it("uses readable labels for trainable tags", () => {
    expect(practiceDeckTitle("mateIn1")).toBe("Mate in 1");
    expect(practiceDeckTitle("backRankMate")).toBe("Back-rank mate");
    expect(practiceDeckTitle("xRayAttack")).toBe("X-ray attack");
  });
});
