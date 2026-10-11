const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export function pgaReviewUrl(): string {
  return (
    (import.meta.env.VITE_PGA_REVIEW_URL as string | undefined)?.replace(/\/$/, "") ??
    "http://localhost:5173"
  );
}

export async function getHealth(): Promise<{ status: string; service?: string }> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) throw new Error(`Health ${res.status}`);
  return res.json();
}

export async function getMeta(): Promise<{
  name: string;
  version: string;
  milestone: string;
  pga_review_url: string;
}> {
  const res = await fetch(`${API_BASE}/v1/meta`);
  if (!res.ok) throw new Error(`Meta ${res.status}`);
  return res.json();
}
