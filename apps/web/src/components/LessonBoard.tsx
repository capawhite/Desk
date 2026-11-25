import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChessBoard } from "./ChessBoard";
import { formatEval } from "../lib/engine/score";
import { useEngine } from "../lib/engine/useEngine";
import type { Analysis } from "../lib/engine/types";
import { DEFAULT_SEARCH } from "../lib/engine/types";
import {
  applyPlayUci,
  createPlaySession,
  humanToMove,
  takeBackPlay,
  type PlayColor,
  type PlaySession,
} from "../lib/lesson/playSession";
import { tryDropUci } from "../lib/lesson/tryDrop";
import type { BoardOrientation } from "../lib/lesson/types";
import { lastMoveSquares, uciLineToSan, uciToArrow } from "../lib/uci";

export type LessonBoardMode = "watch" | "colorPick" | "play" | "analyze";

export type LessonSaveRequest = {
  fen: string;
  mode: "play" | "analyze";
  suggestedBestUci?: string | null;
};

type Props = {
  fen: string;
  lastMoveUci: string | null;
  orientation: BoardOrientation;
  boardWidth?: number;
  /** Hide Play/Analyze while an exercise (or similar) owns the board. */
  showPlayAnalyze?: boolean;
  /** Start in color-pick / play / analyze (e.g. card → Play page). */
  initialMode?: LessonBoardMode;
  watchFooter?: ReactNode;
  watchDraggable?: boolean;
  watchIsDraggablePiece?: (args: { piece: string; sourceSquare: string }) => boolean;
  onWatchDrop?: (source: string, target: string, piece: string) => boolean;
  onModeChange?: (mode: LessonBoardMode) => void;
  /** Pause video / freeze article when leaving watch. */
  onFreeze?: () => void;
  /** Resume video / article when returning to watch (also Cancel/End when started off-watch). */
  onResume?: () => void;
  /** Save the current play/analyze board position as a flashcard. */
  onSavePosition?: (req: LessonSaveRequest) => void;
};

