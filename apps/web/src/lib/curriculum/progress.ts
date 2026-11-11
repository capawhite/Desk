import type { CurriculumPath, CurriculumProgress, CurriculumTopic, TopicAction } from "./types";
import { SAMPLE_PATH } from "./samplePath";

export const CURRICULUM_STORAGE_KEY = "desk.curriculum.v1";
export const CURRICULUM_OPENED_KEY = "desk.curriculum.opened";

function storage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

function sessionStore(): Storage | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    return sessionStorage;
  } catch {
    return null;
  }
}

function isProgress(value: unknown): value is CurriculumProgress {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (
    typeof row.pathId !== "string" ||
    typeof row.topicId !== "string" ||
    typeof row.updatedAt !== "string"
  ) {
    return false;
  }
  if (row.done !== undefined) {
    if (!Array.isArray(row.done) || !row.done.every((id) => typeof id === "string")) return false;
  }
  return true;
}

export function readProgress(): CurriculumProgress | null {
  const raw = storage()?.getItem(CURRICULUM_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isProgress(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeProgress(progress: CurriculumProgress): void {
  storage()?.setItem(CURRICULUM_STORAGE_KEY, JSON.stringify(progress));
}

export function clearProgress(): void {
  storage()?.removeItem(CURRICULUM_STORAGE_KEY);
  sessionStore()?.removeItem(CURRICULUM_OPENED_KEY);
}

/** Mark that the learner opened the current topic's drill CTA. */
export function markTopicOpened(topicId: string): void {
  sessionStore()?.setItem(CURRICULUM_OPENED_KEY, topicId);
}

export function isTopicOpened(topicId: string): boolean {
  return sessionStore()?.getItem(CURRICULUM_OPENED_KEY) === topicId;
}

export function clearTopicOpened(): void {
  sessionStore()?.removeItem(CURRICULUM_OPENED_KEY);
}

function withDone(
  path: CurriculumPath,
  finishedTopicId: string,
  nextTopicId: string,
  prev: CurriculumProgress | null,
): CurriculumProgress {
  const done = new Set(prev?.pathId === path.pathId ? prev.done ?? [] : []);
  done.add(finishedTopicId);
  return {
    pathId: path.pathId,
    topicId: nextTopicId,
    updatedAt: new Date().toISOString(),
    done: [...done],
  };
}

/** Resolve current topic for a path; defaults to first topic. */
export function resolveTopic(
  path: CurriculumPath = SAMPLE_PATH,
  progress: CurriculumProgress | null = readProgress(),
): {
  topic: CurriculumTopic;
  index: number;
  isLast: boolean;
  isComplete: boolean;
  doneIds: Set<string>;
} {
  const topics = path.topics;
  const first = topics[0];
  if (!first) {
    throw new Error(`Curriculum path ${path.pathId} has no topics`);
  }

  const matchesPath = progress?.pathId === path.pathId;
  const doneIds = new Set(matchesPath ? progress?.done ?? [] : []);
  const idx = matchesPath ? topics.findIndex((t) => t.id === progress.topicId) : -1;
  const index = idx >= 0 ? idx : 0;
  const topic = topics[index] ?? first;
  const isLast = index >= topics.length - 1;
  const isComplete = matchesPath && progress?.topicId === "__done__";

  if (isComplete) {
    return {
      topic: topics[topics.length - 1] ?? first,
      index: topics.length - 1,
      isLast: true,
      isComplete: true,
      doneIds,
    };
  }

  return { topic, index, isLast, isComplete: false, doneIds };
}

export function advanceProgress(path: CurriculumPath = SAMPLE_PATH): CurriculumProgress {
  const prev = readProgress();
  const current = resolveTopic(path, prev);
  const nextTopicId = current.isLast ? "__done__" : path.topics[current.index + 1]!.id;
  const next = withDone(path, current.topic.id, nextTopicId, prev);
  writeProgress(next);
  clearTopicOpened();
  return next;
}

export function restartProgress(path: CurriculumPath = SAMPLE_PATH): CurriculumProgress {
  const first = path.topics[0];
  if (!first) throw new Error(`Curriculum path ${path.pathId} has no topics`);
  const next: CurriculumProgress = {
    pathId: path.pathId,
    topicId: first.id,
    updatedAt: new Date().toISOString(),
    done: [],
  };
  writeProgress(next);
  clearTopicOpened();
  return next;
}

/** True when a completed sequence matches the current path topic. */
export function sequenceMatchesTopic(seq: string, topic: CurriculumTopic): boolean {
  if (topic.action.type !== "sequence") return false;
  const expected = topic.action.ids.join(",");
  const normalized = seq
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .join(",");
  return normalized === expected;
}

export function topicHref(action: TopicAction): string {
  switch (action.type) {
    case "review":
      return "/cards/review";
    case "practice":
      return `/cards/practice?tag=${encodeURIComponent(action.tag)}`;
    case "puzzles":
      return `/puzzles?theme=${encodeURIComponent(action.theme)}`;
    case "sequence":
      return `/puzzles?seq=${encodeURIComponent(action.ids.join(","))}`;
  }
}

export function topicCtaLabel(action: TopicAction): string {
  switch (action.type) {
    case "review":
      return "Start review";
    case "practice":
      return "Find the move";
    case "puzzles":
      return "Train puzzles";
    case "sequence":
      return `Train set (${action.ids.length})`;
  }
}
