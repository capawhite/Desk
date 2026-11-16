"""OpenAI TTS proxy: 503 without key, cache reuse, validation, daily quota."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import httpx
from fastapi.testclient import TestClient

from app import limits
from app.main import app
from app.tts import openai_tts
from app.tts.openai_tts import cache_key, clear_cache, synthesize


def _client() -> TestClient:
    return TestClient(app)


def test_tts_503_without_api_key(monkeypatch):
    clear_cache()
    limits.clear_tts_counts()
    monkeypatch.setattr(openai_tts, "OPENAI_API_KEY", "")
    res = _client().post("/v1/tts", json={"text": "hola"})
    assert res.status_code == 503
    assert "OPENAI_API_KEY" in res.json()["detail"]


def test_tts_rejects_empty_text():
    res = _client().post("/v1/tts", json={"text": "   "})
    assert res.status_code == 400


def test_tts_rejects_oversized_text():
    res = _client().post("/v1/tts", json={"text": "x" * (openai_tts.MAX_TTS_CHARS + 1)})
    assert res.status_code == 422  # pydantic max_length


def test_synthesize_uses_cache_on_second_call(monkeypatch):
    clear_cache()
    monkeypatch.setattr(openai_tts, "OPENAI_API_KEY", "sk-test")
    monkeypatch.setattr(openai_tts, "OPENAI_TTS_MODEL", "gpt-4o-mini-tts")
    monkeypatch.setattr(openai_tts, "OPENAI_TTS_VOICE", "coral")

    fake = MagicMock(spec=httpx.Client)
    response = MagicMock()
    response.status_code = 200
    response.content = b"ID3fake-mp3"
    response.text = ""
    response.reason_phrase = "OK"
    fake.post.return_value = response

    first = synthesize("caballo efe tres", client=fake)
    second = synthesize("caballo efe tres", client=fake)
    assert first == b"ID3fake-mp3"
    assert second == first
    assert fake.post.call_count == 1
    key = cache_key("caballo efe tres", "gpt-4o-mini-tts", "coral")
    assert openai_tts.cache_get(key) == b"ID3fake-mp3"


def test_tts_route_returns_mpeg(monkeypatch):
    clear_cache()
    limits.clear_tts_counts()
    monkeypatch.setattr(openai_tts, "OPENAI_API_KEY", "sk-test")

    with patch("app.api.tts.synthesize", return_value=b"ID3audio") as mocked:
        res = _client().post("/v1/tts", json={"text": "e cuatro"})
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("audio/mpeg")
    assert res.content == b"ID3audio"
    mocked.assert_called_once_with("e cuatro")


def test_tts_rate_limit_returns_429(monkeypatch):
    clear_cache()
    limits.clear_tts_counts()
    monkeypatch.setattr(limits, "MAX_TTS_PER_DAY", 2)
    monkeypatch.setattr(openai_tts, "OPENAI_API_KEY", "sk-test")
    client = _client()

    with patch("app.api.tts.synthesize", return_value=b"ID3audio"):
        assert client.post("/v1/tts", json={"text": "uno"}).status_code == 200
        assert client.post("/v1/tts", json={"text": "dos"}).status_code == 200
        blocked = client.post("/v1/tts", json={"text": "tres"})
    assert blocked.status_code == 429
    assert "TTS limit" in blocked.json()["detail"]
