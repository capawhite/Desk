/** postMessage contract for Desk iframe embed. */

export const RELAXED_MSG_SOURCE = "relaxed" as const;

export type SequenceCompleteMessage = {
  source: typeof RELAXED_MSG_SOURCE;
  type: "sequenceComplete";
  seq: string;
};

export function notifySequenceComplete(ids: readonly string[]): void {
  if (typeof window === "undefined" || window.parent === window) return;
  const message: SequenceCompleteMessage = {
    source: RELAXED_MSG_SOURCE,
    type: "sequenceComplete",
    seq: ids.join(","),
  };
  window.parent.postMessage(message, "*");
}

export function isSequenceCompleteMessage(data: unknown): data is SequenceCompleteMessage {
  if (!data || typeof data !== "object") return false;
  const row = data as Record<string, unknown>;
  return row.source === RELAXED_MSG_SOURCE && row.type === "sequenceComplete" && typeof row.seq === "string";
}
