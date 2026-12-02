import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { useT, type MessageKey } from "../i18n";
import {
  exportDeck,
  getStats,
  listDecks,
  type Deck,
  type TagStat,
} from "../lib/api";
import { PRACTICE_DECKS, practiceDeckTitle } from "../lib/practiceDecks";
import { patternMeta, sortTagStats, type DeckSort, type TodayPattern } from "../lib/todayPattern";

const SORT_OPTIONS: Array<{ id: DeckSort; labelKey: MessageKey }> = [
  { id: "suggested", labelKey: "decks.sortSuggested" },
  { id: "most_cards", labelKey: "decks.sortMostCards" },
  { id: "biggest_blunders", labelKey: "decks.sortBiggestBlunders" },
  { id: "least_practiced", labelKey: "decks.sortLeastPracticed" },
  { id: "most_mistakes", labelKey: "decks.sortMostMistakes" },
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

export function DecksPage() {
  const t = useT();
  const [byTag, setByTag] = useState<TagStat[]>([]);
  const [personalDecks, setPersonalDecks] = useState<Deck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<DeckSort>("suggested");
  const [exportBusy, setExportBusy] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    Promise.all([getStats(), listDecks()])
      .then(([s, decks]) => {
        if (!live) return;
        setByTag(s.by_tag ?? []);
        setPersonalDecks(
          (decks.data ?? []).filter(
            (d) => d.id !== "deck_demo" && d.id !== "deck_wc1921" && (d.card_count ?? 0) > 0,
          ),
        );
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  async function onDownload(deckId: string, name: string) {
    if (exportBusy) return;
    setExportBusy(deckId);
    setError(null);
    try {
      const payload = await exportDeck(deckId);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${name.replace(/\s+/g, "-").toLowerCase() || "deck"}-export.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setExportBusy(null);
    }
  }

  const statsByTag = useMemo(() => {
    const map = new Map(byTag.map((row) => [row.tag, row]));
    return map;
  }, [byTag]);

  const decks = useMemo(() => {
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
    <div className="page decks-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/gym">
            {t("common.backGym")}
          </Link>
          <p className="brand">{t("decks.brand")}</p>
          <h1>{t("decks.title")}</h1>
          <p className="lede">{t("decks.lead")}</p>
        </div>
      </header>

      <div className="home-chip-row" role="toolbar" aria-label={t("decks.sortAria")}>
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

      {error && <p className="error">{error}</p>}
      {loading && <p className="hint">{t("decks.loading")}</p>}

      <ul className="practice-deck-grid">
        {decks.map((row) => {
          const meta = PRACTICE_DECKS.find((d) => d.tag === row.tag);
          const title = meta ? t(meta.titleKey) : practiceDeckTitle(row.tag, t);
          const tease = meta ? t(meta.teaseKey) : "";
          const accent = meta?.accent ?? "#6b8f71";
          const tag = row.tag;
          return (
            <li
              key={tag}
              className="practice-deck"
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
                <h2 className="practice-deck-title">{title}</h2>
                {tease ? <p className="practice-deck-tease">{tease}</p> : null}
                <p className="practice-deck-count">{patternMeta(rowAsPattern(row, title), t)}</p>
              </div>
              <div className="practice-deck-actions">
                <Link className="button-link" to={`/cards/review?tag=${encodeURIComponent(tag)}`}>
                  {t("nav.review")}
                </Link>
                <Link
                  className="button-link ghost-link"
                  to={`/cards/review?tag=${encodeURIComponent(tag)}&all=1`}
                >
                  {t("common.studyAgain")}
                </Link>
                <Link
                  className="button-link ghost-link"
                  to={`/cards/test?tag=${encodeURIComponent(tag)}`}
                >
                  {t("decks.test")}
                </Link>
              </div>
            </li>
          );
        })}
          </ul>

      <section className="session-strip" aria-label={t("decks.backupTitle")}>
        <div className="session-copy">
          <p className="guided-kicker">{t("decks.backupTitle")}</p>
          <h2 className="guided-title">{t("decks.backupTitle")}</h2>
          <p className="guided-why">{t("decks.backupLead")}</p>
          {personalDecks.length === 0 ? (
            <p className="hint">{t("decks.noPersonalDecks")}</p>
          ) : (
            <ul className="gym-focus-list">
              {personalDecks.map((deck) => (
                <li key={deck.id} className="gym-focus-item">
                  <div className="gym-focus-copy">
                    <div>
                      <h3 className="gym-focus-title">{deck.name}</h3>
                      <p className="guided-hint">
                        {t("gym.metaCards", { count: deck.card_count })}
                      </p>
                    </div>
                  </div>
                  <div className="guided-actions">
                    <button
                      type="button"
                      className="home-cta"
                      disabled={exportBusy === deck.id}
                      onClick={() => void onDownload(deck.id, deck.name)}
                    >
                      {t("decks.download")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
