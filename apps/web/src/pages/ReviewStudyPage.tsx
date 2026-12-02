import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ReviewCard } from "../components/ReviewCard";
import { useT } from "../i18n";
import { getCard, listDue, parseStudyLimit, type Card } from "../lib/api";
import { watchBoardWidth } from "../lib/fitBoardWidth";
import { GYM_REVIEW_BOARD_FIT } from "../lib/gymBoardFit";
import { practiceDeckTitle } from "../lib/practiceDecks";
import { playSfx } from "../lib/sfx/soundBus";
import {
  clearReviewResume,
  readReviewResume,
  stashReviewResume,
  type ReviewResume,
} from "../lib/studyResume";

function studyAgainHref(tag: string | undefined, limit: number | undefined): string {
  const params = new URLSearchParams();
  if (tag) params.set("tag", tag);
  params.set("all", "1");
  if (limit != null) params.set("limit", String(limit));
  const q = params.toString();
  return q ? `/cards/review?${q}` : "/cards/review?all=1";
}

function resumeMatchesFilters(
  resume: ReviewResume | null,
  tag: string | undefined,
  limit: number | undefined,
  includeNotDue: boolean,
): boolean {
  if (!resume) return false;
  const resumeTag = resume.tag?.trim() || undefined;
  const resumeLimit = resume.limit ?? undefined;
  return resumeTag === tag && resumeLimit === limit && resume.all === includeNotDue;
}

export function ReviewStudyPage() {
  const t = useT();
  const { cardId } = useParams();
  const [searchParams] = useSearchParams();
  const tag = searchParams.get("tag")?.trim() || undefined;
  const includeNotDue = searchParams.get("all") === "1";
  const limit = parseStudyLimit(searchParams.get("limit"));
  const resumeId = searchParams.get("resume")?.trim() || undefined;
  const deckTitle = tag ? practiceDeckTitle(tag, t) : null;
  const [queue, setQueue] = useState<Card[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [finished, setFinished] = useState(false);
  const [boardWidth, setBoardWidth] = useState(360);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setDone(false);
    setFinished(false);
    try {
      if (cardId) {
        const card = await getCard(cardId);
        setQueue([card]);
        setIndex(0);
        clearReviewResume();
        return;
      }

      const resume = readReviewResume();
      // Prefer the stashed queue: grading updates due_at, so a fresh listDue
      // often omits the card the user just left for Analyze/Play.
      if (
        resumeId &&
        resume &&
        resume.cardId === resumeId &&
        resumeMatchesFilters(resume, tag, limit, includeNotDue) &&
        resume.queue.length > 0
      ) {
        const resumeIdx = resume.queue.findIndex((c) => c.id === resume.cardId);
        const useIdx =
          resumeIdx >= 0
            ? resumeIdx
            : Math.min(Math.max(0, resume.index), resume.queue.length - 1);
        setQueue(resume.queue);
        setIndex(useIdx);
        return;
      }

      if (!resumeId) clearReviewResume();

      const res = await listDue({
        mode: "review",
        tag,
        limit,
        include_not_due: includeNotDue,
      });
      setQueue(res.data);
      setIndex(0);
      if (res.data.length === 0) setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setQueue([]);
      setIndex(0);
    } finally {
      setLoading(false);
    }
  }, [cardId, tag, limit, includeNotDue, resumeId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () =>
      watchBoardWidth(setBoardWidth, GYM_REVIEW_BOARD_FIT),
    [],
  );

  const card = queue[index] ?? null;
  const againHref = useMemo(() => studyAgainHref(tag, limit), [tag, limit]);

  const analyzeReturnTo = useMemo(() => {
    if (cardId) return `/cards/view/${cardId}`;
    if (!card) return "/cards/review";
    const params = new URLSearchParams();
    if (tag) params.set("tag", tag);
    if (includeNotDue) params.set("all", "1");
    if (limit != null) params.set("limit", String(limit));
    params.set("resume", card.id);
    return `/cards/review?${params.toString()}`;
  }, [cardId, card, tag, includeNotDue, limit]);

  useEffect(() => {
    if (cardId || !card || queue.length === 0) return;
    stashReviewResume({
      tag,
      limit: limit ?? null,
      all: includeNotDue,
      cardId: card.id,
      index,
      queue,
    });
  }, [cardId, card, tag, limit, includeNotDue, index, queue]);

  function onNext() {
    clearReviewResume();
    const next = index + 1;
    if (next >= queue.length) {
      setFinished(true);
      setDone(true);
      setQueue([]);
      setIndex(0);
      playSfx("correct");
      return;
    }
    playSfx("next");
    setIndex(next);
  }

  if (loading) {
    return (
      <div className="page">
        <p className="hint">{t("review.loading")}</p>
      </div>
    );
  }

  const empty = (done || !card) && !error;
  const themeName = deckTitle ?? tag ?? "";
  const emptyTitle = cardId
    ? t("review.emptyNotFound")
    : finished && themeName
      ? t("review.emptyFinishedTheme", { deck: themeName })
      : finished
        ? t("review.emptyFinished")
        : tag
          ? t("review.emptyDeck")
          : t("review.emptyNone");
  const emptyHint = cardId
    ? t("review.hintNotFound")
    : finished && themeName
      ? t("review.hintFinishedTheme", { deck: themeName })
      : finished
        ? t("review.hintFinished")
        : includeNotDue
          ? tag
            ? t("review.hintDeckEmpty")
            : t("review.hintLibraryEmpty")
          : tag
            ? t("review.hintDeckNotDue")
            : t("review.hintNotDue");

  return (
    <div className="page study-page">
      <header className="topbar">
        <div>
          <Link className="back" to={cardId ? "/cards/browse" : "/gym"}>
            {cardId ? t("common.backCards") : t("common.backGym")}
          </Link>
          <h1>
            {cardId
              ? t("review.titleCard")
              : deckTitle
                ? t("review.titleDeck", { deck: deckTitle })
                : includeNotDue
                  ? t("review.titleAgain")
                  : t("review.title")}
          </h1>
          {empty ? <p className="lede">{emptyHint}</p> : null}
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      {empty && (
        <section className="shell-panel">
          <h2>{emptyTitle}</h2>
          <div className="actions">
            {cardId ? (
              <Link className="button-link" to="/cards/browse">
                {t("nav.yourCards")}
              </Link>
            ) : finished ? (
              <>
                <Link className="button-link" to="/gym">
                  {t("common.moreThemes")}
                </Link>
                <Link className="button-link ghost-link" to={againHref}>
                  {themeName
                    ? t("common.practiceRestingTheme", { deck: themeName })
                    : t("common.practiceResting")}
                </Link>
              </>
            ) : !includeNotDue ? (
              <>
                <Link className="button-link" to={againHref}>
                  {themeName
                    ? t("common.practiceRestingTheme", { deck: themeName })
                    : t("common.practiceResting")}
                </Link>
                <Link className="button-link ghost-link" to="/gym">
                  {t("common.moreThemes")}
                </Link>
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
        <div className="flash-study">
          {!cardId && (
            <p className="study-progress">
              {index + 1} / {queue.length}
            </p>
          )}
          {cardId && (card.white || card.black) && (
            <p className="study-progress">
              {t("review.moveMeta", {
                move: card.move_number,
                suffix: card.side_to_move === "b" ? "…" : ".",
                white: card.white ?? "?",
                black: card.black ?? "?",
              })}
            </p>
          )}
          <ReviewCard
            card={card}
            boardWidth={boardWidth}
            onNext={cardId ? undefined : onNext}
            returnTo={analyzeReturnTo}
          />
        </div>
      )}
    </div>
  );
}
