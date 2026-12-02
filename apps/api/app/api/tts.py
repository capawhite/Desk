"""Proxy OpenAI TTS for article-lesson narration."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app import catalog
from app.limits import assert_can_tts, client_ip_from
from app.tts.openai_tts import MAX_TTS_CHARS, TtsConfigError, TtsUpstreamError, synthesize

router = APIRouter(prefix="/v1", tags=["tts"])


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TTS_CHARS)


@router.post("/tts")
def synthesize_speech(body: TtsRequest, request: Request) -> Response:
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="text is empty")
    if len(text) > MAX_TTS_CHARS:
        raise HTTPException(status_code=400, detail=f"text exceeds {MAX_TTS_CHARS} characters")
    sid = catalog.session_id_from(request)
    assert_can_tts(sid, client_ip_from(request))
    try:
        audio = synthesize(text)
    except TtsConfigError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TtsUpstreamError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    return Response(content=audio, media_type="audio/mpeg")
