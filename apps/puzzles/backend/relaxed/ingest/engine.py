"""Server Stockfish — ingestion only. STM scores convert to White POV."""

from __future__ import annotations

import shutil
from typing import Any, Dict, List, Optional, Tuple

import chess
import chess.engine

from relaxed.config import STOCKFISH_PATH
from relaxed.ingest.errors import IngestError
from relaxed.ingest.validate import main_line, play_line

EVAL_TOLERANCE_CP = 40


def find_stockfish(explicit: Optional[str] = None) -> Optional[str]:
    candidate = explicit or STOCKFISH_PATH
    found = shutil.which(candidate)
    if found:
        return found
    from pathlib import Path

    path = Path(candidate)
    if path.is_file():
        return str(path)
    return None


def analyse_fen(
    fen: str,
    *,
    depth: int = 10,
    engine_path: Optional[str] = None,
) -> Dict[str, Any]:
    path = find_stockfish(engine_path)
    if not path:
        raise IngestError("engine_missing", "Stockfish not found")
    board = chess.Board(fen)
    with chess.engine.SimpleEngine.popen_uci(path) as engine:
        info = engine.analyse(board, chess.engine.Limit(depth=depth))
    return _info_to_eval(info, board.turn == chess.WHITE)


def _info_to_eval(info: Dict[str, Any], stm_white: bool) -> Dict[str, Any]:
    score = info["score"]
    pov = score.white()
    mate = pov.mate()
    cp = None if mate is not None else pov.score()
    relative = score.relative
    rel_mate = relative.mate()
    rel_cp = None if rel_mate is not None else relative.score()
    return {
        "eval": {"cp": cp, "mate": mate},
        "stm": {"cp": rel_cp, "mate": rel_mate},
        "stm_white": stm_white,
    }


def stm_eval_pair(
    fen: str,
    *,
    depth: int = 8,
    engine_path: Optional[str] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """STM eval of a position and of its color-flip. They should match."""
    path = find_stockfish(engine_path)
    if not path:
        raise IngestError("engine_missing", "Stockfish not found")
    board = chess.Board(fen)
    mirrored = board.mirror()
    with chess.engine.SimpleEngine.popen_uci(path) as engine:
        a = engine.analyse(board, chess.engine.Limit(depth=depth))
        b = engine.analyse(mirrored, chess.engine.Limit(depth=depth))
    return _info_to_eval(a, board.turn == chess.WHITE)["stm"], _info_to_eval(b, mirrored.turn == chess.WHITE)["stm"]


def scores_agree(left: Dict[str, Any], right: Dict[str, Any], tolerance: int = EVAL_TOLERANCE_CP) -> bool:
    if left.get("mate") is not None or right.get("mate") is not None:
        if left.get("mate") is None or right.get("mate") is None:
            return False
        return (left["mate"] > 0) == (right["mate"] > 0)
    return abs((left.get("cp") or 0) - (right.get("cp") or 0)) <= tolerance


def attach_evals(
    puzzle: Dict[str, Any],
    *,
    depth: int = 10,
    engine_path: Optional[str] = None,
) -> Dict[str, Any]:
    path = find_stockfish(engine_path)
    if not path:
        raise IngestError("engine_missing", "Stockfish not found")
    board = chess.Board(puzzle["start_fen"])
    with chess.engine.SimpleEngine.popen_uci(path) as engine:
        puzzle["tree"] = _eval_nodes(board, puzzle.get("tree") or [], engine, depth)
        start_info = engine.analyse(chess.Board(puzzle["start_fen"]), chess.engine.Limit(depth=depth))
        puzzle["eval"] = _info_to_eval(start_info, True)["eval"]
        if puzzle.get("goal") == "win":
            _confirm_win(puzzle, engine, depth)
    return puzzle


def _eval_nodes(
    board: chess.Board,
    nodes: List[Dict[str, Any]],
    engine: chess.engine.SimpleEngine,
    depth: int,
) -> List[Dict[str, Any]]:
    out = []
    for node in nodes:
        move = chess.Move.from_uci(node["uci"])
        board.push(move)
        info = engine.analyse(board, chess.engine.Limit(depth=depth))
        node = dict(node)
        node["eval"] = _info_to_eval(info, board.turn == chess.WHITE)["eval"]
        node["children"] = _eval_nodes(board, node.get("children") or [], engine, depth)
        board.pop()
        out.append(node)
    return out


def _confirm_win(puzzle: Dict[str, Any], engine: chess.engine.SimpleEngine, depth: int) -> None:
    line = main_line(puzzle.get("tree") or [])
    end = play_line(puzzle["start_fen"], line)
    if end.is_checkmate():
        puzzle["_engine_ok"] = True
        return
    info = engine.analyse(end, chess.engine.Limit(depth=depth))
    white = _info_to_eval(info, end.turn == chess.WHITE)["eval"]
    if white.get("mate") is not None and white["mate"] > 0:
        puzzle["_engine_ok"] = True
        return
    cp = white.get("cp") or 0
    if cp >= 200:
        puzzle["_engine_ok"] = True
        return
    raise IngestError("goal_failed", "Win puzzle %s is not clearly winning" % puzzle.get("id"))


def assert_eval_symmetry(fen: str, *, depth: int = 8, engine_path: Optional[str] = None) -> None:
    left, right = stm_eval_pair(fen, depth=depth, engine_path=engine_path)
    if not scores_agree(left, right):
        raise IngestError(
            "flip_failed",
            "STM eval mismatch after flip: %s vs %s on %s" % (left, right, fen),
        )
