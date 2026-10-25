import { describe, expect, it } from "vitest";
import { formatEval, parseBestMove, parseInfoPv, parseInfoScore, toWhitePov } from "./score";

describe("parseInfoPv", () => {
  it("extracts UCI plies after pv", () => {
    const line =
      "info depth 12 score cp 34 nodes 1000 nps 1 time 1 pv e2e4 e7e5 g1f3 b8c3";
    expect(parseInfoPv(line)).toEqual(["e2e4", "e7e5", "g1f3", "b8c3"]);
  });

  it("returns null without pv", () => {
    expect(parseInfoPv("info depth 12 score cp 34")).toBeNull();
  });
});

describe("parseInfoScore / bestmove", () => {
  it("parses cp and mate", () => {
    expect(parseInfoScore("info depth 10 score cp -42")).toEqual({ cp: -42, mate: null });
    expect(parseInfoScore("info depth 10 score mate 3")).toEqual({ cp: null, mate: 3 });
  });

  it("parses bestmove", () => {
    expect(parseBestMove("bestmove e2e4 ponder e7e5")).toBe("e2e4");
    expect(parseBestMove("bestmove (none)")).toBeNull();
  });
});

describe("formatEval", () => {
  it("formats white pov", () => {
    expect(formatEval({ cp: 140, mate: null })).toBe("+1.4");
    expect(formatEval(toWhitePov({ cp: 40, mate: null }, "b"))).toBe("-0.4");
    expect(formatEval({ cp: null, mate: 2 })).toBe("M2");
  });
});
