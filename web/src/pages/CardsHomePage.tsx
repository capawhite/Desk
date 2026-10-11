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
          <p className="lede">
            Shell for milestone {milestone}. Upload, study, and decks arrive in later milestones.
          </p>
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
        <h2>Start here</h2>
        <p className="hint">
          Upload a PGN, browse key moments, then study: Review (flip cards) or Improve (play the move).
        </p>
        <div className="actions">
          <Link className="button-link" to="/cards/review">
            Study Review
          </Link>
          <Link className="button-link" to="/cards/improve">
            Study Improve
          </Link>
          <Link className="button-link ghost-link" to="/cards/upload">
            Upload PGN
          </Link>
          <Link className="button-link ghost-link" to="/cards/browse">
            Browse cards
          </Link>
        </div>
        <h2 className="later-head">Later</h2>
        <ul>
          <li>M6 — Manual create, decks, stats</li>
          <li>M7 — Tests + polished README</li>
        </ul>
      </section>
    </div>
  );
}
