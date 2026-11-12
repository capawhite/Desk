import { fenBeforeUci, safeFen, validUciLine } from "../uci";
import type { ArticleBlock, ArticleMoveNode, ExerciseEvent, Lesson } from "./types";
import { exerciseBoardFen } from "./sync";

export function startFenOfBlock(block: ArticleBlock, fallback: string): string {
  if (block.type === "game") return block.startFen || fallback;
  if (block.type === "position") return block.fen || fallback;
  return fallback;
}

export function nodesOfBlock(block: ArticleBlock): Record<string, ArticleMoveNode> {
  if (block.type === "game") return block.nodes;
  if (block.type === "position") return block.nodes ?? {};
  return {};
}

export function lessonTag(lessonId: string): string {
  return `lesson:${lessonId}`;
}

export type CardFacing = {
  fen: string;
  suggestedBestUci: string | null;
  annotation: string;
};

function facing(fen: string, suggested: string | null, annotation: string): CardFacing {
  const safe = safeFen(fen);
  if (!safe) {
    return { fen: "", suggestedBestUci: null, annotation };
  }
  const line = suggested ? validUciLine(safe, [suggested]) : [];
  return {
    fen: safe,
    suggestedBestUci: line[0] ?? null,
    annotation,
  };
}

/** Video lesson: exercise board + solution, else prefer position-before lastMove when reconstructible. */
export function videoCardFacing(args: {
  lesson: Lesson;
  boardFen: string;
  lastMoveUci: string | null;
  activeExercise: ExerciseEvent | null;
  moveLabel?: string | null;
}): CardFacing {
  const { lesson, boardFen, lastMoveUci, activeExercise, moveLabel } = args;
  const note = moveLabel ? `Lesson move: ${moveLabel}` : "";

  if (activeExercise) {
    return facing(
      exerciseBoardFen(lesson, activeExercise),
      activeExercise.solution || null,
      activeExercise.prompt || "",
    );
  }

  if (lastMoveUci) {
    const before = fenBeforeUci(boardFen, lastMoveUci);
    if (before) return facing(before, lastMoveUci, note);
    // lastMove already legal from current board → use as suggestion on this fen
    return facing(boardFen, lastMoveUci, note);
  }

  return facing(boardFen, null, note);
}

/**
 * Article: card front = position before the selected move (parent fenAfter / start);
 * suggestion = that move's UCI. At game/position start: start FEN + optional lastMoveUci.
 */
export function articleCardFacing(
  block: ArticleBlock,
  nodeId: string | null,
  lessonInitialFen: string,
): CardFacing {
  const start = startFenOfBlock(block, lessonInitialFen);
  if (!nodeId) {
    const last = block.type === "position" ? block.lastMoveUci ?? null : null;
    return facing(
      start,
      last,
      block.type === "position" && block.caption ? block.caption : "",
    );
  }
  const nodes = nodesOfBlock(block);
  const node = nodes[nodeId];
  if (!node) return facing(start, null, "");
  const parentFen = node.parentId ? (nodes[node.parentId]?.fenAfter ?? start) : start;
  return facing(parentFen, node.uci || null, node.san ? `Lesson move: ${node.san}` : "");
}
