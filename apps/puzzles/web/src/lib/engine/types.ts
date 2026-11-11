import type { EvalScore } from "../puzzle/types";

export type SearchLimits = {
  depth?: number;
  nodes?: number;
};

export type Analysis = {
  fen: string;
  bestMove: string | null;
  eval: EvalScore;
};

export type Analyzer = {
  analyze(fen: string, limits?: SearchLimits): Promise<Analysis>;
  dispose?: () => void;
};

/** Default search: fixed depth, not clock time. */
export const DEFAULT_SEARCH: SearchLimits = { depth: 12 };

export const STRONG_SEARCH: SearchLimits = { depth: 16 };
