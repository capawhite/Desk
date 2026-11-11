/** Ordered puzzle sets from Desk / URL (?seq=id1,id2 or ?puzzle=id). */

export function parseSequenceIds(params: URLSearchParams): string[] {
  const raw = (params.get("seq") ?? "").trim();
  const parts = raw ? raw.split(",") : [(params.get("puzzle") ?? "").trim()];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const id = part.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function sequenceQuery(ids: readonly string[]): string {
  return ids.map((id) => id.trim()).filter(Boolean).join(",");
}
