"""One-command seed: list sample PGNs; with --load, analyze into the local DB."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "sample_data"
BACKEND = ROOT / "apps" / "api"


def list_samples() -> list[Path]:
    return sorted(SAMPLE.glob("*.pgn"))


def print_inventory() -> None:
    pgns = list_samples()
    print("Game Review Cards seed")
    print(f"  sample_data: {SAMPLE}")
    print(f"  username hint: DemoPlayer")
    print(f"  pgn files: {len(pgns)}")
    for p in pgns:
        text = p.read_text(encoding="utf-8", errors="replace")
        games = text.count("[Event ")
        print(f"  - {p.name} ({games} game tag(s), {len(text)} bytes)")


def load_samples(username: str = "DemoPlayer") -> None:
    sys.path.insert(0, str(BACKEND))
    os.environ.setdefault("ENGINE_MOVETIME_MS", os.environ.get("ENGINE_MOVETIME_MS", "100"))

    from app.db import SessionLocal, init_db
    from app.engine.stockfish import engine_available
    from app.models import Job
    from app.pipeline.analyze_job import run_analyze_job

    init_db()
    if not engine_available():
        print("Stockfish not available — listed samples only. Install Stockfish or set STOCKFISH_PATH.")
        return

    # Prefer the clear-blunder demo + multi-game file
    targets = [
        SAMPLE / "sample_clear_blunder.pgn",
        SAMPLE / "sample_two_games.pgn",
    ]
    targets = [p for p in targets if p.exists()]
    if not targets:
        targets = list_samples()[:2]

    db = SessionLocal()
    try:
        for path in targets:
            pgn = path.read_text(encoding="utf-8")
            job_id = f"job_seed_{uuid4().hex[:10]}"
            job = Job(
                id=job_id,
                username=username,
                status="queued",
                message="Seed queued",
                pgn_text=pgn,
            )
            db.add(job)
            db.commit()
            print(f"  analyzing {path.name} as {username} ({job_id})…")
            run_analyze_job(job_id)
            job = db.get(Job, job_id)
            print(f"    → {job.status}: {job.message}")
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Game Review Cards sample seed")
    parser.add_argument(
        "--load",
        action="store_true",
        help="Run Stockfish analysis on sample PGNs into data/grc.db",
    )
    parser.add_argument("--username", default="DemoPlayer")
    args = parser.parse_args()
    print_inventory()
    if args.load:
        print("Loading into SQLite…")
        load_samples(args.username)
        print("Done.")


if __name__ == "__main__":
    main()
