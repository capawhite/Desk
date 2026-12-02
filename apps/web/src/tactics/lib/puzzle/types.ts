export type Goal = "mate" | "win_material" | "win" | "draw";

export type EvalScore = {
  cp: number | null;
  mate: number | null;
};

export type MoveNode = {
  uci: string;
  san: string;
  comment?: string;
  is_solution: boolean;
  eval?: EvalScore;
  children: MoveNode[];
};

export type LeadInMove = {
  uci: string;
  san: string;
};

export type PuzzleSource = {
  name: string;
  id?: string;
  url?: string;
};

export type Puzzle = {
  id: string;
  start_fen: string;
  lead_in_move?: LeadInMove;
  goal: Goal;
  rating?: number;
  themes: string[];
  source?: PuzzleSource;
  was_flipped: boolean;
  original_fen: string;
  tree: MoveNode[];
};

export type HistoryPly = {
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  by: "user" | "opponent";
};

export type PlayMode = "strict" | "discovery";

export type Outcome = "clean" | "alternate_route" | "after_retries" | "drew_instead" | "gave_up";

export type SessionStatus =
  | "solving"
  | "solved"
  | "off_track"
  | "drawn"
  | "capped"
  | "abandoned"
  | "checkmated";

export type PlayKind =
  | "accepted"
  | "solved"
  | "alternate_mate"
  | "alternate_ok"
  | "alternate_route"
  | "wrong"
  | "illegal"
  | "busy"
  | "off_track"
  | "drawn"
  | "capped"
  | "checkmated";

export type ReplySource = "stored" | "search" | "none";

export type AttemptLine = {
  id: string;
  label: string;
  history: HistoryPly[];
};

export type PlayResult = {
  ok: boolean;
  kind: PlayKind;
  uci: string;
  san?: string;
  reply?: { uci: string; san: string };
  missCount: number;
  /** Short instructional note from the move node, when present. */
  comment?: string;
};

export type StrictSession = {
  puzzle: Puzzle;
  fen: string;
  nodes: MoveNode[];
  history: HistoryPly[];
  missCount: number;
  status: SessionStatus;
  lastWrongUci: string | null;
};
