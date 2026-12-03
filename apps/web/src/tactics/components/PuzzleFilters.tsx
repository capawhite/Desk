import { useState } from "react";
import { useT, type MessageKey } from "../../i18n";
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

const RATING_I18N: Record<RatingBand, MessageKey> = {
  all: "puzzles.filterAnyRating",
  gentle: "puzzles.filterUpTo700",
  steady: "puzzles.filter701to900",
  firm: "puzzles.filter901plus",
};

export function PuzzleFilters({
  themes,
  theme,
  rating,
  onTheme,
  onRating,
  collapsible = false,
}: Props) {
  const t = useT();
  const [open, setOpen] = useState(!collapsible);

  const ratingLabel = t(RATING_I18N[rating] ?? "puzzles.filterAnyRating");
  const themeLabel = theme ? formatThemeLabel(theme, t) : t("puzzles.filterAllThemes");

  const body = (
    <div className="filters">
      <p className="filter-label">{t("puzzles.filterRating")}</p>
      <div className="filter-row" role="group" aria-label={t("puzzles.filterRating")}>
        {(Object.keys(RATING_BOUNDS) as RatingBand[]).map((band) => (
          <button
            key={band}
            type="button"
            className={rating === band ? "on" : ""}
            onClick={() => onRating(band)}
          >
            {t(RATING_I18N[band])}
          </button>
        ))}
      </div>
      {themes.length > 0 && (
        <>
          <p className="filter-label">{t("puzzles.filterThemes")}</p>
          <div className="filter-row themes-row" role="group" aria-label={t("puzzles.filterThemes")}>
            <button type="button" className={theme === "" ? "on" : ""} onClick={() => onTheme("")}>
              {t("puzzles.filterAllThemes")}
            </button>
            {themes.map((item) => (
              <button
                key={item}
                type="button"
                className={theme === item ? "on" : ""}
                onClick={() => onTheme(theme === item ? "" : item)}
              >
                {formatThemeLabel(item, t)}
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
        aria-label={t("puzzles.filterSummary", { theme: themeLabel, rating: ratingLabel })}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="filters-toggle-text">
          <span className="filters-toggle-label">{t("puzzles.filters")}</span>
          <span className="filters-toggle-values">
            {themeLabel} · {ratingLabel}
          </span>
        </span>
        <span className="filters-toggle-chevron" aria-hidden="true">
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open ? body : null}
    </div>
  );
}
