import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { MoveNav } from "../components/MoveNav";
import { useT } from "../i18n";
import {
  evaluateMove,
  formatEngineScore,
  listDue,
  parseStudyLimit,
  type Card,
  type EvaluateResult,
} from "../lib/api";
import { stashAnalyzeHandoff } from "../lib/analyzeHandoff";
import { displayTags, formatTagLabel } from "../lib/cardTags";
import { watchBoardWidth } from "../lib/fitBoardWidth";
import { GYM_TEST_BOARD_FIT } from "../lib/gymBoardFit";
import { practiceDeckTitle } from "../lib/practiceDecks";
import { stashPlayHandoff } from "../lib/playHandoff";
import {
  clearTestResume,
  readTestResume,
  stashTestResume,
  type TestResume,
} from "../lib/studyResume";
import { playBoardPly, playSfx } from "../lib/sfx/soundBus";
import { fenAfterUci, lastMoveSquares, plyFlags, uciLineToNumberedParts, uciLineToSan, uciToArrow } from "../lib/uci";

type Phase = "play" | "result";

function isCorrect(classification: EvaluateResult["classification"]): boolean {
  // Stored-line grade only (EQUIVALENT no longer assigned without engine).
  return classification === "BEST";
}

function localClassification(
  card: Card,
  uci: string,
): EvaluateResult["classification"] {
  const attempt = uci.trim().toLowerCase();
  const best = card.best_line[0]?.toLowerCase();
  const played = card.played_line[0]?.toLowerCase();
  if (best && attempt === best) return "BEST";
  if (played && attempt === played) return "REPEATED_MISTAKE";
  return "NEW_MOVE";
}

function resumeMatchesTest(
  resume: TestResume | null,
  tag: string | undefined,
  limit: number | undefined,
): boolean {
  if (!resume) return false;
  const resumeTag = resume.tag?.trim() || undefined;
  const resumeLimit = resume.limit ?? undefined;
  return resumeTag === tag && resumeLimit === limit;
}

