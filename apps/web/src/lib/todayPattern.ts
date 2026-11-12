import type { Stats, TagStat } from "./api";
import { isTodayThemeTag, practiceDeckTitle } from "./practiceDecks";

export type TodayPattern = {
  tag: string;
  title: string;
  cards: number;
  repeated_mistakes: number;
  lapses: number;
};

function fromRow(row: TagStat): TodayPattern {
  return {
    tag: row.tag,
    title: practiceDeckTitle(row.tag) || row.tag,
    cards: row.cards,
    repeated_mistakes: row.repeated_mistakes,
    lapses: row.lapses,
  };
}

/** Prefer first allowlisted weak_tag; else first allowlisted by_tag. */
export function resolveTodayPattern(stats: Stats | null): TodayPattern | null {
  if (!stats || stats.total_cards <= 0) return null;
  const weak = (stats.weak_tags ?? []).find((row) => isTodayThemeTag(row.tag));
  if (weak) return fromRow(weak);
  const motif = (stats.by_tag ?? []).find((row) => isTodayThemeTag(row.tag));
  if (motif) return fromRow(motif);
  return null;
}

export function patternMeta(pattern: TodayPattern): string {
  const n = pattern.cards;
  return `Shows up in ${n} of your saved position${n === 1 ? "" : "s"}`;
}
