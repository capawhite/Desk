export type EvalScore = {
  cp: number | null;
  mate: number | null;
};

export type SearchLimits = {
  depth?: number;
  nodes?: number;
};

export type Analysis = {
  fen: string;
  bestMove: string | null;
  eval: EvalScore;
  /** Principal variation as UCI plies (may be empty). */
  pv: string[];
};

export type Analyzer = {
  analyze(fen: string, limits?: SearchLimits): Promise<Analysis>;
  /** Abort in-flight / queued searches (optional). */
  cancel?: () => void;
  dispose?: () => void;
};

/** Default search: fixed depth, not clock time. */
export const DEFAULT_SEARCH: SearchLimits = { depth: 12 };

export const STRONG_SEARCH: SearchLimits = { depth: 14 };
