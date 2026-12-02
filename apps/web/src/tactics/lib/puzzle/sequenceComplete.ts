/** In-app sequence completion (replaces iframe postMessage bridge). */

export type SequenceCompleteHandler = (seq: string) => void;

let handler: SequenceCompleteHandler | null = null;

export function setSequenceCompleteHandler(next: SequenceCompleteHandler | null): void {
  handler = next;
}

export function notifySequenceComplete(ids: readonly string[]): void {
  handler?.(ids.join(","));
}
