"""Parse PGN, Lichess CSV, and our JSON into draft puzzles."""

from __future__ import annotations

import csv
import json
from io import StringIO
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

import chess
import chess.pgn

from relaxed.ingest.errors import IngestError
from relaxed.ingest.flip import fen_key
from relaxed.ingest.validate import require_legal_fen


GOALS = {"mate", "win_material", "win", "draw"}


def parse_path(path: Path) -> List[Dict[str, Any]]:
    suffix = path.suffix.lower()
    text = path.read_text(encoding="utf-8")
    if suffix in {".json"}:
        return parse_json(text, source_name=path.name)
    if suffix in {".pgn"}:
        return parse_pgn(text, source_name=path.name)
    if suffix in {".csv"}:
        return parse_lichess_csv(text, source_name=path.name)
    raise IngestError("parse_error", "Unsupported file type: %s" % path.name)


def parse_json(text: str, source_name: str = "json") -> List[Dict[str, Any]]:
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise IngestError("parse_error", str(exc)) from exc
    if isinstance(data, dict):
        data = [data]
    if not isinstance(data, list):
        raise IngestError("parse_error", "JSON must be an object or array")
    out = []
    for index, raw in enumerate(data):
        if not isinstance(raw, dict):
            raise IngestError("parse_error", "Puzzle %s is not an object" % index)
        out.append(_from_json_obj(raw, source_name, index))
    return out


def _from_json_obj(raw: Dict[str, Any], source_name: str, index: int) -> Dict[str, Any]:
    start = raw.get("start_fen") or raw.get("fen")
    if not start:
        raise IngestError("parse_error", "Puzzle %s missing start_fen" % index)
    require_legal_fen(start, "start_fen")
    if raw.get("original_fen"):
        require_legal_fen(raw["original_fen"], "original_fen")
    tree = raw.get("tree") or []
    if not isinstance(tree, list):
        raise IngestError("parse_error", "tree must be a list")
    source = dict(raw.get("source") or {})
    source.setdefault("name", source_name)
    if raw.get("id"):
        source.setdefault("id", raw["id"])
    goal = raw.get("goal") or _guess_goal(raw.get("themes") or [], tree)
    return {
        "id": raw.get("id") or _make_id(source.get("id"), start, index),
        "start_fen": start,
        "original_fen": raw.get("original_fen") or start,
        "lead_in_move": raw.get("lead_in_move"),
        "goal": goal if goal in GOALS else "win",
        "rating": raw.get("rating"),
        "themes": list(raw.get("themes") or []),
        "source": source,
        "tree": tree,
        "was_flipped": bool(raw.get("was_flipped", False)),
    }


def parse_pgn(text: str, source_name: str = "pgn") -> List[Dict[str, Any]]:
    handle = StringIO(text)
    out: List[Dict[str, Any]] = []
    index = 0
    while True:
        game = chess.pgn.read_game(handle)
        if game is None:
            break
        fen = game.headers.get("FEN") or chess.STARTING_FEN
        board = require_legal_fen(fen, "PGN FEN")
        if board.chess960:
            raise IngestError("chess960", "Chess960 is out of scope")
        tree = _pgn_tree(board, game)
        start, lead, tree = extract_lead_in(fen, tree)
        themes = _split_themes(game.headers.get("Themes") or game.headers.get("Opening") or "")
        goal = game.headers.get("Goal") or _guess_goal(themes, tree)
        source_id = game.headers.get("PuzzleId") or game.headers.get("Site") or str(index)
        out.append(
            {
                "id": _make_id(source_id, start, index),
                "start_fen": start,
                "original_fen": fen,
                "lead_in_move": lead,
                "goal": goal if goal in GOALS else "win",
                "rating": _maybe_int(game.headers.get("Rating")),
                "themes": themes,
                "source": {"name": source_name, "id": str(source_id), "url": game.headers.get("Site")},
                "tree": tree,
                "was_flipped": False,
            }
        )
        index += 1
    return out


