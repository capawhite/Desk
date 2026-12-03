import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";
import {
  createJobJson,
  createJobUpload,
  getHealth,
  getJob,
  getMeta,
  importChessCom,
  importLichess,
  limitErrorSuggestsAccount,
  listJobs,
  type AnalyzeJob,
} from "../lib/api";
import { severityLabel } from "../lib/cardSource";

const DEFAULT_IMPORT_GAMES = 10;
const MAX_IMPORT_GAMES_UI = 30;

export function UploadPage() {
  const t = useT();
  const [username, setUsername] = useState("");
  const [pgnText, setPgnText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [job, setJob] = useState<AnalyzeJob | null>(null);
  const [blockingJob, setBlockingJob] = useState<AnalyzeJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"lichess" | "chesscom" | "pgn" | null>(null);
  const [importMax, setImportMax] = useState(MAX_IMPORT_GAMES_UI);
  const [importGames, setImportGames] = useState(DEFAULT_IMPORT_GAMES);
  const [planCards, setPlanCards] = useState<number | null>(null);
  const [planImports, setPlanImports] = useState<number | null>(null);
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
    void getMeta()
      .then((m) => {
        if (typeof m.limits?.personal_cards === "number") setPlanCards(m.limits.personal_cards);
        if (typeof m.limits?.imports_per_day === "number") setPlanImports(m.limits.imports_per_day);
      })
      .catch(() => {
        /* optional */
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
      setError(t("upload.errUsername"));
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
      setError(t("upload.errUsername"));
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
      setError(t("upload.errPgnUsername"));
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
        setError(t("upload.errPgn"));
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
  const contactSource =
    busy === "lichess"
      ? t("upload.sourceLichess")
      : busy === "chesscom"
        ? t("upload.sourceChesscom")
        : t("upload.sourceServer");

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards/browse">
            {t("upload.back")}
          </Link>
          <p className="brand">{t("upload.brand")}</p>
          <h1>{t("upload.title")}</h1>
          <p className="lede">{t("upload.lead")}</p>
        </div>
      </header>

      <section className="shell-panel stack-form">
        <label className="field">
          {t("upload.username")}
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t("upload.usernamePlaceholder")}
            disabled={busy !== null}
            autoComplete="username"
          />
        </label>

        <label className="field">
          {t("upload.gamesLabel")}
          <strong>{importGames}</strong>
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
            aria-label={t("upload.gamesAria")}
          />
          <span className="hint" style={{ margin: 0 }}>
            {t("upload.gamesHint", { max: importMax })}
          </span>
        </label>

        <div className="actions">
          <button type="button" disabled={busy !== null} onClick={() => void onLichess()}>
            {busy === "lichess"
              ? t("upload.importingLichess")
              : t("upload.importLichess", { count: importGames })}
          </button>
          <button type="button" disabled={busy !== null} onClick={() => void onChessCom()}>
            {busy === "chesscom"
              ? t("upload.importingChesscom")
              : t("upload.importChesscom", { count: importGames })}
          </button>
        </div>
        <p className="hint">{t("upload.platformHint")}</p>
        {planCards != null && planImports != null ? (
          <p className="hint">
            {t("upload.limitsHint", { cards: planCards, imports: planImports })}
          </p>
        ) : null}
      </section>

      {error && (
        <p className="error">
          {error}
          {limitErrorSuggestsAccount(error) ? (
            <>
              {" "}
              <Link to="/account">{t("account.openAccount")}</Link>
            </>
          ) : null}
        </p>
      )}

      {(busy || job) && (
        <section className="shell-panel job-panel" aria-live="polite">
          <h2>{job ? t("upload.jobTitle", { id: job.id }) : t("upload.starting")}</h2>
          {busy && !job && (
            <p className="job-status">
              <strong>{t("upload.statusStarting")}</strong> ·{" "}
              {t("upload.contacting", { source: contactSource })}
            </p>
          )}
          {job && (
            <>
              <p className="job-status">
                <strong>{job.status}</strong> · {job.message}
              </p>
              {job.status === "queued" && (
                <p className="hint">
                  {t("upload.queuedHint", {
                    blocking: blockingJob
                      ? t("upload.queuedBlocking", {
                          pct: Math.round((blockingJob.progress ?? 0) * 100),
                          done: blockingJob.positions_done,
                          total: blockingJob.positions_total,
                          username: blockingJob.username,
                        })
                      : "",
                  })}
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
                {t("upload.progressMeta", {
                  pct,
                  matched: job.games_matched,
                  gamesTotal: job.games_total,
                  done: job.positions_done,
                  positionsTotal: job.positions_total,
                })}
              </p>
              {job.error && <p className="error">{job.error}</p>}
              {job.status === "completed" && job.result && (
                <div className="job-result">
                  <p>
                    {t("upload.created", {
                      cards: job.result.cards_created ?? 0,
                      positions: job.result.analyses_count ?? 0,
                      cache: job.result.cache_hits
                        ? t("upload.cacheHits", { hits: job.result.cache_hits })
                        : "",
                    })}
                    {(job.result.games_already_imported ?? 0) > 0
                      ? t("upload.skippedAlready", {
                          count: job.result.games_already_imported!,
                        })
                      : ""}
                  </p>
                  {(job.result.cards?.length ?? 0) > 0 && (
                    <ul>
                      {job.result.cards!.map((c) => (
                        <li key={c.id}>
                          {t("upload.cardLine", {
                            severity: severityLabel(c.severity, t),
                            move: c.move_number ?? "—",
                            played: c.played ?? "—",
                            best: c.best ?? "—",
                            loss: c.winpct_loss ?? "—",
                          })}
                        </li>
                      ))}
                    </ul>
                  )}
                  <ul>
                    {(job.result.games ?? []).map((g) => (
                      <li key={g.index}>
                        {t("upload.gameLine", {
                          white: g.white ?? "?",
                          black: g.black ?? "?",
                          color: g.player_color ?? "?",
                          plies: g.plies ?? 0,
                          result: g.result ?? "—",
                        })}
                      </li>
                    ))}
                  </ul>
                  <div className="actions">
                    <Link className="button-link" to="/gym">
                      {t("upload.reviewGym")}
                    </Link>
                    <Link
                      className="button-link ghost-link"
                      to={`/cards/browse?job=${encodeURIComponent(job.id)}`}
                    >
                      {t("nav.yourCards")}
                    </Link>
                    <Link className="button-link ghost-link" to="/account">
                      {t("account.openAccount")}
                    </Link>
                  </div>
                  <p className="hint">{t("account.savePromptImport")}</p>
                  {(job.result.skipped?.length ?? 0) > 0 && (
                    <p className="hint">
                      {(() => {
                        const reasons = (job.result.skipped ?? []).map(
                          (row) => String(row.reason ?? ""),
                        );
                        const already = reasons.filter((r) => r === "already_imported").length;
                        const other = reasons.length - already;
                        const bits: string[] = [];
                        if (already) bits.push(t("upload.skippedAlreadyN", { count: already }));
                        if (other) bits.push(t("upload.skippedOtherN", { count: other }));
                        return t("upload.skippedGames", {
                          count: job.result.skipped!.length,
                          detail: bits.length ? ` (${bits.join("; ")})` : "",
                        });
                      })()}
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
          {t("upload.orPgn")}
        </p>
        <label className="field">
          {t("upload.pastePgn")}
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
          {t("upload.uploadPgn")}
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

        {file && <p className="hint">{t("upload.selected", { name: file.name })}</p>}

        <div className="actions">
          <button type="submit" disabled={busy !== null}>
            {busy === "pgn" ? t("upload.startingShort") : t("upload.analyze")}
          </button>
        </div>
        <p className="hint footer-hint" style={{ marginBottom: 0 }}>
          {t("upload.sampleHint")}
        </p>
      </form>

      <p className="hint footer-hint">
        {t("upload.fenHintBefore")}
        <Link to="/cards/create">{t("upload.fenHintLink")}</Link>
        {t("upload.fenHintAfter")}
      </p>
    </div>
  );
}
