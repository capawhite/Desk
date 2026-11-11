"""OpenAI audio/speech client with a small process-local LRU cache."""

from __future__ import annotations

import hashlib
from collections import OrderedDict
from typing import Optional

import httpx

from app.config import OPENAI_API_KEY, OPENAI_TTS_INSTRUCTIONS, OPENAI_TTS_MODEL, OPENAI_TTS_VOICE

OPENAI_SPEECH_URL = "https://api.openai.com/v1/audio/speech"
MAX_TTS_CHARS = 2000
CACHE_SIZE = 64

_cache: OrderedDict[str, bytes] = OrderedDict()


class TtsConfigError(RuntimeError):
    """OPENAI_API_KEY is not configured."""


class TtsUpstreamError(RuntimeError):
    """OpenAI speech request failed."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def cache_key(text: str, model: str, voice: str) -> str:
    payload = f"{model}|{voice}|{text}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def clear_cache() -> None:
    _cache.clear()


def cache_get(key: str) -> Optional[bytes]:
    audio = _cache.get(key)
    if audio is None:
        return None
    _cache.move_to_end(key)
    return audio


def cache_put(key: str, audio: bytes) -> None:
    _cache[key] = audio
    _cache.move_to_end(key)
    while len(_cache) > CACHE_SIZE:
        _cache.popitem(last=False)


def synthesize(text: str, *, client: Optional[httpx.Client] = None) -> bytes:
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("text is empty")
    if len(cleaned) > MAX_TTS_CHARS:
        raise ValueError(f"text exceeds {MAX_TTS_CHARS} characters")

    key = cache_key(cleaned, OPENAI_TTS_MODEL, OPENAI_TTS_VOICE)
    hit = cache_get(key)
    if hit is not None:
        return hit

    if not OPENAI_API_KEY:
        raise TtsConfigError("OPENAI_API_KEY is not configured")

    body = {
        "model": OPENAI_TTS_MODEL,
        "voice": OPENAI_TTS_VOICE,
        "input": cleaned,
        "response_format": "mp3",
        "instructions": OPENAI_TTS_INSTRUCTIONS,
    }
    headers = {
        "Authorization": f"Bearer {OPENAI_API_KEY}",
        "Content-Type": "application/json",
    }

    owns_client = client is None
    http = client or httpx.Client(timeout=60.0)
    try:
        res = http.post(OPENAI_SPEECH_URL, headers=headers, json=body)
    finally:
        if owns_client:
            http.close()

    if res.status_code >= 400:
        detail = (res.text or "").strip()[:300] or res.reason_phrase
        raise TtsUpstreamError(f"OpenAI TTS failed ({res.status_code}): {detail}", status_code=502)

    audio = res.content
    if not audio:
        raise TtsUpstreamError("OpenAI TTS returned empty audio", status_code=502)
    cache_put(key, audio)
    return audio
