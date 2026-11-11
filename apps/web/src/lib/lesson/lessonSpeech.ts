import { useCallback, useEffect, useRef, useState } from "react";
import { speakResult, speakSan, speakText } from "./speakSan";
import { fetchTtsBlob, TtsUnavailableError } from "./ttsClient";
import type { ArticleBlock, ArticleChapter, ArticleInline, ArticleMoveNode } from "./types";

export type SpeechChunk = {
  blockId: string;
  inlineIndex: number | null;
  text: string;
  kind: "head" | "text" | "move" | "result";
  nodeId?: string;
};

export type SpeechFrom = {
  blockId: string;
  inlineIndex: number | null;
};

export type SpeechStatus = "idle" | "playing" | "paused";

type EngineKind = "openai" | "browser";

function inlinesOf(block: ArticleBlock): ArticleInline[] {
  if (block.type === "game") return block.body;
  if (block.type === "position") return block.body ?? [];
  return block.inlines;
}

function nodesOf(block: ArticleBlock): Record<string, ArticleMoveNode> {
  if (block.type === "game") return block.nodes;
  if (block.type === "position") return block.nodes ?? {};
  return {};
}

function isOpenBracket(ch: string): boolean {
  return ch === "[" || ch === "(";
}

function isCloseBracket(ch: string): boolean {
  return ch === "]" || ch === ")";
}

/** Drop nested [] / () notes while tracking depth across inlines. */
export function stripNotes(text: string, startDepth: number): { spoken: string; endDepth: number } {
  let depth = startDepth;
  let spoken = "";
  for (const ch of text) {
    if (isOpenBracket(ch)) {
      depth += 1;
      continue;
    }
    if (isCloseBracket(ch)) {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) spoken += ch;
  }
  return { spoken, endDepth: depth };
}

function depthAfter(text: string, startDepth: number): number {
  return stripNotes(text, startDepth).endDepth;
}

function splitSpeakable(text: string): string[] {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return [];
  if (t.length <= 240) return [t];
  const parts = t.split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let buf = "";
  for (const part of parts) {
    const next = buf ? `${buf} ${part}` : part;
    if (next.length > 240 && buf) {
      out.push(buf);
      buf = part;
    } else {
      buf = next;
    }
  }
  if (buf) out.push(buf);
  return out;
}

function pastFrom(from: SpeechFrom | undefined, blockId: string, inlineIndex: number | null): boolean {
  if (!from) return true;
  if (from.blockId !== blockId) return false;
  if (from.inlineIndex == null) return true;
  if (inlineIndex == null) return false;
  return inlineIndex >= from.inlineIndex;
}

function startedBlock(from: SpeechFrom | undefined, blockId: string, seenFromBlock: boolean): boolean {
  if (!from) return true;
  return from.blockId === blockId || seenFromBlock;
}

export function buildSpeechQueue(
  chapter: Pick<ArticleChapter, "blocks">,
  opts: { includeNotes: boolean; from?: SpeechFrom },
): SpeechChunk[] {
  const chunks: SpeechChunk[] = [];
  let seenFromBlock = !opts.from;
  let skippingToFrom = Boolean(opts.from);

  for (const block of chapter.blocks) {
    if (opts.from && block.id === opts.from.blockId) seenFromBlock = true;
    if (!startedBlock(opts.from, block.id, seenFromBlock) && skippingToFrom) continue;

    if (block.type === "game") {
      const head = `${block.white} contra ${block.black}`.trim();
      if (head && pastFrom(opts.from, block.id, null) && (!opts.from || opts.from.inlineIndex == null)) {
        chunks.push({ blockId: block.id, inlineIndex: null, text: head, kind: "head" });
        if (opts.from?.blockId === block.id && opts.from.inlineIndex == null) skippingToFrom = false;
      }
    }

    const inlines = inlinesOf(block);
    const nodes = nodesOf(block);
    let depth = 0;
    for (let i = 0; i < inlines.length; i++) {
      const part = inlines[i];
      if (part.type === "text") {
        const endDepth = depthAfter(part.text, depth);
        const raw = opts.includeNotes ? part.text : stripNotes(part.text, depth).spoken;
        depth = endDepth;
        const spoken = speakText(raw);
        const include = pastFrom(opts.from, block.id, i);
        if (include) skippingToFrom = false;
        if (!include) continue;
        for (const piece of splitSpeakable(spoken)) {
          chunks.push({ blockId: block.id, inlineIndex: i, text: piece, kind: "text" });
        }
        continue;
      }
      const inNotes = !opts.includeNotes && depth > 0;
      if (part.type === "move") {
        if (inNotes) continue;
        const include = pastFrom(opts.from, block.id, i);
        if (include) skippingToFrom = false;
        if (!include) continue;
        const san = nodes[part.nodeId]?.san ?? "";
        const text = speakSan(san);
        if (!text) continue;
        chunks.push({
          blockId: block.id,
          inlineIndex: i,
          text,
          kind: "move",
          nodeId: part.nodeId,
        });
        continue;
      }
      if (inNotes) continue;
      const include = pastFrom(opts.from, block.id, i);
      if (include) skippingToFrom = false;
      if (!include) continue;
      const text = speakResult(part.text);
      if (!text) continue;
      chunks.push({ blockId: block.id, inlineIndex: i, text, kind: "result" });
    }
  }
  return chunks;
}

