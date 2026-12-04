import type { MessageKey, TFunction } from "../i18n";

/** Provenance values stored on Card.source */
export type CardSource =
  | "demo"
  | "auto"
  | "imported"
  | "manual"
  | "pdf"
  | "video"
  | "play"
  | "analyze"
  | "games";

export type CardSourceCreate = Exclude<CardSource, "demo" | "auto" | "imported">;

export type SourceCard = {
  source: string;
  event?: string | null;
  white?: string | null;
  black?: string | null;
  date?: string | null;
  created_at?: string | null;
  import_username?: string | null;
  job_id?: string | null;
};

const LESSON_SOURCES = new Set(["pdf", "video", "play", "analyze"]);

const SOURCE_KEYS = new Set([
  "demo",
  "auto",
  "games",
  "imported",
  "manual",
  "pdf",
  "video",
  "play",
  "analyze",
]);

/** Sources shown in the browse filter (excludes empty). Labels via `sources.*`. */
export const BROWSE_SOURCE_VALUES = [
  "auto",
  "pdf",
  "video",
  "play",
  "analyze",
  "manual",
  "imported",
  "demo",
] as const;

/** Editable provenance kinds (not demo seed / analyze-job auto). */
export const EDITABLE_SOURCE_VALUES = [
  "manual",
  "pdf",
  "video",
  "play",
  "analyze",
  "auto",
  "imported",
] as const;

/** @deprecated Prefer BROWSE_SOURCE_VALUES + t(`sources.${value}`) */
export const BROWSE_SOURCES: { value: string; label: string }[] = BROWSE_SOURCE_VALUES.map((value) => ({
  value,
  label: value,
}));

/** @deprecated Prefer EDITABLE_SOURCE_VALUES + t(`sources.${value}`) */
export const EDITABLE_SOURCES: { value: string; label: string }[] = EDITABLE_SOURCE_VALUES.map((value) => ({
  value,
  label: value,
}));

export function isCuratedSource(source: string): boolean {
  return source === "demo";
}

export function isGameSource(source: string): boolean {
  return source === "auto" || source === "games";
}

export function isLessonSource(source: string): boolean {
  return LESSON_SOURCES.has(source);
}

export function normalizeSourceKind(source: string): string {
  return source === "games" ? "auto" : source;
}

export function sourceKindLabel(source: string, t?: TFunction): string {
  const kind = normalizeSourceKind(source);
  if (t && SOURCE_KEYS.has(kind)) return t(`sources.${kind}` as MessageKey);
  const fallback: Record<string, string> = {
    demo: "Curated",
    auto: "My games",
    games: "My games",
    imported: "Imported",
    manual: "Manual",
    pdf: "PDF",
    video: "Video",
    play: "Play vs computer",
    analyze: "Engine analysis",
  };
  return fallback[kind] ?? source;
}

export function playersLabel(card: SourceCard): string {
  const white = (card.white || "").trim();
  const black = (card.black || "").trim();
  if (white || black) return `${white || "?"} vs ${black || "?"}`;
  return "";
}

