import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CardTile } from "../components/CardTile";
import { useT, type MessageKey } from "../i18n";
import { clearPersonalCards, deleteCard, getHealth, listCards, type Card } from "../lib/api";
import { displayTags, formatTagLabel, isDisplayTag } from "../lib/cardTags";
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
const MOTIF_OTHER_KEY = "__other__";

const KNOWN_TAG_KEYS: Record<string, MessageKey> = {
  opening: "cards.tagOpening",
  middlegame: "cards.tagMiddlegame",
  endgame: "cards.tagEndgame",
  defensiveMove: "cards.tagDefensive",
  quietMove: "cards.tagQuiet",
  queenEndgame: "cards.tagQueenEndgame",
};

type SortKey = "motif" | "source" | "deck" | "swing" | "move" | "phase";
type Ownership = "" | "mine" | "curated";

function phaseOf(card: Card): string {
  return PHASES.find((phase) => card.tags.includes(phase)) ?? "";
}

function primaryMotif(card: Card): string {
  return displayTags(card.tags, 1)[0] ?? MOTIF_OTHER_KEY;
}

function rank(order: string[], value: string): number {
  const index = order.indexOf(value);
  return index === -1 ? order.length : index;
}

type BrowseSection = { key: string; heading: string; cards: Card[] };

