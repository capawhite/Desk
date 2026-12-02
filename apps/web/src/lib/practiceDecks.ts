import type { MessageKey, TFunction } from "../i18n";

/** Curated practice decks: filters over the Demo card tags. */

export type PracticeDeck = {
  id: string;
  /** English fallback title when no translator is passed. */
  title: string;
  tease: string;
  tag: string;
  accent: string;
  titleKey: MessageKey;
  teaseKey: MessageKey;
};

export const PRACTICE_DECKS: PracticeDeck[] = [
  {
    id: "opening",
    title: "Opening",
    tease: "First punches from Morphy’s games.",
    tag: "opening",
    accent: "#6b8f71",
    titleKey: "themes.opening",
    teaseKey: "themes.teaseOpening",
  },
  {
    id: "middlegame",
    title: "Middlegame",
    tease: "Plans, pressure, and piece play.",
    tag: "middlegame",
    accent: "#d4a85c",
    titleKey: "themes.middlegame",
    teaseKey: "themes.teaseMiddlegame",
  },
  {
    id: "endgame",
    title: "Endgame",
    tease: "Convert when the board is thin.",
    tag: "endgame",
    accent: "#ffe49e",
    titleKey: "themes.endgame",
    teaseKey: "themes.teaseEndgame",
  },
  {
    id: "exposed-king",
    title: "Exposed King",
    tease: "Hunt the king that stayed too long.",
    tag: "exposedKing",
    accent: "#ff8f7a",
    titleKey: "themes.exposedKing",
    teaseKey: "themes.teaseExposedKing",
  },
  {
    id: "mate-in-1",
    title: "Mate in 1",
    tease: "One move. Close it.",
    tag: "mateIn1",
    accent: "#f5c542",
    titleKey: "themes.mateIn1",
    teaseKey: "themes.teaseMateIn1",
  },
  {
    id: "mate-in-2",
    title: "Mate in 2",
    tease: "A short speed run.",
    tag: "mateIn2",
    accent: "#e8a23a",
    titleKey: "themes.mateIn2",
    teaseKey: "themes.teaseMateIn2",
  },
  {
    id: "fork",
    title: "Fork",
    tease: "One move, two targets.",
    tag: "fork",
    accent: "#7ec8c3",
    titleKey: "themes.fork",
    teaseKey: "themes.teaseFork",
  },
  {
    id: "pin",
    title: "Pin",
    tease: "Nail a piece to something worse.",
    tag: "pin",
    accent: "#c4b5a0",
    titleKey: "themes.pin",
    teaseKey: "themes.teasePin",
  },
  {
    id: "sacrifice",
    title: "Sacrifice",
    tease: "Give material. Take the game.",
    tag: "sacrifice",
    accent: "#d4a5c9",
    titleKey: "themes.sacrifice",
    teaseKey: "themes.teaseSacrifice",
  },
];

/** Phase tags — ok as decks, never Home “focus today”. */
export const PHASE_TAGS = new Set(["opening", "middlegame", "endgame"]);

/** Tactical / pattern tags for Desk “Train …” chips (not phases or quality grades). */
export const TRAINABLE_TAGS = new Set<string>([
  "hangingPiece",
  "fork",
  "pin",
  "sacrifice",
  "exposedKing",
  "mateIn1",
  "mateIn2",
  "mateIn3",
  "discoveredAttack",
  "backRankMate",
  "skewer",
  "trappedPiece",
  "advancedPawn",
  "attraction",
  "deflection",
  "interference",
  "xRayAttack",
]);

const THEME_KEYS = new Set([
  "hangingPiece",
  "fork",
  "pin",
  "sacrifice",
  "exposedKing",
  "mateIn1",
  "mateIn2",
  "mateIn3",
  "discoveredAttack",
  "backRankMate",
  "skewer",
  "trappedPiece",
  "advancedPawn",
  "attraction",
  "deflection",
  "interference",
  "xRayAttack",
  "opening",
  "middlegame",
  "endgame",
]);

/** Explicit English labels so Home never shows raw camelCase / snake_case without t(). */
const TAG_TITLES: Record<string, string> = {
  hangingPiece: "Hanging piece",
  fork: "Fork",
  pin: "Pin",
  sacrifice: "Sacrifice",
  exposedKing: "Exposed king",
  mateIn1: "Mate in 1",
  mateIn2: "Mate in 2",
  mateIn3: "Mate in 3",
  discoveredAttack: "Discovered attack",
  backRankMate: "Back-rank mate",
  skewer: "Skewer",
  trappedPiece: "Trapped piece",
  advancedPawn: "Advanced pawn",
  attraction: "Attraction",
  deflection: "Deflection",
  interference: "Interference",
  xRayAttack: "X-ray attack",
};

/** Deck tags allowed for Gym “Your focus today”. */
export const TODAY_THEME_TAGS: ReadonlySet<string> = new Set([
  ...TRAINABLE_TAGS,
  ...PRACTICE_DECKS.map((d) => d.tag).filter((tag) => !PHASE_TAGS.has(tag)),
]);

export function practiceDeckTitle(tag: string, t?: TFunction): string {
  if (t && THEME_KEYS.has(tag)) return t(`themes.${tag}` as MessageKey);
  const mapped = TAG_TITLES[tag];
  if (mapped) return mapped;
  const known = PRACTICE_DECKS.find((deck) => deck.tag === tag)?.title;
  if (known) return known;
  const spaced = tag.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
  return spaced.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function practiceDeckTease(tag: string, t?: TFunction): string {
  const deck = PRACTICE_DECKS.find((d) => d.tag === tag);
  if (!deck) return "";
  if (t) return t(deck.teaseKey);
  return deck.tease;
}

export function isTodayThemeTag(tag: string | undefined | null): tag is string {
  return Boolean(tag) && TODAY_THEME_TAGS.has(tag!);
}

export type TrainTheme = { tag: string; title: string; count: number };

/** Pick top trainable themes by count (from puzzle meta or card stats). */
export function pickTrainThemes(
  counts: Record<string, number> | Array<{ tag: string; cards: number }>,
  limit = 2,
  t?: TFunction,
): TrainTheme[] {
  const map = new Map<string, number>();
  if (Array.isArray(counts)) {
    for (const row of counts) {
      if (TRAINABLE_TAGS.has(row.tag) && row.cards > 0) map.set(row.tag, row.cards);
    }
  } else {
    for (const [tag, n] of Object.entries(counts)) {
      if (TRAINABLE_TAGS.has(tag) && n > 0) map.set(tag, n);
    }
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([tag, count]) => ({
      tag,
      title: practiceDeckTitle(tag, t),
      count,
    }));
}
