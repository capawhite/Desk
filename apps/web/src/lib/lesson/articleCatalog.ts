import type { ArticleLesson } from "./types";

export async function loadArticleLesson(id: string): Promise<ArticleLesson | null> {
  if (id !== "lesson-caro-avance") return null;
  const mod = await import("./caroAvanceLesson.json");
  return mod.default as ArticleLesson;
}
