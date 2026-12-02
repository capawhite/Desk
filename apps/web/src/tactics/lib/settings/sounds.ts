/**
 * Tactics SFX — Desk shared bus (desk.sfx prefs).
 */
export type { SfxKind as SoundKind } from "../../../lib/sfx/soundBus";
export {
  unlockAudio,
  preloadSfx,
  playSfx,
  playBoardPly,
  getSfxPrefs,
  setSfxEnabled,
  setSfxVolume,
} from "../../../lib/sfx/soundBus";

import { playSfx, type SfxKind } from "../../../lib/sfx/soundBus";
import { migrateSfxFromLegacySounds, patchSfxPrefs } from "../../../lib/sfx/prefs";

/** @deprecated Prefer playSfx; kept for SolvePage call sites. */
export function playSound(kind: SfxKind | "solved", enabled: boolean) {
  const mapped: SfxKind = kind === "solved" ? "correct" : kind;
  playSfx(mapped, enabled);
}

/** Keep relaxed.settings.sounds ↔ desk.sfx in sync. */
export function syncSoundsPref(enabled: boolean) {
  migrateSfxFromLegacySounds(enabled);
  patchSfxPrefs({ enabled });
}
