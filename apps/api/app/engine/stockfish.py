"""Stockfish wrappers: import depth engine + short-eval engine (separate locks)."""

from __future__ import annotations

import atexit
import json
import threading
import time
from dataclasses import asdict, dataclass
from typing import Optional

import chess
import chess.engine
from sqlalchemy.orm import Session

from app.config import (
    ENGINE_AVAILABLE_TTL_S,
    ENGINE_EVAL_HASH_MB,
    ENGINE_IMPORT_HASH_MB,
    ENGINE_MOVETIME_MS,
    ENGINE_MULTIPV,
    ENGINE_THREADS,
    STOCKFISH_PATH,
)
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


# Long import / tactics scans (depth searches).
_import_lock = threading.Lock()
_import_engine: chess.engine.SimpleEngine | None = None

# Short movetime evals + health/meta (must not wait behind imports).
_eval_lock = threading.Lock()
_eval_engine: chess.engine.SimpleEngine | None = None
# (monotonic timestamp, available) — avoids spawning Stockfish on every health/meta hit.
_avail_cache: tuple[float, bool] | None = None


def _spawn_engine(*, hash_mb: int) -> chess.engine.SimpleEngine:
    try:
        eng = chess.engine.SimpleEngine.popen_uci(STOCKFISH_PATH)
    except Exception as exc:
        raise EngineError(f"Cannot start Stockfish at {STOCKFISH_PATH!r}: {exc}") from exc
    threads = max(1, int(ENGINE_THREADS))
    # Eval may be below 16; import stays at least 16 for depth scans.
    configured_hash = max(1, int(hash_mb))
    try:
        eng.configure({"Threads": threads, "Hash": configured_hash})
    except chess.engine.EngineError:
        # Older builds may reject unknown options; engine still usable.
        pass
    return eng


def _quit_unlocked(engine: chess.engine.SimpleEngine | None) -> None:
    if engine is None:
        return
    try:
        engine.quit()
    except Exception:
        pass


def _get_import_engine() -> chess.engine.SimpleEngine:
    """Caller must hold `_import_lock`."""
    global _import_engine
    if _import_engine is not None:
        return _import_engine
    _import_engine = _spawn_engine(hash_mb=max(16, int(ENGINE_IMPORT_HASH_MB)))
    return _import_engine


def _get_eval_engine() -> chess.engine.SimpleEngine:
    """Caller must hold `_eval_lock`."""
    global _eval_engine, _avail_cache
    if _eval_engine is not None:
        return _eval_engine
    try:
        _eval_engine = _spawn_engine(hash_mb=max(1, int(ENGINE_EVAL_HASH_MB)))
    except EngineError:
        _avail_cache = (time.monotonic(), False)
        raise
    _avail_cache = (time.monotonic(), True)
    return _eval_engine


def shutdown_engine() -> None:
    """Quit both engines (lifespan / atexit / tests)."""
    global _import_engine, _eval_engine
    with _import_lock:
        _quit_unlocked(_import_engine)
        _import_engine = None
    with _eval_lock:
        _quit_unlocked(_eval_engine)
        _eval_engine = None


atexit.register(shutdown_engine)


def engine_available() -> bool:
    """Probe the eval engine (does not wait on import searches)."""
    global _avail_cache
    now = time.monotonic()
    with _eval_lock:
        if _eval_engine is not None:
            return True
        if _avail_cache is not None and now - _avail_cache[0] < ENGINE_AVAILABLE_TTL_S:
            return _avail_cache[1]
        try:
            _get_eval_engine()
            return True
        except EngineError:
            return False


def clear_engine_available_cache() -> None:
    """Test helper — drop TTL cache and both engines."""
    global _avail_cache
    _avail_cache = None
    shutdown_engine()


def _fen_key(fen: str) -> str:
    # Drop halfmove/fullmove for cache stability
    parts = fen.split()
    return " ".join(parts[:4]) if len(parts) >= 4 else fen


def _lines_from_infos(board: chess.Board, infos: list) -> list[PvLine]:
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
    return lines


def analyze_fen(
    fen: str,
    db: Optional[Session] = None,
    *,
    movetime_ms: Optional[int] = None,
    multipv: Optional[int] = None,
) -> FenAnalysis:
    """Short movetime MultiPV on the eval engine (Test Yourself / line scores)."""
    global _eval_engine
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
    limit = chess.engine.Limit(time=mt / 1000.0)
    with _eval_lock:
        eng = _get_eval_engine()
        try:
            info = eng.analyse(board, limit, multipv=mpv)
        except Exception:
            _quit_unlocked(_eval_engine)
            _eval_engine = None
            eng = _get_eval_engine()
            info = eng.analyse(board, limit, multipv=mpv)

    if isinstance(info, dict):
        infos = [info]
    else:
        infos = list(info)

    lines = _lines_from_infos(board, infos)

    if db is not None:
        payload = json.dumps([asdict(x) for x in lines])
        db.merge(
            FenCache(fen_key=key, movetime_ms=mt, multipv_json=payload),
        )
        db.commit()

    return FenAnalysis(fen=fen, lines=lines, from_cache=False)


def analyse_depth_relative(board: chess.Board, depth: int) -> chess.engine.Score:
    """Single-PV relative score at fixed depth (import tactics) — import engine."""
    global _import_engine
    limit = chess.engine.Limit(depth=max(1, int(depth)))
    with _import_lock:
        eng = _get_import_engine()
        try:
            info = eng.analyse(board, limit)
        except Exception:
            _quit_unlocked(_import_engine)
            _import_engine = None
            eng = _get_import_engine()
            info = eng.analyse(board, limit)
    score = info.get("score")
    if score is None:
        return chess.engine.Cp(0)
    return score.relative


def analyze_board_depth(
    board: chess.Board,
    depth: int,
    *,
    multipv: int = 3,
) -> FenAnalysis:
    """MultiPV at fixed depth (import own-error cards) — import engine."""
    global _import_engine
    limit = chess.engine.Limit(depth=max(1, int(depth)))
    mpv = max(1, int(multipv))
    with _import_lock:
        eng = _get_import_engine()
        try:
            info = eng.analyse(board, limit, multipv=mpv)
        except Exception:
            _quit_unlocked(_import_engine)
            _import_engine = None
            eng = _get_import_engine()
            info = eng.analyse(board, limit, multipv=mpv)

    if isinstance(info, dict):
        infos = [info]
    else:
        infos = list(info)

    return FenAnalysis(fen=board.fen(), lines=_lines_from_infos(board, infos), from_cache=False)


def play_depth(
    board: chess.Board, depth: int
) -> tuple[chess.Move | None, chess.engine.Score | None]:
    """Best move + relative score at fixed depth (import) — import engine."""
    global _import_engine
    limit = chess.engine.Limit(depth=max(1, int(depth)))
    with _import_lock:
        eng = _get_import_engine()
        try:
            result = eng.play(board, limit, info=chess.engine.INFO_ALL)
        except Exception:
            _quit_unlocked(_import_engine)
            _import_engine = None
            eng = _get_import_engine()
            result = eng.play(board, limit, info=chess.engine.INFO_ALL)
    move = result.move
    score_info = (result.info or {}).get("score")
    relative = score_info.relative if score_info is not None else None
    return move, relative
