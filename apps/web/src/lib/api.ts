const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

function errorMessage(status: number, text: string): string {
  try {
    const body = JSON.parse(text) as { detail?: unknown };
    if (typeof body.detail === "string" && body.detail.trim()) return body.detail;
  } catch {
    /* response was not JSON */
  }
  const plain = text.trim();
  return plain || `Request failed (${status})`;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { credentials: "include", ...init });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(errorMessage(res.status, text));
  }
  return res.json() as Promise<T>;
}

export type ServiceLimits = {
  lichess_games?: number;
  chesscom_games?: number;
  cards_per_game?: number;
  personal_cards?: number;
  imports_per_day?: number;
};

export async function getHealth(): Promise<{
  status: string;
  service?: string;
  engine_available?: boolean;
  limits?: ServiceLimits;
}> {
  return api("/health");
}

export async function getMeta(): Promise<{
  name: string;
  version: string;
  milestone: string;
  engine_available?: boolean;
  tier?: AccessTier;
  limits?: ServiceLimits;
  entitlements?: { member_bonuses?: boolean };
}> {
  return api("/v1/meta");
}

export type AccessTier = "guest" | "registered" | "member";

export type AuthMe = {
  authenticated: boolean;
  email: string | null;
  user_id: string;
  tier?: AccessTier;
  limits?: {
    personal_cards: number;
    imports_per_day: number;
  };
  entitlements?: {
    member_bonuses: boolean;
  };
};

/** Soft upsell link when API 429 mentions sign-in / members. */
export function limitErrorSuggestsAccount(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes("sign in") || lower.includes("member");
}

export function getAuthMe() {
  return api<AuthMe>("/v1/auth/me");
}

export function registerAccount(email: string, password: string) {
  return api<AuthMe>("/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export function loginAccount(email: string, password: string) {
  return api<AuthMe>("/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export function logoutAccount() {
  return api<AuthMe>("/v1/auth/logout", { method: "POST" });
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
    games_already_imported?: number;
    analyses_count?: number;
    cache_hits?: number;
    engine?: boolean;
    cards_created?: number;
    cards?: Array<{
      id: string;
      severity?: string;
      winpct_loss?: number;
      move_number?: number;
      played?: string;
      best?: string;
      tags?: string[];
    }>;
  } | null;
};

export function createJobJson(username: string, pgn: string) {
  return api<AnalyzeJob>("/v1/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, pgn }),
  });
}

export function importLichess(username: string, maxGames = 30) {
  const max_games = Math.min(30, Math.max(1, Math.floor(maxGames)));
  return api<AnalyzeJob>("/v1/jobs/lichess", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, max_games }),
  });
}

export function importChessCom(username: string, maxGames = 30) {
  const max_games = Math.min(30, Math.max(1, Math.floor(maxGames)));
  return api<AnalyzeJob>("/v1/jobs/chesscom", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, max_games }),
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

export function listJobs(limit = 10) {
  const qs = new URLSearchParams({ limit: String(Math.min(100, Math.max(1, limit))) });
  return api<{ data: AnalyzeJob[]; engine_available: boolean }>(`/v1/jobs?${qs}`);
}

export type Card = {
  id: string;
  source: string;
  deck_id: string;
  job_id?: string | null;
  /** Username used for the import/analyze job (not opponent). */
  import_username?: string | null;
  white?: string | null;
  black?: string | null;
  result?: string | null;
  event?: string | null;
  date?: string | null;
  move_number: number;
  ply: number;
  fen: string;
  side_to_move: string;
  played_line: string[];
  best_line: string[];
  severity?: string | null;
  tags: string[];
  winpct_before?: number | null;
  winpct_after_played?: number | null;
  winpct_after_best?: number | null;
  winpct_loss?: number | null;
  findability_score?: number | null;
  annotation_text?: string | null;
  preferred_mode: string;
  due_at?: string | null;
  successful_reviews: number;
  reps: number;
  lapses: number;
  interval_days: number;
  repeated_mistake_count: number;
  created_at?: string | null;
};

export type Classification = "BEST" | "EQUIVALENT" | "REPEATED_MISTAKE" | "NEW_MOVE";

