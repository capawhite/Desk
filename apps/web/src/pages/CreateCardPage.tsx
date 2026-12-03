import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BoardLineEditor } from "../components/BoardLineEditor";
import { TagPicker } from "../components/TagPicker";
import { useT } from "../i18n";
import { createCard, limitErrorSuggestsAccount } from "../lib/api";
import { severityLabel } from "../lib/cardSource";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const SEVERITIES = ["brilliant", "excellent", "good", "inaccuracy", "mistake", "blunder"] as const;

export function CreateCardPage() {
  const t = useT();
  const nav = useNavigate();
  const [fen, setFen] = useState(START_FEN);
  const [playedLine, setPlayedLine] = useState<string[]>([]);
  const [bestLine, setBestLine] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [annotation, setAnnotation] = useState("");
  const [severity, setSeverity] = useState("mistake");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createCard({
        fen: fen.trim(),
        played_line: playedLine,
        best_line: bestLine,
        tags,
        annotation_text: annotation,
        severity: severity || undefined,
        source: "manual",
        event: t("createCard.manualEvent"),
      });
      nav("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards/browse">
            {t("createCard.backCards")}
          </Link>
          <p className="brand">EDAMI</p>
          <h1>{t("createCard.title")}</h1>
          <p className="lede">{t("createCard.lede")}</p>
        </div>
      </header>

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

      <form className="stack-form shell-panel" onSubmit={(e) => void onSubmit(e)}>
        <label className="field">
          {t("createCard.fen")}
          <textarea
            rows={3}
            value={fen}
            onChange={(e) => {
              setFen(e.target.value);
              setPlayedLine([]);
              setBestLine([]);
            }}
            required
            disabled={busy}
          />
        </label>

        <div className="create-line-grid">
          <BoardLineEditor
            startFen={fen || START_FEN}
            line={bestLine}
            onChange={setBestLine}
            label={t("createCard.bestMove")}
            boardWidth={280}
            disabled={busy}
            hint={t("createCard.bestHint")}
          />
          <BoardLineEditor
            startFen={fen || START_FEN}
            line={playedLine}
            onChange={setPlayedLine}
            label={t("createCard.youPlayedOptional")}
            boardWidth={280}
            disabled={busy}
            hint={t("createCard.playedHint")}
          />
        </div>

        <TagPicker value={tags} onChange={setTags} disabled={busy} />

        <label className="field">
          {t("createCard.annotation")}
          <textarea
            rows={2}
            value={annotation}
            onChange={(e) => setAnnotation(e.target.value)}
            disabled={busy}
          />
        </label>
        <div className="filter-row">
          <label className="field inline">
            {t("createCard.severity")}
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              disabled={busy}
            >
              <option value="">{severityLabel(null, t)}</option>
              {SEVERITIES.map((item) => (
                <option key={item} value={item}>
                  {severityLabel(item, t)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? t("createCard.saving") : t("createCard.submit")}
          </button>
        </div>
      </form>
    </div>
  );
}
