"""Cards list supports phase and ownership server-side filters."""

from __future__ import annotations

from starlette.requests import Request

from app.api.cards import CardCreateIn, create_card, list_cards
from app.catalog import clear_sessions
from app.db import init_db
from app.store import delete_session_data

FEN = "8/8/8/8/8/8/8/4K2k w - - 0 1"


def _request(session_id: str) -> Request:
    request = Request(
        {"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""}
    )
    request.state.session_id = session_id
    return request


def test_list_cards_ownership_mine_excludes_nothing_when_no_demos():
    init_db()
    clear_sessions()
    sid = "d" * 32
    delete_session_data(sid)
    req = _request(sid)
    created = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"], tags=["fork", "middlegame"]),
        req,
    )
    mine = list_cards(req, ownership="mine")
    assert any(c.id == created.id for c in mine["data"])
    curated = list_cards(req, ownership="curated")
    assert not any(c.id == created.id for c in curated["data"])
    tagged = list_cards(req, tag="fork")
    assert any(c.id == created.id for c in tagged["data"])
    phased = list_cards(req, phase="middlegame")
    assert any(c.id == created.id for c in phased["data"])
