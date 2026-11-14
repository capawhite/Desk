"""Demo cards are shared. Cards a visitor creates stay in that browser session."""

from starlette.requests import Request

import pytest
from fastapi import HTTPException

from app.api.cards import CardCreateIn, CardPatchIn, create_card, delete_card, get_card, list_cards, patch_card
from app.api.study import list_due
from app.catalog import clear_sessions, set_morphy_pack
from app.db import init_db
from app.store import delete_session_data

FEN = "8/8/8/8/8/8/8/4K2k w - - 0 1"


def _request(session_id: str) -> Request:
    request = Request({"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""})
    request.state.session_id = session_id
    return request


def test_demo_cards_are_shared_and_created_cards_stay_in_the_session():
    init_db()
    clear_sessions()
    alice_sid = "a" * 32
    bob_sid = "b" * 32
    delete_session_data(alice_sid)
    delete_session_data(bob_sid)
    alice = _request(alice_sid)
    bob = _request(bob_sid)

    alice_cards = list_cards(alice)
    bob_cards = list_cards(bob)
    demo_ids = [card.id for card in alice_cards["data"]]
    assert demo_ids
    assert all(card_id.startswith("demo_") for card_id in demo_ids)
    assert [card.id for card in bob_cards["data"]] == demo_ids

    created = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        alice,
    )
    assert created.id not in demo_ids

    alice_again = [card.id for card in list_cards(alice)["data"]]
    bob_again = [card.id for card in list_cards(bob)["data"]]
    assert created.id in alice_again
    assert created.id not in bob_again
    assert bob_again == demo_ids

    demo_id = demo_ids[0]
    with pytest.raises(HTTPException) as exc:
        delete_card(demo_id, alice)
    assert exc.value.status_code == 400

    # Disabling the Morphy pack hides all curated cards for Alice only.
    set_morphy_pack(alice_sid, False)
    alice_left = [card.id for card in list_cards(alice)["data"]]
    bob_left = [card.id for card in list_cards(bob)["data"]]
    assert all(not cid.startswith("demo_") for cid in alice_left)
    assert demo_id in bob_left
    assert created.id in alice_left

    set_morphy_pack(alice_sid, True)
    note = patch_card(demo_ids[1], CardPatchIn(annotation_text="only alice"), alice)
    assert note.annotation_text == "only alice"
    assert get_card(demo_ids[1], bob).annotation_text is None

    due_ids = [card.id for card in list_due(alice, limit=2000).data]
    assert demo_ids[1] in due_ids
    assert created.id in due_ids
