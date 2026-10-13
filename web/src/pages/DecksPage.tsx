import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { listCards } from "../lib/api";
import { PRACTICE_DECKS } from "../lib/practiceDecks";

export function DecksPage() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    listCards()
      .then((res) => {
        if (!live) return;
        const next: Record<string, number> = {};
        for (const deck of PRACTICE_DECKS) next[deck.tag] = 0;
        for (const card of res.data) {
          for (const tag of card.tags) {
            if (tag in next) next[tag] += 1;
          }
        }
        setCounts(next);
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

  return (
    <div className="page decks-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/">
            ← Browse
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>Practice decks</h1>
          <p className="lede">Pick a theme. Review the ideas, or play the best move.</p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {loading && <p className="hint">Counting the piles…</p>}

      <ul className="practice-deck-grid">
        {PRACTICE_DECKS.map((deck) => {
          const count = counts[deck.tag];
          const ready = typeof count === "number";
          return (
            <li key={deck.id} className="practice-deck" style={{ "--deck-accent": deck.accent } as CSSProperties}>
              <div className="practice-deck-stack" aria-hidden="true">
                <span className="practice-deck-sheet practice-deck-sheet-back" />
                <span className="practice-deck-sheet practice-deck-sheet-mid" />
                <span className="practice-deck-sheet practice-deck-sheet-front">
                  <span className="practice-deck-mark" />
                </span>
              </div>
              <div className="practice-deck-copy">
                <h2 className="practice-deck-title">{deck.title}</h2>
                <p className="practice-deck-tease">{deck.tease}</p>
                <p className="practice-deck-count">
                  {ready ? `${count} card${count === 1 ? "" : "s"}` : "…"}
                </p>
              </div>
              <div className="practice-deck-actions">
                <Link className="button-link" to={`/cards/review?tag=${encodeURIComponent(deck.tag)}`}>
                  Review
                </Link>
                <Link className="button-link ghost-link" to={`/cards/practice?tag=${encodeURIComponent(deck.tag)}`}>
                  Practice
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