export function pickSpanishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const es = voices.filter((v) => v.lang.toLowerCase().startsWith("es"));
  const prefer = (pred: (v: SpeechSynthesisVoice) => boolean) => es.find(pred) ?? null;
  return (
    prefer((v) => v.lang.toLowerCase().startsWith("es-es")) ??
    prefer((v) => v.lang.toLowerCase().startsWith("es-mx")) ??
    es[0] ??
    null
  );
}

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const existing = synth.getVoices();
  if (existing.length) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const finish = () => resolve(synth.getVoices());
    synth.addEventListener("voiceschanged", finish, { once: true });
    window.setTimeout(finish, 400);
  });
}

type PrefetchEntry = { text: string; promise: Promise<Blob>; url?: string };

export function useLessonSpeech(onChunk: (chunk: SpeechChunk) => void) {
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [current, setCurrent] = useState<{ blockId: string; inlineIndex: number | null } | null>(null);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const queueRef = useRef<SpeechChunk[]>([]);
  const indexRef = useRef(0);
  const genRef = useRef(0);
  const engineRef = useRef<EngineKind>("openai");
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const prefetchRef = useRef<PrefetchEntry | null>(null);
  const onChunkRef = useRef(onChunk);
  onChunkRef.current = onChunk;
  const includeNotesRef = useRef(includeNotes);
  includeNotesRef.current = includeNotes;
  const statusRef = useRef(status);
  statusRef.current = status;

  const revokeUrl = (url: string | null) => {
    if (url) URL.revokeObjectURL(url);
  };

  const clearAudio = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    audioRef.current = null;
    revokeUrl(objectUrlRef.current);
    objectUrlRef.current = null;
    utteranceRef.current = null;
    window.speechSynthesis?.cancel();
    prefetchRef.current = null;
  };

  const stop = useCallback(() => {
    genRef.current += 1;
    queueRef.current = [];
    indexRef.current = 0;
    clearAudio();
    setStatus("idle");
    setCurrent(null);
  }, []);

  const ensureBrowserVoice = useCallback(async (): Promise<boolean> => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      setVoiceError("Voice reading is not available in this browser.");
      return false;
    }
    const voices = await loadVoices();
    const voice = pickSpanishVoice(voices);
    if (!voice) {
      setVoiceError("No Spanish voice found on this device.");
      return false;
    }
    voiceRef.current = voice;
    engineRef.current = "browser";
    return true;
  }, []);

  const prefetchNext = useCallback((gen: number, index: number) => {
    if (engineRef.current !== "openai") return;
    const next = queueRef.current[index + 1];
    if (!next) {
      prefetchRef.current = null;
      return;
    }
    const existing = prefetchRef.current;
    if (existing && existing.text === next.text) return;
    const promise = fetchTtsBlob(next.text).catch((err) => {
      if (gen !== genRef.current) throw err;
      throw err;
    });
    prefetchRef.current = { text: next.text, promise };
  }, []);

  const takePrefetch = useCallback(async (text: string): Promise<Blob> => {
    const hit = prefetchRef.current;
    if (hit && hit.text === text) {
      prefetchRef.current = null;
      return hit.promise;
    }
    return fetchTtsBlob(text);
  }, []);

  const speakAtRef = useRef<(gen: number, index: number) => Promise<void>>(async () => undefined);

  const speakBrowser = useCallback((gen: number, index: number, text: string) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voiceRef.current?.lang ?? "es-ES";
    if (voiceRef.current) u.voice = voiceRef.current;
    u.rate = 0.95;
    u.onend = () => {
      if (gen !== genRef.current) return;
      void speakAtRef.current(gen, index + 1);
    };
    u.onerror = () => {
      if (gen !== genRef.current) return;
      void speakAtRef.current(gen, index + 1);
    };
    utteranceRef.current = u;
    window.setTimeout(() => {
      if (gen !== genRef.current) return;
      window.speechSynthesis.speak(u);
    }, 0);
  }, []);

  const speakOpenAi = useCallback(
    async (gen: number, index: number, text: string) => {
      try {
        const blob = await takePrefetch(text);
        if (gen !== genRef.current) return;
        const url = URL.createObjectURL(blob);
        revokeUrl(objectUrlRef.current);
        objectUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          if (gen !== genRef.current) return;
          revokeUrl(objectUrlRef.current);
          objectUrlRef.current = null;
          void speakAtRef.current(gen, index + 1);
        };
        audio.onerror = () => {
          if (gen !== genRef.current) return;
          revokeUrl(objectUrlRef.current);
          objectUrlRef.current = null;
          void speakAtRef.current(gen, index + 1);
        };
        prefetchNext(gen, index);
        await audio.play();
      } catch (err) {
        if (gen !== genRef.current) return;
        if (err instanceof TtsUnavailableError) {
          const ok = await ensureBrowserVoice();
          if (!ok || gen !== genRef.current) return;
          setVoiceError(null);
          speakBrowser(gen, index, text);
          return;
        }
        // One-shot network failure on first chunk → try browser; later chunks skip ahead.
        if (index === 0) {
          const ok = await ensureBrowserVoice();
          if (ok && gen === genRef.current) {
            setVoiceError("OpenAI voice unavailable — using device Spanish voice.");
            speakBrowser(gen, index, text);
            return;
          }
        }
        void speakAtRef.current(gen, index + 1);
      }
    },
    [ensureBrowserVoice, prefetchNext, takePrefetch, speakBrowser],
  );

  const speakAt = useCallback(
    async (gen: number, index: number) => {
      if (gen !== genRef.current) return;
      const chunk = queueRef.current[index];
      if (!chunk) {
        genRef.current += 1;
        queueRef.current = [];
        indexRef.current = 0;
        clearAudio();
        setStatus("idle");
        setCurrent(null);
        return;
      }
      indexRef.current = index;
      setCurrent({ blockId: chunk.blockId, inlineIndex: chunk.inlineIndex });
      onChunkRef.current(chunk);
      setStatus("playing");
      if (engineRef.current === "browser") {
        speakBrowser(gen, index, chunk.text);
        return;
      }
      await speakOpenAi(gen, index, chunk.text);
    },
    [speakBrowser, speakOpenAi],
  );
  speakAtRef.current = speakAt;

  const play = useCallback(
    async (chapter: Pick<ArticleChapter, "blocks">, from?: SpeechFrom) => {
      setVoiceError(null);
      let queue = buildSpeechQueue(chapter, { includeNotes: includeNotesRef.current, from });
      if (!queue.length && from) {
        queue = buildSpeechQueue(chapter, { includeNotes: includeNotesRef.current });
      }
      if (!queue.length) return;

      genRef.current += 1;
      const gen = genRef.current;
      clearAudio();
      engineRef.current = "openai";
      queueRef.current = queue;
      indexRef.current = 0;
      await speakAtRef.current(gen, 0);
    },
    [],
  );

  const pause = useCallback(() => {
    if (statusRef.current !== "playing") return;
    if (engineRef.current === "browser") {
      window.speechSynthesis?.pause();
    } else {
      audioRef.current?.pause();
    }
    setStatus("paused");
  }, []);

  const resume = useCallback(() => {
    if (statusRef.current !== "paused") return;
    if (engineRef.current === "browser") {
      window.speechSynthesis?.resume();
      setStatus("playing");
      window.setTimeout(() => {
        if (genRef.current === 0) return;
        if (statusRef.current !== "playing") return;
        if (window.speechSynthesis?.speaking || window.speechSynthesis?.pending) return;
        void speakAtRef.current(genRef.current, indexRef.current);
      }, 80);
      return;
    }
    const audio = audioRef.current;
    if (audio) {
      void audio.play();
      setStatus("playing");
      return;
    }
    setStatus("playing");
    void speakAtRef.current(genRef.current, indexRef.current);
  }, []);

  useEffect(() => () => stop(), [stop]);

  return {
    status,
    current,
    includeNotes,
    setIncludeNotes,
    voiceError,
    play,
    pause,
    resume,
    stop,
  };
}
