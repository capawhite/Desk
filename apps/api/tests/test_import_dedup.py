"""Re-importing the same games should not create duplicate cards."""

from datetime import datetime, timezone

from starlette.requests import Request

from app.api.cards import list_cards
from app.catalog import clear_sessions, remember
from app.db import init_db
from app.models import Card, Job
from app.pipeline.analyze_job import game_id_for, run_analyze_job
from app.pipeline.ingest import parse_pgn_for_player
from app.store import delete_session_data, known_game_ids
from app.db import SessionLocal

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
