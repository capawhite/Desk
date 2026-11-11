"""Ingest PGN / Lichess CSV / Relaxed JSON into SQLite.

  python scripts/ingest.py data/seed/puzzles.json
  python scripts/ingest.py puzzles.pgn lichess.csv --report data/ingest-report.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from relaxed.config import DB_PATH  # noqa: E402
from relaxed.ingest.pipeline import ingest_files  # noqa: E402


def main(argv=None):
    parser = argparse.ArgumentParser(description="Ingest puzzles into Relaxed SQLite")
    parser.add_argument("files", nargs="+", type=Path, help="PGN, CSV, or JSON files")
    parser.add_argument("--db", type=Path, default=DB_PATH, help="SQLite path")
    parser.add_argument("--report", type=Path, default=None, help="Write rejection report JSON")
    parser.add_argument("--depth", type=int, default=10, help="Stockfish depth for verify/evals")
    parser.add_argument("--skip-engine", action="store_true", help="Skip Stockfish (legality + mate/material only)")
    args = parser.parse_args(argv)

    missing = [str(path) for path in args.files if not path.is_file()]
    if missing:
        print("Missing files: %s" % ", ".join(missing), file=sys.stderr)
        return 2

    result = ingest_files(
        args.files,
        db_path=args.db,
        use_engine=not args.skip_engine,
        depth=args.depth,
    )
    report = {
        "accepted": result["accepted"],
        "rejected": result["rejected"],
        "duplicates": result["duplicates"],
        "db": str(args.db),
    }
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print("Wrote report to %s" % args.report)
    print(
        "accepted=%s rejected=%s duplicates=%s db=%s"
        % (report["accepted"], len(report["rejected"]), len(report["duplicates"]), args.db)
    )
    for item in report["rejected"]:
        print("  reject %s: %s — %s" % (item.get("id"), item["reason"], item["detail"]))
    return 0 if result["accepted"] or not result["rejected"] else 1


if __name__ == "__main__":
    sys.exit(main())
