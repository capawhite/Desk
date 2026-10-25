import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { LessonVideo, type LessonVideoHandle } from "../components/LessonVideo";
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
import { getLesson } from "../lib/lesson/sampleLesson";
import {
  checkAttempt,
  demoPositionAt,
  exerciseBoardFen,
  exerciseToActivate,
} from "../lib/lesson/sync";
import type { ExerciseEvent } from "../lib/lesson/types";
import { validateLesson } from "../lib/lesson/validate";
import { lastMoveSquares, uciLineToSan, uciToArrow, uciToSan } from "../lib/uci";

type Feedback = { kind: "correct" | "wrong" | "revealed"; text: string };
type BoardMode = "watch" | "colorPick" | "play" | "analyze";

function sanForLastDemoMove(lesson: NonNullable<ReturnType<typeof getLesson>>, timeSec: number): string | null {
  const demo = demoPositionAt(lesson, timeSec);
  if (!demo.lastMoveUci) return null;
  // Move-line demos: SAN from prior applied plies.
  if (demo.appliedMoves.length) {
    const prior = demo.appliedMoves.slice(0, -1);
    const g = new Chess(lesson.initialFen);
    for (const u of prior) {
      g.move({
        from: u.slice(0, 2),
        to: u.slice(2, 4),
        promotion: u.length > 4 ? u[4] : undefined,
      });
    }
    return uciToSan(g.fen(), demo.lastMoveUci);
  }
  // FEN-snapshot demos: reconstruct pre-move fen by reversing lastMove on the snapshot.
  try {
    const u = demo.lastMoveUci;
    const from = u.slice(0, 2);
    const to = u.slice(2, 4);
    const before = new Chess(demo.fen);
    const piece = before.get(to as "a1");
    if (piece) {
      before.remove(to as "a1");
      before.put(piece, from as "a1");
      const parts = before.fen().split(" ");
      parts[1] = piece.color === "w" ? "w" : "b";
      before.load(parts.join(" "));
      return uciToSan(before.fen(), demo.lastMoveUci);
    }
  } catch {
    /* fall through */
  }
  return demo.lastMoveUci;
}

function tryDropUci(fen: string, source: string, target: string, piece: string): { uci: string; fenAfter: string } | null {
  const game = new Chess(fen);
  const isPromo =
    piece[1] === "P" && ((piece[0] === "w" && target[1] === "8") || (piece[0] === "b" && target[1] === "1"));
  try {
    const move = game.move({
      from: source,
      to: target,
      promotion: isPromo ? "q" : undefined,
    });
    if (!move) return null;
    return { uci: move.from + move.to + (move.promotion ?? ""), fenAfter: game.fen() };
  } catch {
    return null;
  }
}

