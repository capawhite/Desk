import { describe, expect, it } from "vitest";
import { evalBarRatio, formatEval, formatWinPercent } from "./evalFormat";

describe("eval display", () => {
  it("formats pawns and mates from White's point of view", () => {
    expect(formatEval({ cp: 120, mate: null })).toBe("+1.2");
    expect(formatEval({ cp: -50, mate: null })).toBe("-0.5");
    expect(formatEval({ cp: 0, mate: null })).toBe("0.0");
    expect(formatEval({ cp: null, mate: 2 })).toBe("M2");
    expect(formatEval({ cp: null, mate: -1 })).toBe("-M1");
  });

  it("maps a winning score to a high bar ratio and percent", () => {
    const score = { cp: 300, mate: null };
    expect(evalBarRatio(score)).toBeGreaterThan(0.7);
    expect(formatWinPercent(score)).toMatch(/^\d+%$/);
  });
});
