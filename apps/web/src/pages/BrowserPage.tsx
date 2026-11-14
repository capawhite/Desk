import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CardTile } from "../components/CardTile";
import { clearPersonalCards, deleteCard, getHealth, listCards, type Card } from "../lib/api";
import {
  BROWSE_SOURCES,
  fromFilterValue,
  isCuratedSource,
  sourceBadge,
  sourceGroupHeading,
  sourceGroupKey,
  sourceModeBadge,
  sourceSortRank,
} from "../lib/cardSource";

const PHASES = ["opening", "middlegame", "endgame"] as const;
const SEVERITIES = ["brilliant", "excellent", "good", "blunder", "mistake", "inaccuracy"] as const;
const PHASE_ORDER = ["opening", "middlegame", "endgame"];
const PAGE_SIZE = 96;

type SortKey = "source" | "deck" | "swing" | "move" | "phase";
type Ownership = "" | "mine" | "curated";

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

type SourceSection = { key: string; heading: string; cards: Card[] };

export function BrowserPage() {
  const [params] = useSearchParams();
  const jobFilter = params.get("job") ?? undefined;
  const deckFilter = params.get("deck") ?? undefined;
  const [cards, setCards] = useState<Card[]>([]);
  const [total, setTotal] = useState(0);
  const [phase, setPhase] = useState("");
  const [severity, setSeverity] = useState("");
  const [tag, setTag] = useState("");
  const [source, setSource] = useState("");
  const [from, setFrom] = useState("");
  const [ownership, setOwnership] = useState<Ownership>("");
  const [sort, setSort] = useState<SortKey>("source");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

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

  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      const res = await listCards({
        job_id: jobFilter,
        deck_id: deckFilter,
        limit: PAGE_SIZE,
        offset,
      });
      setCards((prev) => (append ? [...prev, ...res.data] : res.data));
      setTotal(typeof res.total === "number" ? res.total : res.count);
    },
    [jobFilter, deckFilter],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setCards([]);
    setTotal(0);
    fetchPage(0, false)
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchPage, reloadToken]);

  async function loadMore() {
    setLoadingMore(true);
    setError(null);
    try {
      await fetchPage(cards.length, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingMore(false);
    }
  }

  async function onClearPersonal() {
    if (busy) return;
    const ok = window.confirm(
      "Clear all of your personal flashcards? Enabled curated packs stay available. This cannot be undone.",
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await clearPersonalCards();
      setReloadToken((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const fromOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of cards) {
      const value = fromFilterValue(card);
      if (value) map.set(value, value);
    }
    return [...map.keys()].sort((a, b) => a.localeCompare(b));
  }, [cards]);

  const tacticTags = useMemo(() => {
    const tags = new Set<string>();
    for (const card of cards) {
      for (const item of card.tags) {
        if (!PHASES.includes(item as (typeof PHASES)[number]) && !SEVERITIES.includes(item as (typeof SEVERITIES)[number])) {
          if (item.startsWith("lesson:")) continue;
          tags.add(item);
        }
      }
    }
    return [...tags].sort((a, b) => labelTag(a).localeCompare(labelTag(b)));
  }, [cards]);

  const visible = useMemo(() => {
    const filtered = cards.filter((card) => {
      if (ownership === "mine" && isCuratedSource(card.source)) return false;
      if (ownership === "curated" && !isCuratedSource(card.source)) return false;
      if (source) {
        if (source === "auto") {
          if (card.source !== "auto" && card.source !== "games") return false;
        } else if (card.source !== source) {
          return false;
        }
      }
      if (from && fromFilterValue(card) !== from) return false;
      if (phase && phaseOf(card) !== phase) return false;
      if (severity && card.severity !== severity) return false;
      if (tag && !card.tags.includes(tag)) return false;
      return true;
    });
    const indexed = filtered.map((card, index) => ({ card, index }));
    indexed.sort((a, b) => {
      if (sort === "source") {
        const ha = sourceGroupHeading(a.card);
        const hb = sourceGroupHeading(b.card);
        const byHeading = ha.localeCompare(hb);
        if (byHeading !== 0) return byHeading;
        const ra = sourceSortRank(a.card.source);
        const rb = sourceSortRank(b.card.source);
        if (ra !== rb) return ra - rb;
        return a.index - b.index;
      }
      if (sort === "swing") return (b.card.winpct_loss ?? 0) - (a.card.winpct_loss ?? 0);
      if (sort === "move") return a.card.move_number - b.card.move_number;
      if (sort === "phase") return rank(PHASE_ORDER, phaseOf(a.card)) - rank(PHASE_ORDER, phaseOf(b.card));
      return a.index - b.index;
    });
    return indexed.map((item) => item.card);
  }, [cards, phase, severity, tag, sort, source, ownership, from]);

  const sections = useMemo((): SourceSection[] | null => {
    if (sort !== "source") return null;
    const map = new Map<string, SourceSection>();
    for (const card of visible) {
      const key = sourceGroupKey(card);
      let section = map.get(key);
      if (!section) {
        section = { key, heading: sourceGroupHeading(card), cards: [] };
        map.set(key, section);
      }
      section.cards.push(card);
    }
    return [...map.values()];
  }, [visible, sort]);

  async function onDelete(id: string) {
    if (!window.confirm("Delete this card?")) return;
    try {
      await deleteCard(id);
      setCards((prev) => prev.filter((c) => c.id !== id));
      setTotal((t) => Math.max(0, t - 1));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  function tileMeta(c: Card): ReactNode {
    const label = sort === "source" ? sourceModeBadge(c) : sourceBadge(c);
    return <span className="card-source-badge">{label}</span>;
  }

  function tileActions(c: Card): ReactNode {
    const curated = isCuratedSource(c.source);
    return (
      <>
        <Link to={`/cards/view/${c.id}`}>Open</Link>
        <Link to={`/cards/edit/${c.id}`}>Edit</Link>
        {!curated && (
          <button type="button" onClick={() => onDelete(c.id)}>
            Delete
          </button>
        )}
      </>
    );
  }

  const canLoadMore = cards.length < total;

  return (
    <div className="page browse-page">
      <header className="topbar browse-head">
        <div>
          <p className="brand">Cards</p>
          <h1>Your cards</h1>
          <p className="lede">
            <strong>Yours</strong> are personal (imports, lessons, play).{" "}
            <strong>Curated</strong> packs are system-wide — manage them separately, without owning
            them.
          </p>
        </div>
        <div className="actions browse-library-actions">
          <Link className="home-cta" to="/cards/packs">
            Manage packs
          </Link>
          <button type="button" className="ghost" disabled={busy} onClick={() => void onClearPersonal()}>
            Clear my cards
          </button>
        </div>
        <p className="home-tertiary-links browse-more-links">
          <Link to="/cards/create">Create card</Link>
          <span aria-hidden="true"> · </span>
          <Link to="/cards/stats">Stats</Link>
        </p>
      </header>

      <div className="filter-row browse-filters">
        <label className="field inline">
          Whose
          <select value={ownership} onChange={(e) => setOwnership(e.target.value as Ownership)}>
            <option value="">All</option>
            <option value="mine">Yours</option>
            <option value="curated">Curated</option>
          </select>
        </label>
        <label className="field inline">
          Source
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">All</option>
            {BROWSE_SOURCES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          From
          <select value={from} onChange={(e) => setFrom(e.target.value)}>
            <option value="">All</option>
            {fromOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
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
          <select value={tag} onChange={(e) => setTag(e.target.value)}>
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
            <option value="source">By source</option>
            <option value="deck">Deck order</option>
            <option value="swing">Biggest swing</option>
            <option value="move">Move number</option>
            <option value="phase">Phase</option>
          </select>
        </label>
        {!loading && (
          <span className="hint filter-count">
            {visible.length} shown
            {total > 0 ? ` · ${total} total` : ""}
          </span>
        )}
        {jobFilter && <span className="hint">Filtered to job {jobFilter}</span>}
        {deckFilter && <span className="hint">Filtered to deck {deckFilter}</span>}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="hint">Loading…</p>}
      {!loading && visible.length === 0 && <p className="hint">No cards match these filters.</p>}

      {sections
        ? sections.map((section) => (
            <section key={section.key} className="browse-source-section" aria-labelledby={`src-${section.key}`}>
              <h2 id={`src-${section.key}`} className="browse-source-heading">
                {section.heading}
                <span className="hint">{section.cards.length}</span>
              </h2>
              <ul className="card-grid">
                {section.cards.map((c) => (
                  <CardTile key={c.id} card={c} meta={tileMeta(c)} actions={tileActions(c)} />
                ))}
              </ul>
            </section>
          ))
        : (
          <ul className="card-grid">
            {visible.map((c) => (
              <CardTile key={c.id} card={c} meta={tileMeta(c)} actions={tileActions(c)} />
            ))}
          </ul>
        )}

      {!loading && canLoadMore && (
        <div className="browse-load-more">
          <button type="button" className="home-cta" disabled={loadingMore} onClick={() => void loadMore()}>
            {loadingMore ? "Loading…" : `Load more (${cards.length} of ${total})`}
          </button>
        </div>
      )}
    </div>
  );
}
