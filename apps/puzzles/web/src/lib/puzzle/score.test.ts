import { describe, expect, it } from "vitest";
import { formatScore, fullmoveFromFen } from "./score";
import type { HistoryPly } from "./types";

function ply(san: string, by: HistoryPly["by"] = "user"): HistoryPly {
  return { uci: "a1a1", san, fenBefore: "", fenAfter: "", by };
}

describe("formatScore", () => {
  it("numbers a pair of plies as one move", () => {
    expect(formatScore([ply("Re7"), ply("Re8+", "opponent")])).toBe("1. Re7 Re8+");
  });

  it("leaves a trailing White move without a Black reply", () => {
    expect(formatScore([ply("Re7"), ply("Re8+", "opponent"), ply("h4")])).toBe("1. Re7 Re8+ 2. h4");
  });

  it("uses the FEN full-move number", () => {
    expect(fullmoveFromFen("8/8/8/8/8/8/8/8 w - - 0 12")).toBe(12);
    expect(formatScore([ply("Qa3#")], 12)).toBe("12. Qa3#");
  });
});
