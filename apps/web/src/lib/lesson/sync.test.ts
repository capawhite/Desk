import { describe, expect, it } from "vitest";
import { SAMPLE_LESSON } from "./sampleLesson";
import {
  checkAttempt,
  crossedIncompleteExercises,
  demoPositionAt,
  exerciseAt,
  exerciseBoardFen,
  exerciseToActivate,
} from "./sync";
import type { Lesson } from "./types";

describe("demoPositionAt", () => {
  it("is start before first move", () => {
    const p = demoPositionAt(SAMPLE_LESSON, 10);
    expect(p.appliedMoves).toEqual([]);
    expect(p.lastMoveUci).toBeNull();
    expect(p.fen.startsWith("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w")).toBe(true);
  });

  it("applies moves by timestamp", () => {
    expect(demoPositionAt(SAMPLE_LESSON, 15).appliedMoves).toEqual(["e2e4"]);
    expect(demoPositionAt(SAMPLE_LESSON, 25).appliedMoves).toEqual(["e2e4", "e7e5"]);
    expect(demoPositionAt(SAMPLE_LESSON, 50).appliedMoves).toEqual(["e2e4", "e7e5"]);
  });

  it("rebuilds correctly when seeking backward", () => {
    expect(demoPositionAt(SAMPLE_LESSON, 50).appliedMoves).toHaveLength(2);
    expect(demoPositionAt(SAMPLE_LESSON, 16).appliedMoves).toEqual(["e2e4"]);
    expect(demoPositionAt(SAMPLE_LESSON, 0).appliedMoves).toEqual([]);
  });

  it("uses latest position snapshot when lesson has position events", () => {
    const fenLesson: Lesson = {
      ...SAMPLE_LESSON,
      id: "fen-demo",
      events: [
        {
          id: "p1",
          time: 10,
          type: "position",
          fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1",
          lastMove: "e2e4",
        },
        {
          id: "p2",
          time: 20,
          type: "position",
          fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
          lastMove: "e7e5",
        },
        // Variation wipe — not reachable as a continuous game from p2
        {
          id: "p3",
          time: 30,
          type: "position",
          fen: "rnbqkb1r/pppppppp/5n2/8/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 1",
        },
      ],
    };
    expect(demoPositionAt(fenLesson, 5).lastMoveUci).toBeNull();
    expect(demoPositionAt(fenLesson, 15).lastMoveUci).toBe("e2e4");
    expect(demoPositionAt(fenLesson, 25).fen.startsWith("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR")).toBe(
      true,
    );
    const afterWipe = demoPositionAt(fenLesson, 35);
    expect(afterWipe.fen.startsWith("rnbqkb1r/pppppppp/5n2/8/8/5N2/PPPPPPPP/RNBQKB1R")).toBe(true);
    expect(afterWipe.lastMoveUci).toBeNull();
    expect(afterWipe.appliedMoves).toEqual([]);
  });

  it("applies syncDelaySec so board lags video (event at 15 appears at video 17)", () => {
    const delayed: Lesson = {
      ...SAMPLE_LESSON,
      id: "fen-delay",
      syncDelaySec: 2,
      events: [
        {
          id: "p1",
          time: 15,
          type: "position",
          fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1",
          lastMove: "e2e4",
        },
      ],
    };
    expect(demoPositionAt(delayed, 15).lastMoveUci).toBeNull();
    expect(demoPositionAt(delayed, 16.9).lastMoveUci).toBeNull();
    expect(demoPositionAt(delayed, 17).lastMoveUci).toBe("e2e4");
  });
});

describe("exercises", () => {
  it("activates when crossing the exercise time forward", () => {
    const empty = new Set<string>();
    const crossed = crossedIncompleteExercises(SAMPLE_LESSON, 39, 40.2, empty);
    expect(crossed).toHaveLength(1);
    expect(crossed[0]!.id).toBe("ex1");
    expect(exerciseToActivate(SAMPLE_LESSON, 39, 40.2, empty)?.id).toBe("ex1");
  });

  it("does not re-activate a completed exercise while continuing", () => {
    const done = new Set(["ex1"]);
    expect(exerciseToActivate(SAMPLE_LESSON, 40, 45, done)).toBeNull();
    expect(exerciseAt(SAMPLE_LESSON, 45, done)).toBeNull();
  });

  it("re-activates after seeking back before the exercise then forward again", () => {
    const empty = new Set<string>();
    expect(exerciseToActivate(SAMPLE_LESSON, 50, 35, empty)?.id).toBeUndefined();
    // Landing after incomplete exercise via backward seek
    expect(exerciseToActivate(SAMPLE_LESSON, 50, 42, empty)?.id).toBe("ex1");
  });

  it("exercise board is after e4 e5", () => {
    const ex = SAMPLE_LESSON.events.find((e) => e.type === "exercise")!;
    const fen = exerciseBoardFen(SAMPLE_LESSON, ex);
    expect(fen.startsWith("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w")).toBe(true);
  });

  it("grades attempts without mutating the demo line helper", () => {
    const ex = SAMPLE_LESSON.events.find((e) => e.type === "exercise")!;
    const fen = exerciseBoardFen(SAMPLE_LESSON, ex);
    expect(checkAttempt(fen, ex.solution, "g1f3").ok).toBe(true);
    expect(checkAttempt(fen, ex.solution, "b1c3").ok).toBe(false);
    // Demo position at t=50 still only has the two demo moves
    expect(demoPositionAt(SAMPLE_LESSON, 50).appliedMoves).toEqual(["e2e4", "e7e5"]);
  });
});
