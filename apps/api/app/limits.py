"""Shared hosting caps for imports and personal card libraries."""

from __future__ import annotations

from datetime import datetime, timezone
from threading import Lock

from fastapi import HTTPException

from app import store
from app.config import MAX_IMPORTS_PER_DAY, MAX_PERSONAL_CARDS, MAX_TTS_PER_DAY

_tts_lock = Lock()
# session_id -> (utc_date_iso, count)
_tts_counts: dict[str, tuple[str, int]] = {}


def _utc_day() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def clear_tts_counts() -> None:
    """Test helper — reset in-memory TTS quotas."""
    with _tts_lock:
        _tts_counts.clear()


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


def assert_can_tts(session_id: str) -> None:
    """Increment and enforce per-session daily TTS POSTs (process-local)."""
    day = _utc_day()
    with _tts_lock:
        prev_day, count = _tts_counts.get(session_id, (day, 0))
        if prev_day != day:
            count = 0
        if count >= MAX_TTS_PER_DAY:
            raise HTTPException(
                429,
                f"TTS limit reached ({MAX_TTS_PER_DAY} per day for this browser). Try again tomorrow.",
            )
        _tts_counts[session_id] = (day, count + 1)
