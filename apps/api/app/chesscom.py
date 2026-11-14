"""Download a player's recent finished games from the public Chess.com API."""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from app.config import MAX_LICHESS_GAMES

# Reuse the same import window as Lichess (env MAX_LICHESS_GAMES).
MAX_GAMES = MAX_LICHESS_GAMES
MAX_BYTES = 2_000_000
USER_AGENT = "EDAMI-Desk/0.7 (study flashcards; local)"
STANDARD_TIME_CLASSES = frozenset({"bullet", "blitz", "rapid", "daily", "classical"})


class ChessComError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def _validate_username(username: str) -> str:
    name = username.strip()
    if not name or len(name) > 30 or any(not (c.isalnum() or c in "_-") for c in name):
        raise ChessComError(
            "Enter a Chess.com username (letters, numbers, underscore, or hyphen).",
            422,
        )
    return name


def _get_json(url: str) -> Any:
    request = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": USER_AGENT,
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            raw = response.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            raise ChessComError("Chess.com user not found.", 404) from exc
        if exc.code == 429:
            raise ChessComError(
                "Chess.com is rate-limiting requests. Wait a minute and try again.",
                429,
            ) from exc
        raise ChessComError(f"Chess.com returned HTTP {exc.code}.", 502) from exc
    except urllib.error.URLError as exc:
        raise ChessComError(
            "Could not reach Chess.com. Check your connection and try again.",
            502,
        ) from exc

    if len(raw) > MAX_BYTES:
        raise ChessComError("Chess.com response was larger than expected.", 502)
    try:
        return json.loads(raw.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise ChessComError("Chess.com returned invalid JSON.", 502) from exc


def _is_standard_finished(game: dict[str, Any]) -> bool:
    if not isinstance(game, dict):
        return False
    rules = str(game.get("rules") or "chess").lower()
    if rules != "chess":
        return False
    time_class = str(game.get("time_class") or "").lower()
    if time_class and time_class not in STANDARD_TIME_CLASSES:
        return False
    pgn = game.get("pgn")
    if not isinstance(pgn, str) or "[Event " not in pgn:
        return False
    # Skip abandoned / unfinished if Chess.com marks them
    white = game.get("white") if isinstance(game.get("white"), dict) else {}
    black = game.get("black") if isinstance(game.get("black"), dict) else {}
    results = {str(white.get("result") or ""), str(black.get("result") or "")}
    if "abandoned" in results or "incomplete" in results:
        return False
    return True


def fetch_recent_games(username: str, max_games: int = MAX_GAMES) -> str:
    """Return PGN text for the newest finished standard games (at most MAX_GAMES)."""
    name = _validate_username(username)
    count = max(1, min(int(max_games), MAX_GAMES))
    archives_url = (
        f"https://api.chess.com/pub/player/{urllib.parse.quote(name.lower())}/games/archives"
    )
    payload = _get_json(archives_url)
    archives = payload.get("archives") if isinstance(payload, dict) else None
    if not isinstance(archives, list) or not archives:
        raise ChessComError(f"No finished games found for {name}.", 404)

    # Archives are oldest → newest; walk newest first.
    kept: list[str] = []
    for archive_url in reversed(archives):
        if len(kept) >= count:
            break
        if not isinstance(archive_url, str) or not archive_url.startswith("https://"):
            continue
        month = _get_json(archive_url)
        games = month.get("games") if isinstance(month, dict) else None
        if not isinstance(games, list):
            continue
        # Month payloads are chronological; newest last — reverse within month.
        for game in reversed(games):
            if len(kept) >= count:
                break
            if not _is_standard_finished(game):
                continue
            pgn = str(game["pgn"]).strip()
            if pgn:
                kept.append(pgn)

    if not kept:
        raise ChessComError(f"No finished standard games found for {name}.", 404)
    return "\n\n".join(kept) + "\n"