export type LineStepScore = {
  uci: string;
  score_cp: number | null;
  score_mate: number | null;
  winpct: number | null;
};

export type EvaluateResult = {
  classification: Classification;
  uci: string;
  best_uci: string | null;
  played_uci: string | null;
  winpct_after_attempt: number | null;
  winpct_after_best: number | null;
  from_cache: boolean;
  engine: boolean;
  card: Card;
  due_at: string | null;
  preferred_mode: string;
  repeated_mistake_count: number;
  line_scores: LineStepScore[];
};

/** Engine eval from the player's side: #2, #-1, +1.4, -0.3 */
export function formatEngineScore(step: Pick<LineStepScore, "score_cp" | "score_mate"> | null | undefined): string {
  if (!step) return "—";
  if (step.score_mate != null) {
    return step.score_mate > 0 ? `#${step.score_mate}` : `#-${Math.abs(step.score_mate)}`;
  }
  if (step.score_cp == null) return "—";
  const pawns = step.score_cp / 100;
  const abs = Math.abs(pawns).toFixed(1);
  return pawns > 0 ? `+${abs}` : pawns < 0 ? `-${abs}` : "0.0";
}

export function evaluateMove(cardId: string, uci: string, annotation_text?: string) {
  return api<EvaluateResult>("/v1/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ card_id: cardId, uci, annotation_text }),
  });
}

export type Grade = "missed" | "partly" | "got_it";

export type GradeResult = {
  card: Card;
  grade: Grade;
  due_at: string | null;
  preferred_mode: string;
  successful_reviews: number;
  reps: number;
  interval_days: number;
};

export function listDue(opts?: {
  mode?: "review" | "improve" | "all";
  tag?: string;
  deck_id?: string;
  /** When true, include cards that are not yet due (Study again). */
  include_not_due?: boolean;
  /** Default 2000 (full due set). Clamp 1–40 when set from URL. */
  limit?: number;
}) {
  const qs = new URLSearchParams();
  if (opts?.mode) qs.set("mode", opts.mode);
  if (opts?.tag) qs.set("tag", opts.tag);
  if (opts?.deck_id) qs.set("deck_id", opts.deck_id);
  if (opts?.include_not_due) qs.set("include_not_due", "true");
  const limit =
    typeof opts?.limit === "number" && Number.isFinite(opts.limit)
      ? Math.min(40, Math.max(1, Math.floor(opts.limit)))
      : 2000;
  qs.set("limit", String(limit));
  const q = qs.toString();
  return api<{ data: Card[]; count: number; mode: string }>(`/v1/study/due?${q}`);
}

/** Parse `?limit=` from study URLs; undefined keeps full due set. */
export function parseStudyLimit(raw: string | null): number | undefined {
  if (raw == null || raw.trim() === "") return undefined;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(40, Math.max(1, n));
}

export function gradeCard(cardId: string, grade: Grade, annotation_text?: string) {
  return api<GradeResult>(`/v1/study/${cardId}/grade`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grade, annotation_text }),
  });
}

export function listCards(opts?: {
  severity?: string;
  tag?: string;
  job_id?: string;
  deck_id?: string;
  source?: string;
  phase?: string;
  ownership?: string;
  player?: string;
  limit?: number;
  offset?: number;
}) {
  const qs = new URLSearchParams();
  if (opts?.severity) qs.set("severity", opts.severity);
  if (opts?.tag) qs.set("tag", opts.tag);
  if (opts?.job_id) qs.set("job_id", opts.job_id);
  if (opts?.deck_id) qs.set("deck_id", opts.deck_id);
  if (opts?.source) qs.set("source", opts.source);
  if (opts?.phase) qs.set("phase", opts.phase);
  if (opts?.ownership) qs.set("ownership", opts.ownership);
  if (opts?.player) qs.set("player", opts.player);
  const limit =
    typeof opts?.limit === "number" && Number.isFinite(opts.limit)
      ? Math.min(2000, Math.max(1, Math.floor(opts.limit)))
      : 96;
  const offset =
    typeof opts?.offset === "number" && Number.isFinite(opts.offset)
      ? Math.max(0, Math.floor(opts.offset))
      : 0;
  qs.set("limit", String(limit));
  qs.set("offset", String(offset));
  const q = qs.toString();
  return api<{ data: Card[]; count: number; total?: number; offset?: number; limit?: number }>(
    `/v1/cards?${q}`,
  );
}

