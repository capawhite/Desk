"""Personal cards survive a process-local catalog clear when DB has them."""

from starlette.requests import Request

from app.api.cards import CardCreateIn, create_card, list_cards
from app.catalog import clear_sessions
from app.db import init_db
from app.store import delete_session_data, personal_card_count

FEN = "8/8/8/8/8/8/8/4K2k w - - 0 1"


def _request(session_id: str) -> Request:
    request = Request({"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""})
    request.state.session_id = session_id
    return request


def test_personal_cards_reload_from_db_after_clear_sessions():
    init_db()
    sid = "c" * 32
    delete_session_data(sid)
    clear_sessions()

    created = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        _request(sid),
    )
    assert personal_card_count(sid) == 1

    clear_sessions()
    again = [card.id for card in list_cards(_request(sid))["data"]]
    assert created.id in again
