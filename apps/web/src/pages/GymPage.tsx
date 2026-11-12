import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getStats, type Stats } from "../lib/api";
import { patternMeta, resolveTodayPattern } from "../lib/todayPattern";

export function GymPage() {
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

  const pattern = useMemo(() => resolveTodayPattern(stats), [stats]);
  const due = stats?.due_review ?? 0;
  const dueImprove = stats?.due_improve ?? 0;

  const reviewHref = pattern
    ? `/cards/review?tag=${encodeURIComponent(pattern.tag)}&limit=5`
    : "/cards/review";
  const practiceHref = pattern
    ? `/cards/practice?tag=${encodeURIComponent(pattern.tag)}&limit=5`
    : "/cards/practice";
  const puzzlesHref = pattern
    ? `/puzzles?theme=${encodeURIComponent(pattern.tag)}`
    : "/puzzles";

  return (
    <div className="page dash-page gym-page">
      <header className="dash-hero">
        <p className="home-eyebrow">Gym</p>
        <h1>Practice</h1>
        <p className="home-lead">
          Flashcards, play-the-move, and puzzles from positions you’ve saved.
        </p>
      </header>

      <section className="session-strip pattern-strip" aria-label="Focus today">
        <div className="session-copy">
          {!pattern ? (
            <>
              <p className="guided-kicker">Get started</p>
              <h2 className="guided-title">No theme to focus on yet</h2>
              <p className="guided-why">
                Import games or save positions from a lesson. Desk will pick a tactical theme for
                short practice sessions.
              </p>
              <div className="guided-actions">
                <Link className="home-cta home-cta-primary" to="/cards/upload">
                  Import games
                </Link>
                <Link className="home-cta" to="/library">
                  Browse lessons
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="guided-kicker">Your focus today</p>
              <h2 className="guided-title">{pattern.title}</h2>
              <p className="guided-why">{patternMeta(pattern)}</p>
              <p className="guided-hint">
                Spots from your games where this idea keeps showing up. Practice five of them.
              </p>
              <div className="guided-actions">
                <Link className="home-cta home-cta-primary" to={reviewHref}>
                  Practice 5 flashcards
                </Link>
                <Link className="home-cta" to={practiceHref}>
                  Play the moves on the board
                </Link>
              </div>
              <p className="guided-hint">
                Flashcards = flip and recall. Play = drag the piece on the board.
              </p>
              <p className="home-tertiary-links">
                <Link to={puzzlesHref}>More puzzles on this theme</Link>
                <span aria-hidden="true"> · </span>
                <Link to="/cards/upload">Import more games</Link>
              </p>
            </>
          )}
        </div>
      </section>

      <section className="jump-row" aria-label="All practice">
        <p className="jump-kicker">All practice</p>
        <div className="jump-grid">
          <Link className="jump-card" to="/cards/review">
            <span className="jump-card-title">Review</span>
            <span className="jump-card-meta">
              {due > 0 ? `${due} waiting` : "Spaced flashcards"}
            </span>
          </Link>
          <Link className="jump-card" to="/cards/practice">
            <span className="jump-card-title">Find the move</span>
            <span className="jump-card-meta">
              {dueImprove > 0 ? `${dueImprove} ready` : "Play the move yourself"}
            </span>
          </Link>
          <Link className="jump-card" to="/puzzles">
            <span className="jump-card-title">Puzzles</span>
            <span className="jump-card-meta">Tactics by theme</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
