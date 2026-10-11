import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

HOST = os.getenv("HOST", "127.0.0.1")
PORT = int(os.getenv("PORT", "8100"))
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DATA_DIR / 'grc.db'}")
STOCKFISH_PATH = os.getenv("STOCKFISH_PATH", "stockfish")
PGA_REVIEW_URL = os.getenv("PGA_REVIEW_URL", "http://localhost:5173")
# Demo default: half-second per position (PLAN.md)
ENGINE_MOVETIME_MS = int(os.getenv("ENGINE_MOVETIME_MS", "500"))
ENGINE_MULTIPV = int(os.getenv("ENGINE_MULTIPV", "3"))
