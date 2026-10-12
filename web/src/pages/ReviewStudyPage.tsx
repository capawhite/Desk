import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ReviewCard } from "../components/ReviewCard";
import { getCard, listDue, type Card } from "../lib/api";

export function ReviewStudyPage() {
  const { cardId } = useParams();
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
        const res = await listDue({ mode: "review" });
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
  }, [cardId]);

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

  const backTo = cardId ? "/cards/browse" : "/cards";

  return (
    <div className="page study-page">
      <header className="topbar">
        <div>
          <Link className="back" to={backTo}>
            {cardId ? "← Browse" : "← Cards home"}
          </Link>
          <p className="brand">Game Review Cards</p>
          <h1>{cardId ? "Card" : "Review"}</h1>
          <p className="lede">Click the card to flip it. My move and Best move show the move on the board.</p>
        </div>
        {!cardId && (
          <button type="button" className="ghost" onClick={() => void load()}>
            Refresh due
          </button>
        )}
      </header>

      {error && <p className="error">{error}</p>}

      {(done || !card) && !error && (
        <section className="shell-panel">
          <h2>{cardId ? "Card not found" : finished ? "That's the set" : "Nothing to review"}</h2>
          <p className="hint">
            {cardId
              ? "That card is no longer available."
              : finished
                ? "Go through them again whenever you want. The same cards stay in the pile."
                : "No review cards are waiting right now. Add games, or come back when some are due."}
          </p>
          <div className="actions">
            {!cardId && (
              <button type="button" onClick={() => void load()}>
                Review again
              </button>
            )}
            <Link className="button-link" to="/cards/upload">
              Add games
            </Link>
            <Link className="button-link ghost-link" to="/cards/browse">
              Browse cards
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
