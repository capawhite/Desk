import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { listPacks, setPackEnabled, type CuratedPack } from "../lib/api";

type StatusFilter = "all" | "enabled" | "available";

export function PacksPage() {
  const t = useT();
  const [packs, setPacks] = useState<CuratedPack[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const res = await listPacks();
    setPacks(res.data);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return packs.filter((pack) => {
      if (status === "enabled" && !pack.enabled) return false;
      if (status === "available" && pack.enabled) return false;
      if (!q) return true;
      return (
        pack.name.toLowerCase().includes(q) ||
        pack.description.toLowerCase().includes(q) ||
        pack.id.toLowerCase().includes(q)
      );
    });
  }, [packs, query, status]);

  const enabledCount = packs.filter((p) => p.enabled).length;

  async function onToggle(pack: CuratedPack) {
    setBusyId(pack.id);
    setError(null);
    try {
      const next = await setPackEnabled(pack.id, !pack.enabled);
      setPacks((prev) => prev.map((p) => (p.id === next.id ? next : p)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page packs-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards/browse">
            {t("packs.backCards")}
          </Link>
          <p className="brand">{t("packs.brand")}</p>
          <h1>{t("packs.title")}</h1>
          <p className="lede">{t("packs.lede")}</p>
        </div>
      </header>

      <div className="filter-row browse-filters packs-filters">
        <label className="field inline packs-search">
          {t("packs.search")}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("packs.searchPlaceholder")}
            autoComplete="off"
          />
        </label>
        <label className="field inline">
          {t("packs.status")}
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="all">{t("packs.statusAll")}</option>
            <option value="enabled">{t("packs.statusEnabled")}</option>
            <option value="available">{t("packs.statusAvailable")}</option>
          </select>
        </label>
        {!loading && (
          <span className="hint filter-count">
            {t("packs.filterCount", {
              shown: visible.length,
              enabled: enabledCount,
              total: packs.length,
            })}
          </span>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="hint">{t("packs.loading")}</p>}
      {!loading && visible.length === 0 && <p className="hint">{t("packs.empty")}</p>}

      <ul className="packs-list">
        {visible.map((pack) => (
          <li key={pack.id} className={`packs-row${pack.enabled ? " is-enabled" : ""}`}>
            <div className="packs-row-copy">
              <h2 className="packs-row-title">{pack.name}</h2>
              <p className="packs-row-desc">{pack.description}</p>
              <p className="hint">
                {t("packs.cardCount", { count: pack.card_count })}
                {pack.enabled ? t("packs.enabledHint") : t("packs.disabledHint")}
              </p>
            </div>
            <div className="packs-row-actions">
              <button
                type="button"
                className={pack.enabled ? "ghost" : "home-cta home-cta-primary"}
                disabled={busyId === pack.id}
                onClick={() => void onToggle(pack)}
              >
                {busyId === pack.id
                  ? t("packs.saving")
                  : pack.enabled
                    ? t("packs.remove")
                    : t("packs.add")}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
