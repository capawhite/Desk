import { describe, expect, it } from "vitest";
import { AnalysisCache } from "./cache";
import { CachedAnalyzer } from "./client";
import { fenKey } from "./fenKey";
import { parseBestMove, parseInfoScore, toWhitePov } from "./score";
import type { Analysis, Analyzer } from "./types";

describe("fen key and scores", () => {
  it("ignores clock fields in the cache key", () => {
    expect(fenKey("8/8/8/8/8/8/8/8 w - - 0 1")).toBe(fenKey("8/8/8/8/8/8/8/8 w - - 12 40"));
  });

  it("parses UCI info scores and bestmove", () => {
    expect(parseInfoScore("info depth 10 score cp 34 nodes 100")).toEqual({ cp: 34, mate: null });
    expect(parseInfoScore("info score mate -2")).toEqual({ cp: null, mate: -2 });
    expect(parseBestMove("bestmove e2e4 ponder e7e5")).toBe("e2e4");
    expect(parseBestMove("bestmove (none)")).toBeNull();
  });

  it("converts side-to-move scores to White POV", () => {
    expect(toWhitePov({ cp: 80, mate: null }, "w")).toEqual({ cp: 80, mate: null });
    expect(toWhitePov({ cp: 80, mate: null }, "b")).toEqual({ cp: -80, mate: null });
    expect(toWhitePov({ cp: null, mate: 1 }, "b")).toEqual({ cp: null, mate: -1 });
  });
});

describe("analysis cache", () => {
  it("returns the same analysis for a retaken-back FEN", async () => {
    let calls = 0;
    const inner: Analyzer = {
      async analyze(fen): Promise<Analysis> {
        calls += 1;
        return { fen, bestMove: "e7e5", eval: { cp: 10, mate: null } };
      },
    };
    const cached = new CachedAnalyzer(inner);
    const fenA = "4k3/8/8/8/8/8/8/4K3 b - - 0 1";
    const fenB = "4k3/8/8/8/8/8/8/4K3 b - - 3 12";
    const first = await cached.analyze(fenA);
    const second = await cached.analyze(fenB);
    expect(first.bestMove).toBe("e7e5");
    expect(second).toEqual(first);
    expect(calls).toBe(1);
  });

  it("stores by key on the raw cache", () => {
    const cache = new AnalysisCache();
    cache.set("8/8/8/8/8/8/8/8 w - - 0 1", {
      fen: "x",
      bestMove: "a2a3",
      eval: { cp: 0, mate: null },
    });
    expect(cache.has("8/8/8/8/8/8/8/8 w - - 9 9")).toBe(true);
  });
});
