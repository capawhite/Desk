import type { ArticleLesson } from "./types";

const LOADERS: Record<string, () => Promise<unknown>> = {
  "lesson-caro-avance": () => import("./caroAvanceLesson.json"),
  "lesson-ataque-indio-de-rey": () => import("./kiaLesson.json"),
};

export function isArticleLessonId(id: string): boolean {
  return id in LOADERS;
}

export async function loadArticleLesson(id: string): Promise<ArticleLesson | null> {
  const load = LOADERS[id];
  if (!load) return null;
  const mod = (await load()) as { default: ArticleLesson };
  return mod.default;
}
