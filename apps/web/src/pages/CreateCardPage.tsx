import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BoardLineEditor } from "../components/BoardLineEditor";
import { TagPicker } from "../components/TagPicker";
import { createCard } from "../lib/api";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function CreateCardPage() {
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
        event: "Manual card",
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
            ← Your cards
          </Link>
          <p className="brand">EDAMI</p>
          <h1>Create card</h1>
          <p className="lede">
            Set the position, drag the moves on the board, and pick tags from the list. It lasts until
            you close the browser.
          </p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <form className="stack-form shell-panel" onSubmit={(e) => void onSubmit(e)}>
        <label className="field">
          FEN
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
            label="Best move"
            boardWidth={280}
            disabled={busy}
            hint="Drag the best move (or short line) from this position."
          />
          <BoardLineEditor
            startFen={fen || START_FEN}
            line={playedLine}
            onChange={setPlayedLine}
            label="You played (optional)"
            boardWidth={280}
            disabled={busy}
            hint="Optional — what you actually played in the game."
          />
        </div>

        <TagPicker value={tags} onChange={setTags} disabled={busy} />

        <label className="field">
          Annotation
          <textarea
            rows={2}
            value={annotation}
            onChange={(e) => setAnnotation(e.target.value)}
            disabled={busy}
          />
        </label>
        <div className="filter-row">
          <label className="field inline">
            Severity
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              disabled={busy}
            >
              <option value="">—</option>
              <option value="brilliant">Brilliant</option>
              <option value="excellent">Excellent</option>
              <option value="good">Good</option>
              <option value="inaccuracy">Inaccuracy</option>
              <option value="mistake">Mistake</option>
              <option value="blunder">Blunder</option>
            </select>
          </label>
        </div>
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Create card"}
          </button>
        </div>
      </form>
    </div>
  );
}
