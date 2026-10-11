import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { FlashCard } from "../components/FlashCard";
import { gradeCard, listDue, type Card, type Grade } from "../lib/api";

type Side = "front" | "back";

export function ReviewStudyPage() {
  const [queue, setQueue] = useState<Card[]>([]);
  const [index, setIndex] = useState(0);
  const [side, setSide] = useState<Side>("front");
  const [annotation, setAnnotation] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastGradeNote, setLastGradeNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [boardWidth, setBoardWidth] = useState(360);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setDone(false);
    try {
      const res = await listDue({ mode: "review" });
      setQueue(res.data);
      setIndex(0);
      setSide("front");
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
    const update = () => setBoardWidth(Math.min(360, Math.max(260, window.innerWidth - 72)));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const card = queue[index] ?? null;

  useEffect(() => {
    if (!card) return;
    setSide("front");
    setAnnotation(card.annotation_text ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id]);

  const orientation = card?.side_to_move === "b" ? "black" : "white";

  function flip() {
    setSide((s) => (s === "front" ? "back" : "front"));
  }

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
          <p className="lede">Study flashcards: position on the front, answers on the back.</p>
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
        <div className="flash-study">
          <p className="study-progress">
            {index + 1} / {queue.length}
          </p>

          <FlashCard
            side={side}
            onFlip={flip}
            front={
              <div className="flash-front-body">
                <ChessBoard fen={card.fen} boardOrientation={orientation} boardWidth={boardWidth} />
                <p className="flash-front-hint">
                  {card.side_to_move === "b" ? "Black" : "White"} to move
                </p>
              </div>
            }
            back={
              <div className="flash-back-body" data-no-flip>
                <section className="flash-answer-block">
                  <h3>You played</h3>
                  <p className="flash-answer-line">
                    <code>{card.played_line.join(" ") || "—"}</code>
                  </p>
                  {card.winpct_after_played != null && (
                    <p className="flash-answer-meta">
                      After your move: about <strong>{card.winpct_after_played.toFixed(0)}%</strong> chance to win.
                    </p>
                  )}
                  {card.winpct_loss != null && (
                    <p className="flash-answer-meta">
                      {card.severity ? (
                        <>
                          <strong className="flash-sev">{card.severity}</strong>
                          {" — "}
                        </>
                      ) : null}
                      {card.winpct_loss.toFixed(0)}% worse than the best move.
                    </p>
                  )}
                </section>

                <section className="flash-answer-block">
                  <h3>Best line</h3>
                  <p className="flash-answer-line">
                    <code>{card.best_line.join(" ") || "—"}</code>
                  </p>
                  {card.winpct_after_best != null && (
                    <p className="flash-answer-meta">
                      After this move: about <strong>{card.winpct_after_best.toFixed(0)}%</strong> chance to win.
                    </p>
                  )}
                </section>

                <section className="flash-answer-block">
                  <h3>Notes</h3>
                  <textarea
                    className="flash-annotation"
                    rows={2}
                    value={annotation}
                    onChange={(e) => setAnnotation(e.target.value)}
                    placeholder="Add a note for next time…"
                    data-no-flip
                    onClick={(e) => e.stopPropagation()}
                  />
                </section>

                {card.tags.length > 0 && (
                  <div className="tag-row flash-tags">
                    {card.tags.map((t) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            }
          />

          <div className="flash-chrome">
            <div className="actions">
              <button type="button" onClick={flip}>
                {side === "front" ? "Flip card" : "Flip to front"}
              </button>
            </div>

            {side === "back" && (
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
            )}
          </div>
        </div>
      )}
    </div>
  );
}
