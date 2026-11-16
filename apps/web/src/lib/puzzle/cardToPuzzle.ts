import { Chess } from "chess.js";
import type { Card } from "../api";
import { displayTags } from "../cardTags";
import { flipFen, flipUci } from "./flip";
import { isPuzzleWorthy } from "./puzzleFilter";

export type RelaxedGoal = "mate" | "win_material" | "win" | "draw";

export type RelaxedMoveNode = {
  uci: string;
  san: string;
  is_solution: boolean;
  children: RelaxedMoveNode[];
  comment?: string;
};

export type RelaxedPuzzle = {
  id: string;
  start_fen: string;
  goal: RelaxedGoal;
  rating?: number;
  themes: string[];
  source?: { name: string; id?: string; url?: string };
  was_flipped: boolean;
  original_fen: string;
  tree: RelaxedMoveNode[];
};

function applyUci(game: Chess, uci: string) {
  if (!uci || uci.length < 4) return null;
  return game.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined,
  });
}

function lineToTree(fen: string, ucis: string[]): RelaxedMoveNode[] {
  if (!ucis.length) return [];
  try {
    const game = new Chess(fen);
    const roots: RelaxedMoveNode[] = [];
    let bucket = roots;
    for (const uci of ucis) {
      const move = applyUci(game, uci);
      if (!move) return [];
      const node: RelaxedMoveNode = {
        uci: `${move.from}${move.to}${move.promotion ?? ""}`,
        san: move.san,
        is_solution: true,
        children: [],
      };
      bucket.push(node);
      bucket = node.children;
    }
    return roots;
  } catch {
    return [];
  }
}

function inferGoal(tags: string[]): RelaxedGoal {
  const set = new Set(tags.map((t) => t.toLowerCase()));
  if (
    set.has("missed_mate") ||
    set.has("mate") ||
    set.has("matein1") ||
    set.has("matein2") ||
    set.has("matein3") ||
    [...set].some((t) => t.includes("mate"))
  ) {
    return "mate";
  }
  return "win";
}

/** Convert a GRC card into a Relaxed puzzle (always White to move). */
export function cardToPuzzle(card: Card): RelaxedPuzzle | null {
  const best = (card.best_line ?? []).filter((u) => u && u.length >= 4);
  if (!best.length) return null;
  if (!isPuzzleWorthy(card)) return null;

  const originalFen = card.fen;
  let fen = card.fen;
  let line = best;
  let wasFlipped = false;

  try {
    const turn = new Chess(fen).turn();
    if (turn === "b") {
      fen = flipFen(fen);
      line = best.map(flipUci);
      wasFlipped = true;
      if (new Chess(fen).turn() !== "w") return null;
    }
  } catch {
    return null;
  }

  const tree = lineToTree(fen, line);
  if (!tree.length) return null;

  return {
    id: `grc-${card.id}`,
    start_fen: fen,
    original_fen: originalFen,
    was_flipped: wasFlipped,
    goal: inferGoal(card.tags ?? []),
    themes: displayTags(card.tags ?? []),
    source: { name: "game-review-cards", id: card.id },
    tree,
  };
}

export function encodePuzzlePayload(puzzle: RelaxedPuzzle): string {
  const json = JSON.stringify(puzzle);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const PUZZLE_HANDOFF_KEY = "grc_puzzle_handoff";
