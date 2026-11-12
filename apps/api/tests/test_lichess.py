from io import BytesIO
from unittest.mock import patch

import pytest
import urllib.error

from app.lichess import LichessError, fetch_recent_games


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


def test_fetch_requests_thirty_newest_standard_games():
    pgn = b'[Event "Rated Blitz"]\n[White "Ada"]\n[Black "Bob"]\n\n1. e4 e5 *\n'
    with patch("app.lichess.urllib.request.urlopen", return_value=_Body(pgn)) as opened:
        text = fetch_recent_games("Ada")
    assert "1. e4 e5" in text
    request = opened.call_args.args[0]
    assert request.full_url.startswith("https://lichess.org/api/games/user/Ada?")
    assert "max=30" in request.full_url
    assert "sort=dateDesc" in request.full_url
    assert "perfType=ultraBullet" in request.full_url
    assert request.get_header("Accept") == "application/x-chess-pgn"


def test_fetch_respects_custom_max_games():
    pgn = b'[Event "Rated Blitz"]\n[White "Ada"]\n[Black "Bob"]\n\n1. e4 e5 *\n'
    with patch("app.lichess.urllib.request.urlopen", return_value=_Body(pgn)) as opened:
        fetch_recent_games("Ada", max_games=5)
    assert "max=5" in opened.call_args.args[0].full_url


def test_missing_lichess_user():
    err = urllib.error.HTTPError("https://lichess.org", 404, "not found", hdrs=None, fp=BytesIO(b""))
    with patch("app.lichess.urllib.request.urlopen", side_effect=err):
        with pytest.raises(LichessError) as exc:
            fetch_recent_games("nope")
    assert exc.value.status_code == 404
    assert "nope" in str(exc.value)


def test_rejects_username_before_calling_lichess():
    with patch("app.lichess.urllib.request.urlopen") as opened:
        with pytest.raises(LichessError) as exc:
            fetch_recent_games("not a user")
    assert exc.value.status_code == 422
    opened.assert_not_called()


def test_keeps_only_the_requested_number_of_games():
    pgn = "\n\n".join(
        f'[Event "g{i}"]\n[White "Ada"]\n[Black "Bob"]\n\n1. e4 *\n' for i in range(3)
    ).encode()
    with patch("app.lichess.urllib.request.urlopen", return_value=_Body(pgn)):
        text = fetch_recent_games("Ada", max_games=2)
    assert text.count('[Event "') == 2
    assert '[Event "g0"]' in text
    assert '[Event "g2"]' not in text


def test_empty_export_is_an_error():
    with patch("app.lichess.urllib.request.urlopen", return_value=_Body(b"\n")):
        with pytest.raises(LichessError) as exc:
            fetch_recent_games("Ada")
    assert exc.value.status_code == 404
