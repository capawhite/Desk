import { describe, expect, it } from "vitest";
import { parseSequenceIds, sequenceQuery } from "./sequence";

describe("parseSequenceIds", () => {
  it("reads ordered seq and dedupes", () => {
    const params = new URLSearchParams("seq=a,b,%20a%20,c");
    expect(parseSequenceIds(params)).toEqual(["a", "b", "c"]);
  });

  it("falls back to single puzzle=", () => {
    expect(parseSequenceIds(new URLSearchParams("puzzle=grc-demo_03"))).toEqual(["grc-demo_03"]);
  });

  it("prefers seq over puzzle", () => {
    const params = new URLSearchParams("seq=x,y&puzzle=z");
    expect(parseSequenceIds(params)).toEqual(["x", "y"]);
  });

  it("returns empty when neither set", () => {
    expect(parseSequenceIds(new URLSearchParams())).toEqual([]);
  });
});

describe("sequenceQuery", () => {
  it("joins ids", () => {
    expect(sequenceQuery(["grc-demo_03", "grc-demo_09"])).toBe("grc-demo_03,grc-demo_09");
  });
});
