import { Link } from "react-router-dom";
import { listLessons } from "../lib/lesson/catalog";

export function LessonsIndexPage() {
  const lessons = listLessons();
  return (
    <main className="page lesson-page">
      <header className="lesson-header">
        <p className="brand">Interactive lessons</p>
        <h1 className="lesson-title">Lessons</h1>
        <p className="lesson-desc muted">Video walkthroughs and article courses. The board on the right always plays along.</p>
      </header>
      <div className="jump-grid">
        {lessons.map((item) => (
          <Link className="jump-card" key={item.id} to={item.href}>
            <span className="jump-card-title">{item.title}</span>
            <span className="jump-card-meta">
              {item.kind === "video" ? "Video" : "Article"} · {item.blurb}
            </span>
          </Link>
        ))}
      </div>
    </main>
  );
}
