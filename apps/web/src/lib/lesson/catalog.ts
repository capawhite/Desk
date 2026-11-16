export type LessonKind = "video" | "article";

export type LessonListItem = {
  id: string;
  kind: LessonKind;
  title: string;
  blurb: string;
  href: string;
};

export const LESSON_CATALOG: LessonListItem[] = [
  {
    id: "lesson-illescas-001",
    kind: "video",
    title: "Illescas masterclass",
    blurb: "Board follows the on-screen position",
    href: "/lessons/lesson-illescas-001",
  },
  {
    id: "lesson-ataque-indio-de-rey",
    kind: "article",
    title: "Ataque Indio de Rey",
    blurb: "EDAMI opening pack — clickable games",
    href: "/lessons/lesson-ataque-indio-de-rey",
  },
  {
    id: "lesson-caro-avance",
    kind: "article",
    title: "Caro-Kann Advance (3.e5)",
    blurb: "EDAMI opening pack — clickable games",
    href: "/lessons/lesson-caro-avance",
  },
];

export function listLessons(): LessonListItem[] {
  return LESSON_CATALOG;
}
