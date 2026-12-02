import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChessBoard } from "./ChessBoard";
import { FlashCard } from "./FlashCard";
import { MoveNav } from "./MoveNav";
import { useT } from "../i18n";
import { stashAnalyzeHandoff } from "../lib/analyzeHandoff";
import { gradeCard, patchCard, type Card, type Grade, type GradeResult } from "../lib/api";
import { displayTags, formatTagLabel } from "../lib/cardTags";
import { severityLabel } from "../lib/cardSource";
import { formatDueWhen } from "../lib/formatDueWhen";
import { tryDropUci } from "../lib/lesson/tryDrop";
import { stashPlayHandoff } from "../lib/playHandoff";
import { cardToPuzzle, encodePuzzlePayload, PUZZLE_HANDOFF_KEY } from "../lib/puzzle/cardToPuzzle";
import { isPuzzleWorthy } from "../lib/puzzle/puzzleFilter";
import { playBoardPly, playSfx } from "../lib/sfx/soundBus";
import {
  answerArrows,
  BEST_ARROW_COLOR,
  fenAfterUci,
  PLAYED_ARROW_COLOR,
  plyFlags,
  uciLineToNumberedSan,
  uciLineToSan,
  uciToArrow,
} from "../lib/uci";

type Side = "front" | "back";
type Reveal = "played" | "best";

type Props = {
  card: Card;
  boardWidth: number;
  onNext?: () => void;
  /** Where Analyze / Play Back should return; defaults to this card’s view. */
  returnTo?: string;
};

