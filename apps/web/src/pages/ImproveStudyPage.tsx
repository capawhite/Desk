import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import {
  evaluateMove,
  formatEngineScore,
  listDue,
  parseStudyLimit,
  type Card,
  type EvaluateResult,
} from "../lib/api";
import { practiceDeckTitle } from "../lib/practiceDecks";
import { fenAfterUci, lastMoveSquares, uciLineToSan, uciToArrow } from "../lib/uci";

type Phase = "play" | "result";

export function ImproveStudyPage() {
  const [searchParams] = useSearchParams();
  const tag = searchParams.get("tag")?.trim() || undefined;
  const limit = parseStudyLimit(searchParams.get("limit"));
  const deckTitle = tag ? practiceDeckTitle(tag) : null;
  const [queue, setQueue] = useState<Card[]>([]);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("play");
  const [positionFen, setPositionFen] = useState("start");
  const [attemptUci, setAttemptUci] = useState<string | null>(null);
  const [result, setResult] = useState<EvaluateResult | null>(null);
  const [bestStep, setBestStep] = useState(1);
  const [showBest, setShowBest] = useState(false);
  const [annotation, setAnnotation] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [finished, setFinished] = useState(false);
  const [boardWidth, setBoardWidth] = useState(400);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setDone(false);
    setFinished(false);
    try {
      const res = await listDue({ mode: "all", tag, limit });
      setQueue(res.data);
      setIndex(0);
      setPhase("play");
      setResult(null);
      setAttemptUci(null);
      setShowBest(false);
      setBestStep(1);
      if (res.data.length === 0) setDone(true);
      else {
        setPositionFen(res.data[0].fen);
        setAnnotation(res.data[0].annotation_text ?? "");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [tag, limit]);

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
    setPhase("play");
    setPositionFen(card.fen);
    setAttemptUci(null);
    setResult(null);
    setShowBest(false);
    setBestStep(1);
    setAnnotation(card.annotation_text ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id]);

  const orientation = card?.side_to_move === "b" ? "black" : "white";

  const displayFen = useMemo(() => {
    if (!card) return positionFen;
    if (phase === "play") return positionFen;
    if (showBest) {
      const n = Math.max(0, Math.min(bestStep, card.best_line.length));
      return fenAfterUci(card.fen, card.best_line.slice(0, n));
    }
    return positionFen;
  }, [card, phase, showBest, bestStep, positionFen]);

  const arrows = useMemo(() => {
    if (!card || phase !== "result") return undefined;
    if (showBest && bestStep > 0) {
      const a = uciToArrow(card.best_line[bestStep - 1], "rgba(212, 168, 92, 0.9)");
      return a ? [a] : undefined;
    }
    if (attemptUci) {
      const a = uciToArrow(attemptUci, "rgba(255, 228, 158, 0.9)");
      return a ? [a] : undefined;
    }
    return undefined;
  }, [card, phase, showBest, bestStep, attemptUci]);

  const squareStyles = useMemo(() => {
    if (phase !== "result") return undefined;
    const uci = showBest && card && bestStep > 0 ? card.best_line[bestStep - 1] : attemptUci ?? undefined;
    const sq = lastMoveSquares(uci ?? undefined);
    if (!sq) return undefined;
    return {
      [sq.from]: { background: "rgba(255, 228, 158, 0.45)" },
      [sq.to]: { background: "rgba(255, 228, 158, 0.65)" },
    };
  }, [phase, showBest, card, bestStep, attemptUci]);

  async function submitUci(uci: string, fenAfter: string) {
    if (!card || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await evaluateMove(card.id, uci, annotation);
      setAttemptUci(uci);
      setResult(res);
      setPhase("result");
      setPositionFen(fenAfter);
      if (res.classification === "BEST" || res.classification === "EQUIVALENT") {
        setShowBest(true);
        setBestStep(1);
      } else {
        setShowBest(false);
        setBestStep(1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPositionFen(card.fen);
      setAttemptUci(null);
      setPhase("play");
    } finally {
      setBusy(false);
    }
  }

  function onPieceDrop(source: string, target: string, piece: string): boolean {
    if (!card || phase !== "play" || busy) return false;
    const game = new Chess(card.fen);
    const isPromo =
      piece[1] === "P" && ((piece[0] === "w" && target[1] === "8") || (piece[0] === "b" && target[1] === "1"));
    const move = game.move({
      from: source,
      to: target,
      promotion: isPromo ? "q" : undefined,
    });
    if (!move) return false;
    const uci = move.from + move.to + (move.promotion ?? "");
    setAttemptUci(uci);
    setPositionFen(game.fen());
    void submitUci(uci, game.fen());
    return true;
  }

  function goNext() {
    const next = index + 1;
    if (next >= queue.length) {
      setFinished(true);
      setDone(true);
      setQueue([]);
      setIndex(0);
    } else {
      setIndex(next);
    }
  }

  function tryAgain() {
    if (!card) return;
    setPhase("play");
    setPositionFen(card.fen);
    setAttemptUci(null);
    setResult(null);
    setShowBest(false);
    setBestStep(1);
    setError(null);
  }

  function resultHint(classification: EvaluateResult["classification"]): string | null {
    if (classification === "BEST") return "That’s the best move.";
    if (classification === "EQUIVALENT") return "As good as the top engine move.";
    if (classification === "REPEATED_MISTAKE") {
      return `Same move as in the game (count ${result?.repeated_mistake_count ?? 0}).`;
    }
    return "A different move from the game and the best line.";
  }

  if (loading) {
    return (
      <div className="page">
        <p className="hint">Loading cards to test…</p>
      </div>
    );
  }

  const empty = done || !card;
  const emptyTitle = finished ? "That's the set" : tag ? "Nothing in this deck" : "No cards yet";
  const emptyHint = finished
    ? "Nice work. Come back when more cards are due."
    : tag
      ? "No due cards in this deck right now."
      : "Import games, then Test them on the board.";

  return (
    <div className="page study-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/gym">
            ← Gym
          </Link>
          <p className="brand">Gym · Test Yourself</p>
          <h1>{deckTitle ? `Test Yourself · ${deckTitle}` : "Test Yourself"}</h1>
          {!empty && (
            <p className="lede">Play the best move on the board to check what you’ve learned.</p>
          )}
          {empty && !error && <p className="lede">{emptyHint}</p>}
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      {empty && !error && (
        <section className="shell-panel">
          <h2>{emptyTitle}</h2>
          <div className="actions">
            {finished ? (
              <>
                <Link className="button-link" to="/gym">
                  Back to Gym
                </Link>
                <Link className="button-link ghost-link" to="/cards/review">
                  Try Review
                </Link>
              </>
            ) : tag ? (
              <>
                <Link className="button-link" to="/cards/decks">
                  Browse decks
                </Link>
                <Link className="button-link ghost-link" to="/gym">
                  Back to Gym
                </Link>
              </>
            ) : (
              <>
                <Link className="button-link" to="/cards/upload">
                  Import games
                </Link>
                <Link className="button-link ghost-link" to="/gym">
                  Back to Gym
                </Link>
              </>
            )}
          </div>
        </section>
      )}

      {card && !done && (
        <section className="study-layout">
          <div className="study-board">
            <ChessBoard
              fen={displayFen}
              boardOrientation={orientation}
              boardWidth={boardWidth}
              arePiecesDraggable={phase === "play" && !busy}
              onPieceDrop={onPieceDrop}
              customArrows={arrows}
              customSquareStyles={squareStyles}
              animationDuration={showBest ? 160 : 0}
            />
            <p className="study-progress">
              Card {index + 1} / {queue.length}
              {phase === "play" ? " · your move" : " · result"}
            </p>
          </div>

          <div className="study-panel">
            {phase === "play" && (
              <>
                <h2>Your move</h2>
                <p className="hint">
                  {card.side_to_move === "b" ? "Black" : "White"} to move
                  {card.move_number ? ` · move ${card.move_number}` : ""}. Drag a piece to answer.
                </p>
                <label className="field">
                  Annotation (optional, saved with attempt)
                  <textarea
                    rows={2}
                    value={annotation}
                    onChange={(e) => setAnnotation(e.target.value)}
                    disabled={busy}
                  />
                </label>
                {busy && <p className="hint">Evaluating…</p>}
              </>
            )}

            {phase === "result" && result && (
              <>
                <h2>Result</h2>
                <span className={`classify-pill classify-${result.classification.toLowerCase()}`}>
                  {result.classification.replaceAll("_", " ")}
                </span>
                <p className="card-lines">
                  You played <code>{uciLineToSan(card.fen, [result.uci]) || result.uci}</code>
                  {result.winpct_after_attempt != null && (
                    <span> → {result.winpct_after_attempt.toFixed(0)}% win</span>
                  )}
                </p>
                <p className="hint">{resultHint(result.classification)}</p>

                <div className="actions">
                  <button type="button" className="ghost" onClick={tryAgain}>
                    Try again
                  </button>
                  {result.classification !== "BEST" && result.classification !== "EQUIVALENT" && (
                    <button
                      type="button"
                      className={showBest ? undefined : "ghost"}
                      onClick={() => {
                        setShowBest(true);
                        setBestStep(1);
                      }}
                    >
                      Show best line
                    </button>
                  )}
                  <button type="button" onClick={goNext}>
                    Next card
                  </button>
                </div>

                {showBest && (
                  <>
                    <p className="card-lines">
                      {result.classification === "BEST" || result.classification === "EQUIVALENT"
                        ? "Winning line: "
                        : "Best: "}
                      <code>
                        {uciLineToSan(card.fen, card.best_line.slice(0, bestStep)) ||
                          result.best_uci ||
                          "—"}
                      </code>
                    </p>
                    {result.line_scores?.[bestStep - 1] && (
                      <p className="engine-score">
                        Engine <strong>{formatEngineScore(result.line_scores[bestStep - 1])}</strong>
                        {result.line_scores[bestStep - 1].winpct != null && (
                          <span className="engine-score-win">
                            {" "}
                            · {result.line_scores[bestStep - 1].winpct!.toFixed(0)}% win
                          </span>
                        )}
                      </p>
                    )}
                    <div className="actions">
                      <button
                        type="button"
                        className="ghost"
                        disabled={bestStep <= 1}
                        aria-label="Back"
                        onClick={() => setBestStep((s) => Math.max(1, s - 1))}
                      >
                        ← Back
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        disabled={bestStep >= card.best_line.length}
                        aria-label="Forward"
                        onClick={() => setBestStep((s) => Math.min(card.best_line.length, s + 1))}
                      >
                        Forward →
                      </button>
                    </div>
                  </>
                )}

                {card.annotation_text && (
                  <p className="hint">
                    Note: {card.annotation_text}
                  </p>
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
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
