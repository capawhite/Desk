import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { getStats, type TagStat } from "../lib/api";
import { PRACTICE_DECKS, practiceDeckTitle } from "../lib/practiceDecks";
import { sortTagStats, type DeckSort } from "../lib/todayPattern";

const SORT_OPTIONS: Array<{ id: DeckSort; label: string }> = [
  { id: "suggested", label: "Suggested" },
  { id: "most_cards", label: "Most cards" },
  { id: "biggest_blunders", label: "Biggest blunders" },
  { id: "least_practiced", label: "Least practiced" },
  { id: "most_mistakes", label: "Most mistakes" },
];

export function DecksPage() {
  const [byTag, setByTag] = useState<TagStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<DeckSort>("suggested");

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    getStats()
      .then((s) => {
        if (!live) return;
        setByTag(s.by_tag ?? []);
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
            ← Gym
          </Link>
          <p className="brand">Gym · Decks</p>
          <h1>Decks</h1>
          <p className="lede">
            Group cards so you can Review or Test one pile. Sort by need — or Study again when
            nothing is due.
          </p>
        </div>
      </header>

      <div className="home-chip-row" role="toolbar" aria-label="Sort decks">
        {SORT_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`home-chip${sort === opt.id ? " is-active" : ""}`}
            onClick={() => setSort(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="hint">Counting the piles…</p>}

      <ul className="practice-deck-grid">
        {decks.map((row) => {
          const meta = PRACTICE_DECKS.find((d) => d.tag === row.tag);
          const title = meta?.title ?? practiceDeckTitle(row.tag);
          const tease = meta?.tease ?? "";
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
                <p className="practice-deck-count">
                  {row.cards} card{row.cards === 1 ? "" : "s"} with this tactic
                  {(row.avg_winpct_loss ?? 0) > 0
                    ? ` · your chances of winning dropped on average ${(row.avg_winpct_loss ?? 0).toFixed(0)}%`
                    : ""}
                  {(row.due_review ?? 0) > 0
                    ? ` · ${row.due_review} ready for Review`
                    : ""}
                </p>
              </div>
              <div className="practice-deck-actions">
                <Link className="button-link" to={`/cards/review?tag=${encodeURIComponent(tag)}`}>
                  Review
                </Link>
                <Link
                  className="button-link ghost-link"
                  to={`/cards/review?tag=${encodeURIComponent(tag)}&all=1`}
                >
                  Study again
                </Link>
                <Link
                  className="button-link ghost-link"
                  to={`/cards/test?tag=${encodeURIComponent(tag)}`}
                >
                  Test
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
