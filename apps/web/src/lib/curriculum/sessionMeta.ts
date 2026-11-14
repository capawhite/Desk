import { sequencePackForIds } from "./sequences";
import type { CurriculumTopic } from "./types";

export type SessionMeta = {
  minutes: number;
  detail: string;
  previewFen: string | null;
};

/** Size-of-ask + board preview for the current path topic. */
export function sessionMetaForTopic(topic: CurriculumTopic): SessionMeta {
  const action = topic.action;
  if (action.type === "sequence") {
    const pack = sequencePackForIds(action.ids);
    const minutes = topic.minutes ?? pack?.minutes ?? Math.max(4, action.ids.length + 1);
    return {
      minutes,
      detail: `${action.ids.length} puzzles`,
      previewFen: pack?.previewFen ?? null,
    };
  }
  if (action.type === "practice") {
    return {
      minutes: topic.minutes ?? 6,
      detail: "Test yourself on your cards",
      previewFen: null,
    };
  }
  if (action.type === "puzzles") {
    return {
      minutes: topic.minutes ?? 8,
      detail: "Tactics trainer",
      previewFen: null,
    };
  }
  return {
    minutes: topic.minutes ?? 8,
    detail: "Flip & grade cards",
    previewFen: null,
  };
}
