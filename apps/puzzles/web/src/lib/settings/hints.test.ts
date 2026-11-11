import { describe, expect, it } from "vitest";
import { hintFromUci, moveHint, storedHintUci } from "./hints";
import type { MoveNode } from "../puzzle/types";

const BACK_RANK = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1";

describe("move hints", () => {
  it("prefers a marked solution child", () => {
    const nodes: MoveNode[] = [
      { uci: "a1a2", san: "Ra2", is_solution: false, children: [] },
      { uci: "e1e8", san: "Re8#", is_solution: true, children: [] },
    ];
    expect(storedHintUci(nodes)).toBe("e1e8");
    expect(storedHintUci([])).toBeNull();
  });

  it("highlights the piece to move, not the destination", () => {
    const target = hintFromUci(BACK_RANK, "e1e8");
    expect(target?.from).toBe("e1");
    expect(target?.to).toBe("e8");
    expect(moveHint(target!)).toEqual({ highlightFrom: "e1" });
  });
});
