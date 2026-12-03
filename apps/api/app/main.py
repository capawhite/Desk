from pathlib import Path
from contextlib import asynccontextmanager
import sys

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app import catalog
from app.config import (
    CARDS_PER_GAME,
    COOKIE_SECURE,
    MAX_LICHESS_GAMES,
    ROOT,
    TIER_GUEST_IMPORTS_PER_DAY,
    TIER_GUEST_MAX_CARDS,
)
from app.entitlements import entitlements_for, limits_for_session, tier_for_session

from app.api.auth import router as auth_router
from app.api.cards import router as cards_router
from app.api.decks import router as decks_router
from app.api.evaluate import router as evaluate_router
from app.api.jobs import fail_interrupted_jobs, router as jobs_router, shutdown_job_executor
from app.api.packs import router as packs_router
from app.api.stats import router as stats_router
from app.api.study import router as study_router
from app.api.tts import router as tts_router
from app.db import init_db
from app.engine.stockfish import engine_available, shutdown_engine
from app.tagging.backfill import backfill_motif_tags

# In-repo Relaxed puzzles backend (apps/puzzles/backend/relaxed).
_PUZZLES_BACKEND = ROOT / "apps" / "puzzles" / "backend"
if _PUZZLES_BACKEND.is_dir() and str(_PUZZLES_BACKEND) not in sys.path:
    sys.path.insert(0, str(_PUZZLES_BACKEND))

try:
    from relaxed.api.puzzles import router as relaxed_puzzles_router
    from relaxed.puzzles import load_puzzles as load_relaxed_puzzles

    _RELAXED_AVAILABLE = True
except ImportError:  # pragma: no cover - missing puzzles checkout
    relaxed_puzzles_router = None
    load_relaxed_puzzles = None
    _RELAXED_AVAILABLE = False


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    fail_interrupted_jobs()
    backfill_motif_tags()
    try:
        yield
    finally:
        shutdown_job_executor()
        shutdown_engine()


app = FastAPI(title="Desk", version="0.9.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5174", "http://127.0.0.1:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def session_cookie(request: Request, call_next):
    sid, fresh = catalog.resolve_cookie(request.cookies.get(catalog.COOKIE))
    request.state.session_id = sid
    response = await call_next(request)
    if fresh:
        response.set_cookie(
            catalog.COOKIE,
            sid,
            httponly=True,
            samesite="lax",
            path="/",
            secure=COOKIE_SECURE,
        )
    return response

app.include_router(auth_router)
app.include_router(jobs_router)
app.include_router(cards_router)
app.include_router(packs_router)
app.include_router(study_router)
app.include_router(evaluate_router)
app.include_router(decks_router)
app.include_router(stats_router)
app.include_router(tts_router)
if _RELAXED_AVAILABLE and relaxed_puzzles_router is not None:
    # /puzzles-api/v1/puzzles … (router already prefixes /v1)
    app.include_router(relaxed_puzzles_router, prefix="/puzzles-api")

_DIST = Path(__file__).resolve().parents[3] / "apps" / "web" / "dist"
if (_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=_DIST / "assets"), name="assets")
# Vite copies web/public/* into dist/; serve lesson media + Stockfish wasm (not under /assets).
if (_DIST / "videos").is_dir():
    app.mount("/videos", StaticFiles(directory=_DIST / "videos"), name="videos")
if (_DIST / "images").is_dir():
    app.mount("/images", StaticFiles(directory=_DIST / "images"), name="images")
if (_DIST / "engine").is_dir():
    app.mount("/engine", StaticFiles(directory=_DIST / "engine"), name="engine")
if (_DIST / "sfx").is_dir():
    app.mount("/sfx", StaticFiles(directory=_DIST / "sfx"), name="sfx")


@app.get("/")
def spa_index():
    index = _DIST / "index.html"
    if index.is_file():
        return FileResponse(index)
    return {"service": "desk", "ui": "not built"}


@app.get("/health")
def health():
    puzzle_count = None
    if _RELAXED_AVAILABLE and load_relaxed_puzzles is not None:
        try:
            puzzle_count = len(load_relaxed_puzzles())
        except (OSError, ValueError):
            puzzle_count = 0
    return {
        "status": "ok",
        "service": "desk",
        "engine_available": engine_available(),
        "puzzle_count": puzzle_count,
        "limits": {
            "lichess_games": MAX_LICHESS_GAMES,
            "chesscom_games": MAX_LICHESS_GAMES,
            "cards_per_game": CARDS_PER_GAME,
            "personal_cards": TIER_GUEST_MAX_CARDS,
            "imports_per_day": TIER_GUEST_IMPORTS_PER_DAY,
        },
    }


@app.get("/v1/meta")
def meta(request: Request):
    sid = catalog.session_id_from(request)
    tier = tier_for_session(sid)
    lim = limits_for_session(sid)
    ent = entitlements_for(tier)
    return {
        "name": "Desk",
        "version": "0.9.0",
        "milestone": "M8",
        "engine_available": engine_available(),
        "tier": tier,
        "limits": {
            "lichess_games": MAX_LICHESS_GAMES,
            "chesscom_games": MAX_LICHESS_GAMES,
            "cards_per_game": CARDS_PER_GAME,
            "personal_cards": lim.personal_cards,
            "imports_per_day": lim.imports_per_day,
        },
        "entitlements": {
            "member_bonuses": ent.member_bonuses,
        },
    }
