import { describe, expect, it } from "vitest";
import {
  DEFAULT_SFX_PREFS,
  loadSfxPrefs,
  migrateSfxFromLegacySounds,
  patchSfxPrefs,
  SFX_PREFS_KEY,
  type StorageLike,
} from "./prefs";

function mem(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("sfx prefs", () => {
  it("defaults when empty", () => {
    expect(loadSfxPrefs(mem())).toEqual(DEFAULT_SFX_PREFS);
  });

  it("patches enabled and volume", () => {
    const store = mem();
    const next = patchSfxPrefs({ enabled: false, volume: 0.4 }, store);
    expect(next).toEqual({ enabled: false, volume: 0.4 });
    expect(JSON.parse(store.getItem(SFX_PREFS_KEY)!)).toEqual(next);
  });

  it("migrates legacy sounds once", () => {
    const store = mem();
    const seeded = migrateSfxFromLegacySounds(false, store);
    expect(seeded.enabled).toBe(false);
    expect(migrateSfxFromLegacySounds(true, store).enabled).toBe(false);
  });
});