export type CardPlayerFacet = { name: string; count: number };

export function listCardPlayers(opts?: {
  min_count?: number;
  ownership?: string;
  job_id?: string;
  deck_id?: string;
}) {
  const qs = new URLSearchParams();
  if (opts?.min_count != null) qs.set("min_count", String(opts.min_count));
  if (opts?.ownership) qs.set("ownership", opts.ownership);
  if (opts?.job_id) qs.set("job_id", opts.job_id);
  if (opts?.deck_id) qs.set("deck_id", opts.deck_id);
  const q = qs.toString();
  return api<{ data: CardPlayerFacet[] }>(`/v1/cards/players${q ? `?${q}` : ""}`);
}

export function getCard(id: string) {
  return api<Card>(`/v1/cards/${id}`);
}

export type CardCreateInput = {
  fen: string;
  played_line?: string[];
  best_line?: string[];
  tags?: string[];
  annotation_text?: string;
  severity?: string;
  preferred_mode?: "review" | "improve";
  deck_name?: string;
  white?: string;
  black?: string;
  event?: string;
  /** Provenance: manual | pdf | video | play | analyze | games */
  source?: string;
  move_number?: number;
};

export function createCard(body: CardCreateInput) {
  return api<Card>("/v1/cards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export type CardPatchInput = {
  fen?: string;
  played_line?: string[];
  best_line?: string[];
  tags?: string[];
  annotation_text?: string | null;
  severity?: string | null;
  preferred_mode?: "review" | "improve";
  deck_id?: string;
  white?: string | null;
  black?: string | null;
  event?: string | null;
  source?: string;
};

export function patchCard(id: string, body: CardPatchInput) {
  return api<Card>(`/v1/cards/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteCard(id: string) {
  return api<{ deleted: string }>(`/v1/cards/${id}`, { method: "DELETE" });
}

export function clearPersonalCards() {
  return api<{ deleted: number; personal_remaining: number }>("/v1/cards/clear", {
    method: "POST",
  });
}

export type CuratedPack = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  card_count: number;
};

export function listPacks() {
  return api<{ data: CuratedPack[] }>("/v1/packs");
}

export function setPackEnabled(packId: string, enabled: boolean) {
  return api<CuratedPack>(`/v1/packs/${encodeURIComponent(packId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  });
}

export type Deck = {
  id: string;
  name: string;
  card_count: number;
  created_at?: string | null;
};

export function listDecks() {
  return api<{ data: Deck[]; count: number }>("/v1/decks");
}

export type DeckExport = {
  format: string;
  exported_at: string;
  deck: { id?: string; name?: string };
  cards: Array<Record<string, unknown>>;
};

export function exportDeck(deckId: string) {
  return api<DeckExport>(`/v1/decks/${deckId}/export`);
}

export function importDeck(body: {
  format?: string;
  deck?: { id?: string; name?: string };
  cards: Array<Record<string, unknown>>;
  deck_name?: string;
}) {
  return api<{
    deck_id: string;
    deck_name: string;
    imported: number;
    skipped: number;
    cards: Card[];
  }>("/v1/decks/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export type TagStat = {
  tag: string;
  cards: number;
  repeated_mistakes: number;
  lapses: number;
  reps: number;
  avg_winpct_loss?: number;
  max_winpct_loss?: number;
  due_review?: number;
};

export type Stats = {
  total_cards: number;
  due_review: number;
  due_improve: number;
  by_severity: Record<string, number>;
  by_mode: Record<string, number>;
  by_tag: TagStat[];
  weak_tags: TagStat[];
  repeated_mistakes: Array<{
    id: string;
    fen: string;
    side_to_move: string;
    move_number: number;
    played_line: string[];
    best_line: string[];
    severity?: string | null;
    tags: string[];
    repeated_mistake_count: number;
    preferred_mode: string;
  }>;
  total_repeated_mistake_events: number;
};

export function getStats() {
  return api<Stats>("/v1/stats");
}
