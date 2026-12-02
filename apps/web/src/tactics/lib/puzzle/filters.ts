import type { RatingBand } from "../settings/types";
import type { Puzzle } from "./types";

export const RATING_BOUNDS: Record<RatingBand, { min?: number; max?: number; label: string }> = {
  all: { label: "Any rating" },
  gentle: { max: 700, label: "Up to 700" },
  steady: { min: 701, max: 900, label: "701–900" },
  firm: { min: 901, label: "901+" },
};

/** Pipeline / bookkeeping tags — not chess motifs for the player. */
export const HIDDEN_THEMES = new Set(["cook", "lcc"]);

/** Player-facing theme names (raw ids stay in data/filters). */
const THEME_LABELS: Record<string, string> = {
  illescas: "Illescas puzzles",
};

export function visibleThemes(themes: readonly string[]): string[] {
  return themes.filter((theme) => !HIDDEN_THEMES.has(theme.trim().toLowerCase()));
}

export function formatThemeLabel(theme: string): string {
  const key = theme.trim().toLowerCase();
  return THEME_LABELS[key] ?? theme;
}

export function collectThemes(puzzles: Puzzle[]): string[] {
  const set = new Set<string>();
  for (const puzzle of puzzles) {
    for (const theme of visibleThemes(puzzle.themes)) set.add(theme);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

export function filterPuzzles(
  puzzles: Puzzle[],
  theme: string,
  band: RatingBand,
): Puzzle[] {
  const bounds = RATING_BOUNDS[band] ?? RATING_BOUNDS.all;
  const needle = theme.trim().toLowerCase();
  return puzzles.filter((puzzle) => {
    if (needle && !puzzle.themes.some((item) => item.toLowerCase() === needle)) return false;
    const rating = puzzle.rating;
    if (bounds.min != null && (rating == null || rating < bounds.min)) return false;
    if (bounds.max != null && (rating == null || rating > bounds.max)) return false;
    return true;
  });
}

/** Fisher–Yates shuffle (new array). Used so each Solve visit starts in a fresh order. */
export function shufflePuzzles<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/** Next index after `current` that is not in `seen`, wrapping once. -1 if all seen. */
export function nextUnseenIndex(puzzles: Puzzle[], current: number, seen: Set<string>): number {
  if (puzzles.length === 0) return -1;
  for (let step = 1; step <= puzzles.length; step += 1) {
    const index = (current + step) % puzzles.length;
    const id = puzzles[index]?.id;
    if (id && !seen.has(id)) return index;
  }
  return -1;
}

export function previousIndex(current: number): number {
  return Math.max(0, current - 1);
}
