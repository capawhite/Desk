const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

const SEAT_STORAGE = "grc_play_seats";
const INVITE_STORAGE = "grc_play_invites";

type SeatMap = Record<string, string>;

function readMap(key: string): SeatMap {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SeatMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function rememberSeatToken(gameId: string, seatToken: string) {
  const map = readMap(SEAT_STORAGE);
  map[gameId] = seatToken;
  localStorage.setItem(SEAT_STORAGE, JSON.stringify(map));
}

export function seatTokenFor(gameId: string): string | null {
  return readMap(SEAT_STORAGE)[gameId] ?? null;
}

export function rememberInviteUrl(gameId: string, inviteUrl: string) {
  const map = readMap(INVITE_STORAGE);
  map[gameId] = inviteUrl;
  localStorage.setItem(INVITE_STORAGE, JSON.stringify(map));
}

export function inviteUrlFor(gameId: string): string | null {
  return readMap(INVITE_STORAGE)[gameId] ?? null;
}

async function playApi<T>(path: string, init?: RequestInit, gameId?: string): Promise<T> {
  const headers = new Headers(init?.headers);
  if (gameId) {
    const token = seatTokenFor(gameId);
    if (token) headers.set("X-Play-Token", token);
  }
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
    headers,
  });
  if (!res.ok) {
    const text = await res.text();
    let detail = text.trim() || `Request failed (${res.status})`;
    try {
      const body = JSON.parse(text) as { detail?: unknown };
      if (typeof body.detail === "string" && body.detail.trim()) detail = body.detail;
    } catch {
      /* not JSON */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export type PlayLastMove = {
  ply: number;
  uci: string;
  san: string;
  from: string;
  to: string;
  shareUrl: string;
  imageUrl: string;
  createdAt: string;
};

export type PlayGame = {
  id: string;
  whiteName: string | null;
  blackName: string | null;
  fen: string;
  pgn: string;
  ply: number;
  version: number;
  status: string;
  result: string | null;
  sideToMove: string;
  yourSeat: string | null;
  canMove: boolean;
  waitingOpponent: boolean;
  lastMove: PlayLastMove | null;
  inviteUrl: string | null;
  updatedAt: string;
};

export type CreateGameResult = {
  game: PlayGame;
  inviteToken: string;
  inviteUrl: string;
  seatToken: string;
  seat: string;
  seatUrl: string;
};

export type ClaimResult = {
  game: PlayGame;
  seatToken: string;
  seat: string;
  seatUrl: string;
};

export type MoveResult = {
  game: PlayGame;
  move: PlayLastMove;
  created: boolean;
};

export function createPlayGame(body: {
  color: "white" | "black" | "random";
  myName?: string;
  opponentName?: string;
}) {
  return playApi<CreateGameResult>("/v1/play/games", {
    method: "POST",
    body: JSON.stringify(body),
  }).then((res) => {
    rememberSeatToken(res.game.id, res.seatToken);
    rememberInviteUrl(res.game.id, res.inviteUrl);
    return res;
  });
}

export function claimPlayGame(gameId: string, inviteToken: string, name?: string) {
  return playApi<ClaimResult>(`/v1/play/games/${gameId}/claim`, {
    method: "POST",
    body: JSON.stringify({ inviteToken, name: name || undefined }),
  }).then((res) => {
    rememberSeatToken(res.game.id, res.seatToken);
    return res;
  });
}

export function getPlayGame(gameId: string) {
  return playApi<PlayGame>(`/v1/play/games/${gameId}`, undefined, gameId);
}

export function postPlayMove(gameId: string, uci: string, version: number) {
  return playApi<MoveResult>(
    `/v1/play/games/${gameId}/moves`,
    { method: "POST", body: JSON.stringify({ uci, version }) },
    gameId,
  );
}

export function rematchPlayGame(gameId: string) {
  return playApi<CreateGameResult>(
    `/v1/play/games/${gameId}/rematch`,
    { method: "POST", body: "{}" },
    gameId,
  ).then((res) => {
    rememberSeatToken(res.game.id, res.seatToken);
    rememberInviteUrl(res.game.id, res.inviteUrl);
    return res;
  });
}

export function whatsappShareHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
