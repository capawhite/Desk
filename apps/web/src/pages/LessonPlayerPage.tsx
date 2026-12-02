import { Chess } from "chess.js";
import { useCallback, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LessonBoard, type LessonBoardMode, type LessonSaveRequest } from "../components/LessonBoard";
import { LessonVideo, type LessonVideoHandle } from "../components/LessonVideo";
import { SaveCardSheet, type SaveCardDraft } from "../components/SaveCardSheet";
import { lessonTag, videoCardFacing } from "../lib/lesson/saveCardContext";
import { tryDropUci } from "../lib/lesson/tryDrop";
import { getLesson } from "../lib/lesson/sampleLesson";
import { episodeNeighbors, seriesForLesson } from "../lib/lesson/seriesCatalog";
import {
  checkAttempt,
  demoPositionAt,
  exerciseBoardFen,
  exerciseToActivate,
} from "../lib/lesson/sync";
import type { ExerciseEvent } from "../lib/lesson/types";
import { validateLesson } from "../lib/lesson/validate";
import { playBoardPly, playSfx } from "../lib/sfx/soundBus";
import { plyFlags, uciToSan } from "../lib/uci";
import { useT } from "../i18n";

type Feedback = { kind: "correct" | "wrong" | "revealed"; text: string };

function sanForLastDemoMove(lesson: NonNullable<ReturnType<typeof getLesson>>, timeSec: number): string | null {
  const demo = demoPositionAt(lesson, timeSec);
  if (!demo.lastMoveUci) return null;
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

export function LessonPlayerPage() {
  const t = useT();
  const { lessonId = "lesson-illescas-001" } = useParams();
  const lesson = useMemo(() => getLesson(lessonId), [lessonId]);
  const series = useMemo(() => (lesson ? seriesForLesson(lesson.id) : null), [lesson]);
  const neighbors = useMemo(
    () => (series && lesson ? episodeNeighbors(series, lesson.id) : null),
    [series, lesson],
  );
  const videoRef = useRef<LessonVideoHandle>(null);
  const prevTimeRef = useRef(0);
  const uiTimeRef = useRef(0);
  const boardModeRef = useRef<LessonBoardMode>("watch");
  const [boardMode, setBoardMode] = useState<LessonBoardMode>("watch");

  const [time, setTime] = useState(0);
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const [activeExercise, setActiveExercise] = useState<ExerciseEvent | null>(null);
  const [boardFen, setBoardFen] = useState(() => lesson?.initialFen ?? "");
  const [lastMoveUci, setLastMoveUci] = useState<string | null>(null);
  const [draggable, setDraggable] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [attemptUci, setAttemptUci] = useState<string | null>(null);
  const [resumeTime, setResumeTime] = useState(0);
  const [saveDraft, setSaveDraft] = useState<(SaveCardDraft & { key: number }) | null>(null);

  const validation = useMemo(() => (lesson ? validateLesson(lesson) : null), [lesson]);

  const activateExercise = useCallback(
    (ex: ExerciseEvent) => {
      if (!lesson || boardModeRef.current !== "watch") return;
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

      if (boardModeRef.current !== "watch") return;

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

  function onWatchDrop(source: string, target: string, piece: string): boolean {
    if (!lesson || !activeExercise || !draggable) return false;
    const fen = exerciseBoardFen(lesson, activeExercise);
    const dropped = tryDropUci(fen, source, target, piece);
    if (!dropped) {
      playSfx("illegal");
      return false;
    }
    const flags = plyFlags(fen, dropped.uci);
    playBoardPly({ capture: flags.capture, check: flags.check });
    const result = checkAttempt(fen, activeExercise.solution, dropped.uci);
    setAttemptUci(dropped.uci);
    if (!result.ok) {
      setBoardFen(result.fenAfter ?? fen);
      setFeedback({
        kind: "wrong",
        text: activeExercise.allowRetry === false ? t("lesson.notSolution") : t("lesson.tryAgain"),
      });
      playSfx("wrong");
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
    playSfx("correct");
    setDraggable(false);
    setCompleted((s) => new Set(s).add(activeExercise.id));
    return true;
  }

  function revealSolution() {
    if (!lesson || !activeExercise) return;
    const fen = exerciseBoardFen(lesson, activeExercise);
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
    playSfx("hint");
    setDraggable(false);
    setCompleted((s) => new Set(s).add(activeExercise.id));
  }

  function continueAfterExercise() {
    if (!lesson) return;
    setActiveExercise(null);
    setFeedback(null);
    setAttemptUci(null);
    setDraggable(false);
    const current = videoRef.current?.getCurrentTime() ?? time;
    const demo = demoPositionAt(lesson, current);
    setBoardFen(demo.fen);
    setLastMoveUci(demo.lastMoveUci);
    videoRef.current?.play();
  }

  if (!lesson) {
    return (
      <main className="page lesson-page">
        <p className="muted">{t("lesson.notFound")}</p>
        <Link to="/library">{t("lesson.backToCourses")}</Link>
      </main>
    );
  }

  if (validation && !validation.ok) {
    return (
      <main className="page lesson-page">
        <h1>{t("lesson.lessonError")}</h1>
        <ul>
          {validation.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </main>
    );
  }

  const highlightUci = attemptUci ?? lastMoveUci;
  const moveLabel = !activeExercise ? sanForLastDemoMove(lesson, time) : null;
  const watchingBoard = boardMode === "watch";
  const cardFacing = videoCardFacing({
    lesson,
    boardFen,
    lastMoveUci,
    activeExercise,
    moveLabel,
  });
  const saveTags = [lessonTag(lesson.id)];

  const syncSpan = (() => {
    const times = lesson.events.map((e) => e.time);
    if (!times.length) return null;
    const lo = Math.min(...times);
    const hi = Math.max(...times);
    const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    return { lo: fmt(lo), hi: fmt(hi), totalMin: Math.floor(lesson.durationHintSec / 60) };
  })();

  const watchFooter = (
    <>
      {!activeExercise && moveLabel && (
        <p className="lesson-move">
          {t("lesson.moveLabel")} <strong>{moveLabel}</strong>
        </p>
      )}
      {!activeExercise && !moveLabel && (
        <p className="lesson-move muted">{t("lesson.waitingFirstMove")}</p>
      )}
      {activeExercise && (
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
                {t("lesson.continue")}
              </button>
            ) : (
              activeExercise.allowRetry !== false && (
                <button type="button" className="home-cta" onClick={revealSolution}>
                  {t("lesson.showSolution")}
                </button>
              )
            )}
          </div>
        </div>
      )}
      <div className="lesson-save-row">
        <button
          type="button"
          className="home-cta"
          disabled={!cardFacing.fen}
          onClick={() => {
            videoRef.current?.pause();
            setSaveDraft({
              key: Date.now(),
              fen: cardFacing.fen,
              suggestedBestUci: cardFacing.suggestedBestUci,
              defaultTags: saveTags,
              annotation: cardFacing.annotation,
              lessonId: lesson.id,
              source: "video",
              sourceLabel: lesson.title,
            });
          }}
        >
          {t("lesson.createCardFromPosition")}
        </button>
      </div>
    </>
  );

  function openModeSave(req: LessonSaveRequest) {
    videoRef.current?.pause();
    setSaveDraft({
      key: Date.now(),
      fen: req.fen,
      suggestedBestUci: req.suggestedBestUci,
      defaultTags: saveTags,
      annotation:
        req.mode === "play"
          ? t("lesson.fromPlayAnnotation", { title: lesson!.title })
          : t("lesson.fromAnalyzeAnnotation", { title: lesson!.title }),
      lessonId: lesson!.id,
      source: req.mode,
      sourceLabel: lesson!.title,
    });
  }

  const backHref = series?.href ?? "/library";
  const backLabel = series ? t("series.backToSeries") : t("series.backCourses");

  return (
    <main className="page lesson-page">
      <header className="lesson-header">
        <p className="brand">
          <Link className="back" to={backHref}>
            {backLabel}
          </Link>
        </p>
        <h1 className="lesson-title">{lesson.title}</h1>
        <p className="lesson-desc muted">{lesson.description}</p>
        {neighbors && neighbors.index >= 0 && (
          <p className="muted series-episode-progress">
            {t("series.episodeOf", { n: neighbors.index + 1, total: neighbors.total })}
          </p>
        )}
        <p className="home-tertiary-links">
          <Link to="/gym">{t("common.openGym")}</Link>
          {" · "}
          <Link to="/library">{t("series.allCourses")}</Link>
        </p>
        {neighbors && (
          <nav className="series-episode-nav" aria-label={t("series.episodeNav")}>
            {neighbors.prevId ? (
              <Link className="ghost" to={`/lessons/${neighbors.prevId}`}>
                {t("series.prevEpisode")}
              </Link>
            ) : (
              <span className="ghost is-disabled">{t("series.prevEpisode")}</span>
            )}
            {neighbors.nextId ? (
              <Link className="ghost" to={`/lessons/${neighbors.nextId}`}>
                {t("series.nextEpisode")}
              </Link>
            ) : (
              <span className="ghost is-disabled">{t("series.nextEpisode")}</span>
            )}
          </nav>
        )}
      </header>

      <div className="lesson-layout">
        <section className="lesson-media" aria-label={t("lesson.lessonVideo")}>
          <LessonVideo
            ref={videoRef}
            src={lesson.videoUrl}
            durationHintSec={lesson.durationHintSec}
            onTime={onTime}
          />
        </section>

        <LessonBoard
          fen={boardFen}
          lastMoveUci={highlightUci}
          orientation={lesson.orientation}
          showPlayAnalyze={!activeExercise}
          watchFooter={watchFooter}
          watchDraggable={draggable && Boolean(activeExercise)}
          onWatchDrop={onWatchDrop}
          onModeChange={(m) => {
            boardModeRef.current = m;
            setBoardMode(m);
          }}
          onFreeze={() => {
            const current = videoRef.current?.getCurrentTime() ?? time;
            setResumeTime(current);
            videoRef.current?.pause();
            setActiveExercise(null);
            setFeedback(null);
            setAttemptUci(null);
            setDraggable(false);
            const demo = demoPositionAt(lesson, current);
            setBoardFen(demo.fen);
            setLastMoveUci(demo.lastMoveUci);
          }}
          onResume={() => {
            const current = resumeTime;
            prevTimeRef.current = current;
            setTime(current);
            const demo = demoPositionAt(lesson, current);
            setBoardFen(demo.fen);
            setLastMoveUci(demo.lastMoveUci);
            setDraggable(false);
            videoRef.current?.seek(current);
            videoRef.current?.play();
          }}
          onSavePosition={openModeSave}
        />
      </div>

      <p className="lesson-time muted">
        {watchingBoard
          ? t("lesson.videoTime", { sec: time.toFixed(1) })
          : t("lesson.pausedAt", { sec: resumeTime.toFixed(1) })}
        {watchingBoard && syncSpan && (
          <>
            {" "}
            {t("lesson.fenSyncDraft", {
              lo: syncSpan.lo,
              hi: syncSpan.hi,
              totalMin: syncSpan.totalMin,
            })}
          </>
        )}
      </p>

      {saveDraft && (
        <SaveCardSheet
          key={saveDraft.key}
          fen={saveDraft.fen}
          suggestedBestUci={saveDraft.suggestedBestUci}
          defaultTags={saveDraft.defaultTags}
          annotation={saveDraft.annotation}
          lessonId={saveDraft.lessonId}
          source={saveDraft.source}
          sourceLabel={saveDraft.sourceLabel}
          onClose={() => setSaveDraft(null)}
        />
      )}
    </main>
  );
}
