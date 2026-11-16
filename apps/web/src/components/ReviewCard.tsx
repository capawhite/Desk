import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChessBoard } from "./ChessBoard";
import { FlashCard } from "./FlashCard";
import { useT, type TFunction } from "../i18n";
import { stashAnalyzeHandoff } from "../lib/analyzeHandoff";
import { gradeCard, patchCard, type Card, type Grade, type GradeResult } from "../lib/api";
import { displayTags, formatTagLabel } from "../lib/cardTags";
import { stashPlayHandoff } from "../lib/playHandoff";
import { cardToPuzzle, encodePuzzlePayload, PUZZLE_HANDOFF_KEY } from "../lib/puzzle/cardToPuzzle";
import { isPuzzleWorthy } from "../lib/puzzle/puzzleFilter";
import { fenAfterUci, uciLineToSan, uciToArrow } from "../lib/uci";

type Side = "front" | "back";
type Reveal = "played" | "best";

const PLAYED_ARROW = "rgba(255, 143, 122, 0.95)";
const BEST_ARROW = "rgba(212, 168, 92, 0.95)";

function formatDueWhen(dueAt: string | null, intervalDays: number, t: TFunction): string {
  if (dueAt) {
    const ms = new Date(dueAt).getTime() - Date.now();
    if (Number.isFinite(ms)) {
      if (ms <= 60_000) return t("flash.dueSoon");
      const hours = Math.round(ms / 3_600_000);
      if (hours < 48) return t("flash.dueInHours", { hours: Math.max(1, hours) });
      const days = Math.round(ms / 86_400_000);
      return t("flash.dueInDays", { days: Math.max(1, days) });
    }
  }
  if (intervalDays > 0) return t("flash.dueInDays", { days: Math.max(1, Math.round(intervalDays)) });
  return t("flash.dueSoon");
}

type Props = {
  card: Card;
  boardWidth: number;
  onNext?: () => void;
};

