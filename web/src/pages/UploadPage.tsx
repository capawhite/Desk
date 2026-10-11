import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { createJobJson, createJobUpload, getJob, type AnalyzeJob } from "../lib/api";

export function UploadPage() {
  const [username, setUsername] = useState("DemoPlayer");
  const [pgnText, setPgnText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [job, setJob] = useState<AnalyzeJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!job || job.status === "completed" || job.status === "failed") return;
    const id = window.setInterval(async () => {
      try {
        const next = await getJob(job.id);
        setJob(next);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }, 800);
    return () => window.clearInterval(id);
  }, [job]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setJob(null);
    if (!username.trim()) {
      setError("Enter your username (must match White or Black in the PGN).");
      return;
    }
    setSubmitting(true);
    try {
      let created: AnalyzeJob;
      if (file) {
        created = await createJobUpload(username.trim(), file);
      } else if (pgnText.trim()) {
        created = await createJobJson(username.trim(), pgnText.trim());
      } else {
        setError("Paste a PGN or choose a .pgn file.");
        return;
      }
      setJob(created);
      setPgnText("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  const pct = Math.round((job?.progress ?? 0) * 100);

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards">
            ← Cards home
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>Upload PGN</h1>
          <p className="lede">
            Enter the username you played under. We analyze only your moves with Stockfish in the
            background (cards come in M3).
          </p>
        </div>
      </header>

      <form className="shell-panel stack-form" onSubmit={onSubmit}>
        <label className="field">
          My username
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="DemoPlayer"
            disabled={submitting}
            autoComplete="username"
          />
        </label>

        <label className="field">
          Paste PGN
          <textarea
            value={pgnText}
            onChange={(e) => setPgnText(e.target.value)}
            placeholder='[Event "…"] …'
            spellCheck={false}
            disabled={submitting || !!file}
            rows={10}
          />
        </label>

        <label className="field">
          Or upload .pgn
          <input
            ref={fileRef}
            type="file"
            accept=".pgn,text/plain"
            disabled={submitting}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              if (f) setPgnText("");
            }}
          />
        </label>

        {file && <p className="hint">Selected: {file.name}</p>}

        <div className="actions">
          <button type="submit" disabled={submitting}>
            {submitting ? "Starting…" : "Analyze games"}
          </button>
        </div>
      </form>

      {error && <p className="error">{error}</p>}

      {job && (
        <section className="shell-panel job-panel">
          <h2>Job {job.id}</h2>
          <p className="job-status">
            <strong>{job.status}</strong> · {job.message}
          </p>
          <div className="progress-track" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <p className="hint">
            {pct}% · games matched {job.games_matched}/{job.games_total} · positions{" "}
            {job.positions_done}/{job.positions_total}
          </p>
          {job.error && <p className="error">{job.error}</p>}
          {job.status === "completed" && job.result && (
            <div className="job-result">
              <p>
                Created <strong>{job.result.cards_created ?? 0}</strong> card(s) from{" "}
                {job.result.analyses_count ?? 0} positions
                {job.result.cache_hits ? ` (${job.result.cache_hits} cache hits)` : ""}.
              </p>
              {(job.result.cards?.length ?? 0) > 0 && (
                <ul>
                  {job.result.cards!.map((c) => (
                    <li key={c.id}>
                      {c.severity} · move {c.move_number} · played {c.played} · best {c.best} · loss{" "}
                      {c.winpct_loss}
                    </li>
                  ))}
                </ul>
              )}
              <ul>
                {(job.result.games ?? []).map((g) => (
                  <li key={g.index}>
                    {g.white} vs {g.black} ({g.player_color}) · {g.plies} plies · {g.result}
                  </li>
                ))}
              </ul>
              <div className="actions">
                <Link className="button-link" to={`/cards/browse?job=${encodeURIComponent(job.id)}`}>
                  Browse cards
                </Link>
              </div>
              {(job.result.skipped?.length ?? 0) > 0 && (
                <p className="hint">Skipped {job.result.skipped!.length} game(s) (variant / no match).</p>
              )}
            </div>
          )}
        </section>
      )}

      <p className="hint footer-hint">
        Try sample files in <code>sample_data/</code> with username <code>DemoPlayer</code>.
      </p>
    </div>
  );
}
