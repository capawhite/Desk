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
CARDS_PER_GAME = int(os.getenv("CARDS_PER_GAME", "3"))
MIN_CARD_SEVERITY = os.getenv("MIN_CARD_SEVERITY", "mistake")  # inaccuracy|mistake|blunder
MIN_WINPCT_BEFORE = float(os.getenv("MIN_WINPCT_BEFORE", "10"))
MAX_WINPCT_AFTER_PLAYED = float(os.getenv("MAX_WINPCT_AFTER_PLAYED", "90"))
MIN_FINDABILITY = float(os.getenv("MIN_FINDABILITY", "0.12"))
GRADUATE_AFTER_REVIEWS = int(os.getenv("GRADUATE_AFTER_REVIEWS", "2"))
EQUIVALENT_WINPCT_DELTA = float(os.getenv("EQUIVALENT_WINPCT_DELTA", "3"))
