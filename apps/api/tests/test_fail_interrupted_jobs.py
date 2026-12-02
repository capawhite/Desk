"""Restart recovery: queued/running import jobs become failed."""

from __future__ import annotations

from datetime import datetime, timezone

from app.api.jobs import fail_interrupted_jobs
from app.db import SessionLocal, init_db
from app.models import Job


def test_fail_interrupted_jobs_marks_queued_and_running():
    init_db()
    with SessionLocal() as db:
        db.query(Job).delete()
        db.add(
            Job(
                id="job_queued_test",
                user_id="s:test",
                username="Tester",
                status="queued",
                message="Queued…",
                pgn_text="*",
            )
        )
        db.add(
            Job(
                id="job_running_test",
                user_id="s:test",
                username="Tester",
                status="running",
                message="Analyzing…",
                pgn_text="*",
            )
        )
        db.add(
            Job(
                id="job_done_test",
                user_id="s:test",
                username="Tester",
                status="done",
                message="Done",
                pgn_text="*",
                finished_at=datetime.now(timezone.utc),
            )
        )
        db.commit()

    assert fail_interrupted_jobs() == 2

    with SessionLocal() as db:
        queued = db.get(Job, "job_queued_test")
        running = db.get(Job, "job_running_test")
        done = db.get(Job, "job_done_test")
        assert queued is not None and queued.status == "failed"
        assert running is not None and running.status == "failed"
        assert "restart" in (queued.error or "").lower()
        assert done is not None and done.status == "done"
