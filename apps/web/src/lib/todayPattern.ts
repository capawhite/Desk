import type { TFunction } from "../i18n";
import type { Stats, TagStat } from "./api";
import { isTodayThemeTag, practiceDeckTitle } from "./practiceDecks";

export type TodayPattern = {
  tag: string;
  title: string;
  cards: number;
  repeated_mistakes: number;
  lapses: number;
  avg_winpct_loss: number;
  reps: number;
  due_review: number;
};

function fromRow(row: TagStat): TodayPattern {
  return {
    tag: row.tag,
    title: practiceDeckTitle(row.tag) || row.tag,
    cards: row.cards,
    repeated_mistakes: row.repeated_mistakes,
    lapses: row.lapses,
    avg_winpct_loss: row.avg_winpct_loss ?? 0,
    reps: row.reps,
    due_review: row.due_review ?? 0,
  };
}

/** Higher = stronger suggestion. Favors blunders, volume, struggle, then under-practiced. */
export function suggestionScore(row: TagStat): number {
  const loss = row.avg_winpct_loss ?? 0;
  const volume = Math.log1p(row.cards);
  const struggle = row.repeated_mistakes + row.lapses;
  const underPracticed = 1 / (1 + Math.max(0, row.reps));
  return loss * 2.5 + volume * 8 + struggle * 3 + underPracticed * 5;
}

function allowlistedRows(stats: Stats): TagStat[] {
  return (stats.by_tag ?? []).filter((row) => isTodayThemeTag(row.tag) && row.cards > 0);
}

/** Ranked shortlist of motifs to study (default 5). */
export function resolveFocusShortlist(stats: Stats | null, limit = 5): TodayPattern[] {
  if (!stats || stats.total_cards <= 0) return [];
  const rows = allowlistedRows(stats);
  if (rows.length === 0) return [];
  return [...rows]
    .sort((a, b) => suggestionScore(b) - suggestionScore(a) || b.cards - a.cards)
    .slice(0, limit)
    .map(fromRow);
}

/** Prefer first shortlist entry (compat for callers that want a single focus). */
export function resolveTodayPattern(stats: Stats | null): TodayPattern | null {
  return resolveFocusShortlist(stats, 1)[0] ?? null;
}

export function patternMeta(pattern: TodayPattern, t: TFunction): string {
  const parts = [t("gym.metaCards", { count: pattern.cards })];
  if (pattern.avg_winpct_loss > 0) {
    parts.push(t("gym.metaWinDrop", { pct: pattern.avg_winpct_loss.toFixed(0) }));
  }
  if (pattern.due_review > 0) {
    parts.push(t("gym.metaDueReview", { count: pattern.due_review }));
  }
  return parts.join(" · ");
}

export type DeckSort =
  | "suggested"
  | "most_cards"
  | "biggest_blunders"
  | "least_practiced"
  | "most_mistakes";

export function sortTagStats(rows: TagStat[], sort: DeckSort): TagStat[] {
  const copy = [...rows];
  switch (sort) {
    case "most_cards":
      return copy.sort((a, b) => b.cards - a.cards || a.tag.localeCompare(b.tag));
    case "biggest_blunders":
      return copy.sort(
        (a, b) =>
          (b.avg_winpct_loss ?? 0) - (a.avg_winpct_loss ?? 0) ||
          (b.max_winpct_loss ?? 0) - (a.max_winpct_loss ?? 0) ||
          b.cards - a.cards,
      );
    case "least_practiced":
      return copy.sort((a, b) => a.reps - b.reps || b.cards - a.cards);
    case "most_mistakes":
      return copy.sort(
        (a, b) =>
          b.repeated_mistakes + b.lapses - (a.repeated_mistakes + a.lapses) || b.cards - a.cards,
      );
    case "suggested":
    default:
      return copy.sort((a, b) => suggestionScore(b) - suggestionScore(a) || b.cards - a.cards);
  }
}
