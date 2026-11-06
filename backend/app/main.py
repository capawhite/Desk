from pathlib import Path
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app import catalog
from app.config import (
    CARDS_PER_GAME,
    MAX_IMPORTS_PER_DAY,
    MAX_LICHESS_GAMES,
    MAX_PERSONAL_CARDS,
)

from app.api.cards import router as cards_router
from app.api.decks import router as decks_router
from app.api.evaluate import router as evaluate_router
from app.api.jobs import router as jobs_router
from app.api.play import router as play_router
from app.api.stats import router as stats_router
from app.api.study import router as study_router
from app.api.tts import router as tts_router
from app.db import init_db
from app.engine.stockfish import engine_available
from app.tagging.backfill import backfill_motif_tags


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    backfill_motif_tags()
    yield


app = FastAPI(title="Game Review Cards", version="0.7.0", lifespan=lifespan)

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
        )
    return response

app.include_router(jobs_router)
app.include_router(cards_router)
app.include_router(study_router)
app.include_router(evaluate_router)
app.include_router(decks_router)
app.include_router(stats_router)
app.include_router(play_router)
app.include_router(tts_router)

_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"
if (_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=_DIST / "assets"), name="assets")
# Vite copies web/public/* into dist/; serve lesson media + Stockfish wasm (not under /assets).
if (_DIST / "videos").is_dir():
    app.mount("/videos", StaticFiles(directory=_DIST / "videos"), name="videos")
if (_DIST / "engine").is_dir():
    app.mount("/engine", StaticFiles(directory=_DIST / "engine"), name="engine")


@app.get("/")
def spa_index():
    index = _DIST / "index.html"
    if index.is_file():
        return FileResponse(index)
    return {"service": "game-review-cards", "ui": "not built"}


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "game-review-cards",
        "engine_available": engine_available(),
        "limits": {
            "lichess_games": MAX_LICHESS_GAMES,
            "cards_per_game": CARDS_PER_GAME,
            "personal_cards": MAX_PERSONAL_CARDS,
            "imports_per_day": MAX_IMPORTS_PER_DAY,
        },
    }


@app.get("/v1/meta")
def meta():
    return {
        "name": "Game Review Cards",
        "version": "0.8.0",
        "milestone": "M8",
        "engine_available": engine_available(),
        "limits": {
            "lichess_games": MAX_LICHESS_GAMES,
            "cards_per_game": CARDS_PER_GAME,
            "personal_cards": MAX_PERSONAL_CARDS,
            "imports_per_day": MAX_IMPORTS_PER_DAY,
        },
    }
