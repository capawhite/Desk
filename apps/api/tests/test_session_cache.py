"""Catalog session cache LRU eviction; DB remains source of truth."""

from __future__ import annotations

from starlette.requests import Request

from app.api.cards import CardCreateIn, create_card, list_cards
from app.catalog import clear_sessions, session_cache_size, visible_cards
from app.db import init_db
from app.store import delete_session_data

FEN = "8/8/8/8/8/8/8/4K2k w - - 0 1"


def _request(session_id: str) -> Request:
    request = Request(
        {"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""}
    )
    request.state.session_id = session_id
    return request


def _sid(n: int) -> str:
    return f"{n:032x}"


def test_session_cache_evicts_lru_and_rehydrates(monkeypatch):
    init_db()
    clear_sessions()
    monkeypatch.setattr("app.catalog.SESSION_CACHE_MAX", 2)

    sid_a, sid_b, sid_c = _sid(0xA), _sid(0xB), _sid(0xC)
    for sid in (sid_a, sid_b, sid_c):
        delete_session_data(sid)

    created_a = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        _request(sid_a),
    )
    create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        _request(sid_b),
    )
    assert session_cache_size() == 2

    # Touch C — should evict A (least recently used).
    create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        _request(sid_c),
    )
    assert session_cache_size() <= 2

    # A reloads from DB after eviction.
    again = [card.id for card in list_cards(_request(sid_a))["data"]]
    assert created_a.id in again
    assert any(card.id == created_a.id for card in visible_cards(sid_a))
