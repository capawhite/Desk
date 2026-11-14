import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getStats, type Stats } from "../lib/api";
import { patternMeta, resolveFocusShortlist } from "../lib/todayPattern";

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

  const shortlist = useMemo(() => resolveFocusShortlist(stats, 5), [stats]);

  return (
    <div className="page dash-page gym-page">
      <header className="dash-hero">
        <p className="home-eyebrow">Gym</p>
        <h1>Gym</h1>
        <p className="home-lead">
          Review flashcards, Test yourself on the board, or pick a Deck to study one pile.
        </p>
      </header>

      <section className="session-strip pattern-strip" aria-label="Suggested focus">
        <div className="session-copy">
          {shortlist.length === 0 ? (
            <>
              <p className="guided-kicker">Get started</p>
              <h2 className="guided-title">No deck to focus on yet</h2>
              <p className="guided-why">
                Import games or save positions from a lesson. EDAMI will suggest tags to Review and
                Test based on blunders, volume, and how little you’ve practiced them.
              </p>
              <div className="guided-actions">
                <Link className="home-cta home-cta-primary" to="/cards/upload">
                  Import games
                </Link>
                <Link className="home-cta" to="/library">
                  Browse courses
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="guided-kicker">Suggested focus</p>
              <h2 className="guided-title">Tags to work on</h2>
              <p className="guided-why">
                Ranked by blunder size, how many cards you have, struggle, and under-practice. Pick
                one pile — or open Decks to sort yourself.
              </p>
              <p className="home-tertiary-links">
                <Link to="/cards/decks">All decks</Link>
                <span aria-hidden="true"> · </span>
                <Link to="/cards/upload">Import more games</Link>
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
                          <p className="guided-hint">{patternMeta(pattern)}</p>
                        </div>
                      </div>
                      <div className="guided-actions gym-focus-actions">
                        <Link className="home-cta home-cta-primary" to={reviewHref}>
                          Review
                        </Link>
                        <Link className="home-cta ghost-link" to={testHref}>
                          Test Yourself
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
