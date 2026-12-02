import { useState } from "react";
import { formatThemeLabel, RATING_BOUNDS } from "../lib/puzzle/filters";
import type { RatingBand } from "../lib/settings/types";

type Props = {
  themes: string[];
  theme: string;
  rating: RatingBand;
  onTheme: (theme: string) => void;
  onRating: (band: RatingBand) => void;
  /** When true, start collapsed with a summary toggle (Desk embed). */
  collapsible?: boolean;
};

function summaryLabel(theme: string, rating: RatingBand): string {
  const ratingLabel = RATING_BOUNDS[rating]?.label ?? "Any rating";
  const themeLabel = theme ? formatThemeLabel(theme) : "All themes";
  return `Filters · ${themeLabel} · ${ratingLabel}`;
}

export function PuzzleFilters({
  themes,
  theme,
  rating,
  onTheme,
  onRating,
  collapsible = false,
}: Props) {
  const [open, setOpen] = useState(!collapsible);

  const body = (
    <div className="filters">
      <p className="filter-label">Rating</p>
      <div className="filter-row" role="group" aria-label="Rating">
        {(Object.keys(RATING_BOUNDS) as RatingBand[]).map((band) => (
          <button
            key={band}
            type="button"
            className={rating === band ? "on" : ""}
            onClick={() => onRating(band)}
          >
            {RATING_BOUNDS[band].label}
          </button>
        ))}
      </div>
      {themes.length > 0 && (
        <>
          <p className="filter-label">Themes</p>
          <div className="filter-row themes-row" role="group" aria-label="Theme">
            <button type="button" className={theme === "" ? "on" : ""} onClick={() => onTheme("")}>
              All themes
            </button>
            {themes.map((item) => (
              <button
                key={item}
                type="button"
                className={theme === item ? "on" : ""}
                onClick={() => onTheme(theme === item ? "" : item)}
              >
                {formatThemeLabel(item)}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );

  if (!collapsible) return body;

  return (
    <div className={`filters-panel${open ? " is-open" : ""}`}>
      <button
        type="button"
        className="filters-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {summaryLabel(theme, rating)}
      </button>
      {open ? body : null}
    </div>
  );
}
