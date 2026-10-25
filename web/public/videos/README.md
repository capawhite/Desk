# Lesson videos

Place optional demo media here for the Interactive Lesson Player (M1).

- Expected file for the sample lesson: `demo-lesson.mp4`
- Public URL: `/videos/demo-lesson.mp4`
- If the file is missing, the player shows a placeholder and a synthetic scrubber so sync and exercises can still be tested.

Do not commit large binaries unless intentionally adding a short demo clip.

## Manual test (M1)

1. From GRC web (`npm run dev` in `web/`), open `#/lessons/lesson-illescas-001` (or **Games → Lessons**).
2. With `demo-lesson.mp4` present: scrub to ~12:55 (775s). Interactive board should follow on-screen moves (Nf3, Nf6, c4, …).
3. Short synthetic QA timeline remains at `#/lessons/lesson-demo-001` (e4@15 / e5@25 / Nf3 exercise@40).
4. Confirm `/`, Review, Practice, and Puzzles still work unchanged.

## Re-extract board timeline

See `tools/lesson_extract/README.md` (YOLO OCR → `lesson-illescas-001.json` → `illescasLesson.ts`).
