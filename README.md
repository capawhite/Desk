# Game Review Cards

Turn your own PGN mistakes into study flashcards — **Review** (flip cards + FSRS) and **Improve** (play the move + engine classify).

Sibling prototype of Post-Game Analysis (separate process/DB). Planning notes: [PLAN.md](./PLAN.md).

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

**Terminal B — UI** (port **5174**, so PGA can stay on 5173)

```bash
npm --prefix web run dev
```

Open **http://localhost:5174/**

Optional env: see [`.env.example`](./.env.example). Vite proxies `/v1` and `/health` to the API. PGA link defaults to `http://localhost:5173`.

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

Win% uses the Lichess formula (`k = 0.00368208`). Default cards: mistake+ only, max 3/game.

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
4. Optional Lichess reference (gitignored):
   ```bash
   git clone https://github.com/ornicar/lichess-puzzler.git reference/lichess-puzzler
   ```
   When that folder exists, tagging uses `LichessAwareTagger` (stub themes + extras + `lichess_ref` tag). Without it, the stub tagger is used.

## Milestone checklist (earlier)

<details>
<summary>M1–M6 verify notes</summary>

**M1** — Menu + health; PGA link.  
**M2** — Upload `sample_mini_italian.pgn` as DemoPlayer; progress completes.  
**M3** — `sample_clear_blunder.pgn` → cards in Browse.  
**M4** — Study Review flip card + grades.  
**M5** — Study Improve + `/v1/evaluate`.  
**M6** — Create/edit, Decks JSON round-trip, Stats.

</details>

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
