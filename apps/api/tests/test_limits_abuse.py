"""IP+session abuse caps and PGN game limits."""

from __future__ import annotations

from unittest.mock import patch

from fastapi.testclient import TestClient

from app import limits
from app.main import app
from app.tts import openai_tts


def _client() -> TestClient:
    return TestClient(app)


def test_tts_ip_cap_survives_cookie_reset(monkeypatch):
    limits.clear_daily_counts()
    monkeypatch.setattr(limits, "MAX_TTS_PER_DAY", 2)
    monkeypatch.setattr(openai_tts, "OPENAI_API_KEY", "sk-test")

    with patch("app.api.tts.synthesize", return_value=b"ID3audio"):
        a = _client()
        assert a.post("/v1/tts", json={"text": "uno"}).status_code == 200
        assert a.post("/v1/tts", json={"text": "dos"}).status_code == 200
        # Fresh cookie (new client) — same TestClient IP still blocked.
        b = _client()
        blocked = b.post("/v1/tts", json={"text": "tres"})
    assert blocked.status_code == 429
    assert "TTS limit" in blocked.json()["detail"]


def test_login_ip_cap_returns_429(monkeypatch):
    limits.clear_daily_counts()
    monkeypatch.setattr(limits, "MAX_LOGIN_ATTEMPTS_PER_IP_PER_DAY", 2)
    body = {"email": "nobody@example.com", "password": "password1"}
    client = _client()
    assert client.post("/v1/auth/login", json=body).status_code == 401
    assert client.post("/v1/auth/login", json=body).status_code == 401
    blocked = client.post("/v1/auth/login", json=body)
    assert blocked.status_code == 429
    assert "Login limit" in blocked.json()["detail"]


def test_count_pgn_games_and_assert(monkeypatch):
    monkeypatch.setattr(limits, "MAX_PGN_GAMES", 2)
    one = '[Event "A"]\n\n1. e4 e5 *\n'
    many = "".join(f'[Event "{i}"]\n\n1. e4 e5 *\n\n' for i in range(3))
    assert limits.count_pgn_games(one) == 1
    assert limits.count_pgn_games(many) == 3
    limits.assert_pgn_game_count(one)
    try:
        limits.assert_pgn_game_count(many)
        raised = False
    except Exception as exc:  # noqa: BLE001 — HTTPException
        raised = True
        assert getattr(exc, "status_code", None) == 400
        assert "too many games" in str(exc.detail).lower()
    assert raised


def test_job_rejects_too_many_pgn_games(monkeypatch):
    limits.clear_daily_counts()
    monkeypatch.setattr(limits, "MAX_PGN_GAMES", 2)
    many = "".join(f'[Event "{i}"]\n\n1. e4 e5 *\n\n' for i in range(3))
    res = _client().post("/v1/jobs", json={"username": "Tester", "pgn": many})
    assert res.status_code == 400
    assert "too many games" in res.json()["detail"].lower()
