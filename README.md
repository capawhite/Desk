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

Optional env: see [`.env.example`](./.env.example). Vite proxies `/v1`, `/health`, and `/play` to the API.

### Play with a Friend (WhatsApp correspondence)

1. Open **Play** in the nav (or `/#/play/new`).
2. Choose color, optional names → **Start game** → **Challenge Friend on WhatsApp**.
3. Friend opens the invite link, accepts, and plays on their turn.
4. After each move, **Send Move via WhatsApp** shares a unique `/play/g/{id}/m/{ply}` URL with an Open Graph board image.

Set `PUBLIC_BASE_URL` to your public origin (no trailing slash) so invite/move/OG image links are absolute. **WhatsApp will not generate link previews for localhost** — use a tunnel (e.g. ngrok/cloudflared) or a deployed host and point `PUBLIC_BASE_URL` at it.

**Two-phone manual test**

1. Phone A: create game → share invite via WhatsApp to Phone B.
2. Phone B: open invite → accept → confirm same starting position.
3. Whichever side moves first: play a legal move → send move link via WhatsApp.
4. Confirm the preview image (when on a public URL) and that the other phone opens the **latest** position.
5. Leave both apps, reopen days later via an old move link — preview stays historical; play view is current.
6. Double-tap send / retry move must not duplicate plies.

**Known limits:** WhatsApp previews are not guaranteed; `wa.me` only opens the composer (user must tap Send); possession of a private seat cookie/token controls that seat (no accounts); study/puzzle features are unchanged.

### Article lessons (PDF)

Open **http://localhost:5174/#/lessons** and choose **Caro-Kann Advance**. Click a move in the text to put it on the board; **Play vs computer** and **Analyze** work on that position (same board as the Illescas video lesson).

Rebuild from a local PDF (kept out of git):

```bash
python tools/lesson_extract/extract_pdf.py \
  --pdf /path/to/CaroKannAvance.pdf \
  --out web/src/lib/lesson/caroAvanceLesson.json
```

Clases 1–3 are the polished interactive slice; later clases are included as drafts.

**Listen** on an article lesson uses OpenAI TTS when `OPENAI_API_KEY` is set in the backend env (see [`.env.example`](./.env.example)); otherwise it falls back to the browser’s Spanish voice. Restart uvicorn after setting the key.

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
| Play | Correspondence vs a friend; WhatsApp share links + board OG thumbnails |
| Lessons | Video (Illescas) and article/PDF (Caro-Kann Advance) with a shared play/analyze board |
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

Covers win% conversion, key-moment detection, Improve classification (best/repeated), PGN ingest (variants/username), tagging, and correspondence play (claim, turns, versioning, board PNG/OG).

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
