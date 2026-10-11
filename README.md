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

## Verify M4

1. Have at least one card (M3 sample upload as **DemoPlayer**).
2. UI: Cards → **Study Review** — centered **flashcard**: front is the board only (tap/click or **Flip card**).
3. Back face shows you played, best line, notes, and tags. Grade buttons (Missed / Partly / Got it) sit **under** the card, not on it.
4. After grading, next due card loads (or “Session clear”).
5. API smoke:
   ```bash
   curl -s 'http://127.0.0.1:8100/v1/study/due?mode=review' | python3 -m json.tool
   # pick a card id, then:
   curl -s -X POST 'http://127.0.0.1:8100/v1/study/<card_id>/grade' \
     -H 'Content-Type: application/json' \
     -d '{"grade":"got_it","annotation_text":"remember the fork"}' | python3 -m json.tool
   ```
6. Two **Got it** grades on a card graduate it to `preferred_mode: improve` (leaves the Review due queue). Scheduler is FSRS (`fsrs` package).

## Verify M5

1. Graduate a card (two Review **Got it**s), or force one for smoke:
   ```bash
   sqlite3 data/grc.db "UPDATE cards SET preferred_mode='improve', due_at=datetime('now') LIMIT 1;"
   ```
2. UI: Cards → **Study Improve** — drag a piece on the board.
3. Classification should be one of `BEST` | `EQUIVALENT` | `REPEATED_MISTAKE` | `NEW_MOVE`; scheduler updates automatically.
4. **Show best line**, then **Next card**.
5. API smoke (use a real card id and a legal UCI from its FEN):
   ```bash
   curl -s -X POST 'http://127.0.0.1:8100/v1/evaluate' \
     -H 'Content-Type: application/json' \
     -d '{"card_id":"<id>","uci":"b2b4"}' | python3 -m json.tool
   ```
   Playing the card’s original blunder should return `REPEATED_MISTAKE`; the stored best move should return `BEST`.

## Verify M6

1. **Create card** — Cards → Create card → paste a FEN + UCI lines + tags → save → appears in Browse (`source=manual`).
2. **Edit** — Browse → Edit → change tags/annotation/mode → Save.
3. **Decks** — Cards → Decks → Export a deck JSON → Import it (optionally rename) → new `source=imported` cards.
4. **Stats** — Cards → Stats shows due counts, severity, weak tags, repeated mistakes.
5. API smoke:
   ```bash
   curl -s http://127.0.0.1:8100/v1/stats | python3 -m json.tool
   curl -s http://127.0.0.1:8100/v1/decks | python3 -m json.tool
   DECK=$(curl -s http://127.0.0.1:8100/v1/decks | python3 -c 'import sys,json; print(json.load(sys.stdin)["data"][0]["id"])')
   curl -s "http://127.0.0.1:8100/v1/decks/$DECK/export" -o /tmp/grc-deck.json
   curl -s -X POST http://127.0.0.1:8100/v1/decks/import \
     -H 'Content-Type: application/json' \
     --data-binary @/tmp/grc-deck.json | python3 -m json.tool
   ```

## Optional: Lichess puzzler reference

```bash
git clone https://github.com/ornicar/lichess-puzzler.git reference/lichess-puzzler
```

`reference/` is gitignored.
