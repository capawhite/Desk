import { loadSettings, patchSettings } from "../settings/storage";
import type { PlayMode } from "./types";

export function loadMode(): PlayMode {
  return loadSettings().mode;
}

export function saveMode(mode: PlayMode) {
  patchSettings({ mode });
}
