import { SEQ } from "../lib/curriculum/sequences";
import { listLessons } from "../lib/lesson/catalog";

export type LessonMediaType = "pdf" | "video";

export type LessonProgress = "new" | "in_progress" | "completed";

export type LessonCard = {
  id: string;
  type: LessonMediaType;
  title: string;
  source: string;
  tags: string[];
  positionCount: number;
  progress: LessonProgress;
  progressPct: number;
  href: string;
  startHere?: boolean;
};

export const DEMO_FEN = SEQ.mateIn1.previewFen;

/** Suggested demo move (mate) from DEMO_FEN — Qh5–f7. */
export const DEMO_HINT_UCI = "h5f7";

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

function fromCatalog(): LessonCard[] {
  return listLessons().map((item) => {
    if (item.id === "lesson-illescas-001") {
      return {
        id: item.id,
        type: "video",
        title: item.title,
        source: "Miguel Illescas",
        tags: ["Masterclass", "Tactics"],
        positionCount: 40,
        progress: "new",
        progressPct: 0,
        href: item.href,
        startHere: true,
      };
    }
    return {
      id: item.id,
      type: "pdf",
      title: item.title,
      source: "EDAMI",
      tags: ["Openings"],
      positionCount: 120,
      progress: "new",
      progressPct: 0,
      href: item.href,
    };
  });
}

/** Extra cards deep-link to real lessons with distinct framing (placeholders until more content ships). */
const PLACEHOLDERS: LessonCard[] = [
  {
    id: "sample-opera-tactics",
    type: "video",
    title: "Opera Game ideas (via Illescas board)",
    source: "Sample path",
    tags: ["Tactics", "Attack"],
    positionCount: 8,
    progress: "new",
    progressPct: 0,
    href: SAMPLE_LESSON_HREF,
  },
  {
    id: "sample-caro-plans",
    type: "pdf",
    title: "Caro-Kann plans to remember",
    source: "EDAMI",
    tags: ["Openings"],
    positionCount: 24,
    progress: "in_progress",
    progressPct: 40,
    href: "/lessons/lesson-caro-avance",
  },
  {
    id: "sample-illescas-endings",
    type: "video",
    title: "Convert when ahead (Illescas)",
    source: "Miguel Illescas",
    tags: ["Endgames", "Masterclass"],
    positionCount: 12,
    progress: "new",
    progressPct: 0,
    href: SAMPLE_LESSON_HREF,
  },
  {
    id: "sample-caro-attack",
    type: "pdf",
    title: "Break the Advance wall",
    source: "EDAMI",
    tags: ["Openings", "Attack"],
    positionCount: 18,
    progress: "completed",
    progressPct: 100,
    href: "/lessons/lesson-caro-avance",
  },
];

export function getLibraryLessons(): LessonCard[] {
  return [...fromCatalog(), ...PLACEHOLDERS];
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
