import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getStats, type Stats } from "../lib/api";

export function StatsPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await getStats();
        if (!cancelled) setStats(s);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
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
          <Link className="back" to="/cards">
            ← Cards home
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>Stats</h1>
          <p className="lede">Due counts, tags, and repeated mistakes.</p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {!stats && !error && <p className="hint">Loading…</p>}

      {stats && (
        <>
          <section className="shell-panel stats-grid">
            <div>
              <h2>Overview</h2>
              <ul className="stats-list">
                <li>
                  <strong>{stats.total_cards}</strong> total cards
                </li>
                <li>
                  <strong>{stats.due_review}</strong> due in Review
                </li>
                <li>
                  <strong>{stats.due_improve}</strong> due in Improve
                </li>
                <li>
                  <strong>{stats.total_repeated_mistake_events}</strong> repeated-mistake events
                </li>
              </ul>
            </div>
            <div>
              <h2>By severity</h2>
              <ul className="stats-list">
                {Object.entries(stats.by_severity).map(([k, v]) => (
                  <li key={k}>
                    {k}: <strong>{v}</strong>
                  </li>
                ))}
                {Object.keys(stats.by_severity).length === 0 && <li className="hint">—</li>}
              </ul>
            </div>
            <div>
              <h2>By mode</h2>
              <ul className="stats-list">
                {Object.entries(stats.by_mode).map(([k, v]) => (
                  <li key={k}>
                    {k}: <strong>{v}</strong>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="shell-panel" style={{ marginTop: "1rem" }}>
            <h2>Weak tags</h2>
            <p className="hint">Highest repeated mistakes + lapses first.</p>
            {stats.weak_tags.length === 0 ? (
              <p className="hint">No tags yet.</p>
            ) : (
              <ul className="stats-list">
                {stats.weak_tags.map((t) => (
                  <li key={t.tag}>
                    <strong>{t.tag}</strong> — {t.cards} cards, {t.repeated_mistakes} repeats, {t.lapses}{" "}
                    lapses
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="shell-panel" style={{ marginTop: "1rem" }}>
            <h2>Repeated mistakes</h2>
            {stats.repeated_mistakes.length === 0 ? (
              <p className="hint">None yet — Improve mode tracks when you replay the same error.</p>
            ) : (
              <ul className="card-list">
                {stats.repeated_mistakes.map((c) => (
                  <li key={c.id} className="card-row">
                    <div className="card-row-main">
                      <div className="card-row-head">
                        <span className={`sev sev-${c.severity ?? "unknown"}`}>{c.severity ?? "—"}</span>
                        <strong>×{c.repeated_mistake_count}</strong>
                        <span className="meta">{c.preferred_mode}</span>
                      </div>
                      <p className="card-fen">
                        <code>{c.fen}</code>
                      </p>
                      <div className="tag-row">
                        {c.tags.map((t) => (
                          <span className="tag" key={t}>
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                    <Link className="button-link ghost-link" to={`/cards/edit/${c.id}`}>
                      Edit
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
