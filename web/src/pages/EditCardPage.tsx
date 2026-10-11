import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { getCard, patchCard } from "../lib/api";

export function EditCardPage() {
  const { cardId } = useParams<{ cardId: string }>();
  const nav = useNavigate();
  const [fen, setFen] = useState("");
  const [played, setPlayed] = useState("");
  const [best, setBest] = useState("");
  const [tags, setTags] = useState("");
  const [annotation, setAnnotation] = useState("");
  const [severity, setSeverity] = useState("");
  const [mode, setMode] = useState<"review" | "improve">("review");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!cardId) return;
    let cancelled = false;
    (async () => {
      try {
        const c = await getCard(cardId);
        if (cancelled) return;
        setFen(c.fen);
        setPlayed(c.played_line.join(" "));
        setBest(c.best_line.join(" "));
        setTags(c.tags.join(", "));
        setAnnotation(c.annotation_text ?? "");
        setSeverity(c.severity ?? "");
        setMode((c.preferred_mode as "review" | "improve") || "review");
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cardId]);

  const orientation = fen.includes(" b ") ? "black" : "white";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!cardId) return;
    setBusy(true);
    setError(null);
    try {
      await patchCard(cardId, {
        fen: fen.trim(),
        played_line: played.trim() ? played.trim().split(/\s+/) : [],
        best_line: best.trim() ? best.trim().split(/\s+/) : [],
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        annotation_text: annotation,
        severity: severity || null,
        preferred_mode: mode,
      });
      nav("/cards/browse");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="hint">Loading card…</p>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards/browse">
            ← Browse
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>Edit card</h1>
          <p className="lede">Update FEN, lines, tags, notes, and study mode.</p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <form className="stack-form shell-panel" onSubmit={(e) => void onSubmit(e)}>
        <div className="create-layout">
          <ChessBoard fen={fen || "start"} boardOrientation={orientation} boardWidth={320} />
          <div className="create-fields">
            <label className="field">
              FEN
              <textarea rows={3} value={fen} onChange={(e) => setFen(e.target.value)} required />
            </label>
            <label className="field">
              You played (UCI)
              <input value={played} onChange={(e) => setPlayed(e.target.value)} />
            </label>
            <label className="field">
              Best line (UCI)
              <input value={best} onChange={(e) => setBest(e.target.value)} />
            </label>
            <label className="field">
              Tags (comma-separated)
              <input value={tags} onChange={(e) => setTags(e.target.value)} />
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
                {busy ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
