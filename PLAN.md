# Game Review Cards — PLAN.md

Internal prototype: turn a player's own PGN games into study flashcards (Review + Improve). Evaluate with the team; if it works, re-spec for engineering. Prefer a clean end-to-end demo over completeness.

**Location:** `/Users/macmini/Documents/ICC-DEV/GameReviewCards` (sibling of PostGameAnalysis, not inside it).

---

## Goals

- Upload PGN + "my username" → detect key mistakes → create cards.
- Study cards in **Review** (passive) and **Improve** (active) modes.
- Annotate, tag, edit, create manually, export/import decks.
- Single local user (`user_id = "local"`), no auth.
- Background Stockfish analysis with UI progress.

## Non-goals

Auth, real accounts, voice, social/links, mobile app, ICC play backend, payments.

---

## Architecture

```
GameReviewCards/
  PLAN.md                 ← this file
  README.md               ← setup/run (from M1+)
  sample_data/            ← sample PGNs + seed
  reference/              ← gitignored; clone lichess-puzzler here
  backend/                ← FastAPI + SQLite + Stockfish jobs
    app/
      main.py
      models.py
      db.py
      api/                 ← routes: cards, jobs, study, evaluate, decks
      pipeline/            ← ingest, analyze, detect, build card
      tagging/             ← Tagger interface (+ Lichess adapt later)
      scheduler/           ← FSRS or simple intervals
      engine/              ← Stockfish pool + FEN cache
  web/                    ← React + Vite + TypeScript
    src/
      pages/              ← Menu, Cards home, Upload, Browser, Study, Stats…
      components/         ← ChessBoard (inspired by PGA), etc.
```

**Runtime**

| Piece | Choice | Notes |
| --- | --- | --- |
| API | Python 3.11+, FastAPI | Matches Lichess puzzler ecosystem |
| DB | SQLite + SQLAlchemy | Zero-ops for local demo |
| Engine | Stockfish on `STOCKFISH_PATH` | Background jobs only; never block request thread |
| UI | React + TS + Vite, react-chessboard, chess.js | Copy patterns from PGA board, not import the monorepo |
| Jobs | In-process asyncio / thread worker | No Redis for prototype |
| SRS | `fsrs` if installable; else simple `Scheduler` | Behind an interface either way |

**Main menu:** landing with two entries — **Game Review Cards** (this app) and **Post-Game Analysis** (link to `http://localhost:5173` or env `PGA_REVIEW_URL`). Same product family, separate processes.

```mermaid
flowchart LR
  Menu[MainMenu] --> Cards[CardsApp]
  Menu --> PGA[PGA_URL]
  Cards --> Upload[PGN_upload]
  Upload --> Job[BackgroundJob]
  Job --> Detect[KeyMoments]
  Detect --> DB[(SQLite)]
  DB --> Review[ReviewMode]
  DB --> Improve[ImproveMode]
```

---

## Data model

### `decks`
- `id`, `user_id`, `name`, `created_at`

### `cards`
- `id`, `user_id` (default `"local"`), `deck_id`, `created_at`
- `source`: `auto` | `manual` | `imported`
- Game metadata: `game_id`, `white`, `black`, `result`, `date`, `event`, `move_number`, `ply`
- `fen` — position **before** the mistaken move (card front)
- `side_to_move`: `w` | `b`
- `played_line` / `best_line` — JSON lists of UCI (best truncated ~6 plies; earlier if mate)
- Evals: `eval_before`, `eval_after_played`, `eval_after_best` (cp or mate) + win% equivalents
- `tags` — JSON string list
- `annotation_text`, `annotation_audio_path` (nullable, reserved)
- `clock_remaining_seconds` (nullable, from `%clk` if present)
- `findability_score` (float, nullable)
- Scheduling: `due_at`, `stability`, `difficulty`, `interval_days`, `reps`, `lapses`, plus mode fields:
  - `preferred_mode`: `review` | `improve`
  - `successful_reviews` (graduate to Improve after N successes; default 2; configurable + per-card override)
- Stats helpers: `repeated_mistake_count` (optional counter)

### `jobs`
- `id`, `status`, `progress` (0–1), `message`, `username`, `created_at`, `finished_at`, error text

### `fen_cache`
- `fen_key`, `depth_or_movetime`, `multipv_json`, `created_at` — speed re-imports

---

## Pipeline: PGN → cards

