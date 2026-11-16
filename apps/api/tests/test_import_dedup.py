"""Re-importing the same games should not create duplicate cards."""

from datetime import datetime, timezone

from starlette.requests import Request

from app.api.cards import list_cards
from app.catalog import clear_sessions, remember
from app.db import SessionLocal, init_db
from app.game_identity import is_usable_game_id
from app.models import Card, Job
from app.pipeline.analyze_job import game_id_for, run_analyze_job
from app.pipeline.ingest import parse_pgn_for_player
from app.store import delete_session_data, known_game_ids

FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

PGN = """
[Event "Test"]
[Site "https://lichess.org/AbCdEfGh"]
[Date "2024.01.01"]
[White "alice"]
[Black "bob"]
[Result "1-0"]
[UTCDate "2024.01.01"]
[UTCTime "12:00:00"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0
"""

CHESSCOM_A = """
[Event "Live Chess"]
[Site "Chess.com"]
[Date "2024.06.01"]
[White "alice"]
[Black "bob"]
[Result "1-0"]
[UTCDate "2024.06.01"]
[UTCTime "10:00:00"]
[Link "https://www.chess.com/game/live/111111111"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0
"""

CHESSCOM_B = """
[Event "Live Chess"]
[Site "Chess.com"]
[Date "2024.06.02"]
[White "alice"]
[Black "carol"]
[Result "0-1"]
[UTCDate "2024.06.02"]
[UTCTime "11:00:00"]
[Link "https://www.chess.com/game/live/222222222"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 0-1
"""


def _request(session_id: str) -> Request:
    request = Request(
        {"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""}
    )
    request.state.session_id = session_id
    return request


def test_game_id_prefers_site_url():
    ingest = parse_pgn_for_player(PGN, "alice")
    assert len(ingest.games) == 1
    assert game_id_for(ingest.games[0]) == "https://lichess.org/AbCdEfGh"


def test_chesscom_game_id_uses_link_not_bare_site():
    a = parse_pgn_for_player(CHESSCOM_A, "alice")
    b = parse_pgn_for_player(CHESSCOM_B, "alice")
    assert len(a.games) == 1 and len(b.games) == 1
    id_a = game_id_for(a.games[0])
    id_b = game_id_for(b.games[0])
    assert id_a == "https://www.chess.com/game/live/111111111"
    assert id_b == "https://www.chess.com/game/live/222222222"
    assert id_a != id_b
    assert not is_usable_game_id("Chess.com")


def test_known_game_ids_ignores_bare_chesscom_site():
    init_db()
    clear_sessions()
    sid = "e" * 32
    delete_session_data(sid)
    seed = Card(
        id="card_seed_bare_site",
        user_id=f"s:{sid}",
        deck_id="deck_inbox",
        source="auto",
        game_id="Chess.com",
        fen=FEN,
        side_to_move="w",
        played_line_json='["e2e4"]',
        best_line_json='["e2e4"]',
        ply=0,
        move_number=1,
        due_at=datetime.now(timezone.utc),
        preferred_mode="review",
        interval_days=0.0,
        created_at=datetime.now(timezone.utc),
    )
    remember(sid, seed)
    assert "Chess.com" not in known_game_ids(sid)


def test_second_import_skips_already_imported_games():
    init_db()
    clear_sessions()
    sid = "d" * 32
    delete_session_data(sid)

    # Seed a personal card already tied to this Lichess game.
    seed = Card(
        id="card_seed_import01",
        user_id=f"s:{sid}",
        deck_id="deck_inbox",
        source="auto",
        game_id="https://lichess.org/AbCdEfGh",
        fen=FEN,
        side_to_move="w",
        played_line_json='["e2e4"]',
        best_line_json='["e2e4"]',
        ply=0,
        move_number=1,
        due_at=datetime.now(timezone.utc),
        preferred_mode="review",
        interval_days=0.0,
        created_at=datetime.now(timezone.utc),
    )
    remember(sid, seed)
    assert "https://lichess.org/AbCdEfGh" in known_game_ids(sid)

    before = {c.id for c in list_cards(_request(sid))["data"]}

    with SessionLocal() as db:
        job = Job(
            id="job_dedup_test01",
            status="queued",
            username="alice",
            pgn_text=PGN,
            user_id=f"s:{sid}",
            created_at=datetime.now(timezone.utc),
        )
        db.add(job)
        db.commit()

    run_analyze_job("job_dedup_test01", session_id=sid)

    with SessionLocal() as db:
        job = db.get(Job, "job_dedup_test01")
        assert job is not None
        assert job.status == "completed"
        assert job.games_matched == 0
        assert job.games_skipped >= 1
        assert "already" in (job.message or "").lower()
        result = job.result_json or "{}"
        assert "already_imported" in result or "games_already_imported" in result

    after = {c.id for c in list_cards(_request(sid))["data"]}
    assert after == before


def test_chesscom_reimport_skips_known_link_keeps_new_game():
    """10-then-30 style: shared Site \"Chess.com\", distinct Links — only A is skipped."""
    init_db()
    clear_sessions()
    sid = "f" * 32
    delete_session_data(sid)

    seed = Card(
        id="card_seed_chesscom_a",
        user_id=f"s:{sid}",
        deck_id="deck_inbox",
        source="auto",
        game_id="https://www.chess.com/game/live/111111111",
        fen=FEN,
        side_to_move="w",
        played_line_json='["e2e4"]',
        best_line_json='["e2e4"]',
        ply=0,
        move_number=1,
        due_at=datetime.now(timezone.utc),
        preferred_mode="review",
        interval_days=0.0,
        created_at=datetime.now(timezone.utc),
    )
    remember(sid, seed)
    known = known_game_ids(sid)
    assert "https://www.chess.com/game/live/111111111" in known

    combined = CHESSCOM_A.strip() + "\n\n" + CHESSCOM_B.strip() + "\n"
    ingest = parse_pgn_for_player(combined, "alice")
    assert len(ingest.games) == 2

    # Legacy bug: both would share game_id \"Chess.com\" and both skip.
    # Fixed: only the known Link is skipped; the other game stays new.
    skipped = [g for g in ingest.games if game_id_for(g) in known]
    new_games = [g for g in ingest.games if game_id_for(g) not in known]
    assert len(skipped) == 1
    assert game_id_for(skipped[0]) == "https://www.chess.com/game/live/111111111"
    assert len(new_games) == 1
    assert game_id_for(new_games[0]) == "https://www.chess.com/game/live/222222222"


def test_legacy_bare_chesscom_site_does_not_block_all_games():
    """Cards stamped game_id=Chess.com must not make every Chess.com game look imported."""
    init_db()
    clear_sessions()
    sid = "a" * 32
    delete_session_data(sid)

    seed = Card(
        id="card_seed_legacy_site",
        user_id=f"s:{sid}",
        deck_id="deck_inbox",
        source="auto",
        game_id="Chess.com",
        fen=FEN,
        side_to_move="w",
        played_line_json='["e2e4"]',
        best_line_json='["e2e4"]',
        ply=0,
        move_number=1,
        due_at=datetime.now(timezone.utc),
        preferred_mode="review",
        interval_days=0.0,
        created_at=datetime.now(timezone.utc),
    )
    remember(sid, seed)
    known = known_game_ids(sid)
    ingest = parse_pgn_for_player(CHESSCOM_A.strip() + "\n\n" + CHESSCOM_B.strip() + "\n", "alice")
    new_games = [g for g in ingest.games if game_id_for(g) in known]
    assert new_games == []
    assert len(ingest.games) == 2
    assert all(game_id_for(g) not in known for g in ingest.games)
