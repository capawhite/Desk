import { useMemo } from "react";
import { useT } from "../i18n";
import { tryDropUci } from "../lib/lesson/tryDrop";
import { fenAfterUci, lastMoveSquares, safeFen, uciLineToSan, uciToSan } from "../lib/uci";
import { ChessBoard, type CustomSquareStyles } from "./ChessBoard";

export type BoardLineEditorProps = {
  startFen: string;
  line: string[];
  onChange: (line: string[]) => void;
  suggestedUci?: string | null;
  suggestionLabel?: string;
  label?: string;
  boardWidth?: number;
  disabled?: boolean;
  hint?: string;
};

function parseSuggestion(suggestedUci: string | null | undefined): string[] {
  if (!suggestedUci?.trim()) return [];
  return suggestedUci.trim().split(/\s+/).filter(Boolean);
}

export function BoardLineEditor({
  startFen,
  line,
  onChange,
  suggestedUci,
  suggestionLabel,
  label,
  boardWidth = 280,
  disabled = false,
  hint,
}: BoardLineEditorProps) {
  const t = useT();
  const resolvedLabel = label ?? t("board.bestMove");
  const resolvedHint = hint ?? t("board.dragHint");
  const resolvedSuggestionLabel = suggestionLabel ?? t("board.useSuggestion");
  const baseFen = useMemo(() => safeFen(startFen) ?? "", [startFen]);
  const suggestion = useMemo(() => parseSuggestion(suggestedUci), [suggestedUci]);
  const positionFen = useMemo(
    () => (baseFen ? fenAfterUci(baseFen, line) : ""),
    [baseFen, line],
  );
  const orientation = baseFen.includes(" b ") ? "black" : "white";
  const sanLine = useMemo(
    () => (baseFen ? uciLineToSan(baseFen, line) : ""),
    [baseFen, line],
  );
  const lastUci = line[line.length - 1];
  const highlight = lastMoveSquares(lastUci);

  const squareStyles: CustomSquareStyles | undefined = highlight
    ? {
        [highlight.from]: { background: "rgba(212, 168, 92, 0.45)" },
        [highlight.to]: { background: "rgba(212, 168, 92, 0.65)" },
      }
    : undefined;

  const suggestionSan = useMemo(() => {
    if (!suggestion.length || !baseFen) return "";
    return (
      uciLineToSan(baseFen, suggestion) ||
      suggestion.map((u) => uciToSan(baseFen, u)).join(" ")
    );
  }, [baseFen, suggestion]);

  const matchesSuggestion =
    suggestion.length > 0 &&
    suggestion.length === line.length &&
    suggestion.every((u, i) => u === line[i]);

  function onPieceDrop(source: string, target: string, piece: string): boolean {
    if (disabled || !positionFen) return false;
    const dropped = tryDropUci(positionFen, source, target, piece);
    if (!dropped) return false;
    onChange([...line, dropped.uci]);
    return true;
  }

  if (!baseFen || !positionFen) {
    return <p className="error">{t("board.boardUnavailable")}</p>;
  }

  return (
    <div className="board-line-editor">
      <div className="board-line-editor-board">
        <ChessBoard
          fen={positionFen}
          boardOrientation={orientation}
          boardWidth={boardWidth}
          arePiecesDraggable={!disabled}
          onPieceDrop={onPieceDrop}
          customSquareStyles={squareStyles}
        />
      </div>
      <div className="board-line-editor-meta">
        <p className="board-line-label">{resolvedLabel}</p>
        <p className="board-line-san" aria-live="polite">
          {sanLine || <span className="muted">{t("board.noMoveYet")}</span>}
        </p>
        {resolvedHint && <p className="hint board-line-hint">{resolvedHint}</p>}
        <div className="board-line-actions">
          <button
            type="button"
            className="ghost"
            disabled={disabled || line.length === 0}
            onClick={() => onChange(line.slice(0, -1))}
          >
            {t("board.undo")}
          </button>
          <button
            type="button"
            className="ghost"
            disabled={disabled || line.length === 0}
            onClick={() => onChange([])}
          >
            {t("board.clear")}
          </button>
          {suggestion.length > 0 && !matchesSuggestion && (
            <button
              type="button"
              className="ghost"
              disabled={disabled}
              onClick={() => onChange(suggestion)}
            >
              {resolvedSuggestionLabel}
              {suggestionSan ? ` (${suggestionSan})` : ""}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
