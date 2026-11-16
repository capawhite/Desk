"""Stable game identity for import dedup (Lichess Site URLs, Chess.com Link, etc.)."""

from __future__ import annotations

from typing import Mapping
from urllib.parse import urlparse


def is_per_game_url(value: str) -> bool:
    """True when value is an http(s) URL with a path (per-game), not a bare host/label."""
    raw = (value or "").strip()
    if "://" not in raw:
        return False
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False
    path = (parsed.path or "").strip("/")
    return bool(path)


def is_usable_game_id(gid: str) -> bool:
    """False for empty / bare platform Sites that would collide across all games."""
    g = (gid or "").strip()
    if not g:
        return False
    if is_per_game_url(g):
        return True
    if "://" in g:
        # Host-only or otherwise non-unique URL
        return False
    lower = g.lower().rstrip("/")
    if lower in {"chess.com", "www.chess.com", "lichess.org", "www.lichess.org", "lichess"}:
        return False
    return True


def game_id_from_headers(headers: Mapping[str, str], *, move_count: int, index: int) -> str:
    """
    Stable id: GameId → unique Link → unique Site URL → players/date/time/result → index.

    Chess.com uses Site \"Chess.com\" for every game; the unique id is in Link.
    Lichess uses a per-game Site URL.
    """
    h = headers or {}
    gid = (h.get("GameId") or "").strip()
    if gid and is_usable_game_id(gid):
        return gid

    link = (h.get("Link") or "").strip()
    if is_per_game_url(link):
        return link

    site = (h.get("Site") or "").strip()
    if is_per_game_url(site):
        return site

    white = (h.get("White") or "").strip()
    black = (h.get("Black") or "").strip()
    date = (h.get("UTCDate") or h.get("Date") or "").strip()
    time = (h.get("UTCTime") or h.get("StartTime") or "").strip()
    result = (h.get("Result") or "").strip()
    if white or black:
        return f"{white}|{black}|{date}|{time}|{result}|{move_count}"
    return f"g{index}"
