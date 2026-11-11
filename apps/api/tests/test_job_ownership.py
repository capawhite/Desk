"""Analyze jobs are scoped to the browser session that created them."""

from datetime import datetime, timezone

from fastapi import HTTPException
from starlette.requests import Request

from app.api.jobs import get_job, list_jobs
from app.catalog import clear_sessions
from app.db import SessionLocal, init_db
from app.models import Job
from app.store import delete_session_data, user_key


def _request(session_id: str) -> Request:
    request = Request({"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""})
    request.state.session_id = session_id
    return request


def _insert_job(session_id: str, job_id: str) -> None:
    with SessionLocal() as db:
        db.add(
            Job(
                id=job_id,
                user_id=user_key(session_id),
                username="tester",
                status="done",
                progress=1.0,
                message="ok",
                pgn_text="",
                created_at=datetime.now(timezone.utc),
            )
        )
        db.commit()


def test_jobs_are_scoped_to_session():
    init_db()
    clear_sessions()
    alice = "a" * 32
    bob = "b" * 32
    delete_session_data(alice)
    delete_session_data(bob)

    _insert_job(alice, "job_alice_only")
    _insert_job(bob, "job_bob_only")

    with SessionLocal() as db:
        alice_list = list_jobs(_request(alice), db)
        bob_list = list_jobs(_request(bob), db)
        alice_ids = {row.id for row in alice_list["data"]}
        bob_ids = {row.id for row in bob_list["data"]}
        assert "job_alice_only" in alice_ids
        assert "job_bob_only" not in alice_ids
        assert "job_bob_only" in bob_ids
        assert "job_alice_only" not in bob_ids

        owned = get_job("job_alice_only", _request(alice), db)
        assert owned.id == "job_alice_only"

        try:
            get_job("job_alice_only", _request(bob), db)
            assert False, "expected 404 for cross-session get"
        except HTTPException as exc:
            assert exc.status_code == 404
