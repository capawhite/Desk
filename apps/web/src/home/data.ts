import type { TFunction } from "../i18n";
import { listLessons } from "../lib/lesson/catalog";
import { articleStats, companionSeriesIdForArticle } from "../lib/lesson/articleStats";
import { localizeLessonItem, localizeSeries } from "../lib/lesson/localizeContent";
import { getSeries, listSeries } from "../lib/lesson/seriesCatalog";

export type LessonMediaType = "pdf" | "video";

export type LessonProgress = "new" | "in_progress" | "completed";

export type VideoMeta = {
  kind: "video";
  videoCount: number;
  companionPdfId?: string;
};

export type PdfMeta = {
  kind: "pdf";
  chapterCount: number;
  gameCount: number;
  companionSeriesId?: string;
};

export type LessonCardMedia = VideoMeta | PdfMeta;

export type LessonCard = {
  id: string;
  type: LessonMediaType;
  title: string;
  source: string;
  tags: string[];
  media: LessonCardMedia;
  progress: LessonProgress;
  progressPct: number;
  href: string;
  startHere?: boolean;
};

export const SAMPLE_LESSON_HREF = "/lessons/lesson-illescas-001";

export const LIBRARY_TAGS = [
  "All",
  "Tactics",
  "Openings",
  "Endgames",
  "Attack",
  "Masterclass",
] as const;

export type LibraryTag = (typeof LIBRARY_TAGS)[number];

export const PROGRESS_FILTERS = ["All", "New", "In progress", "Completed"] as const;

export type ProgressFilter = (typeof PROGRESS_FILTERS)[number];

function companionPdfHref(pdfId: string): string {
  return `/lessons/${pdfId}`;
}

function companionSeriesHref(seriesId: string): string {
  return getSeries(seriesId)?.href ?? `/series/${seriesId}`;
}

function fromSeries(t?: TFunction): LessonCard[] {
  return listSeries().map((raw) => {
    const series = t ? localizeSeries(raw, t) : raw;
    return {
      id: series.id,
      type: "video" as const,
      title: series.title,
      source: series.source,
      tags: series.tags,
      media: {
        kind: "video" as const,
        videoCount: series.episodeIds.length,
        companionPdfId: series.companionPdfId,
      },
      progress: "new" as const,
      progressPct: 0,
      href: series.href,
      startHere: true,
    };
  });
}

function fromCatalog(t?: TFunction): LessonCard[] {
  const cards: LessonCard[] = [];
  for (const raw of listLessons()) {
    const item = t ? localizeLessonItem(raw, t) : raw;
    if (item.kind === "video") {
      cards.push({
        id: item.id,
        type: "video",
        title: item.title,
        source: item.id === "lesson-illescas-001" ? "Miguel Illescas" : "EDAMI",
        tags: item.id === "lesson-illescas-001" ? ["Masterclass", "Tactics"] : ["Openings"],
        media: { kind: "video", videoCount: 1 },
        progress: "new",
        progressPct: 0,
        href: item.href,
      });
      continue;
    }

    const stats = articleStats(item.id) ?? { chapterCount: 0, gameCount: 0 };
    cards.push({
      id: item.id,
      type: "pdf",
      title: item.title,
      source: "EDAMI",
      tags: ["Openings"],
      media: {
        kind: "pdf",
        chapterCount: stats.chapterCount,
        gameCount: stats.gameCount,
        companionSeriesId: companionSeriesIdForArticle(item.id),
      },
      progress: "new",
      progressPct: 0,
      href: item.href,
    });
  }
  return cards;
}

export function getLibraryLessons(t?: TFunction): LessonCard[] {
  return [...fromSeries(t), ...fromCatalog(t)];
}

export function filterLessons(
  lessons: LessonCard[],
  tag: string,
  progress: ProgressFilter,
): LessonCard[] {
  return lessons.filter((lesson) => {
    const tagOk = tag === "All" || !tag || lesson.tags.includes(tag);
    let progressOk = true;
    if (progress === "New") progressOk = lesson.progress === "new";
    else if (progress === "In progress") progressOk = lesson.progress === "in_progress";
    else if (progress === "Completed") progressOk = lesson.progress === "completed";
    return tagOk && progressOk;
  });
}

export function progressLabel(lesson: LessonCard): string {
  if (lesson.progress === "completed") return "Done";
  if (lesson.progress === "in_progress") return `${lesson.progressPct}%`;
  return "New";
}

export function companionHref(lesson: LessonCard): string | null {
  if (lesson.media.kind === "video" && lesson.media.companionPdfId) {
    return companionPdfHref(lesson.media.companionPdfId);
  }
  if (lesson.media.kind === "pdf" && lesson.media.companionSeriesId) {
    return companionSeriesHref(lesson.media.companionSeriesId);
  }
  return null;
}
