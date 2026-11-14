import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  filterLessons,
  getLibraryLessons,
  LIBRARY_TAGS,
  PROGRESS_FILTERS,
  progressLabel,
  type ProgressFilter,
} from "./data";

type Props = {
  limit?: number;
  showBrowseLink?: boolean;
  /** Compact Home tease: no filter chrome, fixed slice of courses. */
  tease?: boolean;
};

export function LibraryPreview({ limit = 6, showBrowseLink = true, tease = false }: Props) {
  const [params, setParams] = useSearchParams();
  const tag = tease ? "All" : params.get("tag")?.trim() || "All";
  const progressRaw = params.get("progress")?.trim() || "All";
  const progress = (
    tease
      ? "All"
      : PROGRESS_FILTERS.includes(progressRaw as ProgressFilter)
        ? progressRaw
        : "All"
  ) as ProgressFilter;

  const lessons = useMemo(() => getLibraryLessons(), []);
  const sliceLimit = tease ? Math.min(limit, 4) : limit;
  const filtered = useMemo(
    () => filterLessons(lessons, tag, progress).slice(0, sliceLimit),
    [lessons, tag, progress, sliceLimit],
  );

  function setTag(next: string) {
    const nextParams = new URLSearchParams(params);
    if (!next || next === "All") nextParams.delete("tag");
    else nextParams.set("tag", next);
    setParams(nextParams, { replace: true });
  }

  function setProgress(next: ProgressFilter) {
    const nextParams = new URLSearchParams(params);
    if (next === "All") nextParams.delete("progress");
    else nextParams.set("progress", next);
    setParams(nextParams, { replace: true });
  }

  return (
    <section className="home-section" aria-labelledby="library-preview-title">
      <div className="home-section-head">
        <h2 id="library-preview-title" className="home-section-title">
          {tease ? "Courses from the academy" : "Lessons & videos"}
        </h2>
        {showBrowseLink && (
          <Link className="home-text-link" to="/library">
            Browse all courses
          </Link>
        )}
      </div>

      {!tease && (
        <>
          <div className="home-chip-row" role="toolbar" aria-label="Theme tags">
            {LIBRARY_TAGS.map((t) => (
              <button
                key={t}
                type="button"
                className={`home-chip${tag === t ? " is-active" : ""}`}
                onClick={() => setTag(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="home-chip-row" role="toolbar" aria-label="Progress">
            {PROGRESS_FILTERS.map((p) => (
              <button
                key={p}
                type="button"
                className={`home-chip home-chip-quiet${progress === p ? " is-active" : ""}`}
                onClick={() => setProgress(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </>
      )}

      {filtered.length === 0 ? (
        <p className="hint">No lessons match these filters. Try All.</p>
      ) : (
        <ul className="home-lesson-grid">
          {filtered.map((lesson) => (
            <li key={lesson.id}>
              <Link className="home-lesson-card" to={lesson.href}>
                {lesson.startHere && <span className="home-lesson-badge">Start here</span>}
                <span className="home-lesson-type" aria-label={lesson.type}>
                  {lesson.type === "video" ? "Video" : "PDF"}
                </span>
                <strong className="home-lesson-title">{lesson.title}</strong>
                <span className="home-lesson-source">{lesson.source}</span>
                <span className="home-lesson-tags">
                  {lesson.tags.map((t) => (
                    <span key={t} className="home-mini-chip">
                      {t}
                    </span>
                  ))}
                </span>
                <span className="home-lesson-meta">
                  {lesson.positionCount} positions · {progressLabel(lesson)}
                </span>
                <span
                  className="home-lesson-progress"
                  role="progressbar"
                  aria-valuenow={lesson.progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span style={{ width: `${lesson.progressPct}%` }} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
