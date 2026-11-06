/** Interactive video lesson — Desk-owned static content for M1. */

export type BoardOrientation = "white" | "black";

export type MoveEvent = {
  id: string;
  time: number;
  type: "move";
  move: string; // UCI
};

/**
 * Absolute board snapshot at a video time (authoritative for variation-heavy lessons).
 * Optional lastMove is highlight-only when consecutive snaps differ by one legal ply.
 */
export type PositionEvent = {
  id: string;
  time: number;
  type: "position";
  fen: string; // piece placement + side to move preferred; placement-only accepted
  lastMove?: string; // UCI
};

export type ExerciseEvent = {
  id: string;
  time: number;
  type: "exercise";
  prompt: string;
  solution: string; // UCI
  explanation: string;
  allowRetry?: boolean;
};

export type LessonEvent = MoveEvent | PositionEvent | ExerciseEvent;

export type Lesson = {
  id: string;
  title: string;
  description: string;
  /** Path under public/, e.g. /videos/demo-lesson.mp4 — may be missing locally. */
  videoUrl: string;
  /** Synthetic scrubber length when the video file is absent (seconds). */
  durationHintSec: number;
  /**
   * Seconds to wait after a stamped event before updating the demo board.
   * Positive = board lags video (fixes early OCR / clip-remap stamps).
   */
  syncDelaySec?: number;
  initialFen: string;
  orientation: BoardOrientation;
  events: LessonEvent[];
};

export type DemoPosition = {
  fen: string;
  /** UCI of the last demonstration move at or before `time`, if any. */
  lastMoveUci: string | null;
  /** Move events applied (time ascending). */
  appliedMoves: string[];
};

export type AttemptResult = {
  ok: boolean;
  uci: string;
  fenAfter: string | null;
};

/** Clickable ply in an article lesson (PGN tree node with stored FEN). */
export type ArticleMoveNode = {
  id: string;
  san: string;
  uci: string;
  fenAfter: string;
  parentId: string | null;
  children: string[];
  comment?: string;
  ply: number;
};

export type ArticleInline =
  | { type: "text"; text: string }
  | { type: "move"; nodeId: string }
  | { type: "result"; text: string };

export type ArticleProseBlock = {
  type: "prose";
  id: string;
  inlines: ArticleInline[];
};

export type ArticleGameBlock = {
  type: "game";
  id: string;
  white: string;
  black: string;
  event?: string;
  result?: string;
  startFen: string;
  nodes: Record<string, ArticleMoveNode>;
  mainline: string[];
  body: ArticleInline[];
  needsReview?: boolean;
};

export type ArticlePositionBlock = {
  type: "position";
  id: string;
  fen: string;
  caption?: string;
  lastMoveUci?: string;
  nodes?: Record<string, ArticleMoveNode>;
  mainline?: string[];
  body?: ArticleInline[];
  needsReview?: boolean;
};

export type ArticleBlock = ArticleProseBlock | ArticleGameBlock | ArticlePositionBlock;

export type ArticleChapter = {
  id: string;
  number: number;
  title: string;
  blocks: ArticleBlock[];
  draft?: boolean;
};

export type ArticleLesson = {
  id: string;
  title: string;
  description: string;
  orientation: BoardOrientation;
  initialFen: string;
  chapters: ArticleChapter[];
};
