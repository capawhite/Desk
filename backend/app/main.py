from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import PGA_REVIEW_URL

app = FastAPI(title="Game Review Cards", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5174", "http://127.0.0.1:5174", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "game-review-cards",
        "pga_review_url": PGA_REVIEW_URL,
    }


@app.get("/v1/meta")
def meta():
    """Shell metadata for the UI (M1)."""
    return {
        "name": "Game Review Cards",
        "version": "0.1.0",
        "milestone": "M1",
        "pga_review_url": PGA_REVIEW_URL,
    }
