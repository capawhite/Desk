import type { PlayMode } from "../puzzle/types";
import { loadSfxPrefs, migrateSfxFromLegacySounds, patchSfxPrefs } from "../../../lib/sfx/prefs";
import {
  AUDIO_BUMP_KEY,
  DEFAULT_SETTINGS,
  MODE_BUMP_KEY,
  LEGACY_MODE_KEY,
  MAX_OPPONENT_DEPTH,
  MIN_OPPONENT_DEPTH,
  SETTINGS_KEY,
  type BoardThemeId,
  type PieceThemeId,
  type RatingBand,
  type ReplyDelayPref,
  type Settings,
  type WarningLevel,
} from "./types";

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

const WARNING_LEVELS = new Set<WarningLevel>(["off", "gentle", "explicit"]);
const DELAYS = new Set<ReplyDelayPref>(["short", "natural", "slow"]);
const BOARDS = new Set<BoardThemeId>(["forest", "walnut", "slate", "sand"]);
const PIECES = new Set<PieceThemeId>(["classic", "ink", "ivory"]);
const RATINGS = new Set<RatingBand>(["all", "gentle", "steady", "firm"]);

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

const fallback = memoryStorage();

export function defaultStorage(): StorageLike {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    // private mode / node tests
  }
  return fallback;
}

function asBoolean(value: unknown, fallbackValue: boolean): boolean {
  return typeof value === "boolean" ? value : fallbackValue;
}

function clampDepth(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.opponentDepth;
  return Math.max(MIN_OPPONENT_DEPTH, Math.min(MAX_OPPONENT_DEPTH, Math.round(n)));
}

export function normalizeSettings(raw: Partial<Settings> | null | undefined): Settings {
  const src = raw ?? {};
  const mode: PlayMode = src.mode === "strict" ? "strict" : "discovery";
  return {
    mode,
    warnings: WARNING_LEVELS.has(src.warnings as WarningLevel)
      ? (src.warnings as WarningLevel)
      : DEFAULT_SETTINGS.warnings,
    showEval: asBoolean(src.showEval, DEFAULT_SETTINGS.showEval),
    hintsEnabled: asBoolean(src.hintsEnabled, DEFAULT_SETTINGS.hintsEnabled),
    opponentDepth: clampDepth(src.opponentDepth),
    replyDelay: DELAYS.has(src.replyDelay as ReplyDelayPref)
      ? (src.replyDelay as ReplyDelayPref)
      : DEFAULT_SETTINGS.replyDelay,
    sounds: asBoolean(src.sounds, DEFAULT_SETTINGS.sounds),
    boardTheme: BOARDS.has(src.boardTheme as BoardThemeId)
      ? (src.boardTheme as BoardThemeId)
      : DEFAULT_SETTINGS.boardTheme,
    pieceTheme: PIECES.has(src.pieceTheme as PieceThemeId)
      ? (src.pieceTheme as PieceThemeId)
      : DEFAULT_SETTINGS.pieceTheme,
    legalHighlights: asBoolean(src.legalHighlights, DEFAULT_SETTINGS.legalHighlights),
    autoQueen: asBoolean(src.autoQueen, DEFAULT_SETTINGS.autoQueen),
    filterTheme: typeof src.filterTheme === "string" ? src.filterTheme : DEFAULT_SETTINGS.filterTheme,
    filterRating: RATINGS.has(src.filterRating as RatingBand)
      ? (src.filterRating as RatingBand)
      : DEFAULT_SETTINGS.filterRating,
  };
}

export function loadSettings(storage: StorageLike = defaultStorage()): Settings {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (raw) {
      const loaded = normalizeSettings(JSON.parse(raw) as Partial<Settings>);
      if (!storage.getItem(AUDIO_BUMP_KEY)) {
        loaded.sounds = true;
        storage.setItem(AUDIO_BUMP_KEY, "1");
        migrateSfxFromLegacySounds(true, storage);
        return saveSettings(loaded, storage);
      }
      // Prefer shared desk.sfx when present (Gym mute / Account).
      migrateSfxFromLegacySounds(loaded.sounds, storage);
      loaded.sounds = loadSfxPrefs(storage).enabled;
      if (!storage.getItem(MODE_BUMP_KEY)) {
        loaded.mode = "discovery";
        storage.setItem(MODE_BUMP_KEY, "1");
        return saveSettings(loaded, storage);
      }
      return loaded;
    }
    const legacy = storage.getItem(LEGACY_MODE_KEY);
    if (legacy === "discovery" || legacy === "strict") {
      return normalizeSettings({ ...DEFAULT_SETTINGS, mode: legacy });
    }
  } catch {
    // ignore corrupt JSON
  }
  migrateSfxFromLegacySounds(DEFAULT_SETTINGS.sounds, storage);
  return { ...DEFAULT_SETTINGS, sounds: loadSfxPrefs(storage).enabled };
}

export function saveSettings(settings: Settings, storage: StorageLike = defaultStorage()): Settings {
  const next = normalizeSettings(settings);
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(next));
    storage.setItem(LEGACY_MODE_KEY, next.mode);
    patchSfxPrefs({ enabled: next.sounds }, storage);
  } catch {
    // quota / private mode
  }
  return next;
}

export function patchSettings(
  patch: Partial<Settings>,
  storage: StorageLike = defaultStorage(),
): Settings {
  return saveSettings({ ...loadSettings(storage), ...patch }, storage);
}
