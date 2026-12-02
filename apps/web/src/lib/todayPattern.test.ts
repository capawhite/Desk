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

  it("excludes themes with nothing due for Review", () => {
    const list = resolveFocusShortlist(
      stats({
        total_cards: 30,
        by_tag: [
          row({ tag: "sacrifice", cards: 5, due_review: 0, avg_winpct_loss: 40 }),
          row({ tag: "fork", cards: 20, due_review: 4, avg_winpct_loss: 18 }),
          row({ tag: "pin", cards: 8, due_review: 2, avg_winpct_loss: 12 }),
        ],
      }),
      5,
    );
    expect(list.map((p) => p.tag)).toEqual(["fork", "pin"]);
  });

  it("ranks by due count then suggestion among due themes", () => {
    const list = resolveFocusShortlist(
      stats({
        total_cards: 50,
        by_tag: [
          row({ tag: "pin", cards: 3, due_review: 1, avg_winpct_loss: 5 }),
          row({ tag: "fork", cards: 40, due_review: 8, avg_winpct_loss: 35, repeated_mistakes: 4 }),
          row({ tag: "skewer", cards: 8, due_review: 3, avg_winpct_loss: 12 }),
        ],
      }),
      5,
    );
    expect(list.map((p) => p.tag)).toEqual(["fork", "skewer", "pin"]);
    expect(list[0].title).toBe("Fork");
  });

  it("keeps 1-card high-loss themes out of preferred focus when meatier due tags exist", () => {
    const by_tag = [
      row({ tag: "xRayAttack", cards: 1, due_review: 1, avg_winpct_loss: 80, reps: 0 }),
      row({ tag: "interference", cards: 1, due_review: 1, avg_winpct_loss: 75, reps: 0 }),
      row({ tag: "fork", cards: 20, due_review: 5, avg_winpct_loss: 18, reps: 4 }),
      row({ tag: "pin", cards: 8, due_review: 3, avg_winpct_loss: 12, reps: 2 }),
      row({ tag: "skewer", cards: 5, due_review: 2, avg_winpct_loss: 10, reps: 1 }),
    ];
    const top3 = resolveFocusShortlist(stats({ total_cards: 30, by_tag }), 3);
    expect(top3.map((p) => p.tag)).toEqual(["fork", "pin", "skewer"]);
  });

  it("prefers cards>=3 due themes before filling with thin due ones", () => {
    const list = resolveFocusShortlist(
      stats({
        total_cards: 20,
        by_tag: [
          row({ tag: "xRayAttack", cards: 1, due_review: 1, avg_winpct_loss: 90 }),
          row({ tag: "fork", cards: 6, due_review: 2, avg_winpct_loss: 10 }),
          row({ tag: "pin", cards: 4, due_review: 1, avg_winpct_loss: 8 }),
        ],
      }),
      5,
    );
    expect(list.map((p) => p.tag)).toEqual(["fork", "pin", "xRayAttack"]);
  });

  it("fills shortlist from thin due themes when almost everything is sparse", () => {
    const list = resolveFocusShortlist(
      stats({
        total_cards: 4,
        by_tag: [
          row({ tag: "xRayAttack", cards: 1, due_review: 1, avg_winpct_loss: 50 }),
          row({ tag: "interference", cards: 1, due_review: 1, avg_winpct_loss: 40 }),
          row({ tag: "pin", cards: 2, due_review: 2, avg_winpct_loss: 20 }),
        ],
      }),
      5,
    );
    expect(list.map((p) => p.tag).sort()).toEqual(["interference", "pin", "xRayAttack"]);
  });

  it("skips only_move_ish and phase tags", () => {
    const list = resolveFocusShortlist(
      stats({
        total_cards: 75,
        by_tag: [
          row({ tag: "only_move_ish", cards: 54, due_review: 10 }),
          row({ tag: "middlegame", cards: 75, due_review: 20 }),
          row({ tag: "pin", cards: 2, due_review: 2 }),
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
          row({ tag: "fork", cards: 4, due_review: 2, repeated_mistakes: 2, lapses: 1, reps: 3 }),
          row({ tag: "pin", cards: 2, due_review: 1, reps: 10 }),
        ],
      }),
    );
    expect(pattern?.tag).toBe("fork");
    expect(patternMeta(pattern!, t)).toContain("ready for Review");
    expect(patternMeta(pattern!, t)).toContain("in theme");
  });

  it("patternMeta leads with totals when nothing is due", () => {
    const meta = patternMeta(
      {
        tag: "fork",
        title: "Fork",
        cards: 5,
        repeated_mistakes: 0,
        lapses: 0,
        avg_winpct_loss: 0,
        reps: 0,
        due_review: 0,
      },
      t,
    );
    expect(meta).toBe("5 cards with this tactic");
  });
});

describe("sortTagStats", () => {
  const rows = [
    row({ tag: "a", cards: 10, reps: 5, avg_winpct_loss: 10, repeated_mistakes: 1, due_review: 0 }),
    row({ tag: "b", cards: 3, reps: 0, avg_winpct_loss: 40, repeated_mistakes: 0, due_review: 2 }),
    row({ tag: "c", cards: 8, reps: 2, avg_winpct_loss: 5, repeated_mistakes: 9, lapses: 2, due_review: 1 }),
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

  it("suggested sort prefers due themes first", () => {
    expect(sortTagStats(rows, "suggested").map((r) => r.tag)).toEqual(["b", "c", "a"]);
  });

  it("suggestionScore prefers scaled blunders with volume over a lone swing", () => {
    const oneCard = row({ tag: "xRayAttack", cards: 1, avg_winpct_loss: 80, reps: 0 });
    const meaty = row({ tag: "fork", cards: 20, avg_winpct_loss: 18, reps: 4 });
    expect(suggestionScore(meaty)).toBeGreaterThan(suggestionScore(oneCard));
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
