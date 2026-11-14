import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  createJobJson,
  createJobUpload,
  getHealth,
  getJob,
  importChessCom,
  importLichess,
  listJobs,
  type AnalyzeJob,
} from "../lib/api";

const DEFAULT_IMPORT_GAMES = 10;
const MAX_IMPORT_GAMES_UI = 30;

export function UploadPage() {
  const [username, setUsername] = useState("");
  const [pgnText, setPgnText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [job, setJob] = useState<AnalyzeJob | null>(null);
  const [blockingJob, setBlockingJob] = useState<AnalyzeJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"lichess" | "chesscom" | "pgn" | null>(null);
  const [importMax, setImportMax] = useState(MAX_IMPORT_GAMES_UI);
  const [importGames, setImportGames] = useState(DEFAULT_IMPORT_GAMES);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void getHealth()
      .then((h) => {
        const n = h.limits?.lichess_games ?? h.limits?.chesscom_games;
        if (typeof n === "number" && n > 0) {
          const cap = Math.min(MAX_IMPORT_GAMES_UI, Math.max(1, Math.floor(n)));
          setImportMax(cap);
          setImportGames((prev) => Math.min(prev, cap));
        }
      })
      .catch(() => {
        /* keep default */
      });
  }, []);

  useEffect(() => {
    if (!job || job.status === "completed" || job.status === "failed") {
      setBlockingJob(null);
      return;
    }
    const jobId = job.id;
    const tick = async () => {
      try {
        const next = await getJob(jobId);
        setJob(next);
        if (next.status === "queued") {
          const listed = await listJobs(8);
          const runner = listed.data.find((j) => j.status === "running" && j.id !== jobId) ?? null;
          setBlockingJob(runner);
        } else {
          setBlockingJob(null);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 800);
    return () => window.clearInterval(id);
  }, [job?.id, job?.status]);

  async function onLichess() {
    setError(null);
    setJob(null);
    setBlockingJob(null);
    if (!username.trim()) {
      setError("Enter your Lichess or Chess.com username.");
      return;
    }
    setBusy("lichess");
    try {
      setJob(await importLichess(username.trim(), importGames));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function onChessCom() {
    setError(null);
    setJob(null);
    setBlockingJob(null);
    if (!username.trim()) {
      setError("Enter your Lichess or Chess.com username.");
      return;
    }
    setBusy("chesscom");
    try {
      setJob(await importChessCom(username.trim(), importGames));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setJob(null);
    setBlockingJob(null);
    if (!username.trim()) {
      setError("Enter your username (must match White or Black in the PGN).");
      return;
    }
    setBusy("pgn");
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
      setBusy(null);
    }
  }

  const pct = Math.round((job?.progress ?? 0) * 100);

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards/browse">
            ← Your cards
          </Link>
          <p className="brand">EDAMI</p>
          <h1>Import games</h1>
          <p className="lede">
            Import from Lichess or Chess.com. We analyze the moves you played and save tough spots
            as practice cards in this browser.
          </p>
        </div>
      </header>

      <section className="shell-panel stack-form">
        <label className="field">
          Username
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Lichess or Chess.com username"
            disabled={busy !== null}
            autoComplete="username"
          />
        </label>

        <label className="field">
          Games to import: <strong>{importGames}</strong>
          <input
            type="range"
            min={1}
            max={importMax}
            step={1}
            value={importGames}
            disabled={busy !== null}
            onChange={(e) => setImportGames(Number(e.target.value))}
            aria-valuemin={1}
            aria-valuemax={importMax}
            aria-valuenow={importGames}
            aria-label="Number of games to import"
          />
          <span className="hint" style={{ margin: 0 }}>
            1 = fastest · {importMax} = full window (more analysis time)
          </span>
        </label>

        <div className="actions">
          <button type="button" disabled={busy !== null} onClick={() => void onLichess()}>
            {busy === "lichess"
              ? "Importing from Lichess…"
              : `Import ${importGames} latest Lichess game${importGames === 1 ? "" : "s"}`}
          </button>
          <button type="button" disabled={busy !== null} onClick={() => void onChessCom()}>
            {busy === "chesscom"
              ? "Importing from Chess.com…"
              : `Import ${importGames} latest Chess.com game${importGames === 1 ? "" : "s"}`}
          </button>
        </div>
        <p className="hint">
          Standard games only (bullet, blitz, rapid, classical / daily), newest first. The username
          must match the player in the games.
        </p>
      </section>

      {error && <p className="error">{error}</p>}

      {(busy || job) && (
        <section className="shell-panel job-panel" aria-live="polite">
          <h2>{job ? `Job ${job.id}` : "Starting import…"}</h2>
          {busy && !job && (
            <p className="job-status">
              <strong>starting</strong> · Contacting{" "}
              {busy === "lichess" ? "Lichess" : busy === "chesscom" ? "Chess.com" : "the server"}…
            </p>
          )}
          {job && (
            <>
              <p className="job-status">
                <strong>{job.status}</strong> · {job.message}
              </p>
              {job.status === "queued" && (
                <p className="hint">
                  We analyze <strong>one import at a time</strong>. This job will start when the
                  earlier analysis finishes
                  {blockingJob
                    ? ` — currently ${Math.round((blockingJob.progress ?? 0) * 100)}% (${blockingJob.positions_done}/${blockingJob.positions_total} positions for ${blockingJob.username}).`
                    : "."}
                </p>
              )}
              <div
                className="progress-track"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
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
                    {(job.result.games_already_imported ?? 0) > 0
                      ? ` Skipped ${job.result.games_already_imported} game(s) already in your library.`
                      : ""}
                  </p>
                  {(job.result.cards?.length ?? 0) > 0 && (
                    <ul>
                      {job.result.cards!.map((c) => (
                        <li key={c.id}>
                          {c.severity} · move {c.move_number} · played {c.played} · best {c.best} ·
                          loss {c.winpct_loss}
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
                    <Link className="button-link" to="/gym">
                      Review in Gym
                    </Link>
                    <Link
                      className="button-link ghost-link"
                      to={`/cards/browse?job=${encodeURIComponent(job.id)}`}
                    >
                      Your cards
                    </Link>
                  </div>
                  {(job.result.skipped?.length ?? 0) > 0 && (
                    <p className="hint">
                      Skipped {job.result.skipped!.length} game(s)
                      {(() => {
                        const reasons = (job.result.skipped ?? []).map(
                          (row) => String(row.reason ?? ""),
                        );
                        const already = reasons.filter((r) => r === "already_imported").length;
                        const other = reasons.length - already;
                        const bits: string[] = [];
                        if (already) bits.push(`${already} already imported`);
                        if (other) bits.push(`${other} variant / no match`);
                        return bits.length ? ` (${bits.join("; ")})` : "";
                      })()}
                      .
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      )}

      <form className="shell-panel stack-form" onSubmit={onSubmit}>
        <p className="form-or" style={{ marginTop: 0 }}>
          Or paste / upload a PGN
        </p>
        <label className="field">
          Paste PGN
          <textarea
            value={pgnText}
            onChange={(e) => setPgnText(e.target.value)}
            placeholder='[Event "…"] …'
            spellCheck={false}
            disabled={busy !== null || !!file}
            rows={6}
          />
        </label>

        <label className="field">
          Or upload .pgn
          <input
            ref={fileRef}
            type="file"
            accept=".pgn,text/plain"
            disabled={busy !== null}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              if (f) setPgnText("");
            }}
          />
        </label>

        {file && <p className="hint">Selected: {file.name}</p>}

        <div className="actions">
          <button type="submit" disabled={busy !== null}>
            {busy === "pgn" ? "Starting…" : "Analyze games"}
          </button>
        </div>
        <p className="hint footer-hint" style={{ marginBottom: 0 }}>
          Sample files in <code>sample_data/</code> · username <code>DemoPlayer</code>
        </p>
      </form>

      <p className="hint footer-hint">
        Prefer a single position?{" "}
        <Link to="/cards/create">Create a card from a FEN</Link> (less common).
      </p>
    </div>
  );
}
