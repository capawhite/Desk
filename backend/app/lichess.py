"""Download a player's recent standard games from the public Lichess API."""

from __future__ import annotations

import io
import urllib.error
import urllib.parse
import urllib.request

import chess.pgn

from app.config import MAX_LICHESS_GAMES

# Newest finished standard games only. Variants are skipped by ingest, so they
# should not use up the import window.
STANDARD_PERF = "ultraBullet,bullet,blitz,rapid,classical,correspondence"
MAX_GAMES = MAX_LICHESS_GAMES
MAX_BYTES = 2_000_000
USER_AGENT = "GameReviewCards/0.7 (local study flashcards)"


class LichessError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def _validate_username(username: str) -> str:
    name = username.strip()
    if not name or len(name) > 30 or any(not (c.isalnum() or c in "_-") for c in name):
        raise LichessError(
            "Enter a Lichess username (letters, numbers, underscore, or hyphen).",
            422,
        )
    return name


def _take_games(pgn_text: str, count: int) -> str:
    """Lichess sometimes returns a few more games than `max`. Keep the newest `count`."""
    handle = io.StringIO(pgn_text)
    kept: list[str] = []
    while len(kept) < count:
        game = chess.pgn.read_game(handle)
        if game is None:
            break
        kept.append(str(game).strip())
    if not kept:
        return ""
    return "\n\n".join(kept) + "\n"


def fetch_recent_games(username: str, max_games: int = MAX_GAMES) -> str:
    """Return PGN text for the newest standard games (at most MAX_GAMES)."""
    name = _validate_username(username)
    count = max(1, min(int(max_games), MAX_GAMES))
    query = urllib.parse.urlencode(
        {
            "max": count,
            "moves": "true",
            "tags": "true",
            "clocks": "false",
            "evals": "false",
            "opening": "true",
            "ongoing": "false",
            "finished": "true",
            "sort": "dateDesc",
            "perfType": STANDARD_PERF,
        }
    )
    url = f"https://lichess.org/api/games/user/{urllib.parse.quote(name)}?{query}"
    request = urllib.request.Request(
        url,
        headers={
            "Accept": "application/x-chess-pgn",
            "User-Agent": USER_AGENT,
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            raw = response.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            raise LichessError(f"No Lichess user named {name}.", 404) from exc
        if exc.code == 429:
            raise LichessError(
                "Lichess is rate-limiting requests. Wait a minute and try again.",
                429,
            ) from exc
        raise LichessError(f"Lichess returned HTTP {exc.code}.", 502) from exc
    except urllib.error.URLError as exc:
        raise LichessError(
            "Could not reach Lichess. Check your connection and try again.",
            502,
        ) from exc

    if len(raw) > MAX_BYTES:
        raise LichessError("Lichess response was larger than expected.", 502)
    text = raw.decode("utf-8", errors="replace").strip()
    if not text or ("[Event " not in text and "[White " not in text):
        raise LichessError(f"No finished standard games found for {name}.", 404)
    limited = _take_games(text, count)
    if not limited.strip():
        raise LichessError(f"No finished standard games found for {name}.", 404)
    return limited
