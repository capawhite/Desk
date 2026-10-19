import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CardTile } from "../components/CardTile";
import { deleteCard, getHealth, listCards, type Card } from "../lib/api";
import { playSwish } from "../lib/swish";

const PHASES = ["opening", "middlegame", "endgame"] as const;
const SEVERITIES = ["brilliant", "excellent", "good", "blunder", "mistake", "inaccuracy"] as const;
const PHASE_ORDER = ["opening", "middlegame", "endgame"];

type SortKey = "deck" | "swing" | "move" | "phase";

function phaseOf(card: Card): string {
  return PHASES.find((phase) => card.tags.includes(phase)) ?? "";
}

function labelTag(tag: string): string {
  const known: Record<string, string> = {
    opening: "Opening",
    middlegame: "Middlegame",
    endgame: "Endgame",
    missed_win: "Missed win",
    missed_mate: "Missed mate",
    only_move_ish: "Only move",
    defensiveMove: "Defensive",
    quietMove: "Quiet",
    queenEndgame: "Queen endgame",
  };
  if (known[tag]) return known[tag];
  const spaced = tag.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function rank(order: string[], value: string): number {
  const index = order.indexOf(value);
  return index === -1 ? order.length : index;
}

export function BrowserPage() {
  const [params] = useSearchParams();
  const jobFilter = params.get("job") ?? undefined;
  const deckFilter = params.get("deck") ?? undefined;
  const [cards, setCards] = useState<Card[]>([]);
  const [phase, setPhase] = useState("");
  const [severity, setSeverity] = useState("");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState<SortKey>("deck");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [shareStep, setShareStep] = useState<"ask" | "sent" | null>(null);

  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((health) => {
        if (!cancelled && health.status !== "ok") {
          setError("The study server is offline. Start it, then refresh this page.");
        }
      })
      .catch(() => {
        if (!cancelled) setError("The study server is offline. Start it, then refresh this page.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listCards({ job_id: jobFilter, deck_id: deckFilter })
      .then((res) => {
        if (!cancelled) setCards(res.data);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [jobFilter, deckFilter]);

  const tacticTags = useMemo(() => {
    const tags = new Set<string>();
    for (const card of cards) {
      for (const item of card.tags) {
        if (!PHASES.includes(item as (typeof PHASES)[number]) && !SEVERITIES.includes(item as (typeof SEVERITIES)[number])) {
          tags.add(item);
        }
      }
    }
    return [...tags].sort((a, b) => labelTag(a).localeCompare(labelTag(b)));
  }, [cards]);

  const visible = useMemo(() => {
    const filtered = cards.filter((card) => {
      if (phase && phaseOf(card) !== phase) return false;
      if (severity && card.severity !== severity) return false;
      if (tag && !card.tags.includes(tag)) return false;
      return true;
    });
    const indexed = filtered.map((card, index) => ({ card, index }));
    indexed.sort((a, b) => {
      if (sort === "swing") return (b.card.winpct_loss ?? 0) - (a.card.winpct_loss ?? 0);
      if (sort === "move") return a.card.move_number - b.card.move_number;
      if (sort === "phase") return rank(PHASE_ORDER, phaseOf(a.card)) - rank(PHASE_ORDER, phaseOf(b.card));
      return a.index - b.index;
    });
    return indexed.map((item) => item.card);
  }, [cards, phase, severity, tag, sort]);

  function toggleShareMode() {
    setSharing((on) => !on);
    setPicked([]);
    setShareStep(null);
  }

  function togglePicked(id: string) {
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function confirmShare() {
    playSwish();
    setShareStep("sent");
    window.setTimeout(() => {
      setShareStep(null);
      setSharing(false);
      setPicked([]);
    }, 2200);
  }

  async function onDelete(id: string) {
    if (!window.confirm("Delete this card?")) return;
    try {
      await deleteCard(id);
      setCards((prev) => prev.filter((c) => c.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="page browse-page">
      <header className="topbar browse-head">
        <div>
          <h1>Library</h1>
          <p className="lede">
            {sharing
              ? "Tick the cards to send, then share them."
              : "Click a card to flip it. The same demo cards are always here."}
          </p>
          <p className="page-more">
            <Link to="/cards/decks">Decks</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/cards/create">Create card</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/cards/stats">Stats</Link>
          </p>
        </div>
        <div className="actions">
          <button type="button" className={sharing ? "ghost" : ""} onClick={toggleShareMode}>
            {sharing ? "Cancel share" : "Share"}
          </button>
          {sharing && (
            <button type="button" disabled={picked.length === 0} onClick={() => setShareStep("ask")}>
              Share {picked.length === 1 ? "1 card" : `${picked.length} cards`}
            </button>
          )}
        </div>
      </header>

      <div className="filter-row">
        <label className="field inline">
          Phase
          <select value={phase} onChange={(e) => setPhase(e.target.value)}>
            <option value="">All</option>
            {PHASES.map((item) => (
              <option key={item} value={item}>
                {labelTag(item)}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          Tag
          <select
            value={tag}
            onChange={(e) => setTag(e.target.value)}
          >
            <option value="">All</option>
            {tacticTags.map((item) => (
              <option key={item} value={item}>
                {labelTag(item)}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          Severity
          <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="">All</option>
            {SEVERITIES.map((item) => (
              <option key={item} value={item}>
                {labelTag(item)}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="deck">Deck order</option>
            <option value="swing">Biggest swing</option>
            <option value="move">Move number</option>
            <option value="phase">Phase</option>
          </select>
        </label>
        {!loading && <span className="hint filter-count">{visible.length} cards</span>}
        {jobFilter && <span className="hint">Filtered to job {jobFilter}</span>}
        {deckFilter && <span className="hint">Filtered to deck {deckFilter}</span>}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="hint">Loading…</p>}
      {!loading && visible.length === 0 && <p className="hint">No cards match these filters.</p>}

      <ul className="card-grid">
        {visible.map((c) => (
          <CardTile
            key={c.id}
            card={c}
            selected={picked.includes(c.id)}
            actions={
              <>
                {sharing && (
                  <label className="share-check">
                    <input
                      type="checkbox"
                      checked={picked.includes(c.id)}
                      onChange={() => togglePicked(c.id)}
                    />
                    Share
                  </label>
                )}
                <Link to={`/cards/view/${c.id}`}>Open</Link>
                <Link to={`/cards/edit/${c.id}`}>Edit</Link>
                <button type="button" onClick={() => onDelete(c.id)}>
                  Delete
                </button>
              </>
            }
          />
        ))}
      </ul>

      {shareStep && (
        <div className="share-scrim" role="dialog" aria-modal="true" aria-labelledby="share-title">
          <div className={`share-window${shareStep === "sent" ? " is-sent" : ""}`}>
            <div className="share-titlebar">
              <span>Share cards</span>
              <span className="share-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
            {shareStep === "ask" ? (
              <div className="share-body">
                <p id="share-title">Share my cards with Joe Doe?</p>
                <p className="hint">
                  {picked.length === 1 ? "1 card" : `${picked.length} cards`}, just for this demo.
                </p>
                <div className="actions">
                  <button type="button" onClick={confirmShare}>
                    Yes
                  </button>
                  <button type="button" className="ghost" onClick={() => setShareStep(null)}>
                    No
                  </button>
                </div>
              </div>
            ) : (
              <div className="share-body share-sent">
                <p id="share-title" className="share-whoosh">
                  Whoosh
                </p>
                <p>Joe Doe has your cards.</p>
                <div className="share-streaks" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
