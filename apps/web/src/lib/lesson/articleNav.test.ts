import { describe, expect, it } from "vitest";
import { mainlineStep, occurrenceIndex, type NavNode } from "./articleNav";

const nodes: Record<string, NavNode> = {
  e4: { id: "e4", parentId: null },
  e5: { id: "e5", parentId: "e4" },
  nf3: { id: "nf3", parentId: "e5" },
  nc6: { id: "nc6", parentId: "nf3" },
  bb5: { id: "bb5", parentId: "nc6" },
  a6: { id: "a6", parentId: "bb5" },
  nf6: { id: "nf6", parentId: "bb5" },
};

const mainline = ["e4", "e5", "nf3", "nc6", "bb5", "a6"];

describe("mainlineStep", () => {
  it("advances and retreats on the main line", () => {
    expect(mainlineStep(mainline, nodes, null, 1)).toBe("e4");
    expect(mainlineStep(mainline, nodes, "e4", 1)).toBe("e5");
    expect(mainlineStep(mainline, nodes, "e5", -1)).toBe("e4");
    expect(mainlineStep(mainline, nodes, "e4", -1)).toBe(null);
  });

  it("does not wrap past the last mainline move", () => {
    expect(mainlineStep(mainline, nodes, "a6", 1)).toBeUndefined();
  });

  it("leaves a clicked sideline via the main line only", () => {
    // 3...Nf6 is a sibling of 3...a6 (Ruy Lopez vs Berlin).
    expect(mainlineStep(mainline, nodes, "nf6", 1)).toBe("a6");
    expect(mainlineStep(mainline, nodes, "nf6", -1)).toBe("bb5");
  });
});

describe("occurrenceIndex", () => {
  const body = [
    { type: "text", text: "first " },
    { type: "move", nodeId: "e4" },
    { type: "text", text: " " },
    { type: "move", nodeId: "c6" },
    { type: "text", text: " later " },
    { type: "move", nodeId: "e4" },
    { type: "text", text: " " },
    { type: "move", nodeId: "c6" },
  ];

  it("steps to the next restatement in document order", () => {
    expect(occurrenceIndex(body, "e4", null, 1)).toBe(1);
    expect(occurrenceIndex(body, "c6", 1, 1)).toBe(3);
    expect(occurrenceIndex(body, "e4", 3, 1)).toBe(5);
    expect(occurrenceIndex(body, "c6", 5, 1)).toBe(7);
  });

  it("steps back to the previous restatement", () => {
    expect(occurrenceIndex(body, "c6", 5, -1)).toBe(3);
    expect(occurrenceIndex(body, "e4", 3, -1)).toBe(1);
  });
});
