import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getHealth, getMeta } from "../lib/api";

export function CardsHomePage() {
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [milestone, setMilestone] = useState<string>("…");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [h, m] = await Promise.all([getHealth(), getMeta()]);
        if (cancelled) return;
        setApiOk(h.status === "ok");
        setMilestone(m.milestone);
      } catch (e) {
        if (!cancelled) {
          setApiOk(false);
          setError(e instanceof Error ? e.message : String(e));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link className="back" to="/">
            ← Menu
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>Cards home</h1>
          <p className="lede">Milestone {milestone}: study, create, decks, and stats.</p>
        </div>
        <div className="status-pill" data-ok={apiOk === true ? "1" : apiOk === false ? "0" : ""}>
          API{" "}
          {apiOk === null ? "checking…" : apiOk ? "connected" : "offline"}
        </div>
      </header>

      {error && (
        <p className="error">
          Could not reach the API ({error}). Start the backend on port 8100 — see README.
        </p>
      )}

      <section className="shell-panel">
        <h2>Study</h2>
        <div className="actions">
          <Link className="button-link" to="/cards/review">
            Study Review
          </Link>
          <Link className="button-link" to="/cards/improve">
            Study Improve
          </Link>
        </div>

        <h2 className="later-head">Cards & decks</h2>
        <div className="actions">
          <Link className="button-link ghost-link" to="/cards/upload">
            Upload PGN
          </Link>
          <Link className="button-link ghost-link" to="/cards/create">
            Create card
          </Link>
          <Link className="button-link ghost-link" to="/cards/browse">
            Browse
          </Link>
          <Link className="button-link ghost-link" to="/cards/decks">
            Decks
          </Link>
          <Link className="button-link ghost-link" to="/cards/stats">
            Stats
          </Link>
        </div>

        <h2 className="later-head">Dev</h2>
        <ul>
          <li>
            Tests: <code>cd backend && pytest</code>
          </li>
          <li>
            Seed: <code>python scripts/seed.py --load</code>
          </li>
        </ul>
      </section>
    </div>
  );
}
