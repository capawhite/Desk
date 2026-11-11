import { fenKey } from "./fenKey";
import type { Analysis } from "./types";

/** In-memory analysis/reply cache. Same FEN always yields the same stored result. */
export class AnalysisCache {
  private readonly store = new Map<string, Analysis>();

  get(fen: string): Analysis | undefined {
    return this.store.get(fenKey(fen));
  }

  set(fen: string, analysis: Analysis): Analysis {
    this.store.set(fenKey(fen), analysis);
    return analysis;
  }

  has(fen: string): boolean {
    return this.store.has(fenKey(fen));
  }

  get size(): number {
    return this.store.size;
  }
}
