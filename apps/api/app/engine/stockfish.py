"""Thin Stockfish MultiPV wrapper with optional FEN cache."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass

import chess
import chess.engine
from typing import Optional

from sqlalchemy.orm import Session

from app.config import ENGINE_MOVETIME_MS, ENGINE_MULTIPV, STOCKFISH_PATH
from app.models import FenCache


class EngineError(RuntimeError):
    pass


@dataclass
class PvLine:
    rank: int
    uci: list[str]
    score_cp: int | None
    score_mate: int | None


@dataclass
class FenAnalysis:
    fen: str
    lines: list[PvLine]
    from_cache: bool


def engine_available() -> bool:
    try:
        eng = chess.engine.SimpleEngine.popen_uci(STOCKFISH_PATH)
        eng.quit()
        return True
    except Exception:
        return False


def _fen_key(fen: str) -> str:
    # Drop halfmove/fullmove for cache stability
    parts = fen.split()
    return " ".join(parts[:4]) if len(parts) >= 4 else fen


def analyze_fen(
    fen: str,
    db: Optional[Session] = None,
    *,
    movetime_ms: Optional[int] = None,
    multipv: Optional[int] = None,
) -> FenAnalysis:
    mt = movetime_ms if movetime_ms is not None else ENGINE_MOVETIME_MS
    mpv = multipv if multipv is not None else ENGINE_MULTIPV
    key = _fen_key(fen)

    if db is not None:
        cached = db.get(FenCache, {"fen_key": key, "movetime_ms": mt})
        if cached:
            raw = json.loads(cached.multipv_json)
            lines = [PvLine(**row) for row in raw]
            return FenAnalysis(fen=fen, lines=lines, from_cache=True)

    board = chess.Board(fen)
    try:
        eng = chess.engine.SimpleEngine.popen_uci(STOCKFISH_PATH)
    except Exception as exc:
        raise EngineError(f"Cannot start Stockfish at {STOCKFISH_PATH!r}: {exc}") from exc

    try:
        limit = chess.engine.Limit(time=mt / 1000.0)
        info = eng.analyse(board, limit, multipv=mpv)
    finally:
        eng.quit()

    if isinstance(info, dict):
        infos = [info]
    else:
        infos = list(info)

    lines: list[PvLine] = []
    for i, row in enumerate(infos):
        score = row.get("score")
        cp: int | None = None
        mate: int | None = None
        if score is not None:
            pov = score.pov(board.turn)
            if pov.is_mate():
                mate = pov.mate()
            else:
                cp = pov.score()
        pv = row.get("pv") or []
        lines.append(
            PvLine(
                rank=i + 1,
                uci=[m.uci() for m in pv[:16]],
                score_cp=cp,
                score_mate=mate,
            )
        )

    if db is not None:
        payload = json.dumps([asdict(x) for x in lines])
        db.merge(
            FenCache(fen_key=key, movetime_ms=mt, multipv_json=payload),
        )
        db.commit()

    return FenAnalysis(fen=fen, lines=lines, from_cache=False)
