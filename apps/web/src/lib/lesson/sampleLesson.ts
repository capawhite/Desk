import { ATAQUE_INDIO_EP01_LESSON } from "./ataqueIndioEp01Lesson";
import { ATAQUE_INDIO_EP02_LESSON } from "./ataqueIndioEp02Lesson";
import { ILLESCAS_LESSON } from "./illescasLesson";
import type { Lesson } from "./types";

/** Short synthetic timeline for sync/exercise QA (no reliance on real video content). */
export const SAMPLE_LESSON: Lesson = {
  id: "lesson-demo-001",
  title: "Recognizing Tactical Threats",
  description: "Follow the board with the video, then find White’s developing move.",
  videoUrl: "/videos/demo-lesson.mp4",
  durationHintSec: 60,
  initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  orientation: "white",
  events: [
    {
      id: "m1",
      time: 15,
      type: "move",
      move: "e2e4",
    },
    {
      id: "m2",
      time: 25,
      type: "move",
      move: "e7e5",
    },
    {
      id: "ex1",
      time: 40,
      type: "exercise",
      prompt: "Find the best developing move for White.",
      solution: "g1f3",
      explanation: "Nf3 develops the knight and attacks the e5 pawn.",
      allowRetry: true,
    },
  ],
};

const BY_ID: Record<string, Lesson> = {
  [SAMPLE_LESSON.id]: SAMPLE_LESSON,
  [ILLESCAS_LESSON.id]: ILLESCAS_LESSON,
  [ATAQUE_INDIO_EP01_LESSON.id]: ATAQUE_INDIO_EP01_LESSON,
  [ATAQUE_INDIO_EP02_LESSON.id]: ATAQUE_INDIO_EP02_LESSON,
};

export function getLesson(id: string): Lesson | null {
  return BY_ID[id] ?? null;
}
