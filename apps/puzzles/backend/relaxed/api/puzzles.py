from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from relaxed.config import CREATE_PUZZLE_URL
from relaxed.puzzles import get_puzzle, list_puzzles, load_puzzles

router = APIRouter(prefix="/v1")


@router.get("/puzzles")
def puzzles(
    theme: Optional[str] = Query(default=None),
    min_rating: Optional[int] = Query(default=None, ge=0),
    max_rating: Optional[int] = Query(default=None, ge=0),
) -> dict:
    items = list_puzzles(theme=theme, min_rating=min_rating, max_rating=max_rating)
    return {"data": items, "count": len(items)}


@router.get("/puzzles/{puzzle_id}")
def puzzle_detail(puzzle_id: str) -> dict:
    item = get_puzzle(puzzle_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Puzzle not found")
    return item


@router.get("/meta")
def meta() -> dict:
    items = load_puzzles()
    themes = sorted({theme for puzzle in items for theme in puzzle.get("themes", [])})
    ratings = [puzzle["rating"] for puzzle in items if puzzle.get("rating") is not None]
    theme_counts: dict[str, int] = {}
    for puzzle in items:
        for theme in puzzle.get("themes", []) or []:
            if isinstance(theme, str) and theme:
                theme_counts[theme] = theme_counts.get(theme, 0) + 1
    return {
        "name": "Relaxed",
        "version": "0.1.0",
        "milestone": "M6",
        "create_puzzle_url": CREATE_PUZZLE_URL,
        "themes": themes,
        "theme_counts": theme_counts,
        "rating": {"min": min(ratings), "max": max(ratings)} if ratings else None,
    }
