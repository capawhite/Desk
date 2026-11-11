"""Parse → validate → flip to White → verify → dedupe → SQLite."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional

import chess

from relaxed.db import existing_fen_keys, upsert_puzzles
from relaxed.ingest.engine import attach_evals, find_stockfish
from relaxed.ingest.errors import IngestError
from relaxed.ingest.flip import ensure_white_to_move, fen_key
from relaxed.ingest.parse import parse_path
from relaxed.ingest.validate import count_nodes, require_legal_fen, rewrite_tree, verify_goal


def normalize_puzzle(raw: Dict[str, Any], use_engine: bool, depth: int) -> Dict[str, Any]:
    board = require_legal_fen(raw["start_fen"], "start_fen")
    if raw.get("original_fen"):
        require_legal_fen(raw["original_fen"], "original_fen")
    if board.chess960:
        raise IngestError("chess960", "Chess960 is out of scope")
    raw = dict(raw)
    raw["tree"] = rewrite_tree(raw["start_fen"], raw.get("tree") or [])
    if raw.get("lead_in_move") and raw.get("original_fen"):
        lead_board = chess.Board(raw["original_fen"])
        lead_move = chess.Move.from_uci(raw["lead_in_move"]["uci"])
        if lead_move not in lead_board.legal_moves:
            raise IngestError("illegal_tree", "Lead-in illegal")
        raw["lead_in_move"] = {"uci": lead_move.uci(), "san": lead_board.san(lead_move)}
    raw = ensure_white_to_move(raw)
    raw["tree"] = rewrite_tree(raw["start_fen"], raw.get("tree") or [])
    if chess.Board(raw["start_fen"]).turn != chess.WHITE:
        raise IngestError("flip_failed", "Puzzle %s is not White to move after flip" % raw.get("id"))
    if use_engine:
        raw = attach_evals(raw, depth=depth)
    verify_goal(raw)
    raw.pop("_engine_ok", None)
    return raw


def ingest_files(
    paths: List[Path],
    *,
    db_path: Optional[Path] = None,
    use_engine: bool = True,
    depth: int = 10,
) -> Dict[str, Any]:
    accepted: List[Dict[str, Any]] = []
    rejected: List[Dict[str, Any]] = []
    duplicates: List[Dict[str, Any]] = []
    seen: Dict[str, Dict[str, Any]] = {}
    stored = existing_fen_keys(db_path)

    if use_engine and not find_stockfish():
        use_engine = False

    drafts: List[Dict[str, Any]] = []
    for path in paths:
        try:
            drafts.extend(parse_path(path))
        except IngestError as exc:
            rejected.append({"id": None, "source": str(path), "reason": exc.reason, "detail": exc.detail})

    for raw in drafts:
        source = (raw.get("source") or {}).get("name")
        try:
            puzzle = normalize_puzzle(raw, use_engine=use_engine, depth=depth)
        except IngestError as exc:
            rejected.append(
                {
                    "id": raw.get("id"),
                    "source": source,
                    "reason": exc.reason,
                    "detail": exc.detail,
                }
            )
            continue
        except Exception as exc:  # noqa: BLE001 — surface unexpected parse/engine faults
            rejected.append(
                {
                    "id": raw.get("id"),
                    "source": source,
                    "reason": "parse_error",
                    "detail": str(exc),
                }
            )
            continue

        key = fen_key(puzzle["start_fen"])
        if key in stored:
            duplicates.append({"id": puzzle["id"], "existing_id": stored[key], "fen_key": key})
            continue
        prior = seen.get(key)
        if prior:
            if count_nodes(puzzle.get("tree") or []) > count_nodes(prior.get("tree") or []):
                duplicates.append({"id": prior["id"], "existing_id": puzzle["id"], "fen_key": key})
                seen[key] = puzzle
            else:
                duplicates.append({"id": puzzle["id"], "existing_id": prior["id"], "fen_key": key})
            continue
        seen[key] = puzzle

    accepted = list(seen.values())
    if accepted:
        upsert_puzzles(accepted, [fen_key(p["start_fen"]) for p in accepted], db_path)

    return {
        "accepted": len(accepted),
        "rejected": rejected,
        "duplicates": duplicates,
        "puzzles": accepted,
    }
