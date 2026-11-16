/** Stable chapter/game counts from the last PDF extract (avoid bundling full lesson JSON on Home). */
const ARTICLE_STATS: Record<string, { chapterCount: number; gameCount: number }> = {
  "lesson-ataque-indio-de-rey": { chapterCount: 10, gameCount: 74 },
  "lesson-caro-avance": { chapterCount: 10, gameCount: 261 },
};

/** Series id for article lessons that ship with a video companion. */
const ARTICLE_COMPANION_SERIES: Record<string, string> = {
  "lesson-ataque-indio-de-rey": "series-ataque-indio-de-rey",
};

export function articleStats(id: string): { chapterCount: number; gameCount: number } | null {
  return ARTICLE_STATS[id] ?? null;
}

export function companionSeriesIdForArticle(id: string): string | undefined {
  return ARTICLE_COMPANION_SERIES[id];
}
