import { Chess } from "chess.js";
import { deliversMate, parseUci } from "../chess/uci";
import type { MoveNode, Puzzle } from "./types";

/** Every legal move from `fen` that is checkmate. */
export function allMatingUcis(fen: string): string[] {
  try {
    const game = new Chess(fen);
    const found: string[] = [];
    for (const move of game.moves({ verbose: true })) {
      const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
      if (deliversMate(fen, uci)) found.push(uci);
    }
    return found;
  } catch {
    return [];
  }
}

function storedNextUcis(nodes: MoveNode[]): string[] {
  const marked = nodes.filter((node) => node.is_solution).map((node) => node.uci);
  return marked.length > 0 ? marked : nodes.map((node) => node.uci);
}

/**
 * Next moves that solve or continue a solution from this position.
 * Mate puzzles also include every immediate mate, even if the tree only stored one.
 */
export function nextSolutionUcis(fen: string, puzzle: Puzzle, nodes: MoveNode[]): string[] {
  const stored = storedNextUcis(nodes);
  const mates = puzzle.goal === "mate" ? allMatingUcis(fen) : [];
  return [...new Set([...stored, ...mates])];
}

export function arrowsFromUcis(ucis: string[]): [string, string, string][] {
  const arrows: [string, string, string][] = [];
  for (const uci of ucis) {
    const parts = parseUci(uci);
    if (!parts) continue;
    arrows.push([parts.from, parts.to, "rgba(61, 107, 90, 0.85)"]);
  }
  return arrows;
}
