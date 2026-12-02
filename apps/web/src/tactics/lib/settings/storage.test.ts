import { describe, expect, it } from "vitest";
import { AUDIO_BUMP_KEY, DEFAULT_SETTINGS, LEGACY_MODE_KEY, MODE_BUMP_KEY, SETTINGS_KEY } from "./types";
import { loadSettings, normalizeSettings, patchSettings, saveSettings, type StorageLike } from "./storage";

function memory(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("settings storage", () => {
  it("returns defaults on empty storage", () => {
    expect(loadSettings(memory())).toEqual(DEFAULT_SETTINGS);
  });

  it("persists a round trip", () => {
    const store = memory();
    const saved = saveSettings(
      { ...DEFAULT_SETTINGS, mode: "discovery", showEval: true, opponentDepth: 14 },
      store,
    );
    expect(saved.showEval).toBe(true);
    expect(loadSettings(store)).toEqual(saved);
    expect(store.getItem(LEGACY_MODE_KEY)).toBe("discovery");
  });

  it("migrates the legacy mode key", () => {
    const store = memory();
    store.setItem(LEGACY_MODE_KEY, "discovery");
    expect(loadSettings(store).mode).toBe("discovery");
    expect(loadSettings(store).warnings).toBe("off");
  });

  it("clamps and repairs invalid values", () => {
    const next = normalizeSettings({
      mode: "strict",
      warnings: "loud" as never,
      showEval: true,
      hintsEnabled: true,
      opponentDepth: 99,
      replyDelay: "instant" as never,
      sounds: false,
      boardTheme: "neon" as never,
      pieceTheme: "3d" as never,
      legalHighlights: true,
      autoQueen: false,
    });
    expect(next.warnings).toBe("off");
    expect(next.opponentDepth).toBe(18);
    expect(next.replyDelay).toBe("natural");
    expect(next.boardTheme).toBe("forest");
    expect(next.pieceTheme).toBe("classic");
    expect(next.autoQueen).toBe(false);
    expect(normalizeSettings({ opponentDepth: 3 }).opponentDepth).toBe(8);
    expect(normalizeSettings({ filterRating: "loud" as never }).filterRating).toBe("all");
  });

  it("switches older saved settings to Discovery once", () => {
    const store = memory();
    store.setItem(AUDIO_BUMP_KEY, "1");
    store.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, mode: "strict" }));
    expect(loadSettings(store).mode).toBe("discovery");
    expect(store.getItem(MODE_BUMP_KEY)).toBe("1");
    saveSettings({ ...DEFAULT_SETTINGS, mode: "strict" }, store);
    expect(loadSettings(store).mode).toBe("strict");
  });

  it("turns sounds on once for older saved settings", () => {
    const store = memory();
    store.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, sounds: false }));
    expect(loadSettings(store).sounds).toBe(true);
    expect(store.getItem(AUDIO_BUMP_KEY)).toBe("1");
    saveSettings({ ...DEFAULT_SETTINGS, sounds: false }, store);
    expect(loadSettings(store).sounds).toBe(false);
  });

  it("patches without dropping other keys", () => {
    const store = memory();
    saveSettings({ ...DEFAULT_SETTINGS, sounds: true, boardTheme: "slate" }, store);
    const next = patchSettings({ showEval: true }, store);
    expect(next.sounds).toBe(true);
    expect(next.boardTheme).toBe("slate");
    expect(next.showEval).toBe(true);
    expect(store.getItem(SETTINGS_KEY)).toContain("showEval");
  });
});