export function LessonPlayerPage() {
  const { lessonId = "lesson-illescas-001" } = useParams();
  const lesson = useMemo(() => getLesson(lessonId), [lessonId]);
  const videoRef = useRef<LessonVideoHandle>(null);
  const prevTimeRef = useRef(0);
  const uiTimeRef = useRef(0);
  const modeRef = useRef<BoardMode>("watch");
  const playGen = useRef(0);
  const engine = useEngine();

  const [time, setTime] = useState(0);
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const [activeExercise, setActiveExercise] = useState<ExerciseEvent | null>(null);
  const [boardFen, setBoardFen] = useState(() => lesson?.initialFen ?? "");
  const [lastMoveUci, setLastMoveUci] = useState<string | null>(null);
  const [draggable, setDraggable] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [attemptUci, setAttemptUci] = useState<string | null>(null);

  const [mode, setMode] = useState<BoardMode>("watch");
  const [resumeTime, setResumeTime] = useState(0);
  const [play, setPlay] = useState<PlaySession | null>(null);
  const [engineThinking, setEngineThinking] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analyzeHistory, setAnalyzeHistory] = useState<string[]>([]);
  const [analyzeStartFen, setAnalyzeStartFen] = useState("");

  modeRef.current = mode;

  const validation = useMemo(() => (lesson ? validateLesson(lesson) : null), [lesson]);

  const activateExercise = useCallback(
    (ex: ExerciseEvent) => {
      if (!lesson || modeRef.current !== "watch") return;
      videoRef.current?.pause();
      setActiveExercise(ex);
      setDraggable(true);
      setFeedback(null);
      setAttemptUci(null);
      setBoardFen(exerciseBoardFen(lesson, ex));
      setLastMoveUci(null);
    },
    [lesson],
  );

  const onTime = useCallback(
    (sec: number, meta: { seeking: boolean }) => {
      if (!lesson) return;
      const prev = prevTimeRef.current;
      prevTimeRef.current = sec;
      if (meta.seeking || Math.abs(sec - uiTimeRef.current) >= 0.45) {
        uiTimeRef.current = sec;
        setTime(sec);
      }

      if (modeRef.current !== "watch") return;

      const effectiveCompleted = new Set(completed);
      if (meta.seeking || sec < prev) {
        for (const ev of lesson.events) {
          if (ev.type === "exercise" && sec < ev.time) effectiveCompleted.delete(ev.id);
        }
        setCompleted(effectiveCompleted);
      }

      if (activeExercise) return;

      const toActivate = exerciseToActivate(lesson, prev, sec, effectiveCompleted);
      if (toActivate) {
        activateExercise(toActivate);
        return;
      }

      const demo = demoPositionAt(lesson, sec);
      setBoardFen((prevFen) => (prevFen === demo.fen ? prevFen : demo.fen));
      setLastMoveUci((prevUci) => (prevUci === demo.lastMoveUci ? prevUci : demo.lastMoveUci));
    },
    [lesson, activeExercise, completed, activateExercise],
  );

  const freezeForMode = useCallback(() => {
    const t = videoRef.current?.getCurrentTime() ?? time;
    setResumeTime(t);
    videoRef.current?.pause();
    setActiveExercise(null);
    setFeedback(null);
    setAttemptUci(null);
    setDraggable(false);
    if (lesson) {
      const demo = demoPositionAt(lesson, t);
      setBoardFen(demo.fen);
      setLastMoveUci(demo.lastMoveUci);
    }
    return t;
  }, [time, lesson]);

  const exitToWatch = useCallback(() => {
    if (!lesson) return;
    playGen.current += 1;
    setEngineThinking(false);
    setPlay(null);
    setAnalysis(null);
    setAnalyzeHistory([]);
    setMode("watch");
    const t = resumeTime;
    prevTimeRef.current = t;
    setTime(t);
    const demo = demoPositionAt(lesson, t);
    setBoardFen(demo.fen);
    setLastMoveUci(demo.lastMoveUci);
    setDraggable(false);
    videoRef.current?.seek(t);
    videoRef.current?.play();
  }, [lesson, resumeTime]);

  const beginColorPick = useCallback(() => {
    freezeForMode();
    setMode("colorPick");
  }, [freezeForMode]);

  const beginAnalyze = useCallback(() => {
    const t = freezeForMode();
    const fen = lesson ? demoPositionAt(lesson, t).fen : boardFen;
    setAnalyzeStartFen(fen);
    setAnalyzeHistory([]);
    setBoardFen(fen);
    setLastMoveUci(null);
    setMode("analyze");
    setDraggable(true);
  }, [freezeForMode, lesson, boardFen]);

  const requestEngineReply = useCallback(
    (session: PlaySession) => {
      if (session.status !== "playing" || humanToMove(session)) return;
      const gen = playGen.current;
      const fen = session.fen;
      setEngineThinking(true);
      const delay = 350 + Math.floor(Math.random() * 250);
      window.setTimeout(() => {
        void (async () => {
          const result = await engine.analyze(fen, DEFAULT_SEARCH);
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
            setBoardFen(next.fen);
            setLastMoveUci(uci);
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
      const fen = lesson ? demoPositionAt(lesson, resumeTime).fen : boardFen;
      const session = createPlaySession(fen, color);
      setPlay(session);
      setBoardFen(session.fen);
      setLastMoveUci(null);
      setMode("play");
      setDraggable(true);
      setEngineThinking(false);
      playGen.current += 1;
      // Black to move first as human → engine (White) opens.
      if (!humanToMove(session)) {
        requestEngineReply(session);
      }
    },
    [lesson, resumeTime, boardFen, requestEngineReply],
  );

  // Analysis re-search when FEN changes in analyze mode.
  useEffect(() => {
    if (mode !== "analyze") return;
    let cancelled = false;
    void (async () => {
      const result = await engine.analyze(boardFen, DEFAULT_SEARCH);
      if (!cancelled) setAnalysis(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, boardFen, engine.analyze]);

  if (!lesson) {
    return (
      <main className="page lesson-page">
        <p className="muted">Lesson not found.</p>
        <Link to="/">Back home</Link>
      </main>
    );
  }

  if (validation && !validation.ok) {
    return (
      <main className="page lesson-page">
        <h1>Lesson error</h1>
        <ul>
          {validation.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </main>
    );
  }

  const current = lesson;
  const highlightUci = attemptUci ?? lastMoveUci ?? undefined;
  const arrows = (() => {
    const a = highlightUci ? uciToArrow(highlightUci) : null;
    return a ? [a] : [];
  })();
  const lastSq = lastMoveSquares(highlightUci);
  const squareStyles = lastSq
    ? {
        [lastSq.from]: { backgroundColor: "rgba(212, 168, 92, 0.35)" },
        [lastSq.to]: { backgroundColor: "rgba(212, 168, 92, 0.55)" },
      }
    : undefined;

  const moveLabel = mode === "watch" && !activeExercise ? sanForLastDemoMove(current, time) : null;

  const boardOrientation =
    mode === "play" && play ? play.humanColor : mode === "analyze" ? "white" : lesson.orientation;

  const piecesDraggable =
    mode === "analyze"
      ? true
      : mode === "play"
        ? Boolean(play && humanToMove(play) && !engineThinking && play.status === "playing")
        : draggable && Boolean(activeExercise);

  const isDraggablePiece =
    mode === "play" && play
      ? ({ piece }: { piece: string }) => {
          const isWhite = piece[0] === "w";
          return play.humanColor === "white" ? isWhite : !isWhite;
        }
      : undefined;

  function onPieceDrop(source: string, target: string, piece: string): boolean {
    if (mode === "analyze") {
      const dropped = tryDropUci(boardFen, source, target, piece);
      if (!dropped) return false;
      setAnalyzeHistory((h) => [...h, dropped.uci]);
      setBoardFen(dropped.fenAfter);
      setLastMoveUci(dropped.uci);
      return true;
    }

    if (mode === "play" && play) {
      if (!humanToMove(play) || engineThinking) return false;
      const dropped = tryDropUci(play.fen, source, target, piece);
      if (!dropped) return false;
      const next = applyPlayUci(play, dropped.uci, "human");
      if (!next) return false;
      setPlay(next);
      setBoardFen(next.fen);
      setLastMoveUci(dropped.uci);
      if (next.status === "playing" && !humanToMove(next)) {
        requestEngineReply(next);
      }
      return true;
    }

    if (!activeExercise || !draggable) return false;
    const fen = exerciseBoardFen(current, activeExercise);
    const dropped = tryDropUci(fen, source, target, piece);
    if (!dropped) return false;
    const result = checkAttempt(fen, activeExercise.solution, dropped.uci);
    setAttemptUci(dropped.uci);
    if (!result.ok) {
      setBoardFen(result.fenAfter ?? fen);
      setFeedback({
        kind: "wrong",
        text: activeExercise.allowRetry === false ? "Not the solution." : "Not quite — try again.",
      });
      if (activeExercise.allowRetry !== false) {
        window.setTimeout(() => {
          setBoardFen(fen);
          setAttemptUci(null);
          setFeedback(null);
        }, 700);
      }
      return true;
    }
    setBoardFen(result.fenAfter ?? dropped.fenAfter);
    setFeedback({ kind: "correct", text: activeExercise.explanation });
    setDraggable(false);
    setCompleted((s) => new Set(s).add(activeExercise.id));
    return true;
  }

  function revealSolution() {
    if (!activeExercise) return;
    const fen = exerciseBoardFen(current, activeExercise);
    const game = new Chess(fen);
    const u = activeExercise.solution;
    game.move({
      from: u.slice(0, 2),
      to: u.slice(2, 4),
      promotion: u.length > 4 ? u[4] : undefined,
    });
    setAttemptUci(u);
    setBoardFen(game.fen());
    setFeedback({ kind: "revealed", text: activeExercise.explanation });
    setDraggable(false);
    setCompleted((s) => new Set(s).add(activeExercise.id));
  }

  function continueAfterExercise() {
    setActiveExercise(null);
    setFeedback(null);
    setAttemptUci(null);
    setDraggable(false);
    const t = videoRef.current?.getCurrentTime() ?? time;
    const demo = demoPositionAt(current, t);
    setBoardFen(demo.fen);
    setLastMoveUci(demo.lastMoveUci);
    videoRef.current?.play();
  }

  function onPlayTakeBack() {
    if (!play) return;
    playGen.current += 1;
    setEngineThinking(false);
    const next = takeBackPlay(play);
    setPlay(next);
    setBoardFen(next.fen);
    setLastMoveUci(next.history.length ? next.history[next.history.length - 1]!.uci : null);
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
    setBoardFen(game.fen());
    setLastMoveUci(last);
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
    analysis && analysis.pv.length ? uciLineToSan(boardFen, analysis.pv) : analysis?.bestMove ? analysis.bestMove : "…";

  const syncSpan = (() => {
    const times = current.events.map((e) => e.time);
    if (!times.length) return null;
    const lo = Math.min(...times);
    const hi = Math.max(...times);
    const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    return { lo: fmt(lo), hi: fmt(hi), totalMin: Math.floor(current.durationHintSec / 60) };
  })();

  return (
    <main className="page lesson-page">
      <header className="lesson-header">
        <p className="brand">Interactive lesson</p>
        <h1 className="lesson-title">{lesson.title}</h1>
        <p className="lesson-desc muted">{lesson.description}</p>
      </header>

      <div className="lesson-layout">
        <section className="lesson-media" aria-label="Lesson video">
          <LessonVideo
            ref={videoRef}
            src={lesson.videoUrl}
            durationHintSec={lesson.durationHintSec}
            onTime={onTime}
          />
        </section>

        <section className="lesson-board-col" aria-label="Chessboard">
          {mode === "watch" && !activeExercise && (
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
            fen={boardFen}
            boardOrientation={boardOrientation}
            boardWidth={400}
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
                  <button type="button" className="home-cta home-cta-primary" onClick={exitToWatch}>
                    Exit analysis
                  </button>
                </div>
              </div>
            )}

            {mode === "watch" && !activeExercise && moveLabel && (
              <p className="lesson-move">
                Move: <strong>{moveLabel}</strong>
              </p>
            )}
            {mode === "watch" && !activeExercise && !moveLabel && (
              <p className="lesson-move muted">Waiting for the first demonstration move…</p>
            )}
            {mode === "watch" && activeExercise && (
              <div className="lesson-exercise" role="region" aria-live="polite">
                <p className="lesson-exercise-prompt">{activeExercise.prompt}</p>
                {feedback && (
                  <p
                    className={
                      feedback.kind === "correct" || feedback.kind === "revealed"
                        ? "lesson-feedback ok"
                        : "lesson-feedback bad"
                    }
                  >
                    {feedback.text}
                  </p>
                )}
                <div className="lesson-exercise-actions">
                  {feedback?.kind === "correct" || feedback?.kind === "revealed" ? (
                    <button type="button" className="home-cta home-cta-primary" onClick={continueAfterExercise}>
                      Continue
                    </button>
                  ) : (
                    activeExercise.allowRetry !== false && (
                      <button type="button" className="home-cta" onClick={revealSolution}>
                        Show solution
                      </button>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <p className="lesson-time muted">
        {mode === "watch" ? `Video time: ${time.toFixed(1)}s` : `Paused at ${resumeTime.toFixed(1)}s`}
        {mode === "watch" && syncSpan && (
          <>
            {" "}
            · FEN sync draft ~{syncSpan.lo}–{syncSpan.hi} of ~{syncSpan.totalMin} min (snapshots, not a PGN)
          </>
        )}
      </p>
    </main>
  );
}
