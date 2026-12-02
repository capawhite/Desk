import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, useLocation } from "react-router-dom";
import { GymChrome } from "../components/GymChrome";
import { useT, type MessageKey } from "../i18n";
import { getStats, type Stats, type TagStat } from "../lib/api";
import { PRACTICE_DECKS, practiceDeckTitle } from "../lib/practiceDecks";
import {
  patternMeta,
  resolveFocusShortlist,
  sortTagStats,
  type DeckSort,
  type TodayPattern,
} from "../lib/todayPattern";

const SORT_OPTIONS: Array<{ id: DeckSort; labelKey: MessageKey }> = [
  { id: "suggested", labelKey: "gym.sortSuggested" },
  { id: "most_cards", labelKey: "gym.sortMostCards" },
  { id: "biggest_blunders", labelKey: "gym.sortBiggestBlunders" },
  { id: "least_practiced", labelKey: "gym.sortLeastPracticed" },
  { id: "most_mistakes", labelKey: "gym.sortMostMistakes" },
];

function rowAsPattern(row: TagStat, title: string): TodayPattern {
  return {
    tag: row.tag,
    title,
    cards: row.cards,
    repeated_mistakes: row.repeated_mistakes,
    lapses: row.lapses,
    avg_winpct_loss: row.avg_winpct_loss ?? 0,
    reps: row.reps,
    due_review: row.due_review ?? 0,
  };
}

function themeHrefs(tag: string) {
  const q = encodeURIComponent(tag);
  return {
    review: `/cards/review?tag=${q}`,
    reviewAgain: `/cards/review?tag=${q}&all=1`,
    test: `/cards/test?tag=${q}`,
  };
}

export function GymPage() {
  const t = useT();
  const location = useLocation();
  const [stats, setStats] = useState<Stats | null>(null);
  const [sort, setSort] = useState<DeckSort>("suggested");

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
  }, [location.key]);

  useEffect(() => {
    function onFocus() {
      getStats()
        .then(setStats)
        .catch(() => setStats(null));
    }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const shortlist = useMemo(() => resolveFocusShortlist(stats, 5, t), [stats, t]);
  const hasAnyCards = (stats?.total_cards ?? 0) > 0;

  const statsByTag = useMemo(() => {
    const map = new Map((stats?.by_tag ?? []).map((row) => [row.tag, row]));
    return map;
  }, [stats]);

  const allThemes = useMemo(() => {
    const rows: TagStat[] = PRACTICE_DECKS.map((deck) => {
      const row = statsByTag.get(deck.tag);
      return (
        row ?? {
          tag: deck.tag,
          cards: 0,
          repeated_mistakes: 0,
          lapses: 0,
          reps: 0,
          avg_winpct_loss: 0,
          max_winpct_loss: 0,
          due_review: 0,
        }
      );
    });
    return sortTagStats(rows, sort);
  }, [statsByTag, sort]);

  return (
    <div className="page dash-page gym-page">
      <GymChrome active="cards" />

      {!hasAnyCards ? (
        <section className="session-strip pattern-strip" aria-label={t("gym.focusAria")}>
          <div className="session-copy">
            <p className="guided-kicker">{t("gym.emptyKicker")}</p>
            <h2 className="guided-title">{t("gym.emptyTitle")}</h2>
            <p className="guided-why">{t("gym.emptyWhy")}</p>
            <div className="guided-actions">
              <Link className="home-cta home-cta-primary" to="/cards/upload">
                {t("nav.importGames")}
              </Link>
              <Link className="home-cta" to="/cards/browse">
                {t("nav.yourCards")}
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <>
          {shortlist.length > 0 ? (
            <section className="gym-focus-strip" aria-label={t("gym.focusAria")}>
              <p className="gym-focus-label">{t("gym.focusKicker")}</p>
              <ul className="gym-focus-list">
                {shortlist.map((pattern, i) => {
                  const hrefs = themeHrefs(pattern.tag);
                  return (
                    <li key={pattern.tag} className="gym-focus-item">
                      <Link className="gym-focus-main" to={hrefs.review}>
                        <span className="gym-focus-rank">{i + 1}</span>
                        <span className="gym-focus-title">{pattern.title}</span>
                        <span className="gym-focus-meta">
                          {t("gym.metaDueReview", { count: pattern.due_review })}
                        </span>
                      </Link>
                      <div className="gym-focus-actions">
                        <Link className="gym-focus-review" to={hrefs.review}>
                          {t("nav.review")}
                        </Link>
                        <Link className="gym-focus-test" to={hrefs.test}>
                          {t("nav.testYourself")}
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <section className="gym-focus-strip is-caught-up" aria-label={t("gym.focusAria")}>
              <p className="gym-focus-label">{t("gym.focusCaughtUpKicker")}</p>
              <p className="gym-focus-caught-up">{t("gym.focusCaughtUpWhy")}</p>
            </section>
          )}

          <section className="gym-themes" aria-label={t("gym.themesAria")}>
            <header className="gym-themes-head">
              <h2 className="guided-title">{t("gym.themesTitle")}</h2>
              <p className="guided-why">{t("gym.themesWhy")}</p>
            </header>

            <div className="home-chip-row" role="toolbar" aria-label={t("gym.sortAria")}>
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`home-chip${sort === opt.id ? " is-active" : ""}`}
                  onClick={() => setSort(opt.id)}
                >
                  {t(opt.labelKey)}
                </button>
              ))}
            </div>

            <ul className="practice-deck-grid">
              {allThemes.map((row) => {
                const meta = PRACTICE_DECKS.find((d) => d.tag === row.tag);
                const title = meta ? t(meta.titleKey) : practiceDeckTitle(row.tag, t);
                const tease = meta ? t(meta.teaseKey) : "";
                const accent = meta?.accent ?? "#6b8f71";
                const hrefs = themeHrefs(row.tag);
                const disabled = row.cards <= 0;
                const due = row.due_review ?? 0;
                const reviewHref = due > 0 ? hrefs.review : hrefs.reviewAgain;
                const reviewLabel = due > 0 ? t("nav.review") : t("common.practiceResting");
                return (
                  <li
                    key={row.tag}
                    className={`practice-deck${disabled ? " is-empty" : ""}`}
                    style={{ "--deck-accent": accent } as CSSProperties}
                  >
                    <div className="practice-deck-stack" aria-hidden="true">
                      <span className="practice-deck-sheet practice-deck-sheet-back" />
                      <span className="practice-deck-sheet practice-deck-sheet-mid" />
                      <span className="practice-deck-sheet practice-deck-sheet-front">
                        <span className="practice-deck-mark" />
                      </span>
                    </div>
                    <div className="practice-deck-copy">
                      <h3 className="practice-deck-title">{title}</h3>
                      {tease ? <p className="practice-deck-tease">{tease}</p> : null}
                      <p className="practice-deck-count">
                        {patternMeta(rowAsPattern(row, title), t)}
                      </p>
                    </div>
                    <div className="practice-deck-actions">
                      {disabled ? (
                        <span className="hint">{t("gym.themeEmpty")}</span>
                      ) : (
                        <>
                          <Link className="button-link" to={reviewHref}>
                            {reviewLabel}
                          </Link>
                          <Link className="button-link ghost-link" to={hrefs.test}>
                            {t("nav.testYourself")}
                          </Link>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <p className="home-tertiary-links gym-import-link">
            <Link to="/cards/upload">{t("gym.importMore")}</Link>
          </p>
        </>
      )}
    </div>
  );
}
