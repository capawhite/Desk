import { Chess } from "chess.js";
import { useEffect, useMemo, useState } from "react";
import { ChessBoard } from "./ChessBoard";
import { formatEval } from "../lib/engine/score";
import { useEngine } from "../lib/engine/useEngine";
import type { Analysis } from "../lib/engine/types";
import { DEFAULT_SEARCH } from "../lib/engine/types";
import { tryDropUci } from "../lib/lesson/tryDrop";
import type { BoardOrientation } from "../lib/lesson/types";
import { lastMoveSquares, uciLineToSan, uciToArrow } from "../lib/uci";

type Props = {
  fen: string;
  orientation?: BoardOrientation;
  boardWidth?: number;
  /** Optional starting hint arrow (clears after the first move). */
  suggestedBestUci?: string | null;
};

export function AnalyzeBoard({
  fen,
  orientation = "white",
  boardWidth = 400,
  suggestedBestUci = null,
}: Props) {
  const engine = useEngine();
  const [startFen] = useState(fen);
  const [history, setHistory] = useState<string[]>([]);
  const [sessionFen, setSessionFen] = useState(fen);
  const [sessionMove, setSessionMove] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [showHint, setShowHint] = useState(Boolean(suggestedBestUci));
  /** Remount board after undo/reset so react-chessboard syncs external FEN. */
  const [boardEpoch, setBoardEpoch] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await engine.analyze(sessionFen, DEFAULT_SEARCH);
      if (!cancelled) setAnalysis(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionFen, engine.analyze]);

  const arrows = useMemo(() => {
    if (showHint && suggestedBestUci && history.length === 0) {
      const hint = uciToArrow(suggestedBestUci);
      return hint ? [hint] : [];
    }
    const a = sessionMove ? uciToArrow(sessionMove) : null;
    return a ? [a] : [];
  }, [showHint, suggestedBestUci, history.length, sessionMove]);

  const squareStyles = useMemo(() => {
    const lastSq = lastMoveSquares(sessionMove ?? undefined);
    if (!lastSq) return undefined;
    return {
      [lastSq.from]: { backgroundColor: "rgba(212, 168, 92, 0.35)" },
      [lastSq.to]: { backgroundColor: "rgba(212, 168, 92, 0.55)" },
    };
  }, [sessionMove]);

  function onPieceDrop(source: string, target: string, piece: string): boolean {
    const dropped = tryDropUci(sessionFen, source, target, piece);
    if (!dropped) return false;
    setShowHint(false);
    setHistory((h) => [...h, dropped.uci]);
    setSessionFen(dropped.fenAfter);
    setSessionMove(dropped.uci);
    return true;
  }

  function onTakeBack() {
    if (history.length === 0) return;
    const nextHist = history.slice(0, -1);
    const game = new Chess(startFen);
    let last: string | null = null;
    for (const u of nextHist) {
      game.move({
        from: u.slice(0, 2),
        to: u.slice(2, 4),
        promotion: u.length > 4 ? u[4] : undefined,
      });
      last = u;
    }
    setHistory(nextHist);
    setSessionFen(game.fen());
    setSessionMove(last);
    if (nextHist.length === 0) setShowHint(Boolean(suggestedBestUci));
    setBoardEpoch((n) => n + 1);
  }

  function onReset() {
    setHistory([]);
    setSessionFen(startFen);
    setSessionMove(null);
    setShowHint(Boolean(suggestedBestUci));
    setBoardEpoch((n) => n + 1);
  }

  const bestLineSan =
    analysis && analysis.pv.length
      ? uciLineToSan(sessionFen, analysis.pv)
      : analysis?.bestMove
        ? analysis.bestMove
        : "…";

  return (
    <section className="lesson-board-col analyze-board" aria-label="Analysis board">
      <ChessBoard
        key={boardEpoch}
        fen={sessionFen}
        boardOrientation={orientation}
        boardWidth={boardWidth}
        arePiecesDraggable
        onPieceDrop={onPieceDrop}
        customArrows={arrows}
        customSquareStyles={squareStyles}
      />
      <div className="lesson-board-meta">
        <div className="lesson-mode-panel" role="region" aria-label="Analysis">
          <p className="lesson-engine-score">
            Eval <strong>{analysis ? formatEval(analysis.eval) : "…"}</strong>
            <span className="muted"> (White)</span>
          </p>
          <p className="lesson-engine-line">
            Best <span className="lesson-engine-pv">{bestLineSan}</span>
          </p>
          <div className="lesson-exercise-actions">
            <button type="button" className="home-cta" onClick={onTakeBack} disabled={history.length === 0}>
              Take back
            </button>
            <button type="button" className="home-cta" onClick={onReset} disabled={history.length === 0}>
              Reset
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
