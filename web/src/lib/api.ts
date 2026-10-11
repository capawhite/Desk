const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export function pgaReviewUrl(): string {
  return (
    (import.meta.env.VITE_PGA_REVIEW_URL as string | undefined)?.replace(/\/$/, "") ??
    "http://localhost:5173"
  );
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

export async function getHealth(): Promise<{
  status: string;
  service?: string;
  engine_available?: boolean;
}> {
  return api("/health");
}

export async function getMeta(): Promise<{
  name: string;
  version: string;
  milestone: string;
  pga_review_url: string;
  engine_available?: boolean;
}> {
  return api("/v1/meta");
}

export type AnalyzeJob = {
  id: string;
  status: string;
  progress: number;
  message: string;
  error: string | null;
  username: string;
  games_total: number;
  games_matched: number;
  games_skipped: number;
  positions_total: number;
  positions_done: number;
  result?: {
    games?: Array<{
      index: number;
      white?: string;
      black?: string;
      result?: string;
      player_color?: string;
      plies?: number;
    }>;
    skipped?: Array<Record<string, unknown>>;
    analyses_count?: number;
    cache_hits?: number;
    engine?: boolean;
  } | null;
};

export function createJobJson(username: string, pgn: string) {
  return api<AnalyzeJob>("/v1/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, pgn }),
  });
}

export async function createJobUpload(username: string, file: File) {
  const body = new FormData();
  body.set("username", username);
  body.set("file", file);
  return api<AnalyzeJob>("/v1/jobs/upload", { method: "POST", body });
}

export function getJob(id: string) {
  return api<AnalyzeJob>(`/v1/jobs/${id}`);
}
