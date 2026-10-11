import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { createCard } from "../lib/api";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function CreateCardPage() {
  const nav = useNavigate();
  const [fen, setFen] = useState(START_FEN);
  const [played, setPlayed] = useState("");
  const [best, setBest] = useState("");
  const [tags, setTags] = useState("");
  const [annotation, setAnnotation] = useState("");
  const [severity, setSeverity] = useState("mistake");
  const [mode, setMode] = useState<"review" | "improve">("review");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const orientation = fen.includes(" b ") ? "black" : "white";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createCard({
        fen: fen.trim(),
        played_line: played.trim() ? played.trim().split(/\s+/) : [],
        best_line: best.trim() ? best.trim().split(/\s+/) : [],
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        annotation_text: annotation,
        severity: severity || undefined,
        preferred_mode: mode,
      });
      nav("/cards/browse");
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
          <Link className="back" to="/cards">
            ← Cards home
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>Create card</h1>
          <p className="lede">Manually add a position with the move you played and the best line.</p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <form className="stack-form shell-panel" onSubmit={(e) => void onSubmit(e)}>
        <div className="create-layout">
          <ChessBoard fen={fen || START_FEN} boardOrientation={orientation} boardWidth={320} />
          <div className="create-fields">
            <label className="field">
              FEN
              <textarea rows={3} value={fen} onChange={(e) => setFen(e.target.value)} required />
            </label>
            <label className="field">
              You played (UCI, space-separated)
              <input value={played} onChange={(e) => setPlayed(e.target.value)} placeholder="e2e4" />
            </label>
            <label className="field">
              Best line (UCI, space-separated)
              <input value={best} onChange={(e) => setBest(e.target.value)} placeholder="d2d4" />
            </label>
            <label className="field">
              Tags (comma-separated)
              <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="fork, opening" />
            </label>
            <label className="field">
              Annotation
              <textarea rows={2} value={annotation} onChange={(e) => setAnnotation(e.target.value)} />
            </label>
            <div className="filter-row">
              <label className="field inline">
                Severity
                <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
                  <option value="">—</option>
                  <option value="inaccuracy">Inaccuracy</option>
                  <option value="mistake">Mistake</option>
                  <option value="blunder">Blunder</option>
                </select>
              </label>
              <label className="field inline">
                Mode
                <select value={mode} onChange={(e) => setMode(e.target.value as "review" | "improve")}>
                  <option value="review">Review</option>
                  <option value="improve">Improve</option>
                </select>
              </label>
            </div>
            <div className="actions">
              <button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Create card"}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