/** Game/PGN date, else calendar day the card was created. */
export function cardDateLabel(card: SourceCard): string {
  const raw = (card.date || "").trim();
  if (raw) return raw;
  const created = (card.created_at || "").trim();
  if (!created) return "";
  const parsed = Date.parse(created);
  if (Number.isNaN(parsed)) return created.slice(0, 10);
  const d = new Date(parsed);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}.${m}.${day}`;
}

/**
 * Primary detail for grouping / From filter.
 * Games: import username + date (not opponent). Lessons: event/title. Curated: Morphy/event.
 */
export function sourceGroupDetail(card: SourceCard, t?: TFunction): string {
  if (isCuratedSource(card.source)) {
    return (card.event || "").trim() || (t ? t("sources.morphy") : "Morphy");
  }
  if (isGameSource(card.source)) {
    const importer = (card.import_username || "").trim();
    const date = cardDateLabel(card);
    if (importer) return date ? `${importer} · ${date}` : importer;
    // Legacy cards without job username — keep players · date.
    const players = playersLabel(card);
    if (players) return date ? `${players} · ${date}` : players;
    return (card.event || "").trim() || (t ? t("sources.untitledGame") : "Untitled game");
  }
  if (isLessonSource(card.source)) {
    return (card.event || "").trim() || (t ? t("sources.lesson") : "Lesson");
  }
  return (card.event || "").trim();
}

/** Short tile badge when cards are already under a source section heading. */
export function sourceModeBadge(card: SourceCard, t?: TFunction): string {
  if (isLessonSource(card.source)) return sourceKindLabel(card.source, t);
  if (isGameSource(card.source)) {
    const players = playersLabel(card);
    if (players) return players;
    const event = (card.event || "").trim();
    return event || (t ? t("sources.game") : "Game");
  }
  return sourceKindLabel(card.source, t);
}

/** Full badge when not grouping by source — event / players, no hard truncate. */
export function sourceBadge(card: SourceCard, t?: TFunction): string {
  const players = playersLabel(card);
  if (isGameSource(card.source)) {
    const detail = sourceGroupDetail(card, t);
    if (!detail) return sourceKindLabel("auto", t);
    return t ? t("sources.myGamesDetail", { detail }) : `My games · ${detail}`;
  }
  if (isLessonSource(card.source)) {
    const detail = sourceGroupDetail(card, t);
    const mode = sourceKindLabel(card.source, t);
    const base = detail ? `${mode} · ${detail}` : mode;
    return players && detail !== players ? `${base} · ${players}` : base;
  }
  const kind = sourceKindLabel(card.source, t);
  const detail = sourceGroupDetail(card, t);
  const parts = [kind, detail, players && detail !== players ? players : ""].filter(Boolean);
  return parts.join(" · ");
}

/** Stable group key for browse sections. */
export function sourceGroupKey(card: SourceCard): string {
  const owned = isCuratedSource(card.source) ? "curated" : "mine";
  if (isGameSource(card.source)) {
    const importer = (card.import_username || "").trim().toLowerCase();
    const date = cardDateLabel(card);
    if (importer) return `${owned}|games|${importer}|${date || "_"}`;
    return `${owned}|games|${sourceGroupDetail(card)}`;
  }
  if (isLessonSource(card.source)) {
    return `${owned}|lesson|${sourceGroupDetail(card)}`;
  }
  const kind = normalizeSourceKind(card.source);
  return `${owned}|${kind}|${sourceGroupDetail(card) || "_"}`;
}

export function sourceGroupHeading(card: SourceCard, t?: TFunction): string {
  if (isCuratedSource(card.source)) {
    const detail = sourceGroupDetail(card, t);
    if (!detail) return t ? t("sources.curated") : "Curated";
    return t ? t("sources.curatedDetail", { detail }) : `Curated · ${detail}`;
  }
  if (isGameSource(card.source)) {
    return t
      ? t("sources.yoursMyGames", { detail: sourceGroupDetail(card, t) })
      : `Yours · My games · ${sourceGroupDetail(card)}`;
  }
  if (isLessonSource(card.source)) {
    return t
      ? t("sources.yoursLesson", { detail: sourceGroupDetail(card, t) })
      : `Yours · Lesson · ${sourceGroupDetail(card)}`;
  }
  const kind = sourceKindLabel(card.source, t);
  const detail = sourceGroupDetail(card, t);
  if (detail) {
    return t ? t("sources.yoursKindDetail", { kind, detail }) : `Yours · ${kind} · ${detail}`;
  }
  return t ? t("sources.yoursKind", { kind }) : `Yours · ${kind}`;
}

export function sourceSortRank(source: string): number {
  const order = ["auto", "games", "pdf", "video", "play", "analyze", "manual", "imported", "demo"];
  const kind = normalizeSourceKind(source);
  if (isLessonSource(source)) {
    const i = order.indexOf(source);
    return 10 + (i === -1 ? 0 : i);
  }
  const i = order.indexOf(kind === "auto" ? "auto" : source);
  return i === -1 ? order.length : i;
}

/** Value used by the From filter (group detail). */
export function fromFilterValue(card: SourceCard): string {
  return sourceGroupDetail(card);
}

export function severityLabel(severity: string | null | undefined, t?: TFunction): string {
  const key = (severity || "unknown").toLowerCase();
  if (t) {
    const known = ["brilliant", "excellent", "good", "inaccuracy", "mistake", "blunder", "unknown", "none"];
    if (known.includes(key)) return t(`severity.${key}` as MessageKey);
  }
  if (!severity) return "—";
  return severity;
}
