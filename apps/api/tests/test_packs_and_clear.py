from starlette.requests import Request

from app.api.cards import CardCreateIn, clear_personal_cards, create_card, list_cards
from app.api.packs import list_packs, patch_pack, PackPatchIn
from app.catalog import clear_sessions
from app.db import init_db
from app.store import delete_session_data

FEN = "8/8/8/8/8/8/8/4K2k w - - 0 1"


def _request(session_id: str) -> Request:
    request = Request({"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""})
    request.state.session_id = session_id
    return request


def test_morphy_pack_default_on_and_clear_is_personal_only():
    init_db()
    clear_sessions()
    sid = "c" * 32
    delete_session_data(sid)
    req = _request(sid)

    packs = list_packs(req)
    by_id = {p["id"]: p for p in packs["data"]}
    assert "morphy" in by_id
    morph = by_id["morphy"]
    assert morph["enabled"] is True
    assert morph["card_count"] > 0
    assert "wc1921" in by_id

    before = list_cards(req)
    demo_n = sum(1 for c in before["data"] if c.source == "demo")
    assert demo_n > 0

    created = create_card(CardCreateIn(fen=FEN, best_line=["e1f1"]), req)
    mid = list_cards(req)
    assert any(c.id == created.id for c in mid["data"])

    cleared = clear_personal_cards(req)
    assert cleared["deleted"] >= 1
    assert cleared["personal_remaining"] == 0

    after = list_cards(req)
    assert all(c.source == "demo" for c in after["data"])
    assert not any(c.id == created.id for c in after["data"])

    for pack_id in by_id:
        patch_pack(pack_id, PackPatchIn(enabled=False), req)
    assert all(not p["enabled"] for p in list_packs(req)["data"])
    assert list_cards(req)["data"] == []
