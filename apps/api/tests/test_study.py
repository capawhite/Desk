"""Study due filtering, FSRS grade, and review→improve graduation."""

from datetime import datetime, timedelta, timezone

from starlette.requests import Request

from app.api.cards import CardCreateIn, CardPatchIn, create_card, patch_card
from app.api.stats import get_stats
from app.api.study import REVIEW_GRADUATE_AFTER, GradeIn, grade_card, list_due
from app.catalog import clear_sessions
from app.db import init_db
from app.scheduler import Grade
from app.store import delete_session_data

FEN = "8/8/8/8/8/8/8/4K2k w - - 0 1"


def _request(session_id: str) -> Request:
    request = Request({"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""})
    request.state.session_id = session_id
    return request


def test_list_due_filters_by_preferred_mode():
    init_db()
    clear_sessions()
    sid = "c" * 32
    delete_session_data(sid)
    req = _request(sid)

    review_card = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"], preferred_mode="review"),
        req,
    )
    improve_card = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f2"], preferred_mode="improve"),
        req,
    )

    review_ids = {c.id for c in list_due(req, mode="review", limit=2000).data}
    improve_ids = {c.id for c in list_due(req, mode="improve", limit=2000).data}
    all_ids = {c.id for c in list_due(req, mode="all", limit=2000).data}

    assert review_card.id in review_ids
    assert improve_card.id not in review_ids
    assert improve_card.id in improve_ids
    assert review_card.id not in improve_ids
    assert review_card.id in all_ids and improve_card.id in all_ids

    stats = get_stats(req)
    assert stats.due_review >= 1
    assert stats.due_improve >= 1


def test_grade_updates_due_and_graduates_to_improve():
    init_db()
    clear_sessions()
    sid = "d" * 32
    delete_session_data(sid)
    req = _request(sid)

    card = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"], preferred_mode="review"),
        req,
    )
    assert card.preferred_mode == "review"
    assert card.successful_reviews == 0

    first = grade_card(card.id, GradeIn(grade=Grade.got_it), req)
    assert first.successful_reviews == 1
    assert first.preferred_mode == "review"
    assert first.due_at is not None
    due1 = datetime.fromisoformat(first.due_at.replace("Z", "+00:00"))
    assert due1 > datetime.now(timezone.utc) - timedelta(seconds=5)

    second = grade_card(card.id, GradeIn(grade=Grade.got_it), req)
    assert second.successful_reviews == REVIEW_GRADUATE_AFTER
    assert second.preferred_mode == "improve"

    # Graduated card leaves the review due queue (also not due until later).
    review_ids = {c.id for c in list_due(req, mode="review", limit=2000).data}
    assert card.id not in review_ids

    missed = grade_card(card.id, GradeIn(grade=Grade.missed), req)
    assert missed.successful_reviews == 0
    assert missed.preferred_mode == "improve"  # graduation sticks; streak resets only


def test_patch_preferred_mode_affects_due_split():
    init_db()
    clear_sessions()
    sid = "e" * 32
    delete_session_data(sid)
    req = _request(sid)

    card = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        req,
    )
    before = get_stats(req).due_review
    patch_card(card.id, CardPatchIn(preferred_mode="improve"), req)
    after = get_stats(req)
    assert after.due_improve >= 1
    assert after.due_review <= before
