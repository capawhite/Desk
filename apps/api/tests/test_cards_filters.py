"""Cards list supports phase, ownership, and player server-side filters."""

from __future__ import annotations

from starlette.requests import Request

from app.api.cards import CardCreateIn, create_card, list_card_players, list_cards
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


def test_list_cards_player_matches_white_or_black_case_insensitive():
    init_db()
    clear_sessions()
    sid = "e" * 32
    delete_session_data(sid)
    req = _request(sid)
    as_white = create_card(
        CardCreateIn(
            fen=FEN,
            played_line=["e1e2"],
            best_line=["e1f1"],
            white="Alice",
            black="Bob",
        ),
        req,
    )
    as_black = create_card(
        CardCreateIn(
            fen=FEN,
            played_line=["e1e2"],
            best_line=["e1f1"],
            white="Carol",
            black="alice",
        ),
        req,
    )
    other = create_card(
        CardCreateIn(
            fen=FEN,
            played_line=["e1e2"],
            best_line=["e1f1"],
            white="Dave",
            black="Eve",
        ),
        req,
    )
    matched = {c.id for c in list_cards(req, player="ALICE")["data"]}
    assert as_white.id in matched
    assert as_black.id in matched
    assert other.id not in matched


def test_list_card_players_requires_min_count_and_skips_blanks():
    init_db()
    clear_sessions()
    sid = "f" * 32
    delete_session_data(sid)
    req = _request(sid)
    for i in range(5):
        create_card(
            CardCreateIn(
                fen=FEN,
                played_line=["e1e2"],
                best_line=["e1f1"],
                white="Morphy" if i % 2 == 0 else "Opponent",
                black="Opponent" if i % 2 == 0 else "Morphy",
            ),
            req,
        )
    create_card(
        CardCreateIn(
            fen=FEN,
            played_line=["e1e2"],
            best_line=["e1f1"],
            white="Solo",
            black="  ",
        ),
        req,
    )
    create_card(
        CardCreateIn(
            fen=FEN,
            played_line=["e1e2"],
            best_line=["e1f1"],
            white="",
            black="Nobody",
        ),
        req,
    )

    facets = list_card_players(req, min_count=5, ownership="mine")["data"]
    names = {row["name"]: row["count"] for row in facets}
    assert names.get("Morphy") == 5
    assert names.get("Opponent") == 5
    assert "Solo" not in names
    assert "Nobody" not in names

    under = list_card_players(req, min_count=6, ownership="mine")["data"]
    assert under == []
