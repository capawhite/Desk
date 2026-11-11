/** Which GRC cards are hard enough to hand off as Relaxed puzzles. */

const PUZZLE_SEVERITIES = new Set(["mistake", "blunder", "brilliant"]);
const TRIVIAL_TAGS = new Set([
  "hangingpiece",
  "hanging_piece",
  "capture",
  "quietmove",
  "quiet_move",
  "opening",
  "excellent",
  "good",
]);

export type PuzzleWorthinessInput = {
  severity?: string | null;
  best_line?: string[] | null;
  tags?: string[] | null;
  findability_score?: number | null;
  winpct_loss?: number | null;
  winpct_before?: number | null;
};

function isMateTheme(tags: string[]): boolean {
  return tags.some((t) => t.toLowerCase().includes("mate"));
}

/** Study excellents / one-move hangers stay as cards — not puzzles. */
export function isPuzzleWorthy(card: PuzzleWorthinessInput): boolean {
  const sev = (card.severity ?? "").toLowerCase().trim();
  if (!PUZZLE_SEVERITIES.has(sev)) return false;

  const line = (card.best_line ?? []).filter((u) => u && u.length >= 4);
  if (!line.length) return false;

  const tags = card.tags ?? [];
  const mate = isMateTheme(tags);
  const find = card.findability_score;
  if (line.length < 3 && !mate) {
    const sharp =
      line.length >= 2 &&
      (sev === "blunder" || sev === "brilliant") &&
      (find == null || find >= 0.5);
    if (!sharp) return false;
  }

  if (typeof find === "number" && find < 0.35) return false;

  if (sev === "mistake" || sev === "blunder") {
    const loss = card.winpct_loss;
    if (typeof loss === "number" && loss < 15) return false;
    const before = card.winpct_before;
    if (typeof before === "number" && before > 85 && !mate) return false;
  }

  const lowered = new Set(tags.map((t) => t.toLowerCase()));
  let trivial = false;
  for (const t of lowered) {
    if (TRIVIAL_TAGS.has(t)) {
      trivial = true;
      break;
    }
  }
  if (trivial && line.length <= 2 && !mate && (find == null || find < 0.55)) {
    return false;
  }

  return true;
}
