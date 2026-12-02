import type { TFunction } from "../i18n";
import { PHASE_TAGS, practiceDeckTitle } from "./practiceDecks";
import { severityLabel } from "./cardSource";

export { severityLabel };

/** Severity grades — shown as the badge, not as free tags. */
export const SEVERITY_TAGS = new Set([
  "brilliant",
  "excellent",
  "good",
  "inaccuracy",
  "mistake",
  "blunder",
  "unknown",
]);

/** Pipeline / bookkeeping — never show in Browse, Review, or tag filters. */
export const INTERNAL_TAGS = new Set([
  "cook",
  "only_move_ish",
  "after_opponent_error",
  "check",
  "capture",
  "missed_win",
  "missed_mate",
]);

/** True when a tag is a user-facing motif / theme (not phase, severity, or internal). */
export function isDisplayTag(tag: string): boolean {
  const t = tag.trim();
  if (!t) return false;
  const lower = t.toLowerCase();
  if (SEVERITY_TAGS.has(t) || SEVERITY_TAGS.has(lower)) return false;
  if (PHASE_TAGS.has(t) || PHASE_TAGS.has(lower)) return false;
  if (INTERNAL_TAGS.has(t) || INTERNAL_TAGS.has(lower)) return false;
  if (t.startsWith("lesson:") || lower.startsWith("lesson:")) return false;
  return true;
}

/** Motif tags for chips / Review / tile captions. */
export function displayTags(tags: readonly string[] | null | undefined, limit?: number): string[] {
  const out = (tags ?? []).filter(isDisplayTag);
  return limit != null ? out.slice(0, limit) : out;
}

/** Readable label for UI (Mate in 1, not mateIn1). */
export function formatTagLabel(tag: string, t?: TFunction): string {
  return practiceDeckTitle(tag, t);
}
