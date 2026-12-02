import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { listLessons } from "../lib/lesson/catalog";
import { localizeLessonItem } from "../lib/lesson/localizeContent";

export function LessonsIndexPage() {
  const t = useT();
  const lessons = listLessons().map((item) => localizeLessonItem(item, t));
  return (
    <main className="page lesson-page">
      <header className="lesson-header">
        <p className="brand">{t("learn.eyebrow")}</p>
        <h1 className="lesson-title">{t("learn.lessonsTitle")}</h1>
        <p className="lesson-desc muted">{t("learn.lessonsLead")}</p>
      </header>
      <div className="jump-grid">
        {lessons.map((item) => (
          <Link className="jump-card" key={item.id} to={item.href}>
            <span className="jump-card-title">{item.title}</span>
            <span className="jump-card-meta">
              {item.kind === "video" ? t("learn.kindVideo") : t("learn.kindArticle")} · {item.blurb}
            </span>
          </Link>
        ))}
      </div>
    </main>
  );
}
