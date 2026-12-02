import type { MessageKey, TFunction } from "../../i18n";
import type { LessonListItem } from "./catalog";
import type { LessonSeries } from "./seriesCatalog";

const LESSON_KEYS: Record<string, { title: MessageKey; blurb: MessageKey }> = {
  "lesson-illescas-001": {
    title: "content.lessonIllescas001Title",
    blurb: "content.lessonIllescas001Blurb",
  },
  "lesson-ataque-indio-de-rey": {
    title: "content.lessonAtaqueTitle",
    blurb: "content.lessonAtaqueBlurb",
  },
  "lesson-caro-avance": {
    title: "content.lessonCaroTitle",
    blurb: "content.lessonCaroBlurb",
  },
};

const SERIES_KEYS: Record<string, { title: MessageKey; description: MessageKey }> = {
  "series-ataque-indio-de-rey": {
    title: "content.seriesAtaqueTitle",
    description: "content.seriesAtaqueDesc",
  },
};

/** Localized catalog row for Learn lists (falls back to English catalog strings). */
export function localizeLessonItem(item: LessonListItem, t: TFunction): LessonListItem {
  const keys = LESSON_KEYS[item.id];
  if (!keys) return item;
  return { ...item, title: t(keys.title), blurb: t(keys.blurb) };
}

export function localizeSeries(series: LessonSeries, t: TFunction): LessonSeries {
  const keys = SERIES_KEYS[series.id];
  if (!keys) return series;
  return { ...series, title: t(keys.title), description: t(keys.description) };
}
