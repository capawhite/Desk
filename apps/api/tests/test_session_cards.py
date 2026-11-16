"""Demo cards are shared. Cards a visitor creates stay in that browser session."""

from starlette.requests import Request

import pytest
from fastapi import HTTPException

from app.api.cards import CardCreateIn, CardPatchIn, create_card, delete_card, get_card, list_cards, patch_card
from app.api.study import list_due
from app.catalog import clear_sessions, known_pack_ids, set_pack
from app.db import init_db
from app.store import delete_session_data

FEN = "8/8/8/8/8/8/8/4K2k w - - 0 1"


def _request(session_id: str) -> Request:
    request = Request({"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""})
    request.state.session_id = session_id
    return request


def _is_curated_id(card_id: str) -> bool:
    return card_id.startswith("demo_") or card_id.startswith("wc1921_")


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
    assert all(_is_curated_id(card_id) for card_id in demo_ids)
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

    # Disabling every curated pack hides system cards for Alice only.
    for pack_id in known_pack_ids():
        set_pack(alice_sid, pack_id, False)
    alice_left = [card.id for card in list_cards(alice)["data"]]
    bob_left = [card.id for card in list_cards(bob)["data"]]
    assert all(not _is_curated_id(cid) for cid in alice_left)
    assert demo_id in bob_left
    assert created.id in alice_left

    for pack_id in known_pack_ids():
        set_pack(alice_sid, pack_id, True)
    # Prefer a Morphy card for the annotation clone check when present.
    morph_ids = [cid for cid in demo_ids if cid.startswith("demo_")]
    annotate_id = morph_ids[1] if len(morph_ids) > 1 else demo_ids[1]
    note = patch_card(annotate_id, CardPatchIn(annotation_text="only alice"), alice)
    assert note.annotation_text == "only alice"
    assert get_card(annotate_id, bob).annotation_text is None

    due_ids = [card.id for card in list_due(alice, limit=2000).data]
    assert annotate_id in due_ids
    assert created.id in due_ids
