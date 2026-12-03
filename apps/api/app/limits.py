"""Shared hosting caps for imports, TTS, and PGN size."""

from __future__ import annotations

from datetime import datetime, timezone
from threading import Lock
from typing import Optional

import chess.pgn
from fastapi import HTTPException, Request
from io import StringIO

from app import store
from app.config import (
    MAX_LOGIN_ATTEMPTS_PER_IP_PER_DAY,
    MAX_PGN_GAMES,
    MAX_REGISTER_ATTEMPTS_PER_IP_PER_DAY,
    MAX_TTS_PER_DAY,
)
from app.entitlements import Tier, limits_for_session, tier_for_session

_lock = Lock()
# key -> (utc_date_iso, count); keys are "tts:s:{sid}", "tts:ip:{ip}", "imp:ip:{ip}",
# "login:ip:{ip}", "register:ip:{ip}"
_daily_counts: dict[str, tuple[str, int]] = {}


def _utc_day() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def clear_tts_counts() -> None:
    """Test helper — reset in-memory daily quotas (TTS + IP import)."""
    with _lock:
        _daily_counts.clear()


def clear_daily_counts() -> None:
    """Alias for tests that clear all process-local abuse counters."""
    clear_tts_counts()


def client_ip_from(request: Request) -> str:
    """Best-effort client IP (Render: first X-Forwarded-For hop)."""
    forwarded = request.headers.get("x-forwarded-for") or request.headers.get("X-Forwarded-For")
    if forwarded:
        hop = forwarded.split(",")[0].strip()
        if hop:
            return hop
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _bump_and_check(key: str, limit: int, label: str) -> None:
    day = _utc_day()
    with _lock:
        prev_day, count = _daily_counts.get(key, (day, 0))
        if prev_day != day:
            count = 0
        if count >= limit:
            raise HTTPException(
                429,
                f"{label} limit reached ({limit} per day). Try again tomorrow.",
            )
        _daily_counts[key] = (day, count + 1)


def assert_can_tts(session_id: str, ip: Optional[str] = None) -> None:
    """Enforce per-session and per-IP daily TTS POSTs (process-local)."""
    _bump_and_check(f"tts:s:{session_id}", MAX_TTS_PER_DAY, "TTS")
    if ip:
        _bump_and_check(f"tts:ip:{ip}", MAX_TTS_PER_DAY, "TTS")


def _upsell_suffix(tier: Tier) -> str:
    if tier == "guest":
        return " Sign in for higher limits."
    if tier == "registered":
        return " Members get higher limits."
    return ""


def card_library_full_message(session_id: str) -> str:
    tier = tier_for_session(session_id)
    lim = limits_for_session(session_id)
    return (
        f"Card library is full ({lim.personal_cards} personal cards). Delete some first."
        + _upsell_suffix(tier)
    )


def assert_can_import(session_id: str, ip: Optional[str] = None) -> None:
    """Session import jobs (DB) + per-IP import starts (process-local) + card library."""
    tier = tier_for_session(session_id)
    lim = limits_for_session(session_id)
    if store.imports_today(session_id) >= lim.imports_per_day:
        raise HTTPException(
            429,
            f"Import limit reached ({lim.imports_per_day} per day for this browser). "
            f"Try again tomorrow."
            + _upsell_suffix(tier),
        )
    if store.personal_card_count(session_id) >= lim.personal_cards:
        raise HTTPException(
            429,
            card_library_full_message(session_id).replace(
                "Delete some first.", "Delete some before importing again."
            ),
        )
    if ip:
        _bump_and_check(f"imp:ip:{ip}", lim.imports_per_day, "Import")


def assert_can_login(ip: str) -> None:
    """Per-IP daily login POSTs (counts every attempt, including failures)."""
    _bump_and_check(f"login:ip:{ip}", MAX_LOGIN_ATTEMPTS_PER_IP_PER_DAY, "Login")


def assert_can_register(ip: str) -> None:
    """Per-IP daily register POSTs (counts every attempt, including failures)."""
    _bump_and_check(f"register:ip:{ip}", MAX_REGISTER_ATTEMPTS_PER_IP_PER_DAY, "Register")


def count_pgn_games(pgn: str) -> int:
    """Count games in a PGN string (python-chess)."""
    handle = StringIO(pgn)
    n = 0
    while True:
        game = chess.pgn.read_game(handle)
        if game is None:
            break
        n += 1
    return n


def assert_pgn_game_count(pgn: str) -> None:
    n = count_pgn_games(pgn)
    if n > MAX_PGN_GAMES:
        raise HTTPException(
            400,
            f"PGN has too many games ({n}). Maximum is {MAX_PGN_GAMES} games per import.",
        )
