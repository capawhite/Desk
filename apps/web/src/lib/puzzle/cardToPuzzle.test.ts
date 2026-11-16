import { describe, expect, it } from "vitest";
import type { Card } from "../api";
import { cardToPuzzle } from "./cardToPuzzle";

function baseCard(over: Partial<Card> = {}): Card {
  return {
    id: "c1",
    fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
    side_to_move: "w",
    move_number: 3,
    severity: "blunder",
    tags: ["fork"],
    played_line: ["d2d4"],
    best_line: ["f3e5", "c6e5", "d1h5"],
    findability_score: 0.7,
    winpct_loss: 45,
    ...over,
  } as Card;
}

describe("cardToPuzzle", () => {
  it("builds a white-to-move puzzle from a worthy card", () => {
    const puzzle = cardToPuzzle(baseCard());
    expect(puzzle).not.toBeNull();
    expect(puzzle!.was_flipped).toBe(false);
    expect(puzzle!.tree.length).toBeGreaterThan(0);
    expect(puzzle!.id).toBe("grc-c1");
  });

  it("returns null when not puzzle-worthy", () => {
    expect(
      cardToPuzzle(
        baseCard({
          severity: "good",
          best_line: ["e2e4"],
          winpct_loss: 2,
        }),
      ),
    ).toBeNull();
  });
});
