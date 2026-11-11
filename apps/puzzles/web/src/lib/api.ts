import { isLegalPuzzle } from "./chess/fen";
import type { Puzzle } from "./puzzle/types";

// Same-origin Desk mount uses /puzzles-api; standalone local defaults to proxy rewrite.
const base = import.meta.env.VITE_API_URL ?? (import.meta.env.BASE_URL?.startsWith("/puzzles") ? "/puzzles-api" : "");

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${base}${path}`);
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export function listPuzzles(params?: { theme?: string; minRating?: number; maxRating?: number }) {
  const query = new URLSearchParams();
  if (params?.theme) query.set("theme", params.theme);
  if (params?.minRating != null) query.set("min_rating", String(params.minRating));
  if (params?.maxRating != null) query.set("max_rating", String(params.maxRating));
  const suffix = query.toString() ? `?${query}` : "";
  return getJson<{ data: Puzzle[]; count: number }>(`/v1/puzzles${suffix}`).then((res) => {
    const data = res.data.filter(isLegalPuzzle);
    return { ...res, data, count: data.length };
  });
}

export function getPuzzle(id: string) {
  return getJson<Puzzle>(`/v1/puzzles/${id}`);
}

export function getMeta() {
  return getJson<{
    name: string;
    version: string;
    create_puzzle_url: string;
    themes?: string[];
    rating?: { min: number; max: number } | null;
  }>("/v1/meta");
}

export function createPuzzleUrl() {
  return import.meta.env.VITE_CREATE_PUZZLE_URL || "/#/cards/upload";
}
