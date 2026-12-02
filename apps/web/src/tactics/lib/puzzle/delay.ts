import type { ReplyDelayPref } from "../settings/types";

export const DELAY_RANGE: Record<ReplyDelayPref, { min: number; extra: number }> = {
  short: { min: 150, extra: 151 },
  natural: { min: 300, extra: 401 },
  slow: { min: 700, extra: 401 },
};

/** Randomized opponent-reply delay. Feels prerecorded, not instantaneous. */
export function replyDelayMs(
  pref: ReplyDelayPref | (() => number) = "natural",
  random: () => number = Math.random,
): number {
  if (typeof pref === "function") {
    return inRange("natural", pref);
  }
  return inRange(pref, random);
}

function inRange(pref: ReplyDelayPref, random: () => number): number {
  const { min, extra } = DELAY_RANGE[pref];
  return min + Math.floor(random() * extra);
}

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
