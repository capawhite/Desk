import { Link, useParams } from "react-router-dom";
import { useT } from "../i18n";
import { localizeSeries } from "../lib/lesson/localizeContent";
import { getLesson } from "../lib/lesson/sampleLesson";
import { getSeries } from "../lib/lesson/seriesCatalog";

function fmtDuration(sec: number): string {
  const m = Math.max(1, Math.round(sec / 60));
  return `${m} min`;
}

export function SeriesPage() {
  const t = useT();
  const { seriesId = "" } = useParams();
  const raw = getSeries(seriesId);
  const series = raw ? localizeSeries(raw, t) : null;

  if (!series) {
    return (
      <main className="page lesson-page">
        <p className="muted">{t("series.notFound")}</p>
        <Link to="/library">{t("series.backCourses")}</Link>
      </main>
    );
  }

  return (
    <main className="page lesson-page series-page">
      <header className="lesson-header">
        <p className="brand">
          <Link className="back" to="/library">
            {t("series.backCourses")}
          </Link>
        </p>
        <h1 className="lesson-title">{series.title}</h1>
        <p className="lesson-desc muted">{series.description}</p>
        <p className="muted series-meta">
          {series.source}
          {" · "}
          {t("series.episodeCount", { count: series.episodeIds.length })}
        </p>
      </header>

      {series.id === "series-ataque-indio-de-rey" && (
        <p className="series-companion">
          <Link to="/lessons/lesson-ataque-indio-de-rey">{t("series.openPdfPack")}</Link>
        </p>
      )}

      <ol className="series-episode-list">
        {series.episodeIds.map((id, i) => {
          const lesson = getLesson(id);
          const title = lesson?.title ?? t("series.episodeN", { n: i + 1 });
          const blurb = lesson?.description;
          const dur = lesson ? fmtDuration(lesson.durationHintSec) : null;
          const snaps = lesson?.events.filter((e) => e.type === "position").length ?? 0;
          return (
            <li key={id} className="series-episode-item">
              <div className="series-episode-copy">
                <p className="series-episode-eyebrow">
                  {t("series.episodeN", { n: i + 1 })}
                  {dur ? ` · ${dur}` : ""}
                  {snaps > 0 ? ` · ${t("series.positions", { count: snaps })}` : ""}
                </p>
                <h2 className="series-episode-title">
                  <Link to={`/lessons/${id}`}>{title}</Link>
                </h2>
                {blurb && <p className="muted series-episode-blurb">{blurb}</p>}
              </div>
              <Link className="home-cta home-cta-primary" to={`/lessons/${id}`}>
                {t("series.openEpisode")}
              </Link>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
