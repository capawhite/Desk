from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from relaxed.api.puzzles import router as puzzles_router
from relaxed.config import CREATE_PUZZLE_URL, cors_origins
from relaxed.puzzles import load_puzzles, puzzle_source
from relaxed.spa import mount_spa

app = FastAPI(title="Relaxed", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(puzzles_router)


@app.get("/health")
def health() -> dict:
    try:
        count = len(load_puzzles())
        seed_ok = True
        source = puzzle_source()
    except (OSError, ValueError):
        count = 0
        seed_ok = False
        source = "none"
    return {
        "status": "ok" if seed_ok else "degraded",
        "service": "relaxed",
        "puzzle_count": count,
        "source": source,
        "create_puzzle_url": CREATE_PUZZLE_URL,
    }


mount_spa(app)
