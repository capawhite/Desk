/** Session resume so Analyze/Play Back restores the same study card. */

import type { Card, EvaluateResult } from "./api";

export const REVIEW_RESUME_KEY = "desk_review_resume";
export const TEST_RESUME_KEY = "desk_test_resume";

export type ReviewResume = {
  tag?: string;
  limit?: number | null;
  all: boolean;
  cardId: string;
  index: number;
  /** Snapshot of the in-progress queue (due list changes after grading). */
  queue: Card[];
};

export type TestResume = {
  tag?: string;
  limit?: number | null;
  cardId: string;
  index: number;
  /** Snapshot of the in-progress queue (due list changes after a correct answer). */
  queue: Card[];
  phase: "play" | "result";
  attemptUci: string | null;
  result: EvaluateResult | null;
  positionFen: string;
  showBest: boolean;
  bestStep: number;
  annotation: string;
  wrongHint: boolean;
};

let reviewMemory: ReviewResume | null = null;
let testMemory: TestResume | null = null;

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function stashReviewResume(payload: ReviewResume): void {
  reviewMemory = payload;
  sessionStorage.setItem(REVIEW_RESUME_KEY, JSON.stringify(payload));
}

export function readReviewResume(): ReviewResume | null {
  if (reviewMemory?.cardId && Array.isArray(reviewMemory.queue) && reviewMemory.queue.length > 0) {
    return reviewMemory;
  }
  const stored = parseJson<ReviewResume>(sessionStorage.getItem(REVIEW_RESUME_KEY));
  if (stored?.cardId && Array.isArray(stored.queue) && stored.queue.length > 0) {
    reviewMemory = stored;
    return stored;
  }
  return null;
}

export function clearReviewResume(): void {
  reviewMemory = null;
  sessionStorage.removeItem(REVIEW_RESUME_KEY);
}

export function stashTestResume(payload: TestResume): void {
  testMemory = payload;
  sessionStorage.setItem(TEST_RESUME_KEY, JSON.stringify(payload));
}

export function readTestResume(): TestResume | null {
  if (testMemory?.cardId && Array.isArray(testMemory.queue) && testMemory.queue.length > 0) {
    return testMemory;
  }
  const stored = parseJson<TestResume>(sessionStorage.getItem(TEST_RESUME_KEY));
  if (stored?.cardId && Array.isArray(stored.queue) && stored.queue.length > 0) {
    testMemory = stored;
    return stored;
  }
  return null;
}

export function clearTestResume(): void {
  testMemory = null;
  sessionStorage.removeItem(TEST_RESUME_KEY);
}

/** True when Analyze/Play returnTo should count as Gym for nav highlight. */
export function isGymReturnPath(returnTo: string | null | undefined): boolean {
  if (!returnTo) return false;
  const path = returnTo.split("?")[0] ?? "";
  return (
    path === "/gym" ||
    path.startsWith("/gym/") ||
    path.startsWith("/cards/review") ||
    path.startsWith("/cards/test") ||
    path.startsWith("/cards/practice") ||
    path.startsWith("/cards/improve") ||
    path === "/puzzles" ||
    path.startsWith("/puzzles/")
  );
}
