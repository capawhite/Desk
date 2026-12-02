import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { createCard } from "../lib/api";
import type { CardSourceCreate } from "../lib/cardSource";
import { sourceKindLabel } from "../lib/cardSource";
import { parseUciLine, safeFen, validUciLine } from "../lib/uci";
import { BoardLineEditor } from "./BoardLineEditor";
import { TagPicker } from "./TagPicker";

export type SaveCardDraft = {
  fen: string;
  suggestedBestUci?: string | null;
  defaultTags: string[];
  annotation?: string;
  lessonId: string;
  /** Provenance kind — defaults to video when omitted (legacy). */
  source?: CardSourceCreate;
  /** Human label: lesson title, etc. Stored as card.event. */
  sourceLabel?: string;
};

export type SaveCardSheetProps = SaveCardDraft & {
  onClose: () => void;
};

export function SaveCardSheet({
  onClose,
  fen,
  suggestedBestUci,
  defaultTags,
  annotation = "",
  lessonId,
  source = "video",
  sourceLabel,
}: SaveCardSheetProps) {
  const t = useT();
  const boardFen = useMemo(() => safeFen(fen) ?? "", [fen]);
  const suggestionLine = useMemo(
    () => validUciLine(boardFen, parseUciLine(suggestedBestUci)),
    [boardFen, suggestedBestUci],
  );
  const suggestion = suggestionLine[0] ?? null;

  const [bestLine, setBestLine] = useState<string[]>(() => suggestionLine);
  const [tags, setTags] = useState<string[]>(() => [...defaultTags]);
  const [note, setNote] = useState(annotation);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    boardFen ? null : t("saveCard.loadError"),
  );
  const [saved, setSaved] = useState(false);

  const reviewHref = `/cards/review?tag=${encodeURIComponent(`lesson:${lessonId}`)}`;
  const originHint = sourceLabel
    ? `${sourceKindLabel(source, t)} · ${sourceLabel}`
    : sourceKindLabel(source, t);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!boardFen) {
      setError(t("saveCard.noValidPosition"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createCard({
        fen: boardFen,
        best_line: bestLine,
        played_line: [],
        tags,
        annotation_text: note.trim() || undefined,
        preferred_mode: "review",
        source,
        event: sourceLabel?.trim() || undefined,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="save-card-backdrop" role="presentation" onClick={onClose}>
      <div
        className="save-card-sheet shell-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-card-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="save-card-head">
          <h2 id="save-card-title">{t("saveCard.title")}</h2>
          <button type="button" className="save-card-close" onClick={onClose} aria-label={t("saveCard.close")}>
            ×
          </button>
        </header>

        {saved ? (
          <div className="save-card-done">
            <p>{t("saveCard.savedBody", { origin: originHint })}</p>
            <div className="actions">
              <Link className="home-cta home-cta-primary" to={reviewHref} onClick={onClose}>
                {t("saveCard.reviewLessonCards")}
              </Link>
              <button type="button" className="home-cta" onClick={onClose}>
                {t("saveCard.keepStudying")}
              </button>
            </div>
          </div>
        ) : (
          <form className="stack-form" onSubmit={(e) => void onSubmit(e)}>
            <p className="hint" style={{ marginTop: 0 }}>
              {t("saveCard.sourceHint", { origin: originHint })}
            </p>
            {boardFen ? (
              <BoardLineEditor
                startFen={boardFen}
                line={bestLine}
                onChange={setBestLine}
                suggestedUci={suggestion}
                suggestionLabel={t("saveCard.useLessonSuggestion")}
                label={t("saveCard.bestMove")}
                boardWidth={280}
                disabled={busy}
              />
            ) : (
              <p className="error">{t("saveCard.boardUnavailable")}</p>
            )}
            <TagPicker value={tags} onChange={setTags} disabled={busy} />
            <label className="field">
              {t("saveCard.noteOptional")}
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={busy}
              />
            </label>
            {error && <p className="error">{error}</p>}
            <div className="actions">
              <button
                type="submit"
                className="home-cta home-cta-primary"
                disabled={busy || !boardFen}
              >
                {busy ? t("saveCard.saving") : t("saveCard.save")}
              </button>
              <button type="button" className="home-cta" disabled={busy} onClick={onClose}>
                {t("saveCard.cancel")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
