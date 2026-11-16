import { describe, expect, it } from "vitest";
import { displayTags, formatTagLabel, isDisplayTag } from "./cardTags";

describe("cardTags", () => {
  it("hides pipeline and severity tags", () => {
    expect(isDisplayTag("cook")).toBe(false);
    expect(isDisplayTag("only_move_ish")).toBe(false);
    expect(isDisplayTag("after_opponent_error")).toBe(false);
    expect(isDisplayTag("brilliant")).toBe(false);
    expect(isDisplayTag("middlegame")).toBe(false);
    expect(isDisplayTag("check")).toBe(false);
    expect(isDisplayTag("mateIn1")).toBe(true);
    expect(isDisplayTag("fork")).toBe(true);
  });

  it("filters a mixed tag list", () => {
    expect(
      displayTags([
        "brilliant",
        "middlegame",
        "check",
        "only_move_ish",
        "after_opponent_error",
        "cook",
        "mateIn1",
        "mate",
      ]),
    ).toEqual(["mateIn1", "mate"]);
  });

  it("formats motif labels", () => {
    expect(formatTagLabel("mateIn1")).toBe("Mate in 1");
  });
});
