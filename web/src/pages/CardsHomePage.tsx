import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getHealth } from "../lib/api";

export function CardsHomePage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((health) => {
        if (!cancelled && health.status !== "ok") {
          setError("The study server is offline. Start it, then refresh this page.");
        }
      })
      .catch(() => {
        if (!cancelled) setError("The study server is offline. Start it, then refresh this page.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <p className="brand">Game Review Cards</p>
          <h1>Cards home</h1>
          <p className="lede">
            Review a position, then play the move again. The same demo cards are always here. Cards you
            add last until you close the browser.
          </p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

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
            Add games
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
      </section>
    </div>
  );
}
