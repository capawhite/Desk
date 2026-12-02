import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { useT, type MessageKey } from "../i18n";
import { getCard, patchCard } from "../lib/api";
import { displayTags } from "../lib/cardTags";
import { EDITABLE_SOURCE_VALUES, severityLabel } from "../lib/cardSource";

const SEVERITIES = ["brilliant", "excellent", "good", "inaccuracy", "mistake", "blunder"] as const;

export function EditCardPage() {
  const t = useT();
  const { cardId } = useParams<{ cardId: string }>();
  const nav = useNavigate();
  const [fen, setFen] = useState("");
  const [played, setPlayed] = useState("");
  const [best, setBest] = useState("");
  const [tags, setTags] = useState("");
  const [annotation, setAnnotation] = useState("");
  const [severity, setSeverity] = useState("");
  const [source, setSource] = useState("manual");
  const [event, setEvent] = useState("");
  const [lockedDemo, setLockedDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!cardId) return;
    let cancelled = false;
    (async () => {
      try {
        const c = await getCard(cardId);
        if (cancelled) return;
        setFen(c.fen);
        setPlayed(c.played_line.join(" "));
        setBest(c.best_line.join(" "));
        setTags(displayTags(c.tags).join(", "));
        setAnnotation(c.annotation_text ?? "");
        setSeverity(c.severity ?? "");
        setSource(c.source === "games" ? "auto" : c.source);
        setEvent(c.event ?? "");
        setLockedDemo(c.source === "demo");
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cardId]);

  const orientation = fen.includes(" b ") ? "black" : "white";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!cardId) return;
    setBusy(true);
    setError(null);
    try {
      await patchCard(cardId, {
        fen: fen.trim(),
        played_line: played.trim() ? played.trim().split(/\s+/) : [],
        best_line: best.trim() ? best.trim().split(/\s+/) : [],
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        annotation_text: annotation,
        severity: severity || null,
        event: event.trim() || null,
        ...(lockedDemo ? {} : { source }),
      });
      nav("/cards/browse");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="hint">{t("editCard.loading")}</p>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link className="back" to="/cards/browse">
            {t("editCard.backCards")}
          </Link>
          <p className="brand">EDAMI</p>
          <h1>{t("editCard.title")}</h1>
          <p className="lede">{t("editCard.lede")}</p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <form className="stack-form shell-panel" onSubmit={(e) => void onSubmit(e)}>
        <div className="create-layout">
          <ChessBoard fen={fen || "start"} boardOrientation={orientation} boardWidth={320} />
          <div className="create-fields">
            <label className="field">
              {t("editCard.fen")}
              <textarea rows={3} value={fen} onChange={(e) => setFen(e.target.value)} required />
            </label>
            <label className="field">
              {t("editCard.youPlayedUci")}
              <input value={played} onChange={(e) => setPlayed(e.target.value)} />
            </label>
            <label className="field">
              {t("editCard.bestLineUci")}
              <input value={best} onChange={(e) => setBest(e.target.value)} />
            </label>
            <div className="filter-row">
              <label className="field inline">
                {t("editCard.source")}
                <select
                  value={lockedDemo ? "demo" : source}
                  onChange={(e) => setSource(e.target.value)}
                  disabled={lockedDemo || busy}
                >
                  {lockedDemo && <option value="demo">{t("sources.demo")}</option>}
                  {EDITABLE_SOURCE_VALUES.map((value) => (
                    <option key={value} value={value}>
                      {t(`sources.${value}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field inline">
                {t("editCard.fromLabel")}
                <input
                  value={event}
                  onChange={(e) => setEvent(e.target.value)}
                  placeholder={t("editCard.fromPlaceholder")}
                  disabled={busy}
                />
              </label>
            </div>
            <label className="field">
              {t("editCard.tagsComma")}
              <input value={tags} onChange={(e) => setTags(e.target.value)} />
            </label>
            <label className="field">
              {t("editCard.annotation")}
              <textarea rows={2} value={annotation} onChange={(e) => setAnnotation(e.target.value)} />
            </label>
            <div className="filter-row">
              <label className="field inline">
                {t("editCard.severity")}
                <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
                  <option value="">{severityLabel(null, t)}</option>
                  {SEVERITIES.map((item) => (
                    <option key={item} value={item}>
                      {severityLabel(item, t)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="actions">
              <button type="submit" disabled={busy}>
                {busy ? t("editCard.saving") : t("editCard.saveChanges")}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
