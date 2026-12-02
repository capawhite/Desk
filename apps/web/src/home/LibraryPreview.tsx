import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useT } from "../i18n";
import {
  companionHref,
  filterLessons,
  getLibraryLessons,
  LIBRARY_TAGS,
  PROGRESS_FILTERS,
  type LessonCard,
  type ProgressFilter,
} from "./data";

type Props = {
  limit?: number;
  showBrowseLink?: boolean;
  /** Compact Home tease: no filter chrome, fixed slice of courses. */
  tease?: boolean;
};

export function LibraryPreview({ limit = 6, showBrowseLink = true, tease = false }: Props) {
  const t = useT();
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

  const lessons = useMemo(() => getLibraryLessons(t), [t]);
  const sliceLimit = tease ? Math.min(limit, 4) : limit;
  const filtered = useMemo(
    () => filterLessons(lessons, tag, progress).slice(0, sliceLimit),
    [lessons, tag, progress, sliceLimit],
  );
  const videos = useMemo(() => filtered.filter((l) => l.type === "video"), [filtered]);
  const pdfs = useMemo(() => filtered.filter((l) => l.type === "pdf"), [filtered]);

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

  function localizedProgress(lesson: LessonCard): string {
    if (lesson.progress === "completed") return t("home.progressDone");
    if (lesson.progress === "in_progress") return `${lesson.progressPct}%`;
    return t("home.progressNew");
  }

  function metaLine(lesson: LessonCard): string {
    const status = localizedProgress(lesson);
    if (lesson.media.kind === "video") {
      return t("home.videoMeta", { count: lesson.media.videoCount, progress: status });
    }
    return t("home.pdfMeta", {
      chapters: lesson.media.chapterCount,
      games: lesson.media.gameCount,
      progress: status,
    });
  }

  function renderCard(lesson: LessonCard) {
    const companion = companionHref(lesson);
    return (
      <li key={lesson.id}>
        <article className="home-lesson-card">
          {lesson.startHere && (
            <span className="home-lesson-badge">{t("home.startHere")}</span>
          )}
          <span className="home-lesson-type" aria-label={lesson.type}>
            {lesson.type === "video" ? t("home.video") : t("home.pdf")}
          </span>
          <Link className="home-lesson-title-link" to={lesson.href}>
            <strong className="home-lesson-title">{lesson.title}</strong>
          </Link>
          <span className="home-lesson-source">{lesson.source}</span>
          <span className="home-lesson-tags">
            {lesson.tags.map((tagName) => (
              <span key={tagName} className="home-mini-chip">
                {tagName}
              </span>
            ))}
          </span>
          <span className="home-lesson-meta">{metaLine(lesson)}</span>
          {companion && (
            <Link className="home-lesson-companion" to={companion}>
              {lesson.media.kind === "video" ? t("home.includesPdf") : t("home.videoSeries")}
            </Link>
          )}
          <span
            className="home-lesson-progress"
            role="progressbar"
            aria-valuenow={lesson.progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${lesson.progressPct}%` }} />
          </span>
        </article>
      </li>
    );
  }

  function renderGrid(items: LessonCard[]) {
    if (!items.length) return null;
    return <ul className="home-lesson-grid">{items.map(renderCard)}</ul>;
  }

  return (
    <section className="home-section" aria-labelledby="library-preview-title">
      <div className="home-section-head">
        <h2 id="library-preview-title" className="home-section-title">
          {tease ? t("home.coursesTitle") : t("home.lessonsTitle")}
        </h2>
        {showBrowseLink && (
          <Link className="home-text-link" to="/library">
            {t("home.browseCourses")}
          </Link>
        )}
      </div>

      {!tease && (
        <>
          <div className="home-chip-row" role="toolbar" aria-label={t("homeFilters.themeTagsAria")}>
            {LIBRARY_TAGS.map((tagName) => (
              <button
                key={tagName}
                type="button"
                className={`home-chip${tag === tagName ? " is-active" : ""}`}
                onClick={() => setTag(tagName)}
              >
                {t(
                  tagName === "All"
                    ? "homeFilters.tagAll"
                    : tagName === "Tactics"
                      ? "homeFilters.tagTactics"
                      : tagName === "Openings"
                        ? "homeFilters.tagOpenings"
                        : tagName === "Endgames"
                          ? "homeFilters.tagEndgames"
                          : tagName === "Attack"
                            ? "homeFilters.tagAttack"
                            : "homeFilters.tagMasterclass",
                )}
              </button>
            ))}
          </div>
          <div className="home-chip-row" role="toolbar" aria-label={t("homeFilters.progressAria")}>
            {PROGRESS_FILTERS.map((p) => (
              <button
                key={p}
                type="button"
                className={`home-chip home-chip-quiet${progress === p ? " is-active" : ""}`}
                onClick={() => setProgress(p)}
              >
                {t(
                  p === "All"
                    ? "homeFilters.progressAll"
                    : p === "New"
                      ? "homeFilters.progressNew"
                      : p === "In progress"
                        ? "homeFilters.progressInProgress"
                        : "homeFilters.progressCompleted",
                )}
              </button>
            ))}
          </div>
        </>
      )}

      {filtered.length === 0 ? (
        <p className="hint">{t("home.noLessons")}</p>
      ) : tease ? (
        renderGrid(filtered)
      ) : (
        <div className="home-lesson-sections">
          {videos.length > 0 && (
            <div className="home-lesson-section">
              <h3 className="home-lesson-section-title">{t("home.videoCourses")}</h3>
              {renderGrid(videos)}
            </div>
          )}
          {pdfs.length > 0 && (
            <div className="home-lesson-section">
              <h3 className="home-lesson-section-title">{t("home.pdfPacks")}</h3>
              {renderGrid(pdfs)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
