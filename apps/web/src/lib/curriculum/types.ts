/** Static guided-training path (Desk-owned; no server schema). */

export type TopicAction =
  | { type: "review" }
  | { type: "practice"; tag: string }
  | { type: "puzzles"; theme: string }
  /** Fixed ordered puzzle ids (Relaxed ?seq=). */
  | { type: "sequence"; ids: string[] };

export type CurriculumTopic = {
  id: string;
  title: string;
  /** Short “why this matters” line under the title. */
  why: string;
  /** Short phase label shown above the topic (Miguel-style chaptering). */
  chapter: string;
  action: TopicAction;
  /** Optional override; otherwise inferred from the action. */
  minutes?: number;
};

export type CurriculumPath = {
  pathId: string;
  title: string;
  /** One-line path promise under the title. */
  subtitle: string;
  topics: CurriculumTopic[];
};

export type CurriculumProgress = {
  pathId: string;
  topicId: string;
  updatedAt: string;
  /** Topic ids the learner has marked done (checklist). */
  done?: string[];
};
