"""Shared hosting caps for imports and personal card libraries."""

from __future__ import annotations

from fastapi import HTTPException

from app import store
from app.config import MAX_IMPORTS_PER_DAY, MAX_PERSONAL_CARDS


def assert_can_import(session_id: str) -> None:
    if store.imports_today(session_id) >= MAX_IMPORTS_PER_DAY:
        raise HTTPException(
            429,
            f"Import limit reached ({MAX_IMPORTS_PER_DAY} per day for this browser). Try again tomorrow.",
        )
    if store.personal_card_count(session_id) >= MAX_PERSONAL_CARDS:
        raise HTTPException(
            429,
            f"Card library is full ({MAX_PERSONAL_CARDS} personal cards). Delete some before importing again.",
        )
