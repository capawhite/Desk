import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CachedAnalyzer } from "./client";
import { legalFallback, StockfishAnalyzer } from "./stockfish";
import type { Analysis, SearchLimits } from "./types";
import { DEFAULT_SEARCH } from "./types";

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export function useEngine() {
  const client = useRef<CachedAnalyzer | null>(null);
  const [version, setVersion] = useState(0);
  const versionRef = useRef(0);
  versionRef.current = version;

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
    } catch (err) {
      if (isAbortError(err)) throw err;
      return legalFallback(fen);
    }
  }, []);

  const peek = useCallback((fen: string): Analysis | undefined => {
    return client.current?.peek(fen);
  }, []);

  const cancel = useCallback(() => {
    client.current?.cancel();
  }, []);

  // Stable identity: version bumps must re-render consumers (eval UI) but must
  // NOT change `engine` referential equality — SolvePage layout effects depend
  // on it and would infinite-loop otherwise.
  return useMemo(
    () => ({
      analyze,
      peek,
      cancel,
      get version() {
        return versionRef.current;
      },
    }),
    [analyze, peek, cancel],
  );
}
