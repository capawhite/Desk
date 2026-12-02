/** Shared Desk + puzzles (same-origin) SFX prefs. */

export const SFX_PREFS_KEY = "desk.sfx";

export type SfxPrefs = {
  enabled: boolean;
  /** 0..1 master gain */
  volume: number;
};

export const DEFAULT_SFX_PREFS: SfxPrefs = {
  enabled: true,
  volume: 0.7,
};

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
};

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

const fallback = memoryStorage();

export function defaultStorage(): StorageLike {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    // private mode / node
  }
  return fallback;
}

function clampVolume(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SFX_PREFS.volume;
  return Math.max(0, Math.min(1, n));
}

export function normalizeSfxPrefs(raw: Partial<SfxPrefs> | null | undefined): SfxPrefs {
  const src = raw ?? {};
  return {
    enabled: typeof src.enabled === "boolean" ? src.enabled : DEFAULT_SFX_PREFS.enabled,
    volume: clampVolume(src.volume),
  };
}

export function loadSfxPrefs(storage: StorageLike = defaultStorage()): SfxPrefs {
  try {
    const raw = storage.getItem(SFX_PREFS_KEY);
    if (raw) return normalizeSfxPrefs(JSON.parse(raw) as Partial<SfxPrefs>);
  } catch {
    // corrupt
  }
  return { ...DEFAULT_SFX_PREFS };
}

export function saveSfxPrefs(prefs: SfxPrefs, storage: StorageLike = defaultStorage()): SfxPrefs {
  const next = normalizeSfxPrefs(prefs);
  try {
    storage.setItem(SFX_PREFS_KEY, JSON.stringify(next));
  } catch {
    // quota
  }
  return next;
}

export function patchSfxPrefs(
  patch: Partial<SfxPrefs>,
  storage: StorageLike = defaultStorage(),
): SfxPrefs {
  return saveSfxPrefs({ ...loadSfxPrefs(storage), ...patch }, storage);
}

/** One-shot: seed desk.sfx from a legacy boolean if prefs missing. */
export function migrateSfxFromLegacySounds(
  legacyEnabled: boolean | undefined,
  storage: StorageLike = defaultStorage(),
): SfxPrefs {
  try {
    if (storage.getItem(SFX_PREFS_KEY)) return loadSfxPrefs(storage);
  } catch {
    // ignore
  }
  const enabled = typeof legacyEnabled === "boolean" ? legacyEnabled : DEFAULT_SFX_PREFS.enabled;
  return saveSfxPrefs({ ...DEFAULT_SFX_PREFS, enabled }, storage);
}