export function ReviewCard({ card, boardWidth, onNext }: Props) {
  const t = useT();
  const navigate = useNavigate();
  const [side, setSide] = useState<Side>("front");
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [ply, setPly] = useState(0);
  const [annotation, setAnnotation] = useState(card.annotation_text ?? "");
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [grading, setGrading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [gradeOk, setGradeOk] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  const puzzleWorthy = useMemo(() => isPuzzleWorthy(card), [card]);

  const gradeButtons: Array<{ grade: Grade; label: string; className: string }> = [
    { grade: "missed", label: t("flash.missed"), className: "grade-missed" },
    { grade: "partly", label: t("flash.partly"), className: "grade-partly" },
    { grade: "got_it", label: t("flash.gotIt"), className: "grade-got" },
  ];

  function cardTitle(): string | null {
    return [card.white, card.black].filter(Boolean).join(" vs ") || null;
  }

  function cardOrientation(): "white" | "black" {
    return card.side_to_move === "b" ? "black" : "white";
  }

  function openTactics() {
    setHandoffError(null);
    const puzzle = cardToPuzzle(card);
    if (!puzzle) {
      setHandoffError(t("flash.noPosition"));
      return;
    }
    sessionStorage.setItem(PUZZLE_HANDOFF_KEY, encodePuzzlePayload(puzzle));
    navigate("/puzzles");
  }

  function openAnalyze() {
    setHandoffError(null);
    if (!card.fen?.trim()) {
      setHandoffError(t("flash.noPosition"));
      return;
    }
    const best = (card.best_line ?? []).find((u) => u && u.length >= 4) ?? null;
    stashAnalyzeHandoff({
      fen: card.fen,
      orientation: cardOrientation(),
      suggestedBestUci: best,
      title: cardTitle(),
      returnTo: `/cards/view/${card.id}`,
    });
    navigate("/analyze");
  }

  function openPlay() {
    setHandoffError(null);
    if (!card.fen?.trim()) {
      setHandoffError(t("flash.noPosition"));
      return;
    }
    stashPlayHandoff({
      fen: card.fen,
      orientation: cardOrientation(),
      title: cardTitle(),
      returnTo: `/cards/view/${card.id}`,
    });
    navigate("/play");
  }

  useEffect(() => {
    setSide("front");
    setReveal(null);
    setPly(0);
    setAnnotation(card.annotation_text ?? "");
    setHandoffError(null);
    setGradeError(null);
    setGradeOk(null);
    setGrading(false);
    setMoreOpen(false);
  }, [card.id, card.annotation_text]);

  const submitGrade = useCallback(
    async (grade: Grade) => {
      if (grading || gradeOk) return;
      setGrading(true);
      setGradeError(null);
      setMoreOpen(false);
      try {
        const note = annotation.trim();
        const result: GradeResult = await gradeCard(card.id, grade, note || undefined);
        if (onNext) {
          onNext();
        } else {
          setGradeOk(
            t("flash.graded", {
              when: formatDueWhen(result.due_at, result.interval_days, t),
            }),
          );
        }
      } catch (e) {
        setGradeError(e instanceof Error ? e.message : String(e));
      } finally {
        setGrading(false);
      }
    },
    [annotation, card.id, gradeOk, grading, onNext, t],
  );

  useEffect(() => {
    if (!moreOpen) return;
    function onDocPointer(e: MouseEvent) {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false);
    }
    function onDocKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMoreOpen(false);
    }
    document.addEventListener("mousedown", onDocPointer);
    document.addEventListener("keydown", onDocKey);
    return () => {
      document.removeEventListener("mousedown", onDocPointer);
      document.removeEventListener("keydown", onDocKey);
    };
  }, [moreOpen]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (grading || gradeOk) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const map: Record<string, Grade> = {
        "1": "missed",
        "2": "partly",
        "3": "got_it",
      };
      const grade = map[e.key];
      if (!grade) return;
      e.preventDefault();
      void submitGrade(grade);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [gradeOk, grading, submitGrade]);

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
  const sideLabel = card.side_to_move === "b" ? t("common.black") : t("common.white");
  const visibleTags = displayTags(card.tags);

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
      ? t("flash.youPlayedCaption", { moves: shownSan || "—" })
      : reveal === "best"
        ? t("flash.bestCaption", { moves: shownSan || "—" })
        : t("flash.sideToMove", { side: sideLabel });

  const stackStyle = { ["--board-size" as string]: `${boardWidth}px` } as CSSProperties;

  return (
    <div className="flash-stack" style={stackStyle}>
      <FlashCard
        side={side}
        boardWidth={boardWidth}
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
              <h3>{t("flash.youPlayed")}</h3>
              <p className="flash-answer-line">
                <code>{playedSan || "—"}</code>
              </p>
              {card.winpct_after_played != null && (
                <p className="flash-answer-meta">
                  {t("flash.afterYourMove", { pct: card.winpct_after_played.toFixed(0) })}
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
                  {t("flash.worseThanBest", { pct: card.winpct_loss.toFixed(0) })}
                </p>
              )}
              {card.winpct_loss != null && card.winpct_loss <= 0.5 && card.severity && (
                <p className="flash-answer-meta">
                  <strong className="flash-sev">{card.severity}</strong>
                </p>
              )}
            </section>

            <section className="flash-answer-block">
              <h3>{t("flash.bestLine")}</h3>
              <p className="flash-answer-line">
                <code>{bestSan || "—"}</code>
              </p>
              {card.winpct_after_best != null && (
                <p className="flash-answer-meta">
                  {t("flash.afterBest", { pct: card.winpct_after_best.toFixed(0) })}
                </p>
              )}
            </section>

            <section className="flash-answer-block">
              <h3>{t("flash.notes")}</h3>
              <textarea
                className="flash-annotation"
                rows={2}
                value={annotation}
                onChange={(e) => setAnnotation(e.target.value)}
                onBlur={() => void saveNote()}
                placeholder={t("flash.notePlaceholder")}
                data-no-flip
                onClick={(e) => e.stopPropagation()}
              />
            </section>

            {visibleTags.length > 0 && (
              <div className="tag-row flash-tags">
                {visibleTags.map((tag) => (
                  <span key={tag} className="tag">
                    {formatTagLabel(tag)}
                  </span>
                ))}
              </div>
            )}
          </div>
        }
      />

      <div className="flash-chrome">
        <div className="actions flash-reveal" role="group" aria-label={t("flash.revealAria")}>
          <button
            type="button"
            className={`move-toggle move-played${reveal === "played" ? " is-on" : ""}`}
            onClick={() => show("played")}
          >
            {t("flash.myMove")}
          </button>
          <button
            type="button"
            className={`move-toggle move-best${reveal === "best" ? " is-on" : ""}`}
            onClick={() => show("best")}
          >
            {t("flash.bestMove")}
          </button>
        </div>

        {gradeOk ? (
          <div className="flash-graded" role="status">
            <p className="flash-graded-msg">{gradeOk}</p>
            <div className="actions flash-tertiary">
              <Link className="home-cta home-cta-primary" to="/gym">
                {t("common.backToGym")}
              </Link>
              <Link className="ghost" to="/cards/browse">
                {t("nav.yourCards")}
              </Link>
              <button type="button" className="ghost" onClick={() => setGradeOk(null)}>
                {t("flash.gradeAgain")}
              </button>
            </div>
          </div>
        ) : (
          <>
        <div className="grade-actions" role="group" aria-label={t("flash.gradeAria")}>
          {gradeButtons.map((btn) => (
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
        <p className="hint flash-grade-keys">{t("flash.gradeKeys")}</p>

        <div className="actions flash-tertiary">
          <button
            type="button"
            className="ghost"
            onClick={() => setSide((current) => (current === "front" ? "back" : "front"))}
          >
            {side === "front" ? t("flash.flipCard") : t("flash.flipFront")}
          </button>
          {onNext && (
            <button type="button" className="ghost" disabled={grading} onClick={onNext}>
              {t("flash.skip")}
            </button>
          )}
          <div className={`flash-more${moreOpen ? " is-open" : ""}`} ref={moreRef}>
            <button
              type="button"
              className="ghost flash-more-toggle"
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              disabled={grading}
              onClick={() => setMoreOpen((open) => !open)}
            >
              {t("flash.more")}
            </button>
            {moreOpen && (
              <div className="flash-more-menu" role="menu">
                <Link
                  role="menuitem"
                  className="ghost"
                  to={`/cards/edit/${card.id}`}
                  onClick={() => setMoreOpen(false)}
                >
                  {t("flash.editCard")}
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  className="ghost"
                  disabled={!card.fen?.trim()}
                  title={card.fen?.trim() ? t("flash.titleAnalyze") : t("flash.titleNeedsFen")}
                  onClick={() => {
                    setMoreOpen(false);
                    openAnalyze();
                  }}
                >
                  {t("flash.analyze")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ghost"
                  disabled={!card.fen?.trim()}
                  title={card.fen?.trim() ? t("flash.titlePlay") : t("flash.titleNeedsFen")}
                  onClick={() => {
                    setMoreOpen(false);
                    openPlay();
                  }}
                >
                  {t("flash.playComputer")}
                </button>
                {puzzleWorthy && (
                  <button
                    type="button"
                    role="menuitem"
                    className="ghost"
                    title={t("flash.titleTactics")}
                    onClick={() => {
                      setMoreOpen(false);
                      openTactics();
                    }}
                  >
                    {t("flash.openTactics")}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
          </>
        )}

        {grading && <p className="hint grade-note">{t("flash.saving")}</p>}
        {gradeError && <p className="error">{gradeError}</p>}
        {handoffError && <p className="error">{handoffError}</p>}
      </div>
    </div>
  );
}
