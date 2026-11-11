import type { EvalScore } from "./types";

/** Flip a White-POV score to the other side, or STM-POV to White. */
export function flipScore(score: EvalScore): EvalScore {
  return {
    cp: score.cp === null ? null : -score.cp,
    mate: score.mate === null ? null : -score.mate,
  };
}

/** Engine scores are side-to-move. Convert to White POV. */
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

/** Last `info … pv …` UCI ply list (stops at next token that is not a move). */
export function parseInfoPv(line: string): string[] | null {
  if (!line.startsWith("info ") || !/\bpv\b/.test(line)) return null;
  const parts = line.trim().split(/\s+/);
  const idx = parts.indexOf("pv");
  if (idx < 0) return null;
  const pv: string[] = [];
  for (let i = idx + 1; i < parts.length; i += 1) {
    const tok = parts[i]!;
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(tok)) break;
    pv.push(tok);
  }
  return pv.length ? pv : null;
}

/** Compact White-POV eval. Mate uses M / -M. */
export function formatEval(score: EvalScore): string {
  if (score.mate !== null) {
    return score.mate > 0 ? `M${score.mate}` : `-M${Math.abs(score.mate)}`;
  }
  const pawns = (score.cp ?? 0) / 100;
  const body = Math.abs(pawns).toFixed(1);
  if (pawns > 0) return `+${body}`;
  if (pawns < 0) return `-${body}`;
  return "0.0";
}
