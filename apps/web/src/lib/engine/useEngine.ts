import { useCallback, useEffect, useRef, useState } from "react";
import { CachedAnalyzer } from "./client";
import { legalFallback, StockfishAnalyzer } from "./stockfish";
import type { Analysis, SearchLimits } from "./types";
import { DEFAULT_SEARCH } from "./types";

export function useEngine() {
  const client = useRef<CachedAnalyzer | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const inner = new StockfishAnalyzer();
    client.current = new CachedAnalyzer(inner);
    return () => {
      inner.dispose();
      client.current = null;
    };
  }, []);

  const analyze = useCallback(async (fen: string, limits?: SearchLimits): Promise<Analysis> => {
    try {
      if (!client.current) return legalFallback(fen);
      const result = await client.current.analyze(fen, limits ?? DEFAULT_SEARCH);
      // Bump only when the cached result is new work — callers that only need
      // the Promise should not force a parent re-render on every analyze().
      setVersion((n) => n + 1);
      return result;
    } catch {
      return legalFallback(fen);
    }
  }, []);

  const peek = useCallback((fen: string): Analysis | undefined => {
    return client.current?.peek(fen);
  }, []);

  return { analyze, peek, version };
}
