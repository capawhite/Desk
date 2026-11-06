import { describe, expect, it } from "vitest";
import { buildSpeechQueue, pickSpanishVoice, stripNotes } from "./lessonSpeech";
import type { ArticleBlock } from "./types";

const theory: ArticleBlock = {
  type: "game",
  id: "c10-theory",
  white: "Teoría",
  black: "Avance",
  startFen: "",
  nodes: {
    n1: {
      id: "n1",
      san: "e4",
      uci: "e2e4",
      fenAfter: "",
      parentId: null,
      children: ["n2"],
      ply: 1,
    },
    n2: {
      id: "n2",
      san: "c6",
      uci: "c7c6",
      fenAfter: "",
      parentId: "n1",
      children: [],
      ply: 2,
    },
    n3: {
      id: "n3",
      san: "Cf3",
      uci: "g1f3",
      fenAfter: "",
      parentId: "n2",
      children: [],
      ply: 3,
    },
  },
  mainline: ["n1", "n2"],
  body: [
    { type: "text", text: "Después de las jugadas iniciales " },
    { type: "move", nodeId: "n1" },
    { type: "text", text: " " },
    { type: "move", nodeId: "n2" },
    { type: "text", text: " [" },
    { type: "move", nodeId: "n3" },
    { type: "text", text: " nota interior] luego " },
    { type: "result", text: "1-0" },
  ],
};

describe("stripNotes", () => {
  it("drops nested brackets and keeps surrounding prose", () => {
    expect(stripNotes("hola [oculto] mundo", 0).spoken.replace(/\s+/g, " ").trim()).toBe("hola mundo");
    expect(stripNotes("a (b (c) d) e", 0).spoken.replace(/\s+/g, " ").trim()).toBe("a e");
    expect(stripNotes("sigue", 1).spoken).toBe("");
    expect(stripNotes("cierra] fuera", 1).spoken.trim()).toBe("fuera");
  });
});

describe("buildSpeechQueue", () => {
  it("skips nested notes by default", () => {
    const q = buildSpeechQueue({ blocks: [theory] }, { includeNotes: false });
    const moves = q.filter((c) => c.kind === "move").map((c) => c.nodeId);
    expect(moves).toEqual(["n1", "n2"]);
    expect(q[0]).toMatchObject({ kind: "head", text: "Teoría contra Avance" });
    expect(q.some((c) => c.kind === "result" && c.text === "ganan las blancas")).toBe(true);
    expect(q.some((c) => c.nodeId === "n3")).toBe(false);
  });

  it("includes nested notes when asked", () => {
    const q = buildSpeechQueue({ blocks: [theory] }, { includeNotes: true });
    const moves = q.filter((c) => c.kind === "move").map((c) => c.nodeId);
    expect(moves).toEqual(["n1", "n2", "n3"]);
  });

  it("starts from a later inline", () => {
    const q = buildSpeechQueue(
      { blocks: [theory] },
      { includeNotes: false, from: { blockId: "c10-theory", inlineIndex: 3 } },
    );
    expect(q[0]?.kind).toBe("move");
    expect(q[0]?.nodeId).toBe("n2");
    expect(q.some((c) => c.nodeId === "n1")).toBe(false);
  });
});

describe("pickSpanishVoice", () => {
  it("prefers es-ES", () => {
    const voices = [
      { lang: "en-US", name: "Samantha" },
      { lang: "es-MX", name: "Paulina" },
      { lang: "es-ES", name: "Monica" },
    ] as SpeechSynthesisVoice[];
    expect(pickSpanishVoice(voices)?.name).toBe("Monica");
  });

  it("returns null when there is no Spanish voice", () => {
    const voices = [{ lang: "en-US", name: "Samantha" }] as SpeechSynthesisVoice[];
    expect(pickSpanishVoice(voices)).toBeNull();
  });
});