export function BrowserPage() {
  const t = useT();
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
  const [sort, setSort] = useState<SortKey>("motif");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  function labelTag(tagName: string): string {
    const key = KNOWN_TAG_KEYS[tagName];
    return key ? t(key) : formatTagLabel(tagName);
  }

  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((health) => {
        if (!cancelled && health.status !== "ok") {
          setError(t("cards.offline"));
        }
      })
      .catch(() => {
        if (!cancelled) setError(t("cards.offline"));
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      const res = await listCards({
        job_id: jobFilter,
        deck_id: deckFilter,
        severity: severity || undefined,
        tag: tag || undefined,
        source: source || undefined,
        phase: phase || undefined,
        ownership: ownership || undefined,
        limit: PAGE_SIZE,
        offset,
      });
      setCards((prev) => (append ? [...prev, ...res.data] : res.data));
      setTotal(typeof res.total === "number" ? res.total : res.count);
    },
    [jobFilter, deckFilter, severity, tag, source, phase, ownership],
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
    const ok = window.confirm(`${t("cards.confirmClear")}\n\n${t("account.savePromptClear")}`);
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
        if (isDisplayTag(item)) tags.add(item);
      }
    }
    return [...tags].sort((a, b) => labelTag(a).localeCompare(labelTag(b)));
    // labelTag depends on locale via t; re-sort when t identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, t]);

  // Server already applies severity/tag/source/phase/ownership; keep only from + sort client-side.
  const visible = useMemo(() => {
    const filtered = from ? cards.filter((card) => fromFilterValue(card) === from) : cards;
    const indexed = filtered.map((card, index) => ({ card, index }));
    indexed.sort((a, b) => {
      if (sort === "motif") {
        const ma = primaryMotif(a.card);
        const mb = primaryMotif(b.card);
        const aOther = ma === MOTIF_OTHER_KEY;
        const bOther = mb === MOTIF_OTHER_KEY;
        if (aOther !== bOther) return aOther ? 1 : -1;
        if (ma !== mb) return ma.localeCompare(mb);
        return a.index - b.index;
      }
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
  }, [cards, sort, from]);

  const sections = useMemo((): BrowseSection[] | null => {
    if (sort !== "motif" && sort !== "source") return null;
    const map = new Map<string, BrowseSection>();
    for (const card of visible) {
      if (sort === "motif") {
        const key = primaryMotif(card);
        let section = map.get(key);
        if (!section) {
          const heading = key === MOTIF_OTHER_KEY ? t("cards.motifOther") : labelTag(key);
          section = { key, heading, cards: [] };
          map.set(key, section);
        }
        section.cards.push(card);
        continue;
      }
      const key = sourceGroupKey(card);
      let section = map.get(key);
      if (!section) {
        section = { key, heading: sourceGroupHeading(card), cards: [] };
        map.set(key, section);
      }
      section.cards.push(card);
    }
    const list = [...map.values()];
    if (sort === "motif") {
      list.sort((a, b) => {
        const aOther = a.key === MOTIF_OTHER_KEY;
        const bOther = b.key === MOTIF_OTHER_KEY;
        if (aOther !== bOther) return aOther ? 1 : -1;
        const byCount = b.cards.length - a.cards.length;
        if (byCount !== 0) return byCount;
        return a.heading.localeCompare(b.heading);
      });
    }
    return list;
    // labelTag / t used for motif headings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, sort, t]);

  async function onDelete(id: string) {
    if (!window.confirm(t("cards.confirmDelete"))) return;
    try {
      await deleteCard(id);
      setCards((prev) => prev.filter((c) => c.id !== id));
      setTotal((n) => Math.max(0, n - 1));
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
        <Link to={`/cards/view/${c.id}`}>{t("cards.open")}</Link>
        <Link to={`/cards/edit/${c.id}`}>{t("cards.edit")}</Link>
        {!curated && (
          <button type="button" onClick={() => onDelete(c.id)}>
            {t("cards.delete")}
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
          <p className="brand">{t("cards.brand")}</p>
          <h1>{t("cards.title")}</h1>
          <p className="lede">
            {t("cards.leadBefore")}
            <strong>{t("cards.leadYours")}</strong>
            {t("cards.leadMid")}
            <strong>{t("cards.leadCurated")}</strong>
            {t("cards.leadAfter")}
          </p>
        </div>
        <div className="actions browse-library-actions">
          <Link className="home-cta" to="/cards/packs">
            {t("cards.managePacks")}
          </Link>
          <button type="button" className="ghost" disabled={busy} onClick={() => void onClearPersonal()}>
            {t("cards.clearMine")}
          </button>
        </div>
        <p className="home-tertiary-links browse-more-links">
          <Link to="/cards/create">{t("cards.createCard")}</Link>
          <span aria-hidden="true"> · </span>
          <Link to="/cards/stats">{t("cards.stats")}</Link>
          <span aria-hidden="true"> · </span>
          <Link to="/account">{t("account.savePrompt")}</Link>
        </p>
      </header>

      <div className="filter-row browse-filters">
        <label className="field inline">
          {t("cards.whose")}
          <select value={ownership} onChange={(e) => setOwnership(e.target.value as Ownership)}>
            <option value="">{t("common.all")}</option>
            <option value="mine">{t("cards.yours")}</option>
            <option value="curated">{t("cards.curated")}</option>
          </select>
        </label>
        <label className="field inline">
          {t("cards.source")}
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">{t("common.all")}</option>
            {BROWSE_SOURCES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          {t("cards.from")}
          <select value={from} onChange={(e) => setFrom(e.target.value)}>
            <option value="">{t("common.all")}</option>
            {fromOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          {t("cards.phase")}
          <select value={phase} onChange={(e) => setPhase(e.target.value)}>
            <option value="">{t("common.all")}</option>
            {PHASES.map((item) => (
              <option key={item} value={item}>
                {labelTag(item)}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          {t("cards.tag")}
          <select value={tag} onChange={(e) => setTag(e.target.value)}>
            <option value="">{t("common.all")}</option>
            {tacticTags.map((item) => (
              <option key={item} value={item}>
                {labelTag(item)}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          {t("cards.severity")}
          <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="">{t("common.all")}</option>
            {SEVERITIES.map((item) => (
              <option key={item} value={item}>
                {labelTag(item)}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          {t("cards.sort")}
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="motif">{t("cards.sortMotif")}</option>
            <option value="source">{t("cards.sortSource")}</option>
            <option value="deck">{t("cards.sortDeck")}</option>
            <option value="swing">{t("cards.sortSwing")}</option>
            <option value="move">{t("cards.sortMove")}</option>
            <option value="phase">{t("cards.sortPhase")}</option>
          </select>
        </label>
        {!loading && (
          <span className="hint filter-count">
            {t("cards.shown", { count: visible.length })}
            {total > 0 ? t("cards.total", { total }) : ""}
          </span>
        )}
        {jobFilter && <span className="hint">{t("cards.filteredJob", { id: jobFilter })}</span>}
        {deckFilter && <span className="hint">{t("cards.filteredDeck", { id: deckFilter })}</span>}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="hint">{t("common.loading")}</p>}
      {!loading && visible.length === 0 && <p className="hint">{t("cards.empty")}</p>}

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
            {loadingMore
              ? t("common.loading")
              : t("cards.loadMore", { loaded: cards.length, total })}
          </button>
        </div>
      )}
    </div>
  );
}
