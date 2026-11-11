# Lesson videos

Place optional demo media here for the Interactive Lesson Player (M1).

- Deployed Illescas clip: `miguel_illescas_15_to_25_minutes.mp4` (~10 min, original 15:00–25:00)
- Public URL: `/videos/miguel_illescas_15_to_25_minutes.mp4`
- Full-length `demo-lesson.mp4` stays local-only (gitignored)
- If the file is missing, the player shows a placeholder and a synthetic scrubber so sync and exercises can still be tested

## Manual test (M1)

1. From GRC web (`npm run dev` in `web/`), open `#/lessons/lesson-illescas-001` (or **Games → Lessons**).
2. With the 10-min clip present: scrub to ~2:05 (125s). Interactive board should follow on-screen positions.
3. Short synthetic QA timeline remains at `#/lessons/lesson-demo-001` (e4@15 / e5@25 / Nf3 exercise@40).
4. Confirm `/`, Review, Practice, and Puzzles still work unchanged.

## Re-extract board timeline

See `tools/lesson_extract/README.md` (YOLO OCR → `lesson-illescas-001.json` → `illescasLesson.ts`).
For a clip that starts mid-video, subtract the clip start offset from OCR times.
