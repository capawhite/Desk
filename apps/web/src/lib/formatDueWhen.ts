import type { TFunction } from "../i18n";

/**
 * Human schedule phrase for post-grade copy (e.g. "due in 10m").
 * Pass `nowMs` in tests to keep clock-stable assertions.
 */
export function formatDueWhen(
  dueAt: string | null,
  intervalDays: number,
  t: TFunction,
  nowMs: number = Date.now(),
): string {
  if (dueAt) {
    const ms = new Date(dueAt).getTime() - nowMs;
    if (Number.isFinite(ms)) {
      if (ms <= 60_000) return t("flash.dueSoon");
      const minutes = Math.round(ms / 60_000);
      if (minutes < 60) return t("flash.dueInMinutes", { minutes: Math.max(1, minutes) });
      const hours = Math.round(ms / 3_600_000);
      if (hours < 48) return t("flash.dueInHours", { hours: Math.max(1, hours) });
      const days = Math.round(ms / 86_400_000);
      return t("flash.dueInDays", { days: Math.max(1, days) });
    }
  }
  if (intervalDays > 0) return t("flash.dueInDays", { days: Math.max(1, Math.round(intervalDays)) });
  return t("flash.dueSoon");
}
