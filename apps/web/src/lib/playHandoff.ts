/** Session handoff for card → play vs computer (avoids huge FEN query strings). */

export const PLAY_HANDOFF_KEY = "desk_play_handoff";

export type PlayHandoff = {
  fen: string;
  orientation?: "white" | "black";
  /** Optional label shown above the board (e.g. opponents). */
  title?: string | null;
  /** Where “Back” should go; defaults to browser history. */
  returnTo?: string | null;
};

/** Survives React StrictMode remounts; cleared explicitly on leave. */
let memory: PlayHandoff | null = null;

function parseStored(raw: string | null): PlayHandoff | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as PlayHandoff;
    if (!data?.fen || typeof data.fen !== "string") return null;
    return data;
  } catch {
    return null;
  }
}

export function stashPlayHandoff(payload: PlayHandoff): void {
  memory = payload;
  sessionStorage.setItem(PLAY_HANDOFF_KEY, JSON.stringify(payload));
}

export function readPlayHandoff(): PlayHandoff | null {
  if (memory?.fen) return memory;
  const fromStore = parseStored(sessionStorage.getItem(PLAY_HANDOFF_KEY));
  if (fromStore) memory = fromStore;
  return fromStore;
}

export function clearPlayHandoff(): void {
  memory = null;
  sessionStorage.removeItem(PLAY_HANDOFF_KEY);
}