def parse_lichess_csv(text: str, source_name: str = "lichess") -> List[Dict[str, Any]]:
    reader = csv.DictReader(StringIO(text))
    if not reader.fieldnames:
        raise IngestError("parse_error", "CSV has no header")
    fields = {name.lower(): name for name in reader.fieldnames}
    fen_key_name = fields.get("fen")
    moves_key = fields.get("moves")
    if not fen_key_name or not moves_key:
        raise IngestError("parse_error", "Lichess CSV needs FEN and Moves columns")
    out = []
    for index, row in enumerate(reader):
        fen = (row.get(fen_key_name) or "").strip()
        moves = (row.get(moves_key) or "").split()
        if not fen or not moves:
            raise IngestError("parse_error", "Row %s missing FEN or Moves" % (index + 2))
        board = require_legal_fen(fen, "CSV FEN")
        lead_uci = moves[0]
        lead_move = chess.Move.from_uci(lead_uci)
        if lead_move not in board.legal_moves:
            raise IngestError("illegal_tree", "Lead-in %s illegal in %s" % (lead_uci, fen))
        lead_san = board.san(lead_move)
        board.push(lead_move)
        start = board.fen()
        tree = _uci_line_to_tree(board, moves[1:])
        themes = _split_themes(row.get(fields.get("themes", ""), "") or "")
        puzzle_id = (row.get(fields.get("puzzleid", ""), "") or "").strip() or str(index)
        rating = _maybe_int(row.get(fields.get("rating", ""), None))
        url = (row.get(fields.get("gameurl", ""), "") or "").strip() or None
        out.append(
            {
                "id": puzzle_id,
                "start_fen": start,
                "original_fen": fen,
                "lead_in_move": {"uci": lead_uci, "san": lead_san},
                "goal": _guess_goal(themes, tree),
                "rating": rating,
                "themes": themes,
                "source": {"name": source_name, "id": puzzle_id, "url": url, "fen": fen},
                "tree": tree,
                "was_flipped": False,
            }
        )
    return out


def extract_lead_in(
    fen: str,
    tree: List[Dict[str, Any]],
) -> Tuple[str, Optional[Dict[str, str]], List[Dict[str, Any]]]:
    board = chess.Board(fen)
    if board.turn == chess.WHITE or not tree:
        return fen, None, tree
    if any(node.get("children") for node in tree):
        lead = tree[0]
        move = chess.Move.from_uci(lead["uci"])
        if move not in board.legal_moves:
            raise IngestError("illegal_tree", "Lead-in %s illegal in %s" % (lead["uci"], fen))
        board.push(move)
        return board.fen(), {"uci": lead["uci"], "san": lead.get("san") or board.san(move)}, lead.get("children") or []
    return fen, None, tree


def _pgn_tree(board: chess.Board, node: chess.pgn.GameNode) -> List[Dict[str, Any]]:
    children: List[Dict[str, Any]] = []
    for child in node.variations:
        move = child.move
        if move not in board.legal_moves:
            raise IngestError("illegal_tree", "PGN move %s illegal in %s" % (move.uci(), board.fen()))
        san = board.san(move)
        board.push(move)
        kids = _pgn_tree(board, child)
        board.pop()
        item = {"uci": move.uci(), "san": san, "is_solution": True, "children": kids}
        if child.comment:
            item["comment"] = child.comment
        children.append(item)
    return children


def _uci_line_to_tree(board: chess.Board, ucis: Iterable[str]) -> List[Dict[str, Any]]:
    ucis = list(ucis)
    if not ucis:
        return []
    uci = ucis[0]
    move = chess.Move.from_uci(uci)
    if move not in board.legal_moves:
        raise IngestError("illegal_tree", "Move %s illegal in %s" % (uci, board.fen()))
    san = board.san(move)
    board.push(move)
    kids = _uci_line_to_tree(board, ucis[1:])
    board.pop()
    return [{"uci": uci, "san": san, "is_solution": True, "children": kids}]


def _guess_goal(themes: List[str], tree: List[Dict[str, Any]]) -> str:
    lowered = {t.lower() for t in themes}
    if any("mate" in t for t in lowered):
        return "mate"
    if any(t in lowered for t in {"equality", "defensive", "draw"}):
        return "draw"
    if any(t in lowered for t in {"crushing", "advantage", "middlegame", "endgame"}):
        return "win"
    return "win"


def _split_themes(raw: str) -> List[str]:
    if not raw:
        return []
    parts = [p.strip() for p in raw.replace(",", " ").split() if p.strip()]
    return parts


def _maybe_int(value: Any) -> Optional[int]:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _make_id(source_id: Optional[str], fen: str, index: int) -> str:
    slug = "".join(ch if ch.isalnum() else "-" for ch in str(source_id or "puzzle"))[:24].strip("-")
    return "%s-%s-%s" % (slug or "puzzle", fen_key(fen).replace(" ", "")[:8], index)
