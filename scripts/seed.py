"""List sample PGNs (M2). Future: load into DB decks."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "sample_data"


def main() -> None:
    pgns = sorted(SAMPLE.glob("*.pgn"))
    print("Game Review Cards seed")
    print(f"  sample_data: {SAMPLE}")
    print(f"  username hint: DemoPlayer")
    print(f"  pgn files: {len(pgns)}")
    for p in pgns:
        text = p.read_text(encoding="utf-8", errors="replace")
        games = text.count("[Event ")
        print(f"  - {p.name} ({games} game tag(s), {len(text)} bytes)")


if __name__ == "__main__":
    main()
