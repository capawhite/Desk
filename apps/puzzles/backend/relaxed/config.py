"""Runtime config. Paths stay inside this repo."""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SEED_PATH = Path(os.environ.get("SEED_PATH", ROOT / "data" / "seed" / "puzzles.json"))
SEED_DIR = Path(os.environ.get("SEED_DIR", SEED_PATH.parent))
DB_PATH = Path(os.environ.get("DB_PATH", ROOT / "data" / "puzzles.sqlite3"))
STOCKFISH_PATH = os.environ.get("STOCKFISH_PATH", "stockfish")
CREATE_PUZZLE_URL = os.environ.get(
    "CREATE_PUZZLE_URL",
    "/#/cards/upload",
)
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8101"))

_DEV_ORIGINS = (
    "http://localhost:5175",
    "http://127.0.0.1:5175",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://game-review-cards.onrender.com",
)


def web_dist() -> Path:
    raw = os.environ.get("WEB_DIST")
    return Path(raw) if raw else ROOT / "web" / "dist"


def cors_origins() -> list[str]:
    extra = [item.strip() for item in os.environ.get("CORS_ORIGINS", "").split(",") if item.strip()]
    return [*_DEV_ORIGINS, *extra]
