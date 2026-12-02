import { describe, expect, it } from "vitest";
import { createTranslator } from "../i18n";
import { formatDueWhen } from "./formatDueWhen";

const t = createTranslator("en");
const NOW = Date.parse("2026-06-01T12:00:00.000Z");

function dueIn(ms: number): string {
  return new Date(NOW + ms).toISOString();
}

describe("formatDueWhen", () => {
  it("uses due soon for about a minute or less", () => {
    expect(formatDueWhen(dueIn(30_000), 0, t, NOW)).toBe("due soon");
    expect(formatDueWhen(dueIn(60_000), 0, t, NOW)).toBe("due soon");
  });

  it("shows minutes for sub-hour FSRS learning steps", () => {
    expect(formatDueWhen(dueIn(5 * 60_000), 0, t, NOW)).toBe("due in 5m");
    expect(formatDueWhen(dueIn(10 * 60_000), 0, t, NOW)).toBe("due in 10m");
  });

  it("shows hours under two days", () => {
    expect(formatDueWhen(dueIn(5 * 3_600_000), 0, t, NOW)).toBe("due in 5h");
    expect(formatDueWhen(dueIn(36 * 3_600_000), 0, t, NOW)).toBe("due in 36h");
  });

  it("shows days for longer intervals", () => {
    expect(formatDueWhen(dueIn(4 * 86_400_000), 0, t, NOW)).toBe("due in 4d");
  });

  it("falls back to interval_days when due_at is missing", () => {
    expect(formatDueWhen(null, 3, t, NOW)).toBe("due in 3d");
    expect(formatDueWhen(null, 0, t, NOW)).toBe("due soon");
  });
});
