# Puzzles (Relaxed)

Absorbed into the Desk monorepo as `apps/puzzles`. Prefer the root [README](../../README.md).

- Web: `apps/puzzles/web` (Vite base `/puzzles/` when run via `npm run dev`)
- API package: `apps/puzzles/backend/relaxed` (mounted by Desk at `/puzzles-api`)
- Seed: `apps/puzzles/data/seed/`

Standalone (optional):

```bash
cd apps/puzzles/backend
# PYTHONPATH=. uvicorn relaxed.main:app --port 8101   # if a standalone ASGI entry exists
```

In production, Desk serves the built SPA at `/puzzles` and the API under `/puzzles-api`.
