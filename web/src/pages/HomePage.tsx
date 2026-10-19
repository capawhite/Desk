import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getStats, type Stats } from "../lib/api";

const RELAXED_BASE = (
  import.meta.env.VITE_RELAXED_URL ?? "http://127.0.0.1:5175"
).replace(/\/$/, "");

export function HomePage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [puzzleCount, setPuzzleCount] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    getStats()
      .then((s) => {
        if (live) setStats(s);
      })
      .catch(() => {
        if (live) setStats(null);
      });
    fetch(`${RELAXED_BASE}/health`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { puzzle_count?: number } | null) => {
        if (!live) return;
        const n = body?.puzzle_count;
        setPuzzleCount(typeof n === "number" && n > 0 ? n : null);
      })
      .catch(() => {
        if (live) setPuzzleCount(null);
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
        <h1>Train today</h1>
        <p className="home-lead">Your games and puzzles — one desk, two ways to get sharper.</p>
      </header>

      <div className="dash-grid">
        <section className="dash-tile">
          <div className="dash-visual" aria-hidden="true">
            <div className="dash-card-stack">
              <span />
              <span />
              <span />
            </div>
          </div>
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
                      · <strong>{total}</strong> in your library
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  Morphy demo ready
                  {total > 0 ? (
                    <>
                      {" "}
                      · <strong>{total}</strong> cards
                    </>
                  ) : null}
                  . Import when you want personal moments.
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
            <Link className="home-cta" to="/cards/browse">
              Open library
            </Link>
          </div>
        </section>

        <section className="dash-tile">
          <div className="dash-visual" aria-hidden="true">
            <div className="dash-board-grid" />
          </div>
          <p className="dash-kicker">Puzzles</p>
          <h2>Solve tactics</h2>
          <p className="dash-summary">
            {puzzleCount != null ? (
              <>
                <strong>{puzzleCount}</strong> tactics ready
              </>
            ) : (
              <>Tactics ready</>
            )}{" "}
            · Discovery or Strict — Morphy moments as a solve loop.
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
