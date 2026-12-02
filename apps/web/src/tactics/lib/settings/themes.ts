import type { BoardThemeId, PieceThemeId } from "./types";

export type BoardColors = {
  light: string;
  dark: string;
};

export const BOARD_THEMES: Record<BoardThemeId, { label: string; colors: BoardColors }> = {
  forest: { label: "Forest", colors: { light: "#f0e6d2", dark: "#7d9278" } },
  walnut: { label: "Walnut", colors: { light: "#ead7b3", dark: "#8a5a3a" } },
  slate: { label: "Slate", colors: { light: "#d8dee6", dark: "#5c6b7a" } },
  sand: { label: "Sand", colors: { light: "#efe4c8", dark: "#b08968" } },
};

export const PIECE_THEMES: Record<PieceThemeId, { label: string }> = {
  classic: { label: "Classic" },
  ink: { label: "Ink" },
  ivory: { label: "Ivory" },
};

export function boardColors(id: BoardThemeId): BoardColors {
  return BOARD_THEMES[id]?.colors ?? BOARD_THEMES.forest.colors;
}
