import { formatScore, fullmoveFromFen } from "./score";
import type { AttemptLine, HistoryPly } from "./types";

export function lineLabel(history: HistoryPly[]): string {
  if (history.length === 0) return "Start";
  return formatScore(history, fullmoveFromFen(history[0].fenBefore || history[0].fenAfter));
}

export function snapshotAttempt(history: HistoryPly[], id: string): AttemptLine {
  return { id, label: lineLabel(history), history: history.map((ply) => ({ ...ply })) };
}

/** Keep a unique list of finished/abandoned tries plus the current line. */
export function rememberAttempt(existing: AttemptLine[], history: HistoryPly[]): AttemptLine[] {
  if (history.length === 0) return existing;
  const label = lineLabel(history);
  if (existing.some((line) => line.label === label)) return existing;
  return [...existing, snapshotAttempt(history, `try-${existing.length + 1}`)];
}

export const DEFAULT_PLY_CAP = 60;
