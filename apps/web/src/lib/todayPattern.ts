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

function fromRow(row: TagStat, t?: TFunction): TodayPattern {
  return {
    tag: row.tag,
    title: practiceDeckTitle(row.tag, t) || row.tag,
    cards: row.cards,
    repeated_mistakes: row.repeated_mistakes,
    lapses: row.lapses,
    avg_winpct_loss: row.avg_winpct_loss ?? 0,
    reps: row.reps,
    due_review: row.due_review ?? 0,
  };
}

/** Prefer themes with at least this many cards in the Gym focus shortlist. */
export const FOCUS_MIN_CARDS = 3;

function dueCount(row: TagStat): number {
  return Math.max(0, row.due_review ?? 0);
}

/** Due-first ranking for focus; suggestion score breaks ties. */
function byFocusDue(a: TagStat, b: TagStat): number {
  return (
    dueCount(b) - dueCount(a) ||
    suggestionScore(b) - suggestionScore(a) ||
    b.cards - a.cards
  );
}

/**
 * Higher = stronger suggestion.
 * Blunder impact is scaled by pile size so a single severe card cannot dominate;
 * volume is weighted so meatier themes win more often.
 */
export function suggestionScore(row: TagStat): number {
  const cards = Math.max(0, row.cards);
  const loss = (row.avg_winpct_loss ?? 0) * Math.min(1, cards / 5);
  const volume = Math.log1p(cards);
  const struggle = row.repeated_mistakes + row.lapses;
  const underPracticed = 1 / (1 + Math.max(0, row.reps));
  return loss * 2.5 + volume * 12 + struggle * 3 + underPracticed * 5;
}

function allowlistedRows(stats: Stats): TagStat[] {
  return (stats.by_tag ?? []).filter((row) => isTodayThemeTag(row.tag) && row.cards > 0);
}

/** Due themes only — what’s ready for Review now (default 5). Prefers FOCUS_MIN_CARDS+. */
export function resolveFocusShortlist(stats: Stats | null, limit = 5, t?: TFunction): TodayPattern[] {
  if (!stats || stats.total_cards <= 0) return [];
  const dueRows = allowlistedRows(stats).filter((row) => dueCount(row) > 0);
  if (dueRows.length === 0) return [];

  const preferred = dueRows.filter((row) => row.cards >= FOCUS_MIN_CARDS).sort(byFocusDue);
  const picked: TagStat[] = preferred.slice(0, limit);

  if (picked.length < limit) {
    const seen = new Set(picked.map((row) => row.tag));
    const fillers = dueRows.filter((row) => !seen.has(row.tag)).sort(byFocusDue);
    for (const row of fillers) {
      if (picked.length >= limit) break;
      picked.push(row);
    }
  }

  return picked.map((row) => fromRow(row, t));
}

/** Prefer first shortlist entry (compat for callers that want a single focus). */
export function resolveTodayPattern(stats: Stats | null, t?: TFunction): TodayPattern | null {
  return resolveFocusShortlist(stats, 1, t)[0] ?? null;
}

export function patternMeta(pattern: TodayPattern, t: TFunction): string {
  const parts: string[] = [];
  if (pattern.due_review > 0) {
    parts.push(t("gym.metaDueReview", { count: pattern.due_review }));
    parts.push(t("gym.metaInTheme", { count: pattern.cards }));
  } else {
    parts.push(t("gym.metaCards", { count: pattern.cards }));
  }
  if (pattern.avg_winpct_loss > 0) {
    parts.push(t("gym.metaWinDrop", { pct: pattern.avg_winpct_loss.toFixed(0) }));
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
      return copy.sort(
        (a, b) =>
          dueCount(b) - dueCount(a) ||
          suggestionScore(b) - suggestionScore(a) ||
          b.cards - a.cards,
      );
  }
}
