import { Chess } from "chess.js";
import { useEffect, useMemo, useState } from "react";
import { useT } from "../i18n";
import { fenKey } from "../lib/engine/fenKey";
import { formatEval } from "../lib/engine/score";
import { useEngine } from "../lib/engine/useEngine";
import type { Analysis } from "../lib/engine/types";
import { DEFAULT_SEARCH } from "../lib/engine/types";
import { tryDropUci } from "../lib/lesson/tryDrop";
import type { BoardOrientation } from "../lib/lesson/types";
import { playBoardPly, playSfx } from "../lib/sfx/soundBus";
import { lastMoveSquares, plyFlags, uciLineToSan, uciToArrow } from "../lib/uci";
import { ChessBoard } from "./ChessBoard";

type Props = {
  fen: string;
  orientation?: BoardOrientation;
  boardWidth?: number;
  /** Optional starting hint arrow (clears after the first move). */
  suggestedBestUci?: string | null;
};

function analysisMatchesFen(analysis: Analysis | null, fen: string): analysis is Analysis {
  return Boolean(analysis && fenKey(analysis.fen) === fenKey(fen));
}

export function AnalyzeBoard({
  fen,
  orientation = "white",
  boardWidth = 400,
  suggestedBestUci = null,
}: Props) {
  const t = useT();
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
    // Drop stale Eval/Best immediately so a previous PV is never SAN'd on a new FEN.
    setAnalysis(null);
    engine.cancel();
    let cancelled = false;
    const targetKey = fenKey(sessionFen);
    void (async () => {
      try {
        const result = await engine.analyze(sessionFen, DEFAULT_SEARCH);
        if (cancelled) return;
        if (fenKey(result.fen) !== targetKey) return;
        setAnalysis(result);
      } catch {
        /* aborted or worker error — leave analysis empty */
      }
    })();
    return () => {
      cancelled = true;
      engine.cancel();
    };
  }, [sessionFen, engine]);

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
    if (!dropped) {
      playSfx("illegal");
      return false;
    }
    const flags = plyFlags(sessionFen, dropped.uci);
    playBoardPly({ capture: flags.capture, check: flags.check });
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
    playSfx("takeback");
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

  const live = analysisMatchesFen(analysis, sessionFen) ? analysis : null;
  const bestLineSan =
    live && live.pv.length
      ? uciLineToSan(sessionFen, live.pv)
      : live?.bestMove
        ? live.bestMove
        : "…";

  return (
    <section className="lesson-board-col analyze-board" aria-label={t("board.analysisBoard")}>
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
        <div className="lesson-mode-panel" role="region" aria-label={t("board.analysis")}>
          <p className="lesson-engine-score">
            {t("board.eval")} <strong>{live ? formatEval(live.eval) : "…"}</strong>
            <span className="muted"> {t("board.whitePerspective")}</span>
          </p>
          <p className="lesson-engine-line">
            {t("board.best")} <span className="lesson-engine-pv">{bestLineSan}</span>
          </p>
          <div className="lesson-exercise-actions">
            <button type="button" className="home-cta" onClick={onTakeBack} disabled={history.length === 0}>
              {t("board.takeBack")}
            </button>
            <button type="button" className="home-cta" onClick={onReset} disabled={history.length === 0}>
              {t("board.reset")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
