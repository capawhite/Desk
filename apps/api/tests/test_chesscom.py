from io import BytesIO
from unittest.mock import patch
import json

import pytest
import urllib.error

from app.chesscom import ChessComError, fetch_recent_games


class _Body:
    def __init__(self, data: bytes):
        self._data = data

    def read(self, n: int = -1) -> bytes:
        if n < 0 or n >= len(self._data):
            return self._data
        return self._data[:n]

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False


def _pgn(event: str) -> str:
    return f'[Event "{event}"]\n[White "Ada"]\n[Black "Bob"]\n\n1. e4 e5 *\n'


def _game(event: str, *, rules: str = "chess", time_class: str = "blitz") -> dict:
    return {
        "rules": rules,
        "time_class": time_class,
        "pgn": _pgn(event),
        "white": {"result": "win"},
        "black": {"result": "checkmated"},
    }


def test_fetch_walks_newest_archives_first():
    archives = {
        "archives": [
            "https://api.chess.com/pub/player/ada/games/2024/01",
            "https://api.chess.com/pub/player/ada/games/2024/02",
        ]
    }
    jan = {"games": [_game("jan")]}
    feb = {"games": [_game("feb-a"), _game("feb-b")]}

    def open_url(request, timeout=45):  # noqa: ARG001
        url = request.full_url
        if url.endswith("/games/archives"):
            return _Body(json.dumps(archives).encode())
        if url.endswith("/2024/02"):
            return _Body(json.dumps(feb).encode())
        if url.endswith("/2024/01"):
            return _Body(json.dumps(jan).encode())
        raise AssertionError(url)

    with patch("app.chesscom.urllib.request.urlopen", side_effect=open_url):
        text = fetch_recent_games("Ada", max_games=2)

    assert text.count('[Event "') == 2
    assert '[Event "feb-b"]' in text
    assert '[Event "feb-a"]' in text
    assert '[Event "jan"]' not in text


def test_skips_variants():
    archives = {"archives": ["https://api.chess.com/pub/player/ada/games/2024/02"]}
    month = {
        "games": [
            _game("chess960", rules="chess960"),
            _game("ok"),
        ]
    }

    def open_url(request, timeout=45):  # noqa: ARG001
        if request.full_url.endswith("/archives"):
            return _Body(json.dumps(archives).encode())
        return _Body(json.dumps(month).encode())

    with patch("app.chesscom.urllib.request.urlopen", side_effect=open_url):
        text = fetch_recent_games("Ada", max_games=5)
    assert text.count('[Event "') == 1
    assert '[Event "ok"]' in text


def test_missing_user():
    err = urllib.error.HTTPError(
        "https://api.chess.com", 404, "not found", hdrs=None, fp=BytesIO(b"")
    )
    with patch("app.chesscom.urllib.request.urlopen", side_effect=err):
        with pytest.raises(ChessComError) as exc:
            fetch_recent_games("nope")
    assert exc.value.status_code == 404


def test_rejects_username_before_calling():
    with patch("app.chesscom.urllib.request.urlopen") as opened:
        with pytest.raises(ChessComError) as exc:
            fetch_recent_games("not a user")
    assert exc.value.status_code == 422
    opened.assert_not_called()


def test_empty_archives_is_an_error():
    with patch(
        "app.chesscom.urllib.request.urlopen",
        return_value=_Body(json.dumps({"archives": []}).encode()),
    ):
        with pytest.raises(ChessComError) as exc:
            fetch_recent_games("Ada")
    assert exc.value.status_code == 404
