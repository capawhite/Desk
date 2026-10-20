import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getStats, type Stats } from "../lib/api";
import { pickTrainThemes, type TrainTheme } from "../lib/practiceDecks";

const RELAXED_BASE = (
  import.meta.env.VITE_RELAXED_URL ?? "http://127.0.0.1:5175"
).replace(/\/$/, "");

export function HomePage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [puzzleCount, setPuzzleCount] = useState<number | null>(null);
  const [themeCounts, setThemeCounts] = useState<Record<string, number> | null>(null);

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
    fetch(`${RELAXED_BASE}/v1/meta`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { theme_counts?: Record<string, number> } | null) => {
        if (!live) return;
        setThemeCounts(body?.theme_counts && typeof body.theme_counts === "object" ? body.theme_counts : null);
      })
      .catch(() => {
        if (live) setThemeCounts(null);
      });
    return () => {
      live = false;
    };
  }, []);

  const due = stats?.due_review ?? 0;
  const total = stats?.total_cards ?? 0;

  const trainThemes: TrainTheme[] = useMemo(() => {
    if (themeCounts && Object.keys(themeCounts).length > 0) {
      return pickTrainThemes(themeCounts, 2);
    }
    // Prefer full by_tag (weak_tags is only a shortlist and may omit trainable patterns).
    if (stats?.by_tag?.length) {
      return pickTrainThemes(
        stats.by_tag.map((row) => ({ tag: row.tag, cards: row.cards })),
        2,
      );
    }
    if (stats?.weak_tags?.length) {
      return pickTrainThemes(
        stats.weak_tags.map((row) => ({ tag: row.tag, cards: row.cards })),
        2,
      );
    }
    return [];
  }, [stats, themeCounts]);

  return (
    <div className="page dash-page">
      <header className="dash-hero">
        <h1>Train today</h1>
        <p className="home-lead">Your games and puzzles — one desk, two ways to get sharper.</p>
        <div className="today-strip" aria-label="Today">
          <Link
            className={`today-chip${due > 0 ? " today-chip-primary" : ""}`}
            to="/cards/review"
          >
            {due > 0 ? (
              <>
                Review due <strong>{due}</strong>
              </>
            ) : (
              <>Start review</>
            )}
          </Link>
          {trainThemes.map((theme) => (
            <Link
              key={theme.tag}
              className="today-chip"
              to={`/puzzles?theme=${encodeURIComponent(theme.tag)}`}
            >
              Train {theme.title} <strong>{theme.count}</strong>
            </Link>
          ))}
          {trainThemes.length === 0 && (
            <Link className="today-chip" to="/puzzles">
              Solve puzzles
              {puzzleCount != null ? (
                <>
                  {" "}
                  <strong>{puzzleCount}</strong>
                </>
              ) : null}
            </Link>
          )}
        </div>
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
            · Pick a weak pattern above, or open the full set.
          </p>
          <div className="dash-actions">
            <Link className="home-cta home-cta-primary" to="/puzzles">
              Solve puzzles
            </Link>
            {trainThemes[0] ? (
              <Link
                className="home-cta"
                to={`/puzzles?theme=${encodeURIComponent(trainThemes[0].tag)}`}
              >
                {trainThemes[0].title}
              </Link>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
