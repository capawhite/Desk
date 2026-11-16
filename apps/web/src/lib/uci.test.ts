import { describe, expect, it } from "vitest";
import { parseUciLine, safeFen, uciLineToSan, validUciLine } from "./uci";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("uci helpers", () => {
  it("safeFen accepts start and rejects garbage", () => {
    expect(safeFen(START)?.startsWith("rnbqkbnr")).toBe(true);
    expect(safeFen("not-a-fen")).toBeNull();
  });

  it("parseUciLine splits moves", () => {
    expect(parseUciLine("e2e4 e7e5")).toEqual(["e2e4", "e7e5"]);
    expect(parseUciLine("")).toEqual([]);
  });

  it("validUciLine stops at illegal moves", () => {
    expect(validUciLine(START, ["e2e4", "e7e5", "a1a8"])).toEqual(["e2e4", "e7e5"]);
  });

  it("uciLineToSan converts a legal line", () => {
    expect(uciLineToSan(START, ["e2e4", "e7e5"])).toMatch(/e4/);
  });
});
