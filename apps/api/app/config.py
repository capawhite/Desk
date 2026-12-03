import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]  # apps/api/app -> repo root
# Prefer Render persistent disk when present, else repo data/.
_DEFAULT_DATA = Path("/var/data") if Path("/var/data").is_dir() else (ROOT / "data")
DATA_DIR = Path(os.getenv("DATA_DIR", str(_DEFAULT_DATA)))
DATA_DIR.mkdir(parents=True, exist_ok=True)

HOST = os.getenv("HOST", "127.0.0.1")
PORT = int(os.getenv("PORT", "8100"))
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DATA_DIR / 'grc.db'}")
STOCKFISH_PATH = os.getenv("STOCKFISH_PATH", "stockfish")
# Longer searches cut false one-movers / wrong PVs (was 500ms demo default).
ENGINE_MOVETIME_MS = int(os.getenv("ENGINE_MOVETIME_MS", "1500"))
ENGINE_MULTIPV = int(os.getenv("ENGINE_MULTIPV", "3"))
# UCI engine options (Render 512Mi–friendly: dual Stockfish needs split Hash).
ENGINE_THREADS = int(os.getenv("ENGINE_THREADS", "1"))
# Legacy single Hash — used as import fallback when ENGINE_IMPORT_HASH_MB unset.
ENGINE_HASH_MB = int(os.getenv("ENGINE_HASH_MB", "64"))
ENGINE_IMPORT_HASH_MB = int(
    os.getenv("ENGINE_IMPORT_HASH_MB", os.getenv("ENGINE_HASH_MB", "64"))
)
ENGINE_EVAL_HASH_MB = int(os.getenv("ENGINE_EVAL_HASH_MB", "16"))
CARDS_PER_GAME = int(os.getenv("CARDS_PER_GAME", "8"))
MAX_LICHESS_GAMES = int(os.getenv("MAX_LICHESS_GAMES", "30"))
# Legacy global caps — used as registered-tier defaults when tier envs unset.
MAX_PERSONAL_CARDS = int(os.getenv("MAX_PERSONAL_CARDS", "400"))
MAX_IMPORTS_PER_DAY = int(os.getenv("MAX_IMPORTS_PER_DAY", "3"))
MAX_TTS_PER_DAY = int(os.getenv("MAX_TTS_PER_DAY", "20"))
MAX_LOGIN_ATTEMPTS_PER_IP_PER_DAY = int(os.getenv("MAX_LOGIN_ATTEMPTS_PER_IP_PER_DAY", "20"))
MAX_REGISTER_ATTEMPTS_PER_IP_PER_DAY = int(os.getenv("MAX_REGISTER_ATTEMPTS_PER_IP_PER_DAY", "10"))

# Access tiers (guest / registered / member). Env overrides starter matrix.
TIER_GUEST_MAX_CARDS = int(os.getenv("TIER_GUEST_MAX_CARDS", "20"))
TIER_GUEST_IMPORTS_PER_DAY = int(os.getenv("TIER_GUEST_IMPORTS_PER_DAY", "1"))
TIER_REGISTERED_MAX_CARDS = int(os.getenv("TIER_REGISTERED_MAX_CARDS", "200"))
TIER_REGISTERED_IMPORTS_PER_DAY = int(os.getenv("TIER_REGISTERED_IMPORTS_PER_DAY", "5"))
TIER_MEMBER_MAX_CARDS = int(os.getenv("TIER_MEMBER_MAX_CARDS", "2000"))
TIER_MEMBER_IMPORTS_PER_DAY = int(os.getenv("TIER_MEMBER_IMPORTS_PER_DAY", "20"))

# PrestaShop bridge (empty BASE_URL = local bcrypt accounts only).
PRESTASHOP_BASE_URL = os.getenv("PRESTASHOP_BASE_URL", "").rstrip("/")
PRESTASHOP_WEBSERVICE_KEY = os.getenv("PRESTASHOP_WEBSERVICE_KEY", "").strip()
# Comma-separated customer group ids that unlock the member tier.
PRESTASHOP_MEMBER_GROUP_IDS = os.getenv("PRESTASHOP_MEMBER_GROUP_IDS", "").strip()
# JSON auth endpoints relative to BASE_URL (custom module). Override if needed.
PRESTASHOP_AUTH_LOGIN_PATH = os.getenv("PRESTASHOP_AUTH_LOGIN_PATH", "/module/deskauth/login").strip()
PRESTASHOP_AUTH_REGISTER_PATH = os.getenv(
    "PRESTASHOP_AUTH_REGISTER_PATH", "/module/deskauth/register"
).strip()
PRESTASHOP_TIMEOUT_S = float(os.getenv("PRESTASHOP_TIMEOUT_S", "12"))
# Match Lichess download cap; reject oversized paste/upload PGNs.
MAX_PGN_BYTES = int(os.getenv("MAX_PGN_BYTES", "2000000"))
MAX_PGN_GAMES = int(os.getenv("MAX_PGN_GAMES", "50"))
SESSION_CACHE_MAX = int(os.getenv("SESSION_CACHE_MAX", "256"))
SESSION_CACHE_TTL_S = float(os.getenv("SESSION_CACHE_TTL_S", "3600"))
ENGINE_AVAILABLE_TTL_S = float(os.getenv("ENGINE_AVAILABLE_TTL_S", "60"))
# Set COOKIE_SECURE=true or ENV=production on HTTPS hosts (e.g. Render).
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "").lower() in ("1", "true", "yes") or (
    os.getenv("ENV", "").lower() == "production"
)
MIN_CARD_SEVERITY = os.getenv("MIN_CARD_SEVERITY", "mistake")  # inaccuracy|mistake|blunder
MIN_WINPCT_BEFORE = float(os.getenv("MIN_WINPCT_BEFORE", "10"))
MAX_WINPCT_AFTER_PLAYED = float(os.getenv("MAX_WINPCT_AFTER_PLAYED", "90"))
# Soft hanging-piece "mistakes" without a clear only-move are still dropped;
# 0.15 recovers clearer mistakes that scored just under the old 0.22 bar.
MIN_FINDABILITY = float(os.getenv("MIN_FINDABILITY", "0.15"))
EQUIVALENT_WINPCT_DELTA = float(os.getenv("EQUIVALENT_WINPCT_DELTA", "3"))
# Vitogit-style tactics generator (import + seed bake). Depth 12 ≈ quality over speed.
TACTICS_DEPTH = int(os.getenv("TACTICS_DEPTH", "12"))
# false = Desk gap-based only-move (needed for Morphy/master games); true = vitogit exact.
TACTICS_STRICT = os.getenv("TACTICS_STRICT", "false").lower() in ("1", "true", "yes")
# Investigate swing thresholds (vitogit defaults 200 / 110). Soft floor caused junk cards.
TACTICS_WIN_CP = int(os.getenv("TACTICS_WIN_CP", "180"))
TACTICS_EVEN_CP = int(os.getenv("TACTICS_EVEN_CP", "120"))

# Article-lesson voice (OpenAI TTS). Empty key → /v1/tts returns 503; UI falls back to browser speech.
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_TTS_MODEL = os.getenv("OPENAI_TTS_MODEL", "gpt-4o-mini-tts").strip() or "gpt-4o-mini-tts"
OPENAI_TTS_VOICE = os.getenv("OPENAI_TTS_VOICE", "cedar").strip() or "cedar"
OPENAI_TTS_INSTRUCTIONS = os.getenv(
    "OPENAI_TTS_INSTRUCTIONS",
    "Speak clear Castilian Spanish for a chess lesson. Pronounce moves naturally; keep a calm teaching pace.",
).strip()
