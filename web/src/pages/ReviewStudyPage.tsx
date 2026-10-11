import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { gradeCard, listDue, type Card, type Grade } from "../lib/api";
import { fenAfterUci, lastMoveSquares, uciToArrow } from "../lib/uci";

type Side = "front" | "back";
type BackView = "played" | "best";

export function ReviewStudyPage() {
  const [queue, setQueue] = useState<Card[]>([]);
  const [index, setIndex] = useState(0);
  const [side, setSide] = useState<Side>("front");
  const [backView, setBackView] = useState<BackView>("played");
  const [bestStep, setBestStep] = useState(1);
  const [annotation, setAnnotation] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastGradeNote, setLastGradeNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [boardWidth, setBoardWidth] = useState(400);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setDone(false);
    try {
      const res = await listDue({ mode: "review" });
      setQueue(res.data);
      setIndex(0);
      setSide("front");
      setBackView("played");
      setBestStep(1);
      setAnnotation("");
      setLastGradeNote(null);
      if (res.data.length === 0) setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const update = () => setBoardWidth(Math.min(440, Math.max(280, window.innerWidth - 48)));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const card = queue[index] ?? null;

  useEffect(() => {
    if (!card) return;
    setSide("front");
    setBackView("played");
    setBestStep(1);
    setAnnotation(card.annotation_text ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id]);

  const orientation = card?.side_to_move === "b" ? "black" : "white";

  const displayFen = useMemo(() => {
    if (!card) return "start";
    if (side === "front") return card.fen;
    if (backView === "played") return fenAfterUci(card.fen, card.played_line.slice(0, 1));
    const n = Math.max(0, Math.min(bestStep, card.best_line.length));
    return fenAfterUci(card.fen, card.best_line.slice(0, n));
  }, [card, side, backView, bestStep]);

  const arrows = useMemo(() => {
    if (!card || side === "front") return undefined;
    if (backView === "played" && card.played_line[0]) {
      const a = uciToArrow(card.played_line[0], "rgba(255, 143, 122, 0.9)");
      return a ? [a] : undefined;
    }
    if (backView === "best" && bestStep > 0) {
      const a = uciToArrow(card.best_line[bestStep - 1], "rgba(165, 233, 246, 0.9)");
      return a ? [a] : undefined;
    }
    return undefined;
  }, [card, side, backView, bestStep]);

  const squareStyles = useMemo(() => {
    if (!card || side === "front") return undefined;
    const uci =
      backView === "played" ? card.played_line[0] : bestStep > 0 ? card.best_line[bestStep - 1] : undefined;
    const sq = lastMoveSquares(uci);
    if (!sq) return undefined;
    return {
      [sq.from]: { background: "rgba(255, 228, 158, 0.45)" },
      [sq.to]: { background: "rgba(255, 228, 158, 0.65)" },
    };
  }, [card, side, backView, bestStep]);

  async function onGrade(g: Grade) {
    if (!card || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await gradeCard(card.id, g, annotation);
      const due = res.due_at ? new Date(res.due_at).toLocaleString() : "—";
      setLastGradeNote(
        `${g.replace("_", " ")} · next due ${due}` +
          (res.preferred_mode === "improve" ? " · graduated to Improve" : ""),
      );
      const next = index + 1;
      if (next >= queue.length) {
        setDone(true);
        setQueue([]);
        setIndex(0);
      } else {
        setIndex(next);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="hint">Loading due cards…</p>
      </div>
    );
  }

  return (
    <div className="page study-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards">
            ← Cards home
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>Review</h1>
          <p className="lede">Two-sided cards: front is the position; flip for your move, the best line, and a grade.</p>
        </div>
        <button type="button" className="ghost" onClick={() => void load()}>
          Refresh due
        </button>
      </header>

      {error && <p className="error">{error}</p>}
      {lastGradeNote && <p className="hint grade-note">{lastGradeNote}</p>}

      {(done || !card) && (
        <section className="shell-panel">
          <h2>Session clear</h2>
          <p className="hint">No review cards due right now. Upload more games or come back later.</p>
          <div className="actions">
            <Link className="button-link" to="/cards/upload">
              Upload PGN
            </Link>
            <Link className="button-link ghost-link" to="/cards/browse">
              Browse cards
            </Link>
          </div>
        </section>
      )}

      {card && !done && (
        <section className="study-layout">
          <div className="study-board">
            <div className={`flash-card side-${side}`}>
              <ChessBoard
                fen={displayFen}
                boardOrientation={orientation}
                boardWidth={boardWidth}
                customArrows={arrows}
                customSquareStyles={squareStyles}
              />
            </div>
            <p className="study-progress">
              Card {index + 1} / {queue.length}
              {side === "front" ? " · front" : " · back"}
            </p>
          </div>

          <div className="study-panel">
            {side === "front" && (
              <>
                <p className="card-side-label">Front</p>
                <h2>Your move?</h2>
                <p className="hint">
                  {card.side_to_move === "b" ? "Black" : "White"} to move
                  {card.move_number ? ` · move ${card.move_number}` : ""}. Study the board, then flip.
                </p>
                <div className="actions">
                  <button type="button" onClick={() => setSide("back")}>
                    Flip — show answer
                  </button>
                </div>
              </>
            )}

            {side === "back" && (
              <>
                <p className="card-side-label">Back</p>
                <div className="actions">
                  <button
                    type="button"
                    className={backView === "played" ? undefined : "ghost"}
                    onClick={() => setBackView("played")}
                  >
                    You played
                  </button>
                  <button
                    type="button"
                    className={backView === "best" ? undefined : "ghost"}
                    onClick={() => {
                      setBackView("best");
                      setBestStep(Math.max(1, Math.min(bestStep, card.best_line.length || 1)));
                    }}
                  >
                    Best line
                  </button>
                  <button type="button" className="ghost" onClick={() => setSide("front")}>
                    Flip to front
                  </button>
                </div>

                {backView === "played" && (
                  <>
                    <h2>You played</h2>
                    <p className="card-lines">
                      <code>{card.played_line[0] ?? "—"}</code>
                      {card.winpct_after_played != null && (
                        <span> → {card.winpct_after_played.toFixed(0)}% win</span>
                      )}
                      {card.winpct_loss != null && <span> · −{card.winpct_loss.toFixed(0)}%</span>}
                      {card.severity && <span> · {card.severity}</span>}
                    </p>
                  </>
                )}

                {backView === "best" && (
                  <>
                    <h2>Best line</h2>
                    <p className="card-lines">
                      <code>{card.best_line.slice(0, bestStep).join(" ") || "—"}</code>
                      {card.winpct_after_best != null && (
                        <span> · best → {card.winpct_after_best.toFixed(0)}% win</span>
                      )}
                    </p>
                    <div className="actions">
                      <button
                        type="button"
                        className="ghost"
                        disabled={bestStep <= 1}
                        onClick={() => setBestStep((s) => Math.max(1, s - 1))}
                      >
                        Prev ply
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        disabled={bestStep >= card.best_line.length}
                        onClick={() => setBestStep((s) => Math.min(card.best_line.length, s + 1))}
                      >
                        Next ply
                      </button>
                    </div>
                  </>
                )}

                {card.tags.length > 0 && (
                  <div className="tag-row">
                    {card.tags.map((t) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                  </div>
                )}

                <h2 className="later-head">How did you do?</h2>
                <label className="field">
                  Annotation (optional)
                  <textarea
                    rows={3}
                    value={annotation}
                    onChange={(e) => setAnnotation(e.target.value)}
                    placeholder="What will you remember next time?"
                  />
                </label>
                <div className="actions grade-actions">
                  <button
                    type="button"
                    className="grade-missed"
                    disabled={busy}
                    onClick={() => void onGrade("missed")}
                  >
                    Missed it
                  </button>
                  <button
                    type="button"
                    className="grade-partly"
                    disabled={busy}
                    onClick={() => void onGrade("partly")}
                  >
                    Partly
                  </button>
                  <button type="button" className="grade-got" disabled={busy} onClick={() => void onGrade("got_it")}>
                    Got it
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
