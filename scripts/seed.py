"""Seed stub (M1). Real sample PGN load lands in M2+."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "sample_data"


def main() -> None:
    pgns = sorted(SAMPLE.glob("*.pgn"))
    print(f"Game Review Cards seed (stub)")
    print(f"  sample_data: {SAMPLE}")
    print(f"  pgn files:   {len(pgns)}")
    if not pgns:
        print("  No .pgn files yet — add samples before M2 ingest.")
    else:
        for p in pgns:
            print(f"  - {p.name}")


if __name__ == "__main__":
    main()
