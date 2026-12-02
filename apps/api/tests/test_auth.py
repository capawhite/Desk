"""Optional accounts: guest default, claim/merge, logout isolation."""

from __future__ import annotations

from fastapi.testclient import TestClient
from starlette.requests import Request

from app.api.cards import CardCreateIn, create_card, list_cards
from app.auth_passwords import MAX_PASSWORD_BYTES, MIN_PASSWORD_LEN
from app.auth_store import account_key, guest_key
from app.catalog import clear_sessions, get_card
from app.db import SessionLocal, init_db
from app.main import app
from app.models import Account, SessionAccount
from app.store import delete_session_data, user_key

FEN = "8/8/8/8/8/8/8/4K2k w - - 0 1"


def _client() -> TestClient:
    return TestClient(app)


def _request(session_id: str) -> Request:
    request = Request(
        {"type": "http", "headers": [], "method": "GET", "path": "/", "query_string": b""}
    )
    request.state.session_id = session_id
    return request


def _wipe_accounts() -> None:
    with SessionLocal() as db:
        db.query(SessionAccount).delete()
        db.query(Account).delete()
        db.commit()


def test_guest_create_card_without_auth():
    init_db()
    clear_sessions()
    _wipe_accounts()
    sid = "e" * 32
    delete_session_data(sid)
    created = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        _request(sid),
    )
    assert user_key(sid) == guest_key(sid)
    stored = get_card(sid, created.id)
    assert stored is not None
    assert stored.user_id == guest_key(sid)
    ids = [c.id for c in list_cards(_request(sid))["data"]]
    assert created.id in ids


def test_register_claims_guest_cards():
    init_db()
    clear_sessions()
    _wipe_accounts()
    client = _client()
    # Establish guest cookie + card via API helpers using same cookie jar.
    me = client.get("/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["authenticated"] is False
    sid = client.cookies.get("grc_session")
    assert sid and len(sid) == 32

    created = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        _request(sid),
    )
    before = get_card(sid, created.id)
    assert before is not None
    assert before.user_id.startswith("s:")

    reg = client.post(
        "/v1/auth/register",
        json={"email": "player@example.com", "password": "password1"},
    )
    assert reg.status_code == 200, reg.text
    body = reg.json()
    assert body["authenticated"] is True
    assert body["email"] == "player@example.com"
    assert body["user_id"].startswith("u:")

    new_sid = client.cookies.get("grc_session")
    assert new_sid and new_sid != sid
    assert user_key(new_sid) == body["user_id"]
    after = get_card(new_sid, created.id)
    assert after is not None
    assert after.user_id == body["user_id"]
    ids = [c.id for c in list_cards(_request(new_sid))["data"]]
    assert created.id in ids


def test_login_on_new_session_restores_and_logout_isolates():
    init_db()
    clear_sessions()
    _wipe_accounts()

    a = _client()
    a.get("/v1/auth/me")
    sid_a = a.cookies.get("grc_session")
    create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        _request(sid_a),
    )
    reg = a.post(
        "/v1/auth/register",
        json={"email": "sync@example.com", "password": "password1"},
    )
    assert reg.status_code == 200
    sid_a = a.cookies.get("grc_session")
    # Personal API cards only (exclude curated pack ids shared across guests).
    card_ids = {
        c.id for c in list_cards(_request(sid_a))["data"] if str(c.id).startswith("card_")
    }
    assert card_ids

    # Fresh browser (new guest) cannot see account cards.
    b = _client()
    b.get("/v1/auth/me")
    sid_b = b.cookies.get("grc_session")
    guest_ids = {
        c.id for c in list_cards(_request(sid_b))["data"] if str(c.id).startswith("card_")
    }
    assert card_ids.isdisjoint(guest_ids)

    login = b.post(
        "/v1/auth/login",
        json={"email": "sync@example.com", "password": "password1"},
    )
    assert login.status_code == 200
    sid_b2 = b.cookies.get("grc_session")
    assert sid_b2 and sid_b2 != sid_b
    restored = {
        c.id for c in list_cards(_request(sid_b2))["data"] if str(c.id).startswith("card_")
    }
    assert card_ids <= restored

    out = b.post("/v1/auth/logout")
    assert out.status_code == 200
    assert out.json()["authenticated"] is False
    new_sid = b.cookies.get("grc_session")
    assert new_sid and new_sid != sid_b2
    after = {
        c.id for c in list_cards(_request(new_sid))["data"] if str(c.id).startswith("card_")
    }
    assert card_ids.isdisjoint(after)


def test_login_merges_guest_card_into_existing_account():
    init_db()
    clear_sessions()
    _wipe_accounts()

    a = _client()
    a.get("/v1/auth/me")
    sid_a = a.cookies.get("grc_session")
    first = create_card(
        CardCreateIn(fen=FEN, played_line=["e1e2"], best_line=["e1f1"]),
        _request(sid_a),
    )
    assert (
        a.post(
            "/v1/auth/register",
            json={"email": "merge@example.com", "password": "password1"},
        ).status_code
        == 200
    )

    b = _client()
    b.get("/v1/auth/me")
    sid_b = b.cookies.get("grc_session")
    second = create_card(
        CardCreateIn(fen=FEN, played_line=["e1f1"], best_line=["e1e2"]),
        _request(sid_b),
    )
    guest_card = get_card(sid_b, second.id)
    assert guest_card is not None
    assert guest_card.user_id == guest_key(sid_b)

    assert (
        b.post(
            "/v1/auth/login",
            json={"email": "merge@example.com", "password": "password1"},
        ).status_code
        == 200
    )
    sid_b = b.cookies.get("grc_session")
    ids = {c.id for c in list_cards(_request(sid_b))["data"]}
    assert first.id in ids
    assert second.id in ids
    uid = user_key(sid_b)
    assert uid.startswith("u:")
    assert uid == account_key(uid.removeprefix("u:"))
    merged = get_card(sid_b, second.id)
    assert merged is not None
    assert merged.user_id == uid


def test_password_max_length_422():
    init_db()
    clear_sessions()
    _wipe_accounts()
    client = _client()
    client.get("/v1/auth/me")
    too_long = "x" * (MAX_PASSWORD_BYTES + 1)
    res = client.post(
        "/v1/auth/register",
        json={"email": "long@example.com", "password": too_long},
    )
    assert res.status_code == 422

    ok = client.post(
        "/v1/auth/register",
        json={"email": "ok72@example.com", "password": "y" * MAX_PASSWORD_BYTES},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["authenticated"] is True
    assert MIN_PASSWORD_LEN <= MAX_PASSWORD_BYTES
