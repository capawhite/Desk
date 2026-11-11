"""Seat / invite token helpers for correspondence chess."""

from __future__ import annotations

import hashlib
import secrets
import uuid


def new_id(prefix: str = "") -> str:
    body = uuid.uuid4().hex[:12]
    return f"{prefix}{body}" if prefix else body


def new_token() -> str:
    return secrets.token_urlsafe(24)


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def parse_seat_cookie(value: str | None) -> tuple[str, str] | None:
    """Parse `gameId:rawToken` cookie value."""
    if not value or ":" not in value:
        return None
    game_id, _, token = value.partition(":")
    game_id = game_id.strip()
    token = token.strip()
    if not game_id or not token:
        return None
    return game_id, token


SEAT_COOKIE = "grc_play_seat"
