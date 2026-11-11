import type { EvalScore } from "../puzzle/types";

/** Flip a White-POV score to the other side, or STM-POV to White. */
export function flipScore(score: EvalScore): EvalScore {
  return {
    cp: score.cp === null ? null : -score.cp,
    mate: score.mate === null ? null : -score.mate,
  };
}

/** Engine scores are side-to-move. Convert to White / solver POV. */
export function toWhitePov(score: EvalScore, stm: "w" | "b"): EvalScore {
  return stm === "w" ? score : flipScore(score);
}

const SCORE_RE = /\bscore\s+(cp|mate)\s+(-?\d+)/;

export function parseInfoScore(line: string): EvalScore | null {
  const match = line.match(SCORE_RE);
  if (!match) return null;
  const value = Number(match[2]);
  if (match[1] === "mate") return { cp: null, mate: value };
  return { cp: value, mate: null };
}

export function parseBestMove(line: string): string | null {
  if (!line.startsWith("bestmove")) return null;
  const parts = line.trim().split(/\s+/);
  const move = parts[1];
  if (!move || move === "(none)") return null;
  return move;
}
