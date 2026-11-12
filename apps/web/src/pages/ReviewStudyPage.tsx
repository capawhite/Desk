import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ReviewCard } from "../components/ReviewCard";
import { getCard, listDue, parseStudyLimit, type Card } from "../lib/api";
import { practiceDeckTitle } from "../lib/practiceDecks";

export function ReviewStudyPage() {
  const { cardId } = useParams();
  const [searchParams] = useSearchParams();
  const tag = searchParams.get("tag")?.trim() || undefined;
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
        const res = await listDue({ mode: "review", tag, limit });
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
  }, [cardId, tag, limit]);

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

  return (
    <div className="page study-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/">
            ← Today
          </Link>
          <p className="brand">Drill · Review</p>
          <h1>{cardId ? "Card" : deckTitle ? `Review · ${deckTitle}` : "Review"}</h1>
          <p className="lede">
            Flip the card, check the answer, then rate how well you remembered (Missed / Partly /
            Got it). That schedules when this card comes back.
          </p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      {(done || !card) && !error && (
        <section className="shell-panel">
          <h2>{cardId ? "Card not found" : finished ? "That's the set" : "Nothing to review"}</h2>
          <p className="hint">
            {cardId
              ? "That card is no longer available."
              : finished
                ? "Graded cards are scheduled for later. Come back to Today when they're due again — or Learn a lesson and save new positions."
                : tag
                  ? "No cards in this deck right now. Pick another deck, or open your Library."
                  : "No review cards are waiting. Import games, learn a lesson and save positions, or come back when some are due."}
          </p>
          <div className="actions">
            {!cardId && (
              <button type="button" onClick={() => void load()}>
                Review again
              </button>
            )}
            <Link className="button-link" to="/">
              Today
            </Link>
            <Link className="button-link" to="/lessons">
              Learn
            </Link>
            {tag ? (
              <Link className="button-link" to="/cards/decks">
                Decks
              </Link>
            ) : (
              <Link className="button-link" to="/cards/upload">
                Import games
              </Link>
            )}
            <Link className="button-link ghost-link" to="/cards/practice">
              Find the move
            </Link>
            <Link className="button-link ghost-link" to="/puzzles">
              Puzzles
            </Link>
            <Link className="button-link ghost-link" to="/cards/browse">
              Library
            </Link>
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
