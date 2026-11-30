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
};

const LESSON_SOURCES = new Set(["pdf", "video", "play", "analyze"]);

const SOURCE_LABELS: Record<string, string> = {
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

/** Sources shown in the browse filter (excludes empty). */
export const BROWSE_SOURCES: { value: string; label: string }[] = [
  { value: "auto", label: "My games" },
  { value: "pdf", label: "PDF" },
  { value: "video", label: "Video" },
  { value: "play", label: "Play vs computer" },
  { value: "analyze", label: "Engine analysis" },
  { value: "manual", label: "Manual" },
  { value: "imported", label: "Imported" },
  { value: "demo", label: "Curated" },
];

/** Editable provenance kinds (not demo seed / analyze-job auto). */
export const EDITABLE_SOURCES: { value: string; label: string }[] = [
  { value: "manual", label: "Manual" },
  { value: "pdf", label: "PDF" },
  { value: "video", label: "Video" },
  { value: "play", label: "Play vs computer" },
  { value: "analyze", label: "Engine analysis" },
  { value: "auto", label: "My games" },
  { value: "imported", label: "Imported" },
];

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

export function sourceKindLabel(source: string): string {
  return SOURCE_LABELS[normalizeSourceKind(source)] ?? source;
}

export function playersLabel(card: SourceCard): string {
  const white = (card.white || "").trim();
  const black = (card.black || "").trim();
  if (white || black) return `${white || "?"} vs ${black || "?"}`;
  return "";
}

/**
 * Primary detail for grouping / From filter.
 * Games: players (+ date). Lessons: event/title. Curated: Morphy/event.
 */
export function sourceGroupDetail(card: SourceCard): string {
  if (isCuratedSource(card.source)) {
    return (card.event || "").trim() || "Morphy";
  }
  if (isGameSource(card.source)) {
    const players = playersLabel(card);
    const date = (card.date || "").trim();
    if (players) return date ? `${players} · ${date}` : players;
    return (card.event || "").trim() || "Untitled game";
  }
  if (isLessonSource(card.source)) {
    return (card.event || "").trim() || "Lesson";
  }
  return (card.event || "").trim();
}

/** Short tile badge when cards are already under a source section heading. */
export function sourceModeBadge(card: SourceCard): string {
  if (isLessonSource(card.source)) return sourceKindLabel(card.source);
  if (isGameSource(card.source)) {
    const event = (card.event || "").trim();
    return event || "Game";
  }
  return sourceKindLabel(card.source);
}

/** Full badge when not grouping by source — event / players, no hard truncate. */
export function sourceBadge(card: SourceCard): string {
  const players = playersLabel(card);
  if (isGameSource(card.source)) {
    const detail = sourceGroupDetail(card);
    return detail ? `My games · ${detail}` : "My games";
  }
  if (isLessonSource(card.source)) {
    const detail = sourceGroupDetail(card);
    const mode = sourceKindLabel(card.source);
    const base = detail ? `${mode} · ${detail}` : mode;
    return players && detail !== players ? `${base} · ${players}` : base;
  }
  const kind = sourceKindLabel(card.source);
  const detail = sourceGroupDetail(card);
  const parts = [kind, detail, players && detail !== players ? players : ""].filter(Boolean);
  // Prefer "Curated · Event · White vs Black" when both exist.
  return parts.join(" · ");
}

/** Stable group key for browse sections. */
export function sourceGroupKey(card: SourceCard): string {
  const owned = isCuratedSource(card.source) ? "curated" : "mine";
  if (isGameSource(card.source)) {
    return `${owned}|games|${sourceGroupDetail(card)}`;
  }
  if (isLessonSource(card.source)) {
    return `${owned}|lesson|${sourceGroupDetail(card)}`;
  }
  const kind = normalizeSourceKind(card.source);
  return `${owned}|${kind}|${sourceGroupDetail(card) || "_"}`;
}

export function sourceGroupHeading(card: SourceCard): string {
  const owned = isCuratedSource(card.source) ? "Curated" : "Yours";
  if (isCuratedSource(card.source)) {
    const detail = sourceGroupDetail(card);
    return detail ? `${owned} · ${detail}` : owned;
  }
  if (isGameSource(card.source)) {
    return `${owned} · My games · ${sourceGroupDetail(card)}`;
  }
  if (isLessonSource(card.source)) {
    return `${owned} · Lesson · ${sourceGroupDetail(card)}`;
  }
  const kind = sourceKindLabel(card.source);
  const detail = sourceGroupDetail(card);
  return detail ? `${owned} · ${kind} · ${detail}` : `${owned} · ${kind}`;
}

export function sourceSortRank(source: string): number {
  const order = ["auto", "games", "pdf", "video", "play", "analyze", "manual", "imported", "demo"];
  const kind = normalizeSourceKind(source);
  // Lessons share a band so same-lesson modes stay near each other before detail sort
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
