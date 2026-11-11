import { describe, expect, it } from "vitest";
import { SAMPLE_LESSON } from "./sampleLesson";
import { isValidFen, validateLesson } from "./validate";
import type { Lesson } from "./types";

describe("validateLesson", () => {
  it("accepts the sample lesson", () => {
    expect(validateLesson(SAMPLE_LESSON)).toEqual({ ok: true });
  });

  it("rejects invalid FEN", () => {
    const bad: Lesson = { ...SAMPLE_LESSON, initialFen: "not-a-fen" };
    const res = validateLesson(bad);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0]).toMatch(/Invalid initial FEN/);
  });

  it("rejects illegal demonstration moves", () => {
    const bad: Lesson = {
      ...SAMPLE_LESSON,
      events: [{ id: "x", time: 1, type: "move", move: "e2e5" }],
    };
    const res = validateLesson(bad);
    expect(res.ok).toBe(false);
  });

  it("rejects illegal exercise solutions on their position", () => {
    const bad: Lesson = {
      ...SAMPLE_LESSON,
      events: [
        { id: "m1", time: 1, type: "move", move: "e2e4" },
        {
          id: "ex",
          time: 2,
          type: "exercise",
          prompt: "x",
          solution: "a2a8",
          explanation: "y",
        },
      ],
    };
    const res = validateLesson(bad);
    expect(res.ok).toBe(false);
  });
});

describe("isValidFen", () => {
  it("checks start position", () => {
    expect(isValidFen(SAMPLE_LESSON.initialFen)).toBe(true);
    expect(isValidFen("bad")).toBe(false);
  });
});
