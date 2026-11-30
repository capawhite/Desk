import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ReviewCard } from "../components/ReviewCard";
import { useT } from "../i18n";
import { getCard, listDue, parseStudyLimit, type Card } from "../lib/api";
import { watchBoardWidth } from "../lib/fitBoardWidth";
import { practiceDeckTitle } from "../lib/practiceDecks";

function studyAgainHref(tag: string | undefined, limit: number | undefined): string {
  const params = new URLSearchParams();
  if (tag) params.set("tag", tag);
  params.set("all", "1");
  if (limit != null) params.set("limit", String(limit));
  const q = params.toString();
  return q ? `/cards/review?${q}` : "/cards/review?all=1";
}

export function ReviewStudyPage() {
  const t = useT();
  const { cardId } = useParams();
  const [searchParams] = useSearchParams();
  const tag = searchParams.get("tag")?.trim() || undefined;
  const includeNotDue = searchParams.get("all") === "1";
  const limit = parseStudyLimit(searchParams.get("limit"));
  const deckTitle = tag ? practiceDeckTitle(tag) : null;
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
      } else {
        const res = await listDue({
          mode: "review",
          tag,
          limit,
          include_not_due: includeNotDue,
        });
        setQueue(res.data);
        if (res.data.length === 0) setDone(true);
      }
      setIndex(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setQueue([]);
    } finally {
      setLoading(false);
    }
  }, [cardId, tag, limit, includeNotDue]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () =>
      watchBoardWidth(setBoardWidth, {
        max: 380,
        min: 240,
        widthPad: 72,
        // Nav + topbar/lede + progress + face chrome + grades + Flip/More + gaps
        heightChrome: 520,
      }),
    [],
  );

  const card = queue[index] ?? null;
  const againHref = useMemo(() => studyAgainHref(tag, limit), [tag, limit]);

  function onNext() {
    const next = index + 1;
    if (next >= queue.length) {
      setFinished(true);
      setDone(true);
      setQueue([]);
      setIndex(0);
      return;
    }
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
          <p className="brand">{includeNotDue ? t("review.brandAgain") : t("review.brand")}</p>
          <h1>
            {cardId
              ? t("review.titleCard")
              : deckTitle
                ? t("review.titleDeck", { deck: deckTitle })
                : t("review.title")}
          </h1>
          {!empty && <p className="lede">{t("review.lead")}</p>}
          {empty && <p className="lede">{emptyHint}</p>}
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
                    ? t("common.studyThemeAgain", { deck: themeName })
                    : t("common.studyAgain")}
                </Link>
              </>
            ) : !includeNotDue ? (
              <>
                <Link className="button-link" to={againHref}>
                  {t("common.studyAgain")}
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
          <ReviewCard card={card} boardWidth={boardWidth} onNext={cardId ? undefined : onNext} />
        </div>
      )}
    </div>
  );
}
