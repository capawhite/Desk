import { describe, expect, it } from "vitest";
import { checkedKingSquare, isLegalFen } from "./fen";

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

describe("checkedKingSquare", () => {
  it("returns null when not in check", () => {
    expect(checkedKingSquare("6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1")).toBeNull();
  });

  it("returns the side-to-move king square in check", () => {
    // White rook on e2 checking black king on e8 — black to move.
    expect(checkedKingSquare("4k3/8/8/8/8/8/4R3/4K3 b - - 0 1")).toBe("e8");
  });
});