export function ReviewCard({ card, boardWidth, onNext, returnTo }: Props) {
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
  const [gradeWhen, setGradeWhen] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [exploring, setExploring] = useState(false);
  const [exploreFen, setExploreFen] = useState(card.fen);
  const [exploreStack, setExploreStack] = useState<string[]>([]);
  /** Remount board after try-moves undo/reset so react-chessboard syncs external FEN. */
  const [boardEpoch, setBoardEpoch] = useState(0);
  const moreRef = useRef<HTMLDivElement>(null);

  const puzzleWorthy = useMemo(() => isPuzzleWorthy(card), [card]);

  const gradeButtons: Array<{ grade: Grade; label: string; className: string; key: string }> = [
    { grade: "missed", label: t("flash.missed"), className: "grade-missed", key: "1" },
    { grade: "partly", label: t("flash.partly"), className: "grade-partly", key: "2" },
    { grade: "got_it", label: t("flash.gotIt"), className: "grade-got", key: "3" },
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

  function openAnalyze(fromFen?: string) {
    setHandoffError(null);
    const fen = (fromFen ?? card.fen)?.trim();
    if (!fen) {
      setHandoffError(t("flash.noPosition"));
      return;
    }
    const best = (card.best_line ?? []).find((u) => u && u.length >= 4) ?? null;
    const back = returnTo?.trim() || `/cards/view/${card.id}`;
    stashAnalyzeHandoff({
      fen,
      orientation: cardOrientation(),
      suggestedBestUci: fromFen && fromFen !== card.fen ? null : best,
      title: cardTitle(),
      returnTo: back,
    });
    navigate("/analyze");
  }

  function openPlay() {
    setHandoffError(null);
    if (!card.fen?.trim()) {
      setHandoffError(t("flash.noPosition"));
      return;
    }
    const back = returnTo?.trim() || `/cards/view/${card.id}`;
    stashPlayHandoff({
      fen: card.fen,
      orientation: cardOrientation(),
      title: cardTitle(),
      returnTo: back,
    });
    navigate("/play");
  }

  function startExplore() {
    setExploring(true);
    setExploreFen(card.fen);
    setExploreStack([]);
    setReveal(null);
    setPly(0);
    setSide("front");
    setMoreOpen(false);
  }

  function stopExplore() {
    setExploring(false);
    setExploreFen(card.fen);
    setExploreStack([]);
  }

  function resetExplore() {
    setExploreFen(card.fen);
    setExploreStack([]);
    setBoardEpoch((n) => n + 1);
  }

  function undoExplore() {
    setExploreStack((stack) => {
      if (!stack.length) return stack;
      const next = stack.slice(0, -1);
      setExploreFen(next.length ? next[next.length - 1] : card.fen);
      setBoardEpoch((n) => n + 1);
      playSfx("takeback");
      return next;
    });
  }

  function onExploreDrop(source: string, target: string, piece: string): boolean {
    const dropped = tryDropUci(exploreFen, source, target, piece);
    if (!dropped) {
      playSfx("illegal");
      return false;
    }
    const flags = plyFlags(exploreFen, dropped.uci);
    playBoardPly({ capture: flags.capture, check: flags.check });
    setExploreFen(dropped.fenAfter);
    setExploreStack((stack) => [...stack, dropped.fenAfter]);
    return true;
  }

  useEffect(() => {
    setSide("front");
    setReveal(null);
    setPly(0);
    setAnnotation(card.annotation_text ?? "");
    setHandoffError(null);
    setGradeError(null);
    setGradeOk(null);
    setGradeWhen(null);
    setGrading(false);
    setMoreOpen(false);
    setExploring(false);
    setExploreFen(card.fen);
    setExploreStack([]);
  }, [card.id, card.annotation_text, card.fen]);

  const submitGrade = useCallback(
    async (grade: Grade) => {
      if (grading || gradeOk) return;
      setGrading(true);
      setGradeError(null);
      setMoreOpen(false);
      try {
        const note = annotation.trim();
        const result: GradeResult = await gradeCard(card.id, grade, note || undefined);
        const when = formatDueWhen(result.due_at, result.interval_days, t);
        setGradeWhen(when);
        setGradeOk(t("flash.graded", { when }));
        if (grade === "got_it") playSfx("correct");
        else if (grade === "partly") playSfx("next");
        else playSfx("wrong");
        // Always show the schedule interstitial; Next advances the queue.
      } catch (e) {
        setGradeError(e instanceof Error ? e.message : String(e));
      } finally {
        setGrading(false);
      }
    },
    [annotation, card.id, gradeOk, grading, t],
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
      if (grading || gradeOk || exploring) return;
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
  }, [exploring, gradeOk, grading, submitGrade]);

  const orientation = card.side_to_move === "b" ? "black" : "white";
  const line = reveal === "played" ? card.played_line : reveal === "best" ? card.best_line : [];
  const shown = line.slice(0, ply);
  const reviewFen = shown.length ? fenAfterUci(card.fen, shown) : card.fen;
  /** Prompt face stays at the starting position; reveal/ply only drive the answer face. */
  const fen = exploring ? exploreFen : card.fen;
  const stepArrow =
    reveal && shown.length
      ? uciToArrow(
          shown[shown.length - 1],
          reveal === "played" ? PLAYED_ARROW_COLOR : BEST_ARROW_COLOR,
        )
      : null;
  const hasPlayedLine = (card.played_line?.length ?? 0) > 0;
  const playedNumbered = hasPlayedLine ? uciLineToNumberedSan(card.fen, card.played_line) : "";
  const bestNumbered = card.best_line?.length
    ? uciLineToNumberedSan(card.fen, card.best_line)
    : "";
  const shownSan = uciLineToSan(card.fen, shown);
  const sideLabel = card.side_to_move === "b" ? t("common.black") : t("common.white");
  const visibleTags = displayTags(card.tags);
  const dualAnswerArrows = answerArrows(card.played_line?.[0], card.best_line?.[0]);
  const stepping = Boolean(reveal && ply > 0);
  const backFen = stepping ? reviewFen : card.fen;
  const backArrows = stepping ? (stepArrow ? [stepArrow] : []) : dualAnswerArrows;
  const backBoardWidth = Math.max(180, Math.round(boardWidth * 0.72));

  function show(which: Reveal) {
    if (exploring) stopExplore();
    const moves = which === "played" ? card.played_line : card.best_line;
    if (reveal === which) {
      setReveal(null);
      setPly(0);
      return;
    }
    playSfx("hint");
    setReveal(which);
    setPly(moves.length ? 1 : 0);
  }

  function flipCard() {
    if (exploring) return;
    playSfx("flip");
    if (side === "front") {
      setSide("back");
      setReveal(null);
      setPly(0);
    } else {
      setSide("front");
      setReveal(null);
      setPly(0);
    }
  }

  async function saveNote() {
    if (annotation === (card.annotation_text ?? "")) return;
    try {
      await patchCard(card.id, { annotation_text: annotation });
    } catch {
      /* The note stays on screen; the next save can retry. */
    }
  }

  const caption = exploring
    ? t("flash.titleTryMoves")
    : reveal === "played"
      ? t("flash.youPlayedCaption", { moves: shownSan || "—" })
      : reveal === "best"
        ? t("flash.bestCaption", { moves: shownSan || "—" })
        : t("flash.sideToMove", { side: sideLabel });

  const stackStyle = { ["--board-size" as string]: `${boardWidth}px` } as CSSProperties;
  const hasFen = Boolean(card.fen?.trim());

  return (
    <div className="flash-stack" style={stackStyle}>
      <FlashCard
        side={side}
        boardWidth={boardWidth}
        onFlip={flipCard}
        front={
          <div className="flash-front-body">
            <ChessBoard
              key={boardEpoch}
              fen={fen}
              boardOrientation={orientation}
              boardWidth={boardWidth}
              customArrows={undefined}
              arePiecesDraggable={exploring}
              onPieceDrop={exploring ? onExploreDrop : undefined}
            />
            <div className="flash-front-caption">
              {card.severity ? (
                <span className={`sev sev-${card.severity} flash-sev-pill`}>
                  {severityLabel(card.severity, t)}
                </span>
              ) : null}
              <p className="flash-front-hint">{caption}</p>
            </div>
          </div>
        }
        back={
          <div className="flash-back-body">
            <ChessBoard
              fen={backFen}
              boardOrientation={orientation}
              boardWidth={backBoardWidth}
              customArrows={backArrows.length ? backArrows : undefined}
              arePiecesDraggable={false}
              animationDuration={0}
            />
            <div className="flash-back-caption">
              {(card.severity || playedNumbered) && (
                <div className="flash-played-row">
                  {card.severity ? (
                    <span className={`sev sev-${card.severity} flash-sev-pill`}>
                      {severityLabel(card.severity, t)}
                    </span>
                  ) : null}
                  {playedNumbered ? (
                    <p className="flash-played-inline">
                      <span className="flash-answer-kicker">{t("flash.youPlayed")}</span>{" "}
                      <code className="played-move">{playedNumbered}</code>
                    </p>
                  ) : null}
                </div>
              )}
              <p className="flash-answer-kicker">{t("flash.bestLine")}</p>
              <p className="flash-answer-line">
                <code className="best-move">{bestNumbered || "—"}</code>
              </p>
              {card.winpct_after_best != null && (
                <p className="flash-answer-meta">
                  {t("flash.afterBest", { pct: card.winpct_after_best.toFixed(0) })}
                </p>
              )}
              {card.winpct_loss != null && card.winpct_loss > 0.5 && (
                <p className="flash-answer-meta">
                  {t("flash.worseThanBest", { pct: card.winpct_loss.toFixed(0) })}
                </p>
              )}
              {visibleTags.length > 0 && (
                <div className="tag-row flash-tags">
                  {visibleTags.map((tag) => (
                    <span key={tag} className="tag">
                      {formatTagLabel(tag, t)}
                    </span>
                  ))}
                </div>
              )}
              <section className="flash-notes-block">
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
            </div>
          </div>
        }
      />

      <div className="flash-chrome">
        {exploring && (
          <div className="actions flash-explore" role="group" aria-label={t("flash.titleTryMoves")}>
            <button type="button" className="ghost is-on" onClick={stopExplore}>
              {t("flash.exitTryMoves")}
            </button>
            <button type="button" className="ghost" disabled={!exploreStack.length} onClick={undoExplore}>
              {t("flash.undoMove")}
            </button>
            <button type="button" className="ghost" disabled={!exploreStack.length} onClick={resetExplore}>
              {t("flash.resetPosition")}
            </button>
            <button
              type="button"
              className="ghost"
              disabled={!hasFen}
              title={t("flash.titleAnalyze")}
              onClick={() => openAnalyze(exploreFen)}
            >
              {t("flash.analyze")}
            </button>
          </div>
        )}

        {!exploring && (side === "back" || reveal) && (
          <div className="flash-line-tools">
            <div className="actions flash-reveal" role="group" aria-label={t("flash.revealAria")}>
              {hasPlayedLine && (
                <button
                  type="button"
                  className={`move-toggle move-played${reveal === "played" ? " is-on" : ""}`}
                  onClick={() => show("played")}
                >
                  {t("flash.myMove")}
                </button>
              )}
              <button
                type="button"
                className={`move-toggle move-best${reveal === "best" ? " is-on" : ""}`}
                onClick={() => show("best")}
              >
                {t("flash.bestMove")}
              </button>
            </div>
            {reveal && line.length > 0 && (
              <MoveNav ply={ply} min={0} max={line.length} onChange={setPly} />
            )}
          </div>
        )}

        {gradeOk ? (
          <div className="flash-graded" role="status">
            <p className="flash-graded-msg">{gradeOk}</p>
            {gradeWhen && <p className="flash-graded-explain">{t("flash.gradedExplain", { when: gradeWhen })}</p>}
            <div className="actions flash-tertiary">
              {onNext ? (
                <button type="button" className="home-cta home-cta-primary" onClick={onNext}>
                  {t("flash.nextCard")}
                </button>
              ) : (
                <Link className="home-cta home-cta-primary" to="/cards/browse">
                  {t("nav.yourCards")}
                </Link>
              )}
              {onNext && (
                <Link className="ghost" to="/cards/browse">
                  {t("nav.yourCards")}
                </Link>
              )}
              {!onNext && (
                <button type="button" className="ghost" onClick={() => setGradeOk(null)}>
                  {t("flash.gradeAgain")}
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {!exploring && (
              <div className="grade-actions" role="group" aria-label={t("flash.gradeAria")}>
                {gradeButtons.map((btn) => (
                  <button
                    key={btn.grade}
                    type="button"
                    className={btn.className}
                    disabled={grading}
                    title={t("flash.shortcut", { key: btn.key })}
                    aria-keyshortcuts={btn.key}
                    onClick={() => void submitGrade(btn.grade)}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            )}

            <div className="actions flash-tertiary">
              <button type="button" className="ghost" disabled={exploring} onClick={flipCard}>
                {side === "front" ? t("flash.flipCard") : t("flash.flipFront")}
              </button>
              {onNext && (
                <button type="button" className="ghost" disabled={grading || exploring} onClick={onNext}>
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
                    <button
                      type="button"
                      role="menuitem"
                      className="ghost"
                      disabled={!hasFen}
                      title={t("flash.titleAnalyze")}
                      onClick={() => {
                        setMoreOpen(false);
                        openAnalyze(exploring ? exploreFen : undefined);
                      }}
                    >
                      {t("flash.analyze")}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="ghost"
                      disabled={!hasFen}
                      title={t("flash.titleTryMoves")}
                      onClick={() => {
                        setMoreOpen(false);
                        if (exploring) stopExplore();
                        else startExplore();
                      }}
                    >
                      {exploring ? t("flash.exitTryMoves") : t("flash.tryMoves")}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="ghost"
                      disabled={!hasFen}
                      title={t("flash.titlePlay")}
                      onClick={() => {
                        setMoreOpen(false);
                        openPlay();
                      }}
                    >
                      {t("flash.playComputer")}
                    </button>
                    <Link
                      role="menuitem"
                      className="ghost"
                      to={`/cards/edit/${card.id}`}
                      onClick={() => setMoreOpen(false)}
                    >
                      {t("flash.editCard")}
                    </Link>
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
