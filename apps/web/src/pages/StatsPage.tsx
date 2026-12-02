import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CardTile } from "../components/CardTile";
import { useT } from "../i18n";
import { getStats, type Stats } from "../lib/api";
import { formatTagLabel } from "../lib/cardTags";
import { severityLabel } from "../lib/cardSource";

export function StatsPage() {
  const t = useT();
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await getStats();
        if (!cancelled) setStats(s);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="page browse-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards/browse">
            {t("stats.backCards")}
          </Link>
          <p className="brand">{t("stats.brand")}</p>
          <h1>{t("stats.title")}</h1>
          <p className="lede">{t("stats.lede")}</p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {!stats && !error && <p className="hint">{t("stats.loading")}</p>}

      {stats && (
        <>
          <section className="shell-panel stats-grid">
            <div>
              <h2>{t("stats.overview")}</h2>
              <ul className="stats-list">
                <li>
                  <strong>{stats.total_cards}</strong> {t("stats.totalCards")}
                </li>
                <li>
                  <strong>{stats.due_review}</strong> {t("stats.due")}
                </li>
                <li>
                  <strong>{stats.total_repeated_mistake_events}</strong> {t("stats.repeatedEvents")}
                </li>
              </ul>
            </div>
            <div>
              <h2>{t("stats.bySeverity")}</h2>
              <ul className="stats-list">
                {Object.entries(stats.by_severity).map(([k, v]) => (
                  <li key={k}>
                    {severityLabel(k, t)}: <strong>{v}</strong>
                  </li>
                ))}
                {Object.keys(stats.by_severity).length === 0 && (
                  <li className="hint">{t("severity.none")}</li>
                )}
              </ul>
            </div>
          </section>

          <section className="shell-panel" style={{ marginTop: "1rem" }}>
            <h2>{t("stats.weakTags")}</h2>
            <p className="hint">{t("stats.weakTagsHint")}</p>
            {stats.weak_tags.length === 0 ? (
              <p className="hint">{t("stats.noTagsYet")}</p>
            ) : (
              <ul className="stats-list">
                {stats.weak_tags.map((row) => (
                  <li key={row.tag}>
                    {t("stats.weakTagRow", {
                      tag: formatTagLabel(row.tag, t),
                      cards: row.cards,
                      repeats: row.repeated_mistakes,
                      lapses: row.lapses,
                    })}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section style={{ marginTop: "1rem" }}>
            <h2>{t("stats.repeatedMistakes")}</h2>
            <p className="hint">{t("stats.repeatedHint")}</p>
            {stats.repeated_mistakes.length === 0 ? (
              <p className="hint">{t("stats.noneYet")}</p>
            ) : (
              <ul className="card-grid">
                {stats.repeated_mistakes.map((c) => (
                  <CardTile key={c.id} card={c} meta={<strong>×{c.repeated_mistake_count}</strong>} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
