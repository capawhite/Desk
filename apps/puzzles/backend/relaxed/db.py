"""SQLite access for ingested puzzles."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from sqlalchemy import Column, Integer, String, Text, create_engine, select
from sqlalchemy.orm import Session, declarative_base

from relaxed.config import DB_PATH

Base = declarative_base()


class PuzzleRow(Base):
    __tablename__ = "puzzles"

    id = Column(String, primary_key=True)
    start_fen = Column(Text, nullable=False)
    original_fen = Column(Text, nullable=False)
    lead_in_uci = Column(String, nullable=True)
    lead_in_san = Column(String, nullable=True)
    goal = Column(String, nullable=False)
    rating = Column(Integer, nullable=True)
    themes = Column(Text, nullable=False, default="[]")
    source = Column(Text, nullable=False, default="{}")
    was_flipped = Column(Integer, nullable=False, default=0)
    tree = Column(Text, nullable=False)
    fen_key = Column(String, nullable=False, index=True)


def engine_for(path: Optional[Path] = None):
    target = Path(path or DB_PATH)
    return create_engine("sqlite:///%s" % target, future=True)


def init_db(path: Optional[Path] = None):
    target = Path(path or DB_PATH)
    target.parent.mkdir(parents=True, exist_ok=True)
    engine = engine_for(target)
    Base.metadata.create_all(engine)
    return engine


def row_to_puzzle(row: PuzzleRow) -> Dict[str, Any]:
    item = {
        "id": row.id,
        "start_fen": row.start_fen,
        "original_fen": row.original_fen,
        "goal": row.goal,
        "themes": json.loads(row.themes or "[]"),
        "source": json.loads(row.source or "{}"),
        "was_flipped": bool(row.was_flipped),
        "tree": json.loads(row.tree or "[]"),
    }
    if row.rating is not None:
        item["rating"] = row.rating
    if row.lead_in_uci:
        item["lead_in_move"] = {"uci": row.lead_in_uci, "san": row.lead_in_san or row.lead_in_uci}
    return item


def puzzle_to_values(puzzle: Dict[str, Any], fen_key: str) -> Dict[str, Any]:
    lead = puzzle.get("lead_in_move") or {}
    return {
        "id": puzzle["id"],
        "start_fen": puzzle["start_fen"],
        "original_fen": puzzle.get("original_fen") or puzzle["start_fen"],
        "lead_in_uci": lead.get("uci"),
        "lead_in_san": lead.get("san"),
        "goal": puzzle.get("goal") or "win",
        "rating": puzzle.get("rating"),
        "themes": json.dumps(puzzle.get("themes") or []),
        "source": json.dumps(puzzle.get("source") or {}),
        "was_flipped": 1 if puzzle.get("was_flipped") else 0,
        "tree": json.dumps(puzzle.get("tree") or []),
        "fen_key": fen_key,
    }


def fetch_all(path: Optional[Path] = None) -> List[Dict[str, Any]]:
    target = Path(path or DB_PATH)
    if not target.is_file():
        return []
    engine = engine_for(target)
    with Session(engine) as session:
        rows = session.scalars(select(PuzzleRow)).all()
        return [row_to_puzzle(row) for row in rows]


def fetch_by_id(puzzle_id: str, path: Optional[Path] = None) -> Optional[Dict[str, Any]]:
    target = Path(path or DB_PATH)
    if not target.is_file():
        return None
    engine = engine_for(target)
    with Session(engine) as session:
        row = session.get(PuzzleRow, puzzle_id)
        return row_to_puzzle(row) if row else None


def upsert_puzzles(puzzles: List[Dict[str, Any]], fen_keys: List[str], path: Optional[Path] = None) -> None:
    engine = init_db(path)
    with Session(engine) as session:
        for puzzle, key in zip(puzzles, fen_keys):
            values = puzzle_to_values(puzzle, key)
            existing = session.get(PuzzleRow, values["id"])
            if existing:
                for field, value in values.items():
                    setattr(existing, field, value)
            else:
                session.add(PuzzleRow(**values))
        session.commit()


def existing_fen_keys(path: Optional[Path] = None) -> Dict[str, str]:
    target = Path(path or DB_PATH)
    if not target.is_file():
        return {}
    engine = engine_for(target)
    with Session(engine) as session:
        rows = session.execute(select(PuzzleRow.fen_key, PuzzleRow.id)).all()
        return {key: puzzle_id for key, puzzle_id in rows}
