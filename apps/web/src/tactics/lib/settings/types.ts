import type { PlayMode } from "../puzzle/types";

export type WarningLevel = "off" | "gentle" | "explicit";
export type ReplyDelayPref = "short" | "natural" | "slow";
export type BoardThemeId = "forest" | "walnut" | "slate" | "sand";
export type PieceThemeId = "classic" | "ink" | "ivory";
export type RatingBand = "all" | "gentle" | "steady" | "firm";

export type Settings = {
  mode: PlayMode;
  warnings: WarningLevel;
  showEval: boolean;
  hintsEnabled: boolean;
  opponentDepth: number;
  replyDelay: ReplyDelayPref;
  sounds: boolean;
  boardTheme: BoardThemeId;
  pieceTheme: PieceThemeId;
  legalHighlights: boolean;
  autoQueen: boolean;
  filterTheme: string;
  filterRating: RatingBand;
};

export const SETTINGS_KEY = "relaxed.settings";
export const LEGACY_MODE_KEY = "relaxed.mode";
export const AUDIO_BUMP_KEY = "relaxed.audio.v2";
export const MODE_BUMP_KEY = "relaxed.mode.v2";

export const MIN_OPPONENT_DEPTH = 8;
export const MAX_OPPONENT_DEPTH = 18;

export const DEFAULT_SETTINGS: Settings = {
  mode: "discovery",
  warnings: "off",
  showEval: false,
  hintsEnabled: true,
  opponentDepth: 12,
  replyDelay: "natural",
  sounds: true,
  boardTheme: "forest",
  pieceTheme: "classic",
  legalHighlights: true,
  autoQueen: true,
  filterTheme: "",
  filterRating: "all",
};
