import { describe, expect, it } from "vitest";
import { motifWhy } from "./motifWhy";

describe("motifWhy", () => {
  it("returns a blurb for the first known motif", () => {
    expect(motifWhy(["opening", "fork"])).toMatch(/two targets/i);
  });

  it("returns null when no motif matches", () => {
    expect(motifWhy(["opening", "middlegame"])).toBeNull();
    expect(motifWhy([])).toBeNull();
    expect(motifWhy(null)).toBeNull();
  });
});
