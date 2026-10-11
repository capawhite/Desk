# Game Review Cards

Internal prototype: study flashcards from your own PGN mistakes.

See [PLAN.md](./PLAN.md) for architecture and milestones.

## Prerequisites

- Python 3.11+
- Node.js 20+
- (Later milestones) Stockfish on `PATH` or `STOCKFISH_PATH`

## Setup

```bash
cd /Users/macmini/Documents/ICC-DEV/GameReviewCards

# Backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

# Frontend
npm --prefix web install
```

Optional: copy `.env.example` values. Frontend defaults use Vite proxy to `http://127.0.0.1:8100`.
PGA link defaults to `http://localhost:5173` (`VITE_PGA_REVIEW_URL`).

## Run (two terminals)

```bash
# Terminal A — API
source .venv/bin/activate
cd backend && uvicorn app.main:app --reload --host 127.0.0.1 --port 8100

# Terminal B — UI (port 5174 so it does not clash with PGA on 5173)
npm --prefix web run dev
```

Open **http://localhost:5174/**

## Verify M1

1. Main menu shows **Game Review Cards** and **Post-Game Analysis**.
2. Cards entry → Cards home; status pill shows **API connected**.
3. `curl http://127.0.0.1:8100/health` → `{"status":"ok",...}`.
4. PGA link opens your local PGA review app (if running) or that URL.

## Verify M2

1. `python scripts/seed.py` lists the two sample PGNs.
2. UI: Cards → **Upload PGN** → username `DemoPlayer` → choose `sample_data/sample_mini_italian.pgn` → Analyze.
3. Progress bar should advance; job ends **completed** with matched games + position counts.
4. Health includes `"engine_available": true` when Stockfish is on `PATH` (or set `STOCKFISH_PATH`).
5. Re-run the same PGN: later positions may report cache hits in the completion message.

Tip: for a faster smoke test, `export ENGINE_MOVETIME_MS=100` before starting uvicorn.

## Verify M3

1. Upload `sample_data/sample_clear_blunder.pgn` as **DemoPlayer** (or re-run after M2).
2. Job completion should show **Created N card(s)** with severity / played / best.
3. Open **Browse cards** — list shows fen, tags, win% loss; filter by severity; delete works.
4. `curl 'http://127.0.0.1:8100/v1/cards'` returns `"data":[...]`.

Card rules (defaults): mistake+ only, max 3 per game, win% before > 10, after played ≤ 90, findability filter.

## Optional: Lichess puzzler reference

```bash
git clone https://github.com/ornicar/lichess-puzzler.git reference/lichess-puzzler
```

`reference/` is gitignored.
