# Game Review Cards

Turn your own PGN mistakes into study flashcards — **Review** (flip cards + FSRS) and **Improve** (play the move + engine classify).

Planning notes: [PLAN.md](./PLAN.md).

## Prerequisites

- Python 3.9+ (3.11+ preferred)
- Node.js 20+
- Stockfish on `PATH` (or `STOCKFISH_PATH`) for upload analysis and Improve evaluation

## Quick start

```bash
cd /Users/macmini/Documents/ICC-DEV/GameReviewCards

python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

npm --prefix web install
```

**Terminal A — API**

```bash
source .venv/bin/activate
export ENGINE_MOVETIME_MS=100   # optional, faster demos
uvicorn app.main:app --reload --host 127.0.0.1 --port 8100 --app-dir backend
```

**Terminal B — UI** (port **5174**)

```bash
npm --prefix web run dev
```

Open **http://localhost:5174/**

Optional env: see [`.env.example`](./.env.example). Vite proxies `/v1` and `/health` to the API.

## Seed sample data

```bash
# List sample PGNs (always safe)
python scripts/seed.py

# Analyze sample games into SQLite (needs Stockfish)
python scripts/seed.py --load
```

Username for samples: **DemoPlayer**. Files live in [`sample_data/`](./sample_data/).

## What you can do

| Area | Features |
| --- | --- |
| Upload | PGN + username → background Stockfish MultiPV → key-moment cards |
| Review | Centered flip flashcard; self-grade Missed / Partly / Got it (FSRS) |
| Improve | Drag a move → `BEST` / `EQUIVALENT` / `REPEATED_MISTAKE` / `NEW_MOVE` |
| Library | Browse, edit tags/notes, manual create, delete |
| Decks | JSON export/import (`grc-deck-v1`) |
| Stats | Due counts, severity, weak tags, repeated mistakes |

Win% uses the Lichess formula (`k = 0.00368208`). Defaults: mistake+ only, **up to 10 cards/game**, Lichess import **last 30 games**. Personal cards are stored per browser session cookie (`grc_session`) and persist in the database. Caps: **400** personal cards/session, **3** imports/day/session (env-overridable).

## Tests

```bash
source .venv/bin/activate
cd backend && pytest
```

Covers win% conversion, key-moment detection, Improve classification (best/repeated), PGN ingest (variants/username), and tagging.

## Verify M7

1. `pip install -r backend/requirements.txt && cd backend && pytest` — all green.
2. `python scripts/seed.py` lists ≥2 sample PGNs; `python scripts/seed.py --load` creates cards when Stockfish is available.
3. UI still reaches Cards home with milestone **M7**; Review / Improve / Decks / Stats work as in M4–M6.
4. Lichess puzzle themes come from [ornicar/lichess-puzzler](https://github.com/ornicar/lichess-puzzler) (the tagger in `tagger/cook.py`). Clone it once:

   ```bash
   git clone https://github.com/ornicar/lichess-puzzler.git reference/lichess-puzzler
   ```

   That folder is gitignored. When it is present, cards are tagged with its themes (pin, fork, skewer, and the rest). Without it, a small built-in motif tagger is used.

## Milestone checklist (earlier)

<details>
<summary>M1–M6 verify notes</summary>

**M1** — Home + health.  
**M2** — Upload `sample_mini_italian.pgn` as DemoPlayer; progress completes.  
**M3** — `sample_clear_blunder.pgn` → cards in Browse.  
**M4** — Study Review flip card + grades.  
**M5** — Study Improve + `/v1/evaluate`.  
**M6** — Create/edit, Decks JSON round-trip, Stats.

</details>

## Persist on Render

Without durable storage, container restarts wipe SQLite. Prefer:

1. A Render Postgres instance, set `DATABASE_URL` on the web service, or
2. A persistent disk at `/var/data` and `DATABASE_URL=sqlite:////var/data/grc.db`.

Testers in different browsers (or cities) get separate libraries via the `grc_session` cookie — not by IP.

## Layout

```
GameReviewCards/
  PLAN.md
  README.md
  sample_data/          # demo PGNs
  scripts/seed.py
  backend/app/          # FastAPI + pipeline + FSRS + tagging
  backend/tests/        # pytest
  web/                  # React + Vite (port 5174)
  data/grc.db           # local SQLite (created at runtime)
  reference/            # optional; gitignored
```