1. **Ingest** — multi-game PGN; match player via White/Black (case-insensitive). Skip non-standard variants with a clear message.
2. **Analyze** — Stockfish MultiPV 3 on player's turns; default ~0.5s/position (configurable). Cache by FEN. Background job + UI progress.
3. **Detect key moments** (player mistakes; not Lichess “missed opportunity” first):
   - Win% formula (Lichess-style, **default for this project**):
     `win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`
     Mate ≈ ±100%.
   - Key moment if:
     - win% loss vs best ≥ threshold (defaults: inaccuracy 10, mistake 20, blunder 30; **cards for mistake+** by default),
     - win% before > ~10% (not already lost),
     - win% after played ≤ ~90% (not still trivial win).
   - Cap **N cards/game** (default 3), keep largest swings.
4. **Findability** — prefer large MultiPV gap (only-move), or best starts with check/capture/mate threat; store score; drop quiet engine-only crumbs when obvious.
5. **Build card** from above.
6. **Tag** via `Tagger` interface (stub themes early; Lichess tagger when `reference/` exists) + our tags: phase, severity, situation (`missed_win`, `missed_mate`, `after_opponent_error`, `time_trouble`).

### Defaults logged here (ambiguities)

| Topic | Default |
| --- | --- |
| Stack | Sibling Python/FastAPI/SQLite app, not inside PGA |
| Win% | Exact Lichess constant above (not PGA’s logistic) |
| Card severity floor | Mistake and blunder (not inaccuracy) unless config changes |
| Graduate to Improve | After 2 successful Review grades; overridable |
| Improve grading | First move only; structure for multi-move later |
| Lichess reference | Optional; M1–M3 ship without it |
| PGA link | `PGA_REVIEW_URL` env, default `http://localhost:5173` |

---

## Tagging

- Interface: `Tagger.tag(fen, best_line) -> list[str]`.
- Early: small built-in heuristics + severity/phase/situation.
- Later: copy/adapt `./reference/tagger` into `backend/app/tagging/lichess/` when cloned:
  ```bash
  git clone https://github.com/ornicar/lichess-puzzler.git reference/lichess-puzzler
  ```
- Users can add/remove/custom tags on any card.

---

## Study modes

### Review (passive)
Board at FEN (oriented to player) → “Show what I played” → “Show the best line” (stepper + evals) → self-grade: Missed / Partly / Got it → scheduler.

### Improve (active)
Player moves first → `/evaluate` classifies: BEST | EQUIVALENT (≤3 win% of best) | REPEATED MISTAKE | NEW MOVE → auto-grade → then reveal best/annotation. Structure for multi-move later.

### Session
“Study now”: due cards, filter by tag/deck/mode; **Mixed** interleaves themes. New cards default Review.

---

## Other demo features

Card browser (filter/edit/delete), manual create (FEN or play moves), annotation prompt, stats (due, accuracy by tag, repeated mistakes, weak tags), deck JSON export/import (`source=imported`).

---

## Testing / quality

Unit tests: win% conversion, key-moment detection (hand-picked FENs), Improve classification, tagger on a few tactics. Graceful bad PGN / variants / missing clocks. Engine off request path. ≥2 sample PGNs in `sample_data/` + one-command seed.

---

## Milestones

Work **one milestone at a time**. After each: it runs, how to verify, commit, **stop until you confirm**.

| ID | Deliverable | Verify |
| --- | --- | --- |
| **M0** | This `PLAN.md` | Read and approve |
| **M1** | Scaffold backend+web, main menu, `/health`, `sample_data` stub, README sketch | Menu opens; PGA link; health OK |
| **M2** | PGN upload + username + job progress | Upload sample; progress moves |
| **M3** | Detector → cards + browser list | Cards with fen/lines |
| **M4** | Review mode + scheduler | Full Review session |
| **M5** | Improve + `/evaluate` | BEST / repeated-mistake |
| **M6** | Manual create, edit/tags, deck I/O, stats | JSON round-trip |
| **M7** | Tests + polished README; Lichess tagger if `reference/` present | `pytest` + seed command |

---

## Relation to PostGameAnalysis

- **Do not** share process, DB, or imports with PGA.
- Optionally copy UI/board patterns by hand.
- Menu links out to PGA for the team demo “same space” feel.
- If this prototype wins, engineering can later integrate with PGA’s analysis service properly.

---

## M0 status

**Done:** planning document only. No application code yet.

**Next (after your OK):** M1 — project scaffold + main menu.
