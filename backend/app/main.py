from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.cards import router as cards_router
from app.api.decks import router as decks_router
from app.api.evaluate import router as evaluate_router
from app.api.jobs import router as jobs_router
from app.api.stats import router as stats_router
from app.api.study import router as study_router
from app.config import PGA_REVIEW_URL
from app.db import init_db
from app.engine.stockfish import engine_available


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="Game Review Cards", version="0.7.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5174", "http://127.0.0.1:5174", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(jobs_router)
app.include_router(cards_router)
app.include_router(study_router)
app.include_router(evaluate_router)
app.include_router(decks_router)
app.include_router(stats_router)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "game-review-cards",
        "pga_review_url": PGA_REVIEW_URL,
        "engine_available": engine_available(),
    }


@app.get("/v1/meta")
def meta():
    return {
        "name": "Game Review Cards",
        "version": "0.7.0",
        "milestone": "M7",
        "pga_review_url": PGA_REVIEW_URL,
        "engine_available": engine_available(),
    }
