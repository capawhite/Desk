/** Fetch lesson narration audio from the FastAPI OpenAI TTS proxy. */

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export class TtsUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TtsUnavailableError";
  }
}

export async function fetchTtsBlob(text: string): Promise<Blob> {
  const res = await fetch(`${API_BASE}/v1/tts`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (res.status === 503) {
    let detail = "OpenAI TTS is not configured";
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      /* ignore */
    }
    throw new TtsUnavailableError(detail);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(detail || `TTS failed (${res.status})`);
  }
  return res.blob();
}
