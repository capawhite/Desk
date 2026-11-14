import { RATING_BOUNDS } from "../lib/puzzle/filters";
import type { RatingBand } from "../lib/settings/types";

type Props = {
  themes: string[];
  theme: string;
  rating: RatingBand;
  onTheme: (theme: string) => void;
  onRating: (band: RatingBand) => void;
};

export function PuzzleFilters({ themes, theme, rating, onTheme, onRating }: Props) {
  return (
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
                {item}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
