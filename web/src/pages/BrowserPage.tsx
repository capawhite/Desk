import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { deleteCard, listCards, type Card } from "../lib/api";

export function BrowserPage() {
  const [params] = useSearchParams();
  const jobFilter = params.get("job") ?? undefined;
  const [cards, setCards] = useState<Card[]>([]);
  const [severity, setSeverity] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function reload() {
    setLoading(true);
    setError(null);
    try {
      const res = await listCards({
        severity: severity || undefined,
        job_id: jobFilter,
      });
      setCards(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [severity, jobFilter]);

  async function onDelete(id: string) {
    if (!window.confirm("Delete this card?")) return;
    try {
      await deleteCard(id);
      setCards((prev) => prev.filter((c) => c.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards">
            ← Cards home
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>Card browser</h1>
          <p className="lede">
            Key moments from your uploads (mistake+). Open Review to study due cards.
          </p>
        </div>
        <div className="actions">
          <Link className="button-link" to="/cards/review">
            Study Review
          </Link>
          <Link className="button-link ghost-link" to="/cards/upload">
            Upload more
          </Link>
        </div>
      </header>

      <div className="filter-row">
        <label className="field inline">
          Severity
          <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="">All</option>
            <option value="blunder">Blunder</option>
            <option value="mistake">Mistake</option>
            <option value="inaccuracy">Inaccuracy</option>
          </select>
        </label>
        {jobFilter && <span className="hint">Filtered to job {jobFilter}</span>}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="hint">Loading…</p>}
      {!loading && cards.length === 0 && (
        <p className="hint">No cards yet — upload a PGN as DemoPlayer to generate some.</p>
      )}

      <ul className="card-list">
        {cards.map((c) => (
          <li key={c.id} className="card-row">
            <div className="card-row-main">
              <div className="card-row-head">
                <span className={`sev sev-${c.severity ?? "unknown"}`}>{c.severity ?? "—"}</span>
                <strong>
                  Move {c.move_number}
                  {c.side_to_move === "b" ? "…" : "."}
                </strong>
                <span className="meta">
                  {c.white} vs {c.black}
                </span>
              </div>
              <p className="card-lines">
                Played <code>{c.played_line[0] ?? "—"}</code>
                {" · "}
                Best <code>{c.best_line[0] ?? "—"}</code>
                {c.winpct_loss != null && (
                  <>
                    {" · "}
                    Loss {c.winpct_loss.toFixed(1)} win%
                  </>
                )}
              </p>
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
            <button type="button" className="ghost" onClick={() => onDelete(c.id)}>
              Delete
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