export function ImproveStudyPage() {
  const t = useT();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tag = searchParams.get("tag")?.trim() || undefined;
  const limit = parseStudyLimit(searchParams.get("limit"));
  const deckTitle = tag ? practiceDeckTitle(tag, t) : null;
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
  const [wrongHint, setWrongHint] = useState(false);
  const pendingResumeRef = useRef<TestResume | null>(null);

  const resumeId = searchParams.get("resume")?.trim() || undefined;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setDone(false);
    setFinished(false);
    try {
      const resume = readTestResume();
      // Prefer the stashed queue: a correct answer updates due_at, so a fresh
      // listDue often omits the card the user just left for Analyze/Play.
      if (
        resumeId &&
        resume &&
        resume.cardId === resumeId &&
        resumeMatchesTest(resume, tag, limit) &&
        resume.queue.length > 0
      ) {
        const resumeIdx = resume.queue.findIndex((c) => c.id === resume.cardId);
        const useIdx =
          resumeIdx >= 0
            ? resumeIdx
            : Math.min(Math.max(0, resume.index), resume.queue.length - 1);
        pendingResumeRef.current = resume;
        setQueue(resume.queue);
        setIndex(useIdx);
        return;
      }

      if (!resumeId) clearTestResume();

      const res = await listDue({ mode: "all", tag, limit });
      setQueue(res.data);
      pendingResumeRef.current = null;
      setIndex(0);
      setPhase("play");
      setResult(null);
      setAttemptUci(null);
      setShowBest(false);
      setBestStep(1);
      setWrongHint(false);
      if (res.data.length === 0) setDone(true);
      else {
        setPositionFen(res.data[0].fen);
        setAnnotation(res.data[0].annotation_text ?? "");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      pendingResumeRef.current = null;
    } finally {
      setLoading(false);
    }
  }, [tag, limit, resumeId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () =>
      watchBoardWidth(setBoardWidth, GYM_TEST_BOARD_FIT),
    [],
  );

  const card = queue[index] ?? null;

  useEffect(() => {
    if (!card) return;
    const pending = pendingResumeRef.current;
    if (pending && pending.cardId === card.id) {
      pendingResumeRef.current = null;
      setPhase(pending.phase);
      setPositionFen(pending.positionFen || card.fen);
      setAttemptUci(pending.attemptUci);
      setResult(pending.result);
      setShowBest(pending.showBest);
      setBestStep(pending.bestStep || 1);
      setWrongHint(pending.wrongHint);
      setAnnotation(pending.annotation || card.annotation_text || "");
      return;
    }
    setPhase("play");
    setPositionFen(card.fen);
    setAttemptUci(null);
    setResult(null);
    setShowBest(false);
    setBestStep(1);
    setWrongHint(false);
    setAnnotation(card.annotation_text ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id]);

  const orientation = card?.side_to_move === "b" ? "black" : "white";
  const correct = result ? isCorrect(result.classification) : false;

  const displayFen = useMemo(() => {
    if (!card) return positionFen;
    if (phase === "play") return positionFen;
    if (correct && showBest) {
      const n = Math.max(0, Math.min(bestStep, card.best_line.length));
      return fenAfterUci(card.fen, card.best_line.slice(0, n));
    }
    return positionFen;
  }, [card, phase, correct, showBest, bestStep, positionFen]);

  const arrows = useMemo(() => {
    if (!card || phase !== "result") return undefined;
    if (correct && showBest && bestStep > 0) {
      const a = uciToArrow(card.best_line[bestStep - 1], "rgba(212, 168, 92, 0.9)");
      return a ? [a] : undefined;
    }
    if (attemptUci) {
      const a = uciToArrow(attemptUci, "rgba(255, 228, 158, 0.9)");
      return a ? [a] : undefined;
    }
    return undefined;
  }, [card, phase, correct, showBest, bestStep, attemptUci]);

  const squareStyles = useMemo(() => {
    if (phase !== "result") return undefined;
    const uci =
      correct && showBest && card && bestStep > 0 ? card.best_line[bestStep - 1] : attemptUci ?? undefined;
    const sq = lastMoveSquares(uci ?? undefined);
    if (!sq) return undefined;
    return {
      [sq.from]: { background: "rgba(255, 228, 158, 0.45)" },
      [sq.to]: { background: "rgba(255, 228, 158, 0.65)" },
    };
  }, [phase, correct, showBest, card, bestStep, attemptUci]);

  const bestLineParts = useMemo(() => {
    if (!card?.best_line?.length) return [];
    return uciLineToNumberedParts(card.fen, card.best_line);
  }, [card]);

  const testAgainHref = useMemo(() => {
    const params = new URLSearchParams();
    if (tag) params.set("tag", tag);
    if (limit != null) params.set("limit", String(limit));
    const q = params.toString();
    return q ? `/cards/test?${q}` : "/cards/test";
  }, [tag, limit]);

  const testReturnHref = useCallback(
    (resumeCardId: string) => {
      const params = new URLSearchParams();
      if (tag) params.set("tag", tag);
      if (limit != null) params.set("limit", String(limit));
      params.set("resume", resumeCardId);
      return `/cards/test?${params.toString()}`;
    },
    [tag, limit],
  );

  const reviewThemeHref = useMemo(() => {
    if (!tag) return "/cards/review";
    return `/cards/review?tag=${encodeURIComponent(tag)}`;
  }, [tag]);

  const cardTitle = useCallback(() => {
    if (!card) return null;
    const tags = displayTags(card.tags);
    if (tags[0]) return formatTagLabel(tags[0], t);
    return deckTitle ?? t("test.title");
  }, [card, deckTitle, t]);

  async function submitUci(uci: string, fenAfter: string) {
    if (!card || busy) return;
    setBusy(true);
    setError(null);
    // Grade against the card's stored best_line — no engine wait.
    const classification = localClassification(card, uci);
    const localResult: EvaluateResult = {
      classification,
      uci,
      best_uci: card.best_line[0] ?? null,
      played_uci: card.played_line[0] ?? null,
      winpct_after_attempt: classification === "BEST" ? card.winpct_after_best ?? null : null,
      winpct_after_best: card.winpct_after_best ?? null,
      from_cache: false,
      engine: false,
      card,
      due_at: card.due_at ?? null,
      preferred_mode: card.preferred_mode,
      repeated_mistake_count: card.repeated_mistake_count,
      line_scores: [],
    };
    try {
      if (isCorrect(classification)) {
        setWrongHint(false);
        setAttemptUci(uci);
        setResult(localResult);
        setPhase("result");
        setPositionFen(fenAfter);
        playSfx("correct");
        if (card.best_line.length > 0) {
          setShowBest(true);
          setBestStep(1);
        } else {
          setShowBest(false);
          setBestStep(1);
        }
      } else {
        // Soft fail: put pieces back, ask to try again.
        setResult(null);
        setAttemptUci(null);
        setShowBest(false);
        setBestStep(1);
        setPositionFen(card.fen);
        setPhase("play");
        setWrongHint(true);
        playSfx("wrong");
      }
      // Persist in the background (annotation / counters); grading already done.
      void evaluateMove(card.id, uci, annotation).catch(() => {
        /* non-blocking */
      });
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
    if (!move) {
      playSfx("illegal");
      return false;
    }
    const uci = move.from + move.to + (move.promotion ?? "");
    const flags = plyFlags(card.fen, uci);
    playBoardPly({ capture: flags.capture, check: flags.check });
    setAttemptUci(uci);
    setPositionFen(game.fen());
    void submitUci(uci, game.fen());
    return true;
  }

  function goNext() {
    clearTestResume();
    const next = index + 1;
    if (next >= queue.length) {
      setFinished(true);
      setDone(true);
      setQueue([]);
      setIndex(0);
      playSfx("correct");
    } else {
      playSfx("next");
      setIndex(next);
    }
  }

  function stashCurrentTestResume() {
    if (!card) return;
    stashTestResume({
      tag,
      limit: limit ?? null,
      cardId: card.id,
      index,
      queue,
      phase,
      attemptUci,
      result,
      positionFen,
      showBest,
      bestStep,
      annotation,
      wrongHint,
    });
  }

  function openAnalyze() {
    if (!card) return;
    const fen = displayFen?.trim();
    if (!fen || fen === "start") return;
    const best = (card.best_line ?? []).find((u) => u && u.length >= 4) ?? null;
    stashCurrentTestResume();
    stashAnalyzeHandoff({
      fen,
      orientation,
      suggestedBestUci: fen === card.fen ? best : null,
      title: cardTitle(),
      returnTo: testReturnHref(card.id),
    });
    navigate("/analyze");
  }

  function openPlay() {
    if (!card?.fen?.trim()) return;
    stashCurrentTestResume();
    stashPlayHandoff({
      fen: card.fen,
      orientation,
      title: cardTitle(),
      returnTo: testReturnHref(card.id),
    });
    navigate("/play");
  }

  if (loading) {
    return (
      <div className="page">
        <p className="hint">{t("test.loading")}</p>
      </div>
    );
  }

  const empty = done || !card;
  const themeName = deckTitle ?? tag ?? "";
  const emptyTitle =
    finished && themeName
      ? t("test.emptyFinishedTheme", { deck: themeName })
      : finished
        ? t("test.emptyFinished")
        : tag
          ? t("test.emptyDeck")
          : t("test.emptyNone");
  const emptyHint =
    finished && themeName
      ? t("test.hintFinishedTheme", { deck: themeName })
      : finished
        ? t("test.hintFinished")
        : tag
          ? t("test.hintDeck")
          : t("test.hintNone");

  const progressLabel =
    phase === "play"
      ? wrongHint
        ? t("test.progressWrong", { current: index + 1, total: queue.length })
        : t("test.progressPlay", { current: index + 1, total: queue.length })
      : t("test.progressResult", { current: index + 1, total: queue.length });

  return (
    <div className="page study-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/gym">
            {t("common.backGym")}
          </Link>
          <h1>
            {deckTitle ? t("test.titleDeck", { deck: deckTitle }) : t("test.title")}
          </h1>
          {empty && !error ? <p className="lede">{emptyHint}</p> : null}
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
                  {t("common.moreThemes")}
                </Link>
                <Link className="button-link ghost-link" to={testAgainHref}>
                  {themeName
                    ? t("common.testThemeAgain", { deck: themeName })
                    : t("common.testAgain")}
                </Link>
                {tag ? (
                  <Link className="button-link ghost-link" to={reviewThemeHref}>
                    {t("common.reviewTheme")}
                  </Link>
                ) : null}
              </>
            ) : tag ? (
              <>
                <Link className="button-link" to="/gym">
                  {t("common.moreThemes")}
                </Link>
                <Link className="button-link ghost-link" to="/cards/upload">
                  {t("nav.importGames")}
                </Link>
              </>
            ) : (
              <>
                <Link className="button-link" to="/cards/upload">
                  {t("nav.importGames")}
                </Link>
                <Link className="button-link ghost-link" to="/gym">
                  {t("common.moreThemes")}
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
              animationDuration={correct && showBest ? 160 : 0}
            />
            <p className="study-progress">{progressLabel}</p>

            {phase === "result" && result && correct && bestLineParts.length > 0 && (
              <div className="study-line-dock">
                <p className="card-lines study-line-label">{t("test.winningLine")}</p>
                <p className="test-best-notation" aria-label={t("test.winningLine")}>
                  <code>
                    {bestLineParts.map((part, i) => (
                      <span
                        key={`${part.ply}-${part.text}`}
                        className={part.ply < bestStep ? "is-played" : "is-rest"}
                      >
                        {i > 0 ? " " : ""}
                        {part.text}
                      </span>
                    ))}
                  </code>
                </p>
                {result.line_scores?.[bestStep - 1] && (
                  <p className="engine-score">
                    {t("test.engine")}{" "}
                    <strong>{formatEngineScore(result.line_scores[bestStep - 1])}</strong>
                    {result.line_scores[bestStep - 1].winpct != null && (
                      <span className="engine-score-win">
                        {t("test.engineWin", {
                          pct: result.line_scores[bestStep - 1].winpct!.toFixed(0),
                        })}
                      </span>
                    )}
                  </p>
                )}
                <MoveNav
                  ply={bestStep}
                  min={0}
                  max={card.best_line.length}
                  onChange={setBestStep}
                />
              </div>
            )}
          </div>

          <div className="study-panel">
            {phase === "play" && (
              <>
                <h2>{wrongHint ? t("test.wrongTitle") : t("test.yourMove")}</h2>
                {wrongHint ? (
                  <p className="hint test-wrong-hint">{t("test.wrongHint")}</p>
                ) : (
                  <p className="hint">
                    {t("test.sideToMove", {
                      side: card.side_to_move === "b" ? t("common.black") : t("common.white"),
                      movePart: card.move_number
                        ? t("test.movePart", { move: card.move_number })
                        : "",
                    })}
                  </p>
                )}
                <label className="field">
                  {t("test.annotation")}
                  <textarea
                    rows={2}
                    value={annotation}
                    onChange={(e) => setAnnotation(e.target.value)}
                    disabled={busy}
                  />
                </label>
                {busy && <p className="hint">{t("test.evaluating")}</p>}
                {wrongHint && (
                  <div className="actions">
                    <button type="button" className="ghost" onClick={goNext} disabled={busy}>
                      {t("test.nextCard")}
                    </button>
                  </div>
                )}
              </>
            )}

            {phase === "result" && result && correct && (
              <>
                <h2>
                  {result.classification === "EQUIVALENT"
                    ? t("test.celebrateEquivalent")
                    : t("test.celebrate")}
                </h2>
                <p className="hint">
                  {result.classification === "EQUIVALENT"
                    ? t("test.celebrateEquivalentHint")
                    : t("test.celebrateHint")}
                </p>
                <p className="card-lines">
                  {t("test.youPlayed")}{" "}
                  <code>{uciLineToSan(card.fen, [result.uci]) || result.uci}</code>
                  {result.winpct_after_attempt != null && (
                    <span>{t("test.winPct", { pct: result.winpct_after_attempt.toFixed(0) })}</span>
                  )}
                </p>

                <div className="actions test-result-actions">
                  <button type="button" className="home-cta home-cta-primary" onClick={goNext}>
                    {t("test.nextCard")}
                  </button>
                  <button type="button" className="ghost" onClick={openAnalyze}>
                    {t("test.analyze")}
                  </button>
                  <button type="button" className="ghost" onClick={openPlay} title={t("test.playComputerHint")}>
                    {t("test.playComputer")}
                  </button>
                </div>
                <p className="hint test-play-hint">{t("test.playComputerHint")}</p>

                {card.annotation_text && (
                  <p className="hint">{t("test.note", { text: card.annotation_text })}</p>
                )}

                {(() => {
                  const tags = displayTags(card.tags);
                  if (!tags.length) return null;
                  return (
                    <div className="tag-row">
                      {tags.map((tagName) => (
                        <span key={tagName} className="tag">
                          {formatTagLabel(tagName, t)}
                        </span>
                      ))}
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
