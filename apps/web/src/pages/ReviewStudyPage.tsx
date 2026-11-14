import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ReviewCard } from "../components/ReviewCard";
import { getCard, listDue, parseStudyLimit, type Card } from "../lib/api";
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

  useEffect(() => {
    const update = () => setBoardWidth(Math.min(360, Math.max(260, window.innerWidth - 72)));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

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
        <p className="hint">Loading cards…</p>
      </div>
    );
  }

  const empty = (done || !card) && !error;
  const emptyTitle = cardId
    ? "Card not found"
    : finished
      ? "That's the set"
      : tag
        ? "Nothing due in this deck"
        : "Nothing to review";
  const emptyHint = cardId
    ? "That card is no longer available."
    : finished
      ? "Graded cards are scheduled for later. Study again anytime."
      : includeNotDue
        ? tag
          ? "No cards in this deck right now."
          : "No review cards in your library yet."
        : tag
          ? "Nothing due. Study again anytime."
          : "No review cards are waiting. Study again anytime, or import more games.";

  return (
    <div className="page study-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/gym">
            ← Gym
          </Link>
          <p className="brand">Gym · Review{includeNotDue ? " · again" : ""}</p>
          <h1>{cardId ? "Card" : deckTitle ? `Review · ${deckTitle}` : "Review"}</h1>
          {!empty && (
            <p className="lede">
              Flip the card, check the answer, then rate how well you remembered (Missed / Partly /
              Got it). That schedules when this card comes back.
            </p>
          )}
          {empty && <p className="lede">{emptyHint}</p>}
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      {empty && (
        <section className="shell-panel">
          <h2>{emptyTitle}</h2>
          <div className="actions">
            {cardId ? (
              <Link className="button-link" to="/gym">
                Back to Gym
              </Link>
            ) : finished ? (
              <>
                <Link className="button-link" to="/gym">
                  Back to Gym
                </Link>
                {!includeNotDue && (
                  <Link className="button-link ghost-link" to={againHref}>
                    Study again
                  </Link>
                )}
              </>
            ) : !includeNotDue ? (
              <>
                <Link className="button-link" to={againHref}>
                  Study again
                </Link>
                <Link className="button-link ghost-link" to={tag ? "/cards/decks" : "/cards/upload"}>
                  {tag ? "Browse decks" : "Import games"}
                </Link>
              </>
            ) : tag ? (
              <>
                <Link className="button-link" to="/cards/decks">
                  Browse decks
                </Link>
                <Link className="button-link ghost-link" to="/gym">
                  Back to Gym
                </Link>
              </>
            ) : (
              <>
                <Link className="button-link" to="/cards/upload">
                  Import games
                </Link>
                <Link className="button-link ghost-link" to="/gym">
                  Back to Gym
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
              Move {card.move_number}
              {card.side_to_move === "b" ? "…" : "."} · {card.white ?? "?"} vs {card.black ?? "?"}
            </p>
          )}
          <ReviewCard card={card} boardWidth={boardWidth} onNext={cardId ? undefined : onNext} />
        </div>
      )}
    </div>
  );
}
