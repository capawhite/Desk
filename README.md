# Desk

Customer-facing training app in **one self-contained repo**.

### How Desk is organized

| Place | What it is |
| --- | --- |
| **Home (`/`)** | Landing — what Desk is, try a sample lesson, browse lessons |
| **Learn (`/library`)** | PDF and video lessons with a live board |
| **Gym (`/gym`)** | Practice — today’s theme, Review, Find the move, puzzles |
| **Library (nav → cards)** | Your cards, Import games, Decks, Stats |
| **Account (`/account`)** | Optional — guest works by default; email/password claims this browser’s cards |

**Accounts:** Guest (cookie) is the default — no login required for day-to-day use. Create an account or sign in to keep personal cards across browsers/devices. Deck JSON export on Gym → Decks is a backup for guests.

Clone **this repo only**. Deploy does not require other `ICC-DEV` folders or a separate Relaxed service.

Planning notes: [PLAN.md](./PLAN.md).

## Layout

```
apps/
  web/          # Desk UI (flashcards, lessons, tactics) — Vite :5174
  api/          # FastAPI (cards, FSRS, TTS) + mounts puzzles catalog
  puzzles/      # Catalog backend (`relaxed`) + seed data
tools/
  lesson_extract/   # PDF → lesson JSON, video → board FENs
scripts/            # seed, Morphy cook, demo cards
Dockerfile          # builds Desk web, runs merged API
```

Same-origin routes after deploy:

| Path | Serves |
| --- | --- |
| `/` | Desk UI (HashRouter; tactics at `#/puzzles`) |
| `/puzzles-api/v1/...` | Puzzle catalog API |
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
pip install -r apps/puzzles/backend/requirements.txt

npm --prefix apps/web install
```

**Terminal A — API** (flashcards + puzzles catalog API)

```bash
source .venv/bin/activate
export ENGINE_MOVETIME_MS=100   # optional, faster demos
export PYTHONPATH=apps/puzzles/backend:${PYTHONPATH:-}
uvicorn app.main:app --reload --host 127.0.0.1 --port 8100 --app-dir apps/api
```

**Terminal B — Desk UI** (port **5174**; tactics live in-app at `#/puzzles`)

```bash
npm --prefix apps/web run dev
```

Open **http://127.0.0.1:5174/** — nav is Desk · Learn · Gym · Library.

**Home** explains the product and links **Try it now** (Illescas sample) or **Import your games**.

**Gym · focus today:** after you import games, Gym picks a tactical theme and links a 5-card session:

- Review: `/#/cards/review?tag=<theme>&limit=5`
- Find move: `/#/cards/practice?tag=<theme>&limit=5`
- Related puzzles: `/#/puzzles?theme=<theme>`

**Lessons · Create card from position:** on video or article lessons, bookmark the current board as a Review card. Tags default to `lesson:<id>` (editable). After save, **Review lesson cards** opens `/#/cards/review?tag=lesson%3A<id>`.

If you use the API origin alone (`http://127.0.0.1:8100/`), build Desk once:

```bash
npm --prefix apps/web run build
```

Optional env: [`.env.example`](./.env.example). Desk Vite proxies `/v1`, `/health`, and `/puzzles-api`. Tactics UI is `#/puzzles` inside Desk (no second frontend).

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

One cook path writes Review cards and puzzle seed in-repo:

```bash
TACTICS_DEPTH=8 python scripts/bake_tactics_seeds.py --pack both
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
export PYTHONPATH=apps/puzzles/backend:${PYTHONPATH:-}
cd apps/api && pytest
```

## Database migrations

- **Local SQLite:** `init_db()` still runs `create_all` + lightweight `_migrate_sqlite` on API startup.
- **Postgres deploys:** run `alembic upgrade head` from `apps/api` before starting uvicorn (the root `Dockerfile` CMD does this).

```bash
cd apps/api && alembic upgrade head
```

## Render

Single Docker service from **this repo root** (`Dockerfile`): builds `apps/web` + `apps/puzzles` (with `VITE_BASE=/puzzles/`), runs uvicorn from `apps/api`. No sibling folders, no separate Relaxed deploy.

Env to set on the service:

- `DATABASE_URL` / disk at `/var/data`
- `STOCKFISH_PATH` (image sets `/usr/games/stockfish`)
- `OPENAI_API_KEY` (TTS)
- `SEED_PATH` / `SEED_DIR` (defaults in image point at `apps/puzzles/data/seed`)

Tactics are in-app at `#/puzzles`; the catalog API stays at `/puzzles-api`.
