import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { getStats, type Stats } from "../lib/api";
import { patternMeta, resolveFocusShortlist } from "../lib/todayPattern";

export function GymPage() {
  const t = useT();
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let live = true;
    getStats()
      .then((s) => {
        if (live) setStats(s);
      })
      .catch(() => {
        if (live) setStats(null);
      });
    return () => {
      live = false;
    };
  }, []);

  const shortlist = useMemo(() => resolveFocusShortlist(stats, 5), [stats]);

  return (
    <div className="page dash-page gym-page">
      <header className="dash-hero">
        <p className="home-eyebrow">{t("gym.eyebrow")}</p>
        <h1>{t("gym.title")}</h1>
        <p className="home-lead">{t("gym.lead")}</p>
      </header>

      <section className="session-strip pattern-strip" aria-label={t("gym.focusAria")}>
        <div className="session-copy">
          {shortlist.length === 0 ? (
            <>
              <p className="guided-kicker">{t("gym.emptyKicker")}</p>
              <h2 className="guided-title">{t("gym.emptyTitle")}</h2>
              <p className="guided-why">{t("gym.emptyWhy")}</p>
              <div className="guided-actions">
                <Link className="home-cta home-cta-primary" to="/puzzles">
                  {t("gym.emptyTactics")}
                </Link>
                <Link className="home-cta" to="/cards/upload">
                  {t("nav.importGames")}
                </Link>
              </div>
              <p className="home-tertiary-links">
                <Link to="/library">{t("common.browseCourses")}</Link>
              </p>
            </>
          ) : (
            <>
              <p className="guided-kicker">{t("gym.focusKicker")}</p>
              <h2 className="guided-title">{t("gym.focusTitle")}</h2>
              <p className="guided-why">{t("gym.focusWhy")}</p>
              <p className="home-tertiary-links">
                <Link to="/cards/decks">{t("gym.allDecks")}</Link>
                <span aria-hidden="true"> · </span>
                <Link to="/cards/upload">{t("gym.importMore")}</Link>
              </p>
              <ul className="gym-focus-list">
                {shortlist.map((pattern, i) => {
                  const reviewHref = `/cards/review?tag=${encodeURIComponent(pattern.tag)}&limit=5`;
                  const testHref = `/cards/test?tag=${encodeURIComponent(pattern.tag)}&limit=5`;
                  return (
                    <li key={pattern.tag} className="gym-focus-item">
                      <div className="gym-focus-copy">
                        <p className="gym-focus-rank">{i + 1}</p>
                        <div>
                          <h3 className="gym-focus-title">{pattern.title}</h3>
                          <p className="guided-hint">{patternMeta(pattern, t)}</p>
                        </div>
                      </div>
                      <div className="guided-actions gym-focus-actions">
                        <Link className="home-cta home-cta-primary" to={reviewHref}>
                          {t("nav.review")}
                        </Link>
                        <Link className="home-cta ghost-link" to={testHref}>
                          {t("nav.testYourself")}
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
