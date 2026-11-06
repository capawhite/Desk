/** Main-line cursor for article games. Sidelines are click-only. */

export type NavNode = {
  id: string;
  parentId: string | null;
};

export type NavInline = {
  type: string;
  nodeId?: string;
};

/** `undefined` = already at the end (no change). `null` = starting position. */
export function mainlineStep(
  mainline: string[],
  nodes: Record<string, NavNode>,
  currentId: string | null,
  delta: -1 | 1,
): string | null | undefined {
  if (!mainline.length) return undefined;
  const { index, onLine } = resolveMainlineCursor(mainline, nodes, currentId);
  const next = onLine ? index + delta : delta > 0 ? index + 1 : index;
  if (next < 0) return null;
  if (next >= mainline.length) return undefined;
  return mainline[next];
}

/** Body index of `nodeId` in the review direction, so the white box stays on one token. */
export function occurrenceIndex(
  body: NavInline[],
  nodeId: string | null,
  fromIndex: number | null,
  delta: -1 | 1,
): number | null {
  if (!nodeId) return null;
  const start = fromIndex ?? (delta > 0 ? -1 : body.length);
  if (delta > 0) {
    for (let i = start + 1; i < body.length; i++) {
      if (body[i]?.type === "move" && body[i].nodeId === nodeId) return i;
    }
    for (let i = 0; i < body.length; i++) {
      if (body[i]?.type === "move" && body[i].nodeId === nodeId) return i;
    }
  } else {
    for (let i = start - 1; i >= 0; i--) {
      if (body[i]?.type === "move" && body[i].nodeId === nodeId) return i;
    }
    for (let i = body.length - 1; i >= 0; i--) {
      if (body[i]?.type === "move" && body[i].nodeId === nodeId) return i;
    }
  }
  return null;
}

export function resolveMainlineCursor(
  mainline: string[],
  nodes: Record<string, NavNode>,
  currentId: string | null,
): { index: number; onLine: boolean } {
  if (!currentId) return { index: -1, onLine: true };
  const direct = mainline.indexOf(currentId);
  if (direct >= 0) return { index: direct, onLine: true };
  const seen = new Set<string>();
  let id: string | null = currentId;
  while (id && !seen.has(id)) {
    seen.add(id);
    const node: NavNode | undefined = nodes[id];
    if (!node?.parentId) break;
    const parentAt = mainline.indexOf(node.parentId);
    if (parentAt >= 0) return { index: parentAt, onLine: false };
    id = node.parentId;
  }
  return { index: -1, onLine: false };
}
