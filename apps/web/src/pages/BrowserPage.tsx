import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CardTile } from "../components/CardTile";
import { useT, type MessageKey } from "../i18n";
import {
  clearPersonalCards,
  deleteCard,
  getHealth,
  listCardPlayers,
  listCards,
  type Card,
  type CardPlayerFacet,
} from "../lib/api";
import { displayTags, formatTagLabel, isDisplayTag } from "../lib/cardTags";
import {
  fromFilterValue,
  isCuratedSource,
  severityLabel,
  sourceBadge,
  sourceGroupHeading,
  sourceGroupKey,
  sourceModeBadge,
} from "../lib/cardSource";

const PHASES = ["opening", "middlegame", "endgame"] as const;
const SEVERITIES = ["brilliant", "excellent", "good", "blunder", "mistake", "inaccuracy"] as const;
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

/** Order of cards inside each group. */
type SortKey = "swing" | "deck";
type GroupBy = "import" | "motif";
type Ownership = "" | "mine" | "curated";

function primaryMotif(card: Card): string {
  return displayTags(card.tags, 1)[0] ?? MOTIF_OTHER_KEY;
}

type BrowseSection = { key: string; heading: string; cards: Card[] };

/** Best-effort sortable timestamp from PGN date / card created_at (ms). */
function importRecencyMs(card: Card): number {
  const raw = (card.date || "").trim();
  if (raw) {
    const normalized = raw.replace(/\./g, "-");
    const parsed = Date.parse(normalized);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (card.created_at) {
    const parsed = Date.parse(card.created_at);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function sectionRecencyMs(section: BrowseSection): number {
  let best = 0;
  for (const card of section.cards) {
    best = Math.max(best, importRecencyMs(card));
  }
  return best;
}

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
  const [player, setPlayer] = useState("");
  const [playerOptions, setPlayerOptions] = useState<CardPlayerFacet[]>([]);
  const [from, setFrom] = useState("");
  const [ownership, setOwnership] = useState<Ownership>("");
  const [groupBy, setGroupBy] = useState<GroupBy>("import");
  const [sort, setSort] = useState<SortKey>("swing");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  function labelTag(tagName: string): string {
    const key = KNOWN_TAG_KEYS[tagName];
    if (key) return t(key);
    if (SEVERITIES.includes(tagName as (typeof SEVERITIES)[number])) return severityLabel(tagName, t);
    return formatTagLabel(tagName, t);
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
        player: player || undefined,
        phase: phase || undefined,
        ownership: ownership || undefined,
        limit: PAGE_SIZE,
        offset,
      });
      setCards((prev) => (append ? [...prev, ...res.data] : res.data));
      setTotal(typeof res.total === "number" ? res.total : res.count);
    },
    [jobFilter, deckFilter, severity, tag, player, phase, ownership],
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

  useEffect(() => {
    let cancelled = false;
    listCardPlayers({
      min_count: 5,
      ownership: ownership || undefined,
      job_id: jobFilter,
      deck_id: deckFilter,
    })
      .then((res) => {
        if (cancelled) return;
        setPlayerOptions(res.data);
        setPlayer((current) =>
          current && !res.data.some((row) => row.name === current) ? "" : current,
        );
      })
      .catch(() => {
        if (!cancelled) setPlayerOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [ownership, jobFilter, deckFilter, reloadToken]);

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

  // Server already applies severity/tag/player/phase/ownership; keep only from + group/sort.
  const visible = useMemo(() => {
    return from ? cards.filter((card) => fromFilterValue(card) === from) : cards;
  }, [cards, from]);

  const sections = useMemo((): BrowseSection[] => {
    const map = new Map<string, BrowseSection>();
    for (const card of visible) {
      let key: string;
      let heading: string;
      if (groupBy === "import") {
        key = sourceGroupKey(card);
        heading = sourceGroupHeading(card, t);
      } else {
        key = primaryMotif(card);
        heading = key === MOTIF_OTHER_KEY ? t("cards.motifOther") : labelTag(key);
      }
      let section = map.get(key);
      if (!section) {
        section = { key, heading, cards: [] };
        map.set(key, section);
      }
      section.cards.push(card);
    }

    const list = [...map.values()];
    if (groupBy === "import") {
      list.sort((a, b) => {
        const aCurated = a.key.startsWith("curated|");
        const bCurated = b.key.startsWith("curated|");
        if (aCurated !== bCurated) return aCurated ? 1 : -1;
        const byDate = sectionRecencyMs(b) - sectionRecencyMs(a);
        if (byDate !== 0) return byDate;
        return a.heading.localeCompare(b.heading);
      });
    } else {
      list.sort((a, b) => {
        const aOther = a.key === MOTIF_OTHER_KEY;
        const bOther = b.key === MOTIF_OTHER_KEY;
        if (aOther !== bOther) return aOther ? 1 : -1;
        const byCount = b.cards.length - a.cards.length;
        if (byCount !== 0) return byCount;
        return a.heading.localeCompare(b.heading);
      });
    }

    for (const section of list) {
      if (sort === "swing") {
        section.cards = [...section.cards].sort(
          (a, b) => (b.winpct_loss ?? 0) - (a.winpct_loss ?? 0),
        );
      }
      // "deck" keeps fetch order within the group
    }
    return list;
    // labelTag / t used for motif headings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, groupBy, sort, t]);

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
    const label = groupBy === "import" ? sourceModeBadge(c, t) : sourceBadge(c, t);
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
          <p className="lede">{t("cards.lead")}</p>
        </div>
        <div className="actions browse-library-actions">
          <Link className="home-cta home-cta-primary" to="/cards/upload">
            {t("nav.importGames")}
          </Link>
          <Link className="home-cta" to="/cards/packs">
            {t("cards.managePacks")}
          </Link>
          <button type="button" className="ghost" disabled={busy} onClick={() => void onClearPersonal()}>
            {t("cards.clearMine")}
          </button>
        </div>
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
          {t("cards.player")}
          <select value={player} onChange={(e) => setPlayer(e.target.value)}>
            <option value="">{t("common.all")}</option>
            {playerOptions.map((row) => (
              <option key={row.name} value={row.name}>
                {row.name} ({row.count})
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
          {t("cards.groupBy")}
          <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
            <option value="import">{t("cards.groupByImport")}</option>
            <option value="motif">{t("cards.groupByMotif")}</option>
          </select>
        </label>
        <label className="field inline">
          {t("cards.sort")}
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="swing">{t("cards.sortSwing")}</option>
            <option value="deck">{t("cards.sortDeck")}</option>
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

      {sections.map((section) => (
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
      ))}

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
