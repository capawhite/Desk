export type LessonSeries = {
  id: string;
  title: string;
  description: string;
  source: string;
  tags: string[];
  /** Ordered episode lesson ids. */
  episodeIds: string[];
  href: string;
  /** Matching PDF / article lesson id when the pack ships with a companion. */
  companionPdfId?: string;
};

export const SERIES_CATALOG: LessonSeries[] = [
  {
    id: "series-ataque-indio-de-rey",
    title: "Ataque Indio de Rey",
    description: "Video series with a live board that follows the on-screen position.",
    source: "EDAMI",
    tags: ["Openings"],
    episodeIds: [
      "series-ataque-indio-de-rey-ep01",
      "series-ataque-indio-de-rey-ep02",
    ],
    href: "/series/series-ataque-indio-de-rey",
    companionPdfId: "lesson-ataque-indio-de-rey",
  },
];

export function listSeries(): LessonSeries[] {
  return SERIES_CATALOG;
}

export function getSeries(id: string): LessonSeries | null {
  return SERIES_CATALOG.find((s) => s.id === id) ?? null;
}

export function seriesForLesson(lessonId: string): LessonSeries | null {
  return SERIES_CATALOG.find((s) => s.episodeIds.includes(lessonId)) ?? null;
}

export function episodeNeighbors(
  series: LessonSeries,
  lessonId: string,
): { prevId: string | null; nextId: string | null; index: number; total: number } {
  const index = series.episodeIds.indexOf(lessonId);
  if (index < 0) {
    return { prevId: null, nextId: null, index: -1, total: series.episodeIds.length };
  }
  return {
    prevId: index > 0 ? (series.episodeIds[index - 1] ?? null) : null,
    nextId: index < series.episodeIds.length - 1 ? (series.episodeIds[index + 1] ?? null) : null,
    index,
    total: series.episodeIds.length,
  };
}
