# Lesson videos

Place optional demo media here for the Interactive Lesson Player.

- Deployed Illescas clip: `miguel_illescas_15_to_25_minutes.mp4` (~10 min, original 15:00–25:00)
- Public URL: `/videos/miguel_illescas_15_to_25_minutes.mp4`
- Ataque Indio de Rey (local / gitignored): `ataque_indio_de_rey_ep01.mp4`, `ataque_indio_de_rey_ep02.mp4`
- Full-length lesson MP4s stay local-only (gitignored) except the Illescas allowlist entry
- If a file is missing, the player shows a placeholder and a synthetic scrubber so sync and exercises can still be tested

## Manual test — Illescas

1. From web (`npm run dev` in `apps/web/`), open `#/lessons/lesson-illescas-001`.
2. With the 10-min clip present: scrub to ~2:05 (125s). Interactive board should follow on-screen positions.
3. Short synthetic QA timeline remains at `#/lessons/lesson-demo-001`.

## Manual test — Ataque Indio de Rey

1. Open `#/series/series-ataque-indio-de-rey` (or Courses → Ataque Indio de Rey).
2. Open Episode 1. Board follows OCR timed FENs when the extract has been wired into `ataqueIndioEp01Lesson.ts`.

## Re-extract board timeline

See `tools/lesson_extract/README.md`.
