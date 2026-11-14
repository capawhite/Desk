import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChessBoard } from "./ChessBoard";
import { FlashCard } from "./FlashCard";
import { stashAnalyzeHandoff } from "../lib/analyzeHandoff";
import { gradeCard, patchCard, type Card, type Grade } from "../lib/api";
import { cardToPuzzle, encodePuzzlePayload, PUZZLE_HANDOFF_KEY } from "../lib/puzzle/cardToPuzzle";
import { isPuzzleWorthy } from "../lib/puzzle/puzzleFilter";
import { fenAfterUci, uciLineToSan, uciToArrow } from "../lib/uci";

type Side = "front" | "back";
type Reveal = "played" | "best";

const PLAYED_ARROW = "rgba(255, 143, 122, 0.95)";
const BEST_ARROW = "rgba(212, 168, 92, 0.95)";

const GRADE_BUTTONS: Array<{ grade: Grade; label: string; className: string }> = [
  { grade: "missed", label: "Missed", className: "grade-missed" },
  { grade: "partly", label: "Partly", className: "grade-partly" },
  { grade: "got_it", label: "Got it", className: "grade-got" },
];

type Props = {
  card: Card;
  boardWidth: number;
  onNext?: () => void;
};

export function ReviewCard({ card, boardWidth, onNext }: Props) {
  const navigate = useNavigate();
  const [side, setSide] = useState<Side>("front");
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [ply, setPly] = useState(0);
  const [annotation, setAnnotation] = useState(card.annotation_text ?? "");
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [grading, setGrading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);

  const puzzleWorthy = useMemo(() => isPuzzleWorthy(card), [card]);

  function openTacticsOrAnalyze() {
    setHandoffError(null);
    const puzzle = cardToPuzzle(card);
    if (puzzle) {
      sessionStorage.setItem(PUZZLE_HANDOFF_KEY, encodePuzzlePayload(puzzle));
      navigate("/puzzles");
      return;
    }
    if (card.fen?.trim()) {
      const best = (card.best_line ?? []).find((u) => u && u.length >= 4) ?? null;
      const title = [card.white, card.black].filter(Boolean).join(" vs ") || null;
      stashAnalyzeHandoff({
        fen: card.fen,
        orientation: card.side_to_move === "b" ? "black" : "white",
        suggestedBestUci: best,
        title,
        returnTo: `/cards/view/${card.id}`,
      });
      navigate("/analyze");
      return;
    }
    setHandoffError("This card has no position to analyze.");
  }

  useEffect(() => {
    setSide("front");
    setReveal(null);
    setPly(0);
    setAnnotation(card.annotation_text ?? "");
    setHandoffError(null);
    setGradeError(null);
    setGrading(false);
  }, [card.id, card.annotation_text]);

  async function submitGrade(grade: Grade) {
    if (grading) return;
    setGrading(true);
    setGradeError(null);
    try {
      const note = annotation.trim();
      await gradeCard(card.id, grade, note || undefined);
      onNext?.();
    } catch (e) {
      setGradeError(e instanceof Error ? e.message : String(e));
    } finally {
      setGrading(false);
    }
  }

  const orientation = card.side_to_move === "b" ? "black" : "white";
  const line = reveal === "played" ? card.played_line : reveal === "best" ? card.best_line : [];
  const shown = line.slice(0, ply);
  const fen = shown.length ? fenAfterUci(card.fen, shown) : card.fen;
  const arrow = shown.length
    ? uciToArrow(shown[shown.length - 1], reveal === "played" ? PLAYED_ARROW : BEST_ARROW)
    : null;
  const playedSan = uciLineToSan(card.fen, card.played_line);
  const bestSan = uciLineToSan(card.fen, card.best_line);
  const shownSan = uciLineToSan(card.fen, shown);

  function show(which: Reveal) {
    const moves = which === "played" ? card.played_line : card.best_line;
    setSide("front");
    if (reveal === which && ply < moves.length) {
      setPly(ply + 1);
      return;
    }
    if (reveal === which) {
      setReveal(null);
      setPly(0);
      return;
    }
    setReveal(which);
    setPly(moves.length ? 1 : 0);
  }

  async function saveNote() {
    if (annotation === (card.annotation_text ?? "")) return;
    try {
      await patchCard(card.id, { annotation_text: annotation });
    } catch {
      /* The note stays on screen; the next save can retry. */
    }
  }

  const caption =
    reveal === "played"
      ? `You played ${shownSan || "—"}`
      : reveal === "best"
        ? `Best ${shownSan || "—"}`
        : `${card.side_to_move === "b" ? "Black" : "White"} to move`;

  return (
    <>
      <FlashCard
        side={side}
        onFlip={() => setSide((current) => (current === "front" ? "back" : "front"))}
        front={
          <div className="flash-front-body">
            <ChessBoard
              fen={fen}
              boardOrientation={orientation}
              boardWidth={boardWidth}
              customArrows={arrow ? [arrow] : undefined}
            />
            <p className="flash-front-hint">{caption}</p>
          </div>
        }
        back={
          <div className="flash-back-body">
            <section className="flash-answer-block">
              <h3>You played</h3>
              <p className="flash-answer-line">
                <code>{playedSan || "—"}</code>
              </p>
              {card.winpct_after_played != null && (
                <p className="flash-answer-meta">
                  After your move: about <strong>{card.winpct_after_played.toFixed(0)}%</strong> chance to win.
                </p>
              )}
              {card.winpct_loss != null && card.winpct_loss > 0.5 && (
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
              {card.winpct_loss != null && card.winpct_loss <= 0.5 && card.severity && (
                <p className="flash-answer-meta">
                  <strong className="flash-sev">{card.severity}</strong>
                </p>
              )}
            </section>

            <section className="flash-answer-block">
              <h3>Best line</h3>
              <p className="flash-answer-line">
                <code>{bestSan || "—"}</code>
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
                onBlur={() => void saveNote()}
                placeholder="Add a note for next time…"
                data-no-flip
                onClick={(e) => e.stopPropagation()}
              />
            </section>

            {card.tags.length > 0 && (
              <div className="tag-row flash-tags">
                {card.tags.map((tag) => (
                  <span key={tag} className="tag">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        }
      />

      <div className="flash-chrome">
        <div className="actions">
          <button
            type="button"
            className={`move-toggle move-played${reveal === "played" ? " is-on" : ""}`}
            onClick={() => show("played")}
          >
            My move
          </button>
          <button
            type="button"
            className={`move-toggle move-best${reveal === "best" ? " is-on" : ""}`}
            onClick={() => show("best")}
          >
            Best move
          </button>
        </div>
        <div className="grade-actions" role="group" aria-label="How well did you remember?">
          {GRADE_BUTTONS.map((btn) => (
            <button
              key={btn.grade}
              type="button"
              className={btn.className}
              disabled={grading}
              onClick={() => void submitGrade(btn.grade)}
            >
              {btn.label}
            </button>
          ))}
        </div>
        <div className="actions">
          <button type="button" className="ghost" onClick={() => setSide((current) => (current === "front" ? "back" : "front"))}>
            {side === "front" ? "Flip card" : "Flip to front"}
          </button>
          {onNext && (
            <button type="button" className="ghost" disabled={grading} onClick={onNext}>
              Skip
            </button>
          )}
          <Link className="ghost" to={`/cards/edit/${card.id}`} aria-disabled={grading || undefined}>
            Edit card
          </Link>
          <button
            type="button"
            className="ghost"
            onClick={openTacticsOrAnalyze}
            disabled={(!card.fen && !card.best_line?.length) || grading}
            title={
              puzzleWorthy
                ? "Solve this position in Tactics"
                : card.fen
                  ? "Explore this position with the engine"
                  : "Needs a position"
            }
          >
            {puzzleWorthy ? "Open in Tactics" : "Analyze position"}
          </button>
        </div>
        {grading && <p className="hint grade-note">Saving…</p>}
        {gradeError && <p className="error">{gradeError}</p>}
        {handoffError && <p className="error">{handoffError}</p>}
      </div>
    </>
  );
}
