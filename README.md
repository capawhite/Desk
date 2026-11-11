# Desk

One monorepo for flashcards, lessons, PDF/video extractors, and puzzle drills (Relaxed).

Planning notes: [PLAN.md](./PLAN.md).

## Layout

```
apps/
  web/          # Desk UI (flashcards, lessons, play) — Vite :5174
  api/          # FastAPI (cards, FSRS, TTS, play) + mounts puzzles
  puzzles/      # Relaxed puzzle app (web + backend package `relaxed`)
tools/
  lesson_extract/   # PDF → lesson JSON, video → board FENs
scripts/            # seed, Morphy cook, demo cards
Dockerfile          # builds web + puzzles, runs merged API
```

Same-origin routes after deploy (or with both Vite apps locally):

| Path | Serves |
| --- | --- |
| `/` | Desk UI |
| `/puzzles` | Puzzle SPA |
| `/puzzles-api/v1/...` | Puzzle API |
| `/health` | Desk health (`service: desk`, includes `puzzle_count`) |

## Prerequisites

- Python 3.9+ (3.11+ preferred)
- Node.js 20+
- Stockfish on `PATH` (or `STOCKFISH_PATH`) for upload analysis and Improve evaluation

## Quick start

```bash
cd /Users/macmini/Documents/ICC-DEV/Desk

python3 -m venv .venv
source .venv/bin/activate
pip install -r apps/api/requirements.txt

npm --prefix apps/web install
npm --prefix apps/puzzles/web install
```

**Terminal A — API** (flashcards + puzzles API + built `/puzzles` if dist exists)

```bash
source .venv/bin/activate
export ENGINE_MOVETIME_MS=100   # optional, faster demos
uvicorn app.main:app --reload --host 127.0.0.1 --port 8100 --app-dir apps/api
```

**Terminal B — Desk UI** (port **5174**)

```bash
npm --prefix apps/web run dev
```

**Terminal C — Puzzles UI** (port **5175**, proxied at `/puzzles` from Desk Vite)

```bash
npm --prefix apps/puzzles/web run dev
```

Open **http://127.0.0.1:5174/** — Puzzles nav embeds same-origin `/puzzles`.

Optional env: [`.env.example`](./.env.example). Desk Vite proxies `/v1`, `/health`, `/play`, `/puzzles-api`, and `/puzzles`.

### Play with a Friend (WhatsApp correspondence)

1. Open **Play** in the nav (or `/#/play/new`).
2. Choose color, optional names → **Start game** → **Challenge Friend on WhatsApp**.
3. Friend opens the invite link, accepts, and plays on their turn.
4. After each move, **Send Move via WhatsApp** shares a unique `/play/g/{id}/m/{ply}` URL with an Open Graph board image.

Set `PUBLIC_BASE_URL` to your public origin (no trailing slash). WhatsApp will not preview localhost — use a tunnel or deploy.

### Article lessons (PDF)

Open **http://127.0.0.1:5174/#/lessons** and choose **Caro-Kann Advance**.

Rebuild from a local PDF (kept out of git):

```bash
python tools/lesson_extract/extract_pdf.py \
  --pdf /path/to/CaroKannAvance.pdf \
  --out apps/web/src/lib/lesson/caroAvanceLesson.json
```

**Listen** uses OpenAI TTS when `OPENAI_API_KEY` is set (see `.env.example`); otherwise the browser Spanish voice. Restart uvicorn after setting the key.

## Morphy / card → puzzle pipeline

One cook path writes Review cards and Relaxed seed in-repo:

```bash
ENGINE_MOVETIME_MS=1000 python scripts/bake_morphy_cook.py
# → apps/api/app/seed/demo_cards.json
# → apps/puzzles/data/seed/grc_morphy.json  (--relaxed-out)
```

Import cards into puzzles seed (mirrors `apps/web` `cardToPuzzle`):

```bash
python apps/puzzles/backend/scripts/import_grc_cards.py
```

## Seed sample data

```bash
python scripts/seed.py
python scripts/seed.py --load   # needs Stockfish
```

## Tests

```bash
source .venv/bin/activate
cd apps/api && pytest
```

## Render

Single Docker service from repo root (`Dockerfile`): builds `apps/web` + `apps/puzzles` (with `VITE_BASE=/puzzles/`), runs uvicorn from `apps/api`.

Env to set on the service (same as before, plus optional puzzles seed):

- `DATABASE_URL` / disk at `/var/data`
- `STOCKFISH_PATH` (image sets `/usr/games/stockfish`)
- `PUBLIC_BASE_URL`
- `OPENAI_API_KEY` (TTS)
- `SEED_PATH` / `SEED_DIR` (defaults in image point at `apps/puzzles/data/seed`)

No separate `VITE_RELAXED_URL` needed — puzzles are same-origin `/puzzles`.
