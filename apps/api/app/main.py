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
    MAX_IMPORTS_PER_DAY,
    MAX_LICHESS_GAMES,
    MAX_PERSONAL_CARDS,
    ROOT,
)

from app.api.auth import router as auth_router
from app.api.cards import router as cards_router
from app.api.decks import router as decks_router
from app.api.evaluate import router as evaluate_router
from app.api.jobs import router as jobs_router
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
    from relaxed.spa import spa_response as puzzles_spa_response

    _RELAXED_AVAILABLE = True
except ImportError:  # pragma: no cover - missing puzzles checkout
    relaxed_puzzles_router = None
    load_relaxed_puzzles = None
    puzzles_spa_response = None
    _RELAXED_AVAILABLE = False


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    backfill_motif_tags()
    try:
        yield
    finally:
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
_PUZZLES_DIST = ROOT / "apps" / "puzzles" / "web" / "dist"
if (_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=_DIST / "assets"), name="assets")
# Vite copies web/public/* into dist/; serve lesson media + Stockfish wasm (not under /assets).
if (_DIST / "videos").is_dir():
    app.mount("/videos", StaticFiles(directory=_DIST / "videos"), name="videos")
if (_DIST / "images").is_dir():
    app.mount("/images", StaticFiles(directory=_DIST / "images"), name="images")
if (_DIST / "engine").is_dir():
    app.mount("/engine", StaticFiles(directory=_DIST / "engine"), name="engine")


@app.get("/")
def spa_index():
    index = _DIST / "index.html"
    if index.is_file():
        return FileResponse(index)
    return {"service": "desk", "ui": "not built"}


@app.get("/puzzles")
@app.get("/puzzles/")
def puzzles_spa_root():
    if not _RELAXED_AVAILABLE or puzzles_spa_response is None:
        return {"service": "relaxed", "ui": "not available"}
    # spa_response reads WEB_DIST / relaxed.config web_dist(); set via env in Docker.
    return puzzles_spa_response("")


@app.get("/puzzles/{full_path:path}")
def puzzles_spa_path(full_path: str):
    if not _RELAXED_AVAILABLE or puzzles_spa_response is None:
        return {"service": "relaxed", "ui": "not available"}
    return puzzles_spa_response(full_path)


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
            "personal_cards": MAX_PERSONAL_CARDS,
            "imports_per_day": MAX_IMPORTS_PER_DAY,
        },
    }


@app.get("/v1/meta")
def meta():
    return {
        "name": "Desk",
        "version": "0.9.0",
        "milestone": "M8",
        "engine_available": engine_available(),
        "limits": {
            "lichess_games": MAX_LICHESS_GAMES,
            "chesscom_games": MAX_LICHESS_GAMES,
            "cards_per_game": CARDS_PER_GAME,
            "personal_cards": MAX_PERSONAL_CARDS,
            "imports_per_day": MAX_IMPORTS_PER_DAY,
        },
    }
