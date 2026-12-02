from pathlib import Path

import chess
import pytest
from fastapi.testclient import TestClient

from relaxed.ingest.errors import IngestError
from relaxed.ingest.flip import fen_key
from relaxed.ingest.parse import parse_json, parse_path, parse_pgn
from relaxed.ingest.pipeline import ingest_files
from relaxed.main import app

FIXTURES = Path(__file__).parent / "fixtures" / "ingest"
SEED = Path(__file__).resolve().parents[2] / "data" / "seed" / "puzzles.json"


def test_parse_lichess_lead_in():
    puzzles = parse_path(FIXTURES / "lichess.csv")
    assert len(puzzles) == 1
    puzzle = puzzles[0]
    assert puzzle["lead_in_move"]["uci"] == "e4e8"
    assert chess.Board(puzzle["start_fen"]).turn == chess.WHITE
    assert puzzle["tree"][0]["uci"] == "e1e8"


def test_parse_pgn_white_and_black():
    white = parse_pgn((FIXTURES / "sample.pgn").read_text())[0]
    assert white["tree"][0]["uci"] == "e1e8"
    assert white["lead_in_move"] is None

    black = parse_pgn((FIXTURES / "black_mate.pgn").read_text())[0]
    assert chess.Board(black["start_fen"]).turn == chess.BLACK
    assert black["tree"][0]["uci"] == "e8e1"
    assert black["lead_in_move"] is None

    branched = parse_pgn((FIXTURES / "two_mates.pgn").read_text())[0]
    assert {node["uci"] for node in branched["tree"]} == {"h7h8", "h7a7"}


def test_parse_rejects_white_to_move_while_black_in_check():
    raw = """[{
      "id": "opposite-check",
      "start_fen": "k7/8/1K6/8/8/8/8/Q7 w - - 0 1",
      "goal": "mate",
      "tree": [{"uci": "a1h8", "san": "Qh8#", "is_solution": true, "children": []}]
    }]"""
    with pytest.raises(IngestError) as exc:
        parse_json(raw, source_name="t")
    assert exc.value.reason == "illegal_fen"


def test_ingest_flips_black_and_rejects_illegal(tmp_path):
    db = tmp_path / "puzzles.sqlite3"
    result = ingest_files(
        [FIXTURES / "black_to_solve.json", FIXTURES / "bad.json"],
        db_path=db,
        use_engine=False,
    )
    assert result["accepted"] == 1
    assert result["rejected"][0]["reason"] == "illegal_tree"
    puzzle = result["puzzles"][0]
    assert puzzle["was_flipped"] is True
    assert chess.Board(puzzle["start_fen"]).turn == chess.WHITE
    assert puzzle["tree"][0]["uci"] == "e1e8"
    assert "White mates" in (puzzle["tree"][0].get("comment") or "")


def test_ingest_seed_then_dedupe(tmp_path):
    db = tmp_path / "puzzles.sqlite3"
    first = ingest_files([SEED], db_path=db, use_engine=False)
    assert first["accepted"] >= 15
    assert all(chess.Board(p["start_fen"]).turn == chess.WHITE for p in first["puzzles"])
    second = ingest_files([SEED], db_path=db, use_engine=False)
    assert second["accepted"] == 0
    assert len(second["duplicates"]) >= 15


def test_api_serves_db_when_present(tmp_path, monkeypatch):
    from relaxed.puzzles import clear_seed_cache

    clear_seed_cache()
    db = tmp_path / "puzzles.sqlite3"
    ingest_files([FIXTURES / "black_to_solve.json"], db_path=db, use_engine=False)
    monkeypatch.setattr("relaxed.db.DB_PATH", db)
    monkeypatch.setattr("relaxed.config.DB_PATH", db)
    client = TestClient(app)
    listed = client.get("/v1/puzzles").json()
    assert listed["count"] == 1
    assert listed["data"][0]["was_flipped"] is True
    assert fen_key(listed["data"][0]["start_fen"]).endswith("w -") or listed["data"][0]["start_fen"].split()[1] == "w"
    health = client.get("/health").json()
    assert health["source"] == "db"
    assert health["puzzle_count"] == 1


def test_api_falls_back_to_seed():
    from relaxed.puzzles import clear_seed_cache

    clear_seed_cache()
    client = TestClient(app)
    res = client.get("/v1/puzzles")
    assert res.status_code == 200
    assert res.json()["count"] >= 15
    assert client.get("/health").json()["source"] == "seed"
