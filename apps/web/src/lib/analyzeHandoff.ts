/** Session handoff for card → free analysis (avoids huge FEN query strings). */

export const ANALYZE_HANDOFF_KEY = "desk_analyze_handoff";

export type AnalyzeHandoff = {
  fen: string;
  orientation?: "white" | "black";
  suggestedBestUci?: string | null;
  /** Optional label shown above the board (e.g. opponents). */
  title?: string | null;
  /** Where “Back” should go; defaults to browser history. */
  returnTo?: string | null;
};

/** Survives React StrictMode remounts; cleared explicitly on leave. */
let memory: AnalyzeHandoff | null = null;

function parseStored(raw: string | null): AnalyzeHandoff | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as AnalyzeHandoff;
    if (!data?.fen || typeof data.fen !== "string") return null;
    return data;
  } catch {
    return null;
  }
}

export function stashAnalyzeHandoff(payload: AnalyzeHandoff): void {
  memory = payload;
  sessionStorage.setItem(ANALYZE_HANDOFF_KEY, JSON.stringify(payload));
}

export function readAnalyzeHandoff(): AnalyzeHandoff | null {
  if (memory?.fen) return memory;
  const fromStore = parseStored(sessionStorage.getItem(ANALYZE_HANDOFF_KEY));
  if (fromStore) memory = fromStore;
  return fromStore;
}

/** @deprecated prefer readAnalyzeHandoff + clearAnalyzeHandoff */
export function takeAnalyzeHandoff(): AnalyzeHandoff | null {
  const data = readAnalyzeHandoff();
  clearAnalyzeHandoff();
  return data;
}

export function clearAnalyzeHandoff(): void {
  memory = null;
  sessionStorage.removeItem(ANALYZE_HANDOFF_KEY);
}
