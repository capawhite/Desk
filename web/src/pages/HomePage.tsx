import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { getStats, type Stats } from "../lib/api";
import {
  advanceProgress,
  isTopicOpened,
  markTopicOpened,
  readProgress,
  resolveTopic,
  restartProgress,
  topicHref,
} from "../lib/curriculum/progress";
import { SAMPLE_PATH } from "../lib/curriculum/samplePath";
import { sessionMetaForTopic } from "../lib/curriculum/sessionMeta";
import type { CurriculumTopic } from "../lib/curriculum/types";

const RELAXED_BASE = (
  import.meta.env.VITE_RELAXED_URL ?? "http://127.0.0.1:5175"
).replace(/\/$/, "");

function continueLabel(topic: CurriculumTopic): string {
  return `Continue — ${topic.title}`;
}

export function HomePage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [puzzleCount, setPuzzleCount] = useState<number | null>(null);
  const [pathTick, setPathTick] = useState(0);

  useEffect(() => {
    let live = true;
    getStats()
      .then((s) => {
        if (live) setStats(s);
      })
      .catch(() => {
        if (live) setStats(null);
      });
    fetch(`${RELAXED_BASE}/health`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { puzzle_count?: number } | null) => {
        if (!live) return;
        const n = body?.puzzle_count;
        setPuzzleCount(typeof n === "number" && n > 0 ? n : null);
      })
      .catch(() => {
        if (live) setPuzzleCount(null);
      });
    return () => {
      live = false;
    };
  }, []);

  const due = stats?.due_review ?? 0;
  const dueImprove = stats?.due_improve ?? 0;

  const guided = useMemo(() => {
    void pathTick;
    return resolveTopic(SAMPLE_PATH, readProgress());
  }, [pathTick]);

  const session = useMemo(
    () => (guided.isComplete ? null : sessionMetaForTopic(guided.topic)),
    [guided],
  );

  const stepNum = guided.isComplete ? SAMPLE_PATH.topics.length : guided.index + 1;
  const stepTotal = SAMPLE_PATH.topics.length;
  const progressPct = Math.round((guided.doneIds.size / stepTotal) * 100);

  const drillIsSequence = !guided.isComplete && guided.topic.action.type === "sequence";
  const canMarkDone =
    !guided.isComplete && !drillIsSequence && isTopicOpened(guided.topic.id);

  return (
    <div className="page dash-page">
      <header className="dash-hero">
        <h1>Your path</h1>
        <p className="home-lead">Today’s lesson first. Jump elsewhere only if you want extras.</p>
      </header>

      <section className="session-strip" aria-label="Today’s lesson">
        <div className="session-copy">
          <p className="guided-kicker">Guided path · {SAMPLE_PATH.title}</p>
          <p className="guided-step">
            {guided.isComplete ? "Path complete" : `Step ${stepNum} of ${stepTotal}`}
          </p>
          <div
            className="session-progress"
            role="progressbar"
            aria-valuenow={guided.doneIds.size}
            aria-valuemin={0}
            aria-valuemax={stepTotal}
            aria-label="Path progress"
          >
            <span style={{ width: `${guided.isComplete ? 100 : progressPct}%` }} />
          </div>

          {guided.isComplete ? (
            <>
              <h2 className="guided-title">Nice work</h2>
              <p className="guided-why">
                You finished this path. Restart for another pass, or jump to optional practice below.
              </p>
              <div className="guided-actions">
                <button
                  type="button"
                  className="home-cta home-cta-primary"
                  onClick={() => {
                    restartProgress(SAMPLE_PATH);
                    setPathTick((n) => n + 1);
                  }}
                >
                  Restart path
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="guided-chapter">{guided.topic.chapter}</p>
              <h2 className="guided-title">{guided.topic.title}</h2>
              <p className="guided-why">{guided.topic.why}</p>
              {session && (
                <p className="session-meta">
                  ~{session.minutes} min · {session.detail}
                </p>
              )}
              <div className="guided-actions">
                <Link
                  className="home-cta home-cta-primary"
                  to={topicHref(guided.topic.action)}
                  onClick={() => {
                    markTopicOpened(guided.topic.id);
                    setPathTick((n) => n + 1);
                  }}
                >
                  {continueLabel(guided.topic)}
                </Link>
                {!drillIsSequence && (
                  <button
                    type="button"
                    className="home-cta"
                    disabled={!canMarkDone}
                    title={
                      canMarkDone
                        ? undefined
                        : "Open the drill first, then mark this step done"
                    }
                    onClick={() => {
                      if (!canMarkDone) return;
                      advanceProgress(SAMPLE_PATH);
                      setPathTick((n) => n + 1);
                    }}
                  >
                    Mark step done
                  </button>
                )}
              </div>
              <p className="guided-hint">
                {drillIsSequence
                  ? "You’ll play a short set of puzzles. When you finish, the next lesson unlocks here."
                  : canMarkDone
                    ? "Back from the drill? Mark this step done to unlock the next one."
                    : "Open the drill, then come back and mark the step done."}
              </p>
              <details className="guided-details">
                <summary>Show full path</summary>
                <ol className="guided-checklist" aria-label="Path topics">
                  {SAMPLE_PATH.topics.map((topic, i) => {
                    const done = guided.doneIds.has(topic.id);
                    const current = i === guided.index;
                    return (
                      <li
                        key={topic.id}
                        className={done ? "is-done" : current ? "is-current" : "is-upcoming"}
                      >
                        <span className="guided-check-mark" aria-hidden="true">
                          {done ? "✓" : current ? "●" : "○"}
                        </span>
                        <span className="guided-check-label">{topic.title}</span>
                      </li>
                    );
                  })}
                </ol>
              </details>
            </>
          )}
        </div>

        <div className="session-preview" aria-hidden={session?.previewFen ? undefined : true}>
          {session?.previewFen ? (
            <>
              <ChessBoard fen={session.previewFen} boardWidth={220} arePiecesDraggable={false} />
              <p className="session-preview-caption">First position in this set</p>
            </>
          ) : (
            <div className="session-preview-empty">
              <p className="session-preview-kicker">This step</p>
              <p>
                {guided.isComplete
                  ? "Path complete"
                  : guided.topic.action.type === "review"
                    ? "Card review — flip, then rate how well you remembered."
                    : guided.topic.action.type === "practice"
                      ? "Find the move on positions from your games."
                      : "Open the drill to begin."}
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="jump-row" aria-label="Or jump to">
        <p className="jump-kicker">Or jump to</p>
        <div className="jump-grid">
          <Link className="jump-card" to="/play/new">
            <span className="jump-card-title">Play with a Friend</span>
            <span className="jump-card-meta">Correspondence chess over WhatsApp</span>
          </Link>
          <Link className="jump-card" to="/cards/review">
            <span className="jump-card-title">Review cards</span>
            <span className="jump-card-meta">
              {due > 0 ? `${due} waiting` : "Spaced cards from your games"}
            </span>
          </Link>
          <Link className="jump-card" to="/cards/practice">
            <span className="jump-card-title">Find the move</span>
            <span className="jump-card-meta">
              {dueImprove > 0 ? `${dueImprove} ready` : "Play the move yourself"}
            </span>
          </Link>
          <Link className="jump-card" to="/puzzles">
            <span className="jump-card-title">Free puzzles</span>
            <span className="jump-card-meta">
              {puzzleCount != null ? `${puzzleCount} tactics` : "Browse by theme"}
            </span>
          </Link>
        </div>
      </section>
    </div>
  );
}