export function LessonBoard({
  fen,
  lastMoveUci,
  orientation,
  boardWidth = 400,
  showPlayAnalyze = true,
  initialMode = "watch",
  watchFooter,
  watchDraggable = false,
  watchIsDraggablePiece,
  onWatchDrop,
  onModeChange,
  onFreeze,
  onResume,
  onSavePosition,
}: Props) {
  const engine = useEngine();
  const playGen = useRef(0);
  const [mode, setMode] = useState<LessonBoardMode>(initialMode);
  const [play, setPlay] = useState<PlaySession | null>(null);
  const [engineThinking, setEngineThinking] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analyzeHistory, setAnalyzeHistory] = useState<string[]>([]);
  const [analyzeStartFen, setAnalyzeStartFen] = useState("");
  const [frozenFen, setFrozenFen] = useState(fen);
  const [sessionFen, setSessionFen] = useState(fen);
  const [sessionMove, setSessionMove] = useState<string | null>(lastMoveUci);
  /** Remount board after analyze undo so react-chessboard syncs external FEN. */
  const [boardEpoch, setBoardEpoch] = useState(0);

  const setBoardMode = useCallback(
    (next: LessonBoardMode) => {
      setMode(next);
      onModeChange?.(next);
    },
    [onModeChange],
  );

  const freeze = useCallback(() => {
    setFrozenFen(fen);
    onFreeze?.();
    return fen;
  }, [fen, onFreeze]);

  const exitToWatch = useCallback(() => {
    playGen.current += 1;
    setEngineThinking(false);
    setPlay(null);
    setAnalysis(null);
    setAnalyzeHistory([]);
    setBoardMode("watch");
    onResume?.();
  }, [onResume, setBoardMode]);

  const beginColorPick = useCallback(() => {
    freeze();
    setBoardMode("colorPick");
  }, [freeze, setBoardMode]);

  const beginAnalyze = useCallback(() => {
    const start = freeze();
    setAnalyzeStartFen(start);
    setAnalyzeHistory([]);
    setSessionFen(start);
    setSessionMove(null);
    setBoardMode("analyze");
  }, [freeze, setBoardMode]);

  const requestEngineReply = useCallback(
    (session: PlaySession) => {
      if (session.status !== "playing" || humanToMove(session)) return;
      const gen = playGen.current;
      const replyFen = session.fen;
      setEngineThinking(true);
      const delay = 350 + Math.floor(Math.random() * 250);
      window.setTimeout(() => {
        void (async () => {
          const result = await engine.analyze(replyFen, DEFAULT_SEARCH);
          if (gen !== playGen.current) return;
          const uci = result.bestMove;
          if (!uci) {
            setEngineThinking(false);
            return;
          }
          setPlay((prev) => {
            if (!prev || gen !== playGen.current) return prev;
            const next = applyPlayUci(prev, uci, "engine");
            if (!next) return prev;
            setSessionFen(next.fen);
            setSessionMove(uci);
            return next;
          });
          setEngineThinking(false);
        })();
      }, delay);
    },
    [engine],
  );

  const startPlay = useCallback(
    (color: PlayColor) => {
      const session = createPlaySession(frozenFen, color);
      setPlay(session);
      setSessionFen(session.fen);
      setSessionMove(null);
      setBoardMode("play");
      setEngineThinking(false);
      playGen.current += 1;
      if (!humanToMove(session)) requestEngineReply(session);
    },
    [frozenFen, requestEngineReply, setBoardMode],
  );

  useEffect(() => {
    if (mode !== "analyze") return;
    let cancelled = false;
    void (async () => {
      const result = await engine.analyze(sessionFen, DEFAULT_SEARCH);
      if (!cancelled) setAnalysis(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, sessionFen, engine.analyze]);

  const watching = mode === "watch";
  const displayFen = watching ? fen : sessionFen;
  const displayMove = watching ? lastMoveUci : sessionMove;

  const arrows = useMemo(() => {
    const a = displayMove ? uciToArrow(displayMove) : null;
    return a ? [a] : [];
  }, [displayMove]);

  const squareStyles = useMemo(() => {
    const lastSq = lastMoveSquares(displayMove ?? undefined);
    if (!lastSq) return undefined;
    return {
      [lastSq.from]: { backgroundColor: "rgba(212, 168, 92, 0.35)" },
      [lastSq.to]: { backgroundColor: "rgba(212, 168, 92, 0.55)" },
    };
  }, [displayMove]);

  const boardOrientation: BoardOrientation =
    mode === "play" && play ? play.humanColor : mode === "analyze" ? "white" : orientation;

  const piecesDraggable =
    mode === "analyze"
      ? true
      : mode === "play"
        ? Boolean(play && humanToMove(play) && !engineThinking && play.status === "playing")
        : watchDraggable;

  const isDraggablePiece =
    mode === "play" && play
      ? ({ piece }: { piece: string }) => {
          const isWhite = piece[0] === "w";
          return play.humanColor === "white" ? isWhite : !isWhite;
        }
      : watchIsDraggablePiece;

  function onPieceDrop(source: string, target: string, piece: string): boolean {
    if (mode === "analyze") {
      const dropped = tryDropUci(sessionFen, source, target, piece);
      if (!dropped) return false;
      setAnalyzeHistory((h) => [...h, dropped.uci]);
      setSessionFen(dropped.fenAfter);
      setSessionMove(dropped.uci);
      return true;
    }
    if (mode === "play" && play) {
      if (!humanToMove(play) || engineThinking) return false;
      const dropped = tryDropUci(play.fen, source, target, piece);
      if (!dropped) return false;
      const next = applyPlayUci(play, dropped.uci, "human");
      if (!next) return false;
      setPlay(next);
      setSessionFen(next.fen);
      setSessionMove(dropped.uci);
      if (next.status === "playing" && !humanToMove(next)) requestEngineReply(next);
      return true;
    }
    return onWatchDrop?.(source, target, piece) ?? false;
  }

  function onPlayTakeBack() {
    if (!play) return;
    playGen.current += 1;
    setEngineThinking(false);
    const next = takeBackPlay(play);
    setPlay(next);
    setSessionFen(next.fen);
    setSessionMove(next.history.length ? next.history[next.history.length - 1]!.uci : null);
  }

  function onAnalyzeTakeBack() {
    if (analyzeHistory.length === 0) return;
    const nextHist = analyzeHistory.slice(0, -1);
    const game = new Chess(analyzeStartFen);
    let last: string | null = null;
    for (const u of nextHist) {
      game.move({
        from: u.slice(0, 2),
        to: u.slice(2, 4),
        promotion: u.length > 4 ? u[4] : undefined,
      });
      last = u;
    }
    setAnalyzeHistory(nextHist);
    setSessionFen(game.fen());
    setSessionMove(last);
    setBoardEpoch((n) => n + 1);
  }

  const playStatus =
    play?.status === "checkmate"
      ? play.history[play.history.length - 1]?.by === "human"
        ? "Checkmate — you win"
        : "Checkmate — engine wins"
      : play?.status === "stalemate"
        ? "Draw"
        : engineThinking
          ? "Engine thinking…"
          : play && humanToMove(play)
            ? "Your move"
            : "Waiting…";

  const bestLineSan =
    analysis && analysis.pv.length
      ? uciLineToSan(sessionFen, analysis.pv)
      : analysis?.bestMove
        ? analysis.bestMove
        : "…";

  return (
    <section className="lesson-board-col" aria-label="Chessboard">
      {watching && showPlayAnalyze && (
        <div className="lesson-mode-toolbar">
          <button type="button" className="home-cta home-cta-primary" onClick={beginColorPick}>
            Play vs computer
          </button>
          <button type="button" className="home-cta" onClick={beginAnalyze}>
            Analyze
          </button>
        </div>
      )}
      <ChessBoard
        key={boardEpoch}
        fen={displayFen}
        boardOrientation={boardOrientation}
        boardWidth={boardWidth}
        arePiecesDraggable={piecesDraggable}
        isDraggablePiece={isDraggablePiece}
        onPieceDrop={onPieceDrop}
        customArrows={arrows}
        customSquareStyles={squareStyles}
      />
      <div className="lesson-board-meta">
        {mode === "colorPick" && (
          <div className="lesson-mode-panel" role="region" aria-label="Choose side">
            <p className="lesson-exercise-prompt">Play this position as…</p>
            <div className="lesson-exercise-actions">
              <button type="button" className="home-cta home-cta-primary" onClick={() => startPlay("white")}>
                White
              </button>
              <button type="button" className="home-cta home-cta-primary" onClick={() => startPlay("black")}>
                Black
              </button>
              <button type="button" className="home-cta" onClick={exitToWatch}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {mode === "play" && play && (
          <div className="lesson-mode-panel" role="region" aria-label="Play vs computer">
            <p className="lesson-exercise-prompt">
              Playing as {play.humanColor}. {playStatus}
            </p>
            <div className="lesson-exercise-actions">
              <button
                type="button"
                className="home-cta"
                onClick={onPlayTakeBack}
                disabled={play.history.length === 0 || engineThinking}
              >
                Take back
              </button>
              {onSavePosition && (
                <button
                  type="button"
                  className="home-cta"
                  onClick={() =>
                    onSavePosition({
                      fen: sessionFen,
                      mode: "play",
                      suggestedBestUci: null,
                    })
                  }
                >
                  Create card
                </button>
              )}
              <button type="button" className="home-cta home-cta-primary" onClick={exitToWatch}>
                End game
              </button>
            </div>
          </div>
        )}

        {mode === "analyze" && (
          <div className="lesson-mode-panel" role="region" aria-label="Analysis">
            <p className="lesson-engine-score">
              Eval <strong>{analysis ? formatEval(analysis.eval) : "…"}</strong>
              <span className="muted"> (White)</span>
            </p>
            <p className="lesson-engine-line">
              Best <span className="lesson-engine-pv">{bestLineSan}</span>
            </p>
            <div className="lesson-exercise-actions">
              <button
                type="button"
                className="home-cta"
                onClick={onAnalyzeTakeBack}
                disabled={analyzeHistory.length === 0}
              >
                Take back
              </button>
              {onSavePosition && (
                <button
                  type="button"
                  className="home-cta"
                  onClick={() =>
                    onSavePosition({
                      fen: sessionFen,
                      mode: "analyze",
                      suggestedBestUci: analysis?.bestMove ?? null,
                    })
                  }
                >
                  Create card
                </button>
              )}
              <button type="button" className="home-cta home-cta-primary" onClick={exitToWatch}>
                Exit analysis
              </button>
            </div>
          </div>
        )}

        {watching && watchFooter}
      </div>
    </section>
  );
}
