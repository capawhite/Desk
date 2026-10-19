import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getStats, type Stats } from "../lib/api";

export function HomePage() {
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

  const due = stats?.due_review ?? 0;
  const total = stats?.total_cards ?? 0;

  return (
    <div className="page dash-page">
      <header className="dash-hero">
        <p className="brand">Game Review Cards</p>
        <h1>Train today</h1>
        <p className="home-lead">
          Study key moments from your games, or solve puzzles — pick a mode and start.
        </p>
      </header>

      <div className="dash-grid">
        <section className="dash-tile">
          <p className="dash-kicker">Games</p>
          <h2>Flashcards from your games</h2>
          <p className="dash-summary">
            {stats ? (
              due > 0 ? (
                <>
                  <strong>{due}</strong> due to review
                  {total > 0 ? (
                    <>
                      {" "}
                      · <strong>{total}</strong> cards in your library
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  Morphy demo library ready
                  {total > 0 ? (
                    <>
                      {" "}
                      · <strong>{total}</strong> cards
                    </>
                  ) : null}
                  . Import games when you want personal cards.
                </>
              )
            ) : (
              <>Loading your library…</>
            )}
          </p>
          <div className="dash-actions">
            <Link className="home-cta home-cta-primary" to="/cards/review">
              {due > 0 ? "Review due" : "Start review"}
            </Link>
            <Link className="home-cta" to="/cards/upload">
              Add games
            </Link>
            <Link className="home-cta" to="/cards/browse">
              Open library
            </Link>
          </div>
          <p className="dash-more">
            <Link to="/cards/decks">Decks</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/cards/create">Create card</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/cards/stats">Stats</Link>
          </p>
        </section>

        <section className="dash-tile">
          <p className="dash-kicker">Puzzles</p>
          <h2>Solve with Relaxed</h2>
          <p className="dash-summary">
            Discovery and Strict puzzles — not flashcards. Train tactics in a clean solve loop.
          </p>
          <div className="dash-actions">
            <Link className="home-cta home-cta-primary" to="/puzzles">
              Solve puzzles
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
