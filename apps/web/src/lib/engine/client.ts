import { AnalysisCache } from "./cache";
import { fenKey } from "./fenKey";
import { DEFAULT_SEARCH, type Analysis, type Analyzer, type SearchLimits } from "./types";

/**
 * Cached analyzer. A retaken-back-and-replayed position always gets the
 * same reply because the first search is stored by FEN key.
 */
export class CachedAnalyzer implements Analyzer {
  constructor(
    private readonly inner: Analyzer,
    private readonly cache = new AnalysisCache(),
    private readonly limits: SearchLimits = DEFAULT_SEARCH,
  ) {}

  async analyze(fen: string, limits?: SearchLimits): Promise<Analysis> {
    const hit = this.cache.get(fen);
    if (hit) return hit;
    const result = await this.inner.analyze(fen, limits ?? this.limits);
    // Always store/return fenKey so callers can match analysis to the board FEN.
    return this.cache.set(fen, { ...result, fen: fenKey(fen) });
  }

  peek(fen: string): Analysis | undefined {
    return this.cache.get(fen);
  }

  cancel() {
    this.inner.cancel?.();
  }

  dispose() {
    this.inner.dispose?.();
  }
}
