/**
 * Sample-based Gym/Desk SFX bus.
 * Prefs: desk.sfx (shared with puzzles embed on same origin).
 * Assets: /sfx/*.ogg (Vite public; puzzles uses import.meta.env.BASE_URL).
 */
import {
  DEFAULT_SFX_PREFS,
  loadSfxPrefs,
  patchSfxPrefs,
  type SfxPrefs,
  SFX_PREFS_KEY,
} from "./prefs";

export type SfxKind =
  | "move"
  | "capture"
  | "check"
  | "illegal"
  | "wrong"
  | "correct"
  | "solved"
  | "takeback"
  | "next"
  | "hint"
  | "start"
  | "flip"
  | "win"
  | "lose";

const FILE_BY_KIND: Record<SfxKind, string> = {
  move: "move.ogg",
  capture: "capture.ogg",
  check: "check.ogg",
  illegal: "illegal.ogg",
  wrong: "wrong.ogg",
  correct: "correct.ogg",
  solved: "correct.ogg",
  takeback: "takeback.ogg",
  next: "next.ogg",
  hint: "hint.ogg",
  start: "start.ogg",
  flip: "flip.ogg",
  win: "win.ogg",
  lose: "lose.ogg",
};

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
let prefs: SfxPrefs = { ...DEFAULT_SFX_PREFS };
let preloadStarted = false;
let storageBound = false;

function baseUrl(): string {
  const raw =
    typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.BASE_URL === "string"
      ? import.meta.env.BASE_URL
      : "/";
  return raw.endsWith("/") ? raw : `${raw}/`;
}

function audio(): AudioContext | null {
  try {
    const Ctor =
      typeof window !== "undefined"
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!Ctor) return null;
    if (!ctx) {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = prefs.volume;
      master.connect(ctx.destination);
    }
    return ctx;
  } catch {
    return null;
  }
}

function applyVolume() {
  if (master) master.gain.value = prefs.enabled ? prefs.volume : 0;
}

function refreshPrefs() {
  prefs = loadSfxPrefs();
  applyVolume();
}

function ensureStorageListener() {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key === SFX_PREFS_KEY) refreshPrefs();
  });
  refreshPrefs();
}

async function decodeFile(ac: AudioContext, file: string): Promise<AudioBuffer | null> {
  const cached = buffers.get(file);
  if (cached) return cached;
  try {
    const url = `${baseUrl()}sfx/${file}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const raw = await res.arrayBuffer();
    const buf = await ac.decodeAudioData(raw.slice(0));
    buffers.set(file, buf);
    return buf;
  } catch {
    return null;
  }
}

export function getSfxPrefs(): SfxPrefs {
  ensureStorageListener();
  return { ...prefs };
}

function notifyPrefsChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("desk-sfx-prefs"));
}

export function setSfxEnabled(enabled: boolean): SfxPrefs {
  ensureStorageListener();
  prefs = patchSfxPrefs({ enabled });
  applyVolume();
  notifyPrefsChanged();
  return { ...prefs };
}

export function setSfxVolume(volume: number): SfxPrefs {
  ensureStorageListener();
  prefs = patchSfxPrefs({ volume });
  applyVolume();
  notifyPrefsChanged();
  return { ...prefs };
}

export function unlockAudio() {
  ensureStorageListener();
  const ac = audio();
  if (!ac) return;
  void ac.resume().catch(() => undefined);
  void preloadSfx();
}

export async function preloadSfx() {
  if (preloadStarted) return;
  preloadStarted = true;
  const ac = audio();
  if (!ac) return;
  const files = [...new Set(Object.values(FILE_BY_KIND))];
  await Promise.all(files.map((file) => decodeFile(ac, file)));
}

export function playSfx(kind: SfxKind, enabledOverride?: boolean) {
  ensureStorageListener();
  // desk.sfx master mute always wins; optional override can only further disable.
  if (!prefs.enabled || prefs.volume <= 0) return;
  if (enabledOverride === false) return;

  const ac = audio();
  if (!ac || !master) return;

  const file = FILE_BY_KIND[kind];
  void ac.resume().then(async () => {
    let buf = buffers.get(file) ?? null;
    if (!buf) buf = await decodeFile(ac, file);
    if (!buf) return;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(master!);
    src.start(ac.currentTime);
  }).catch(() => undefined);
}

/** Board ply helper: capture beats quiet move; optional check after. */
export function playBoardPly(opts: { capture?: boolean; check?: boolean; enabled?: boolean }) {
  playSfx(opts.capture ? "capture" : "move", opts.enabled);
  if (opts.check) {
    window.setTimeout(() => playSfx("check", opts.enabled), 70);
  }
}
