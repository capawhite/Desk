import { describe, expect, it } from "vitest";
import { isLegalFen } from "./fen";

describe("isLegalFen", () => {
  it("accepts a normal starting puzzle", () => {
    expect(isLegalFen("6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1")).toBe(true);
  });

  it("rejects White to move while Black is already in check", () => {
    expect(isLegalFen("k7/8/1K6/8/8/8/8/Q7 w - - 0 1")).toBe(false);
  });

  it("rejects a garbage FEN", () => {
    expect(isLegalFen("not-a-fen")).toBe(false);
  });
});
