import { describe, expect, it } from "vitest";
import { historyFromLine } from "./playback";
import { mainLineUcis } from "./tree";
import type { MoveNode } from "./types";

describe("historyFromLine", () => {
  it("plays a mate-in-1 as a single user ply", () => {
    const fen = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1";
    const history = historyFromLine(fen, ["e1e8"]);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ uci: "e1e8", san: "Re8#", by: "user" });
  });

  it("keeps both sides on a mate-in-2 main line", () => {
    const fen = "2r3k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1";
    const tree: MoveNode[] = [
      {
        uci: "e2e8",
        san: "Re8+",
        is_solution: true,
        children: [
          {
            uci: "c8e8",
            san: "Rxe8",
            is_solution: true,
            children: [{ uci: "e1e8", san: "Rxe8#", is_solution: true, children: [] }],
          },
        ],
      },
    ];
    const history = historyFromLine(fen, mainLineUcis(tree));
    expect(history.map((ply) => `${ply.by}:${ply.san}`)).toEqual([
      "user:Re8+",
      "opponent:Rxe8",
      "user:Rxe8#",
    ]);
  });
});
