"""Access tiers: resolution, soft caps, mocked PrestaShop login."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request

from app.api.cards import CardCreateIn, create_card
from app.catalog import clear_sessions
from app.db import SessionLocal, init_db
from app.entitlements import limits_for, tier_from_group_ids
from app.main import app
from app.models import Account, SessionAccount
from app.prestashop import PrestaShopAuthError, PrestaShopCustomer, clear_overrides, set_authenticate_override
from app.store import delete_session_data

FEN_OK = "8/8/8/8/8/8/8/4K2k w - - 0 1"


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


@pytest.fixture(autouse=True)
def _clean_ps_overrides():
    clear_overrides()
    yield
    clear_overrides()


def test_tier_from_group_ids(monkeypatch):
    monkeypatch.setattr("app.config.PRESTASHOP_MEMBER_GROUP_IDS", "3,7")
    assert tier_from_group_ids(None) == "registered"
    assert tier_from_group_ids(set()) == "registered"
    assert tier_from_group_ids({1, 2}) == "registered"
    assert tier_from_group_ids({3}) == "member"
    assert tier_from_group_ids({7, 9}) == "member"


def test_limits_for_starter_matrix(monkeypatch):
    monkeypatch.setattr("app.config.TIER_GUEST_MAX_CARDS", 20)
    monkeypatch.setattr("app.config.TIER_GUEST_IMPORTS_PER_DAY", 1)
    monkeypatch.setattr("app.config.TIER_REGISTERED_MAX_CARDS", 200)
    monkeypatch.setattr("app.config.TIER_REGISTERED_IMPORTS_PER_DAY", 5)
    monkeypatch.setattr("app.config.TIER_MEMBER_MAX_CARDS", 2000)
    monkeypatch.setattr("app.config.TIER_MEMBER_IMPORTS_PER_DAY", 20)
    assert limits_for("guest").personal_cards == 20
    assert limits_for("guest").imports_per_day == 1
    assert limits_for("registered").personal_cards == 200
    assert limits_for("registered").imports_per_day == 5
    assert limits_for("member").personal_cards == 2000
    assert limits_for("member").imports_per_day == 20


def test_guest_me_and_meta_expose_tier_limits(monkeypatch):
    monkeypatch.setattr("app.config.TIER_GUEST_MAX_CARDS", 20)
    monkeypatch.setattr("app.config.TIER_GUEST_IMPORTS_PER_DAY", 1)
    init_db()
    clear_sessions()
    _wipe_accounts()
    client = _client()
    me = client.get("/v1/auth/me")
    assert me.status_code == 200
    body = me.json()
    assert body["authenticated"] is False
    assert body["tier"] == "guest"
    assert body["limits"]["personal_cards"] == 20
    assert body["limits"]["imports_per_day"] == 1
    assert body["entitlements"]["member_bonuses"] is False

    meta = client.get("/v1/meta")
    assert meta.status_code == 200
    m = meta.json()
    assert m["tier"] == "guest"
    assert m["limits"]["personal_cards"] == 20
    assert m["entitlements"]["member_bonuses"] is False


def test_guest_card_cap_returns_429(monkeypatch):
    monkeypatch.setattr("app.config.TIER_GUEST_MAX_CARDS", 2)
    init_db()
    clear_sessions()
    _wipe_accounts()
    client = _client()
    client.get("/v1/auth/me")
    sid = client.cookies.get("grc_session")
    assert sid
    delete_session_data(sid)

    for i in range(2):
        create_card(
            CardCreateIn(fen=FEN_OK, played_line=["e1e2"], best_line=["e1f1"]),
            _request(sid),
        )
    res = client.post(
        "/v1/cards",
        json={"fen": FEN_OK, "played_line": ["e1e2"], "best_line": ["e1f1"]},
    )
    assert res.status_code == 429, res.text
    assert "Sign in" in res.json()["detail"]


def test_registered_higher_cap_allows_beyond_guest(monkeypatch):
    monkeypatch.setattr("app.config.TIER_GUEST_MAX_CARDS", 1)
    monkeypatch.setattr("app.config.TIER_REGISTERED_MAX_CARDS", 5)
    monkeypatch.setattr("app.config.PRESTASHOP_BASE_URL", "")
    init_db()
    clear_sessions()
    _wipe_accounts()
    client = _client()
    client.get("/v1/auth/me")
    reg = client.post(
        "/v1/auth/register",
        json={"email": "tiered@example.com", "password": "password1"},
    )
    assert reg.status_code == 200
    assert reg.json()["tier"] == "registered"
    assert reg.json()["limits"]["personal_cards"] == 5

    # Beyond guest (1) but under registered (5). Do not call delete_session_data —
    # that helper unlinks the account and would drop the session back to guest.
    for _ in range(3):
        res = client.post(
            "/v1/cards",
            json={"fen": FEN_OK, "played_line": ["e1e2"], "best_line": ["e1f1"]},
        )
        assert res.status_code == 200, res.text


def test_mocked_prestashop_login_sets_member(monkeypatch):
    monkeypatch.setattr("app.config.PRESTASHOP_BASE_URL", "https://shop.test")
    monkeypatch.setattr("app.config.PRESTASHOP_MEMBER_GROUP_IDS", "3")
    monkeypatch.setattr("app.config.TIER_MEMBER_MAX_CARDS", 2000)

    def _auth(email: str, password: str) -> PrestaShopCustomer:
        if password != "password1":
            raise PrestaShopAuthError("bad")
        return PrestaShopCustomer(
            customer_id="42",
            email=email,
            group_ids={3, 1},
        )

    set_authenticate_override(_auth)
    init_db()
    clear_sessions()
    _wipe_accounts()
    client = _client()
    client.get("/v1/auth/me")
    login = client.post(
        "/v1/auth/login",
        json={"email": "member@shop.test", "password": "password1"},
    )
    assert login.status_code == 200, login.text
    body = login.json()
    assert body["authenticated"] is True
    assert body["tier"] == "member"
    assert body["entitlements"]["member_bonuses"] is True
    assert body["limits"]["personal_cards"] == 2000
    assert body["email"] == "member@shop.test"

    with SessionLocal() as db:
        row = db.query(Account).filter_by(email="member@shop.test").one()
        assert row.prestashop_customer_id == "42"
        assert "3" in (row.prestashop_group_ids or "")


def test_mocked_prestashop_login_registered_without_member_group(monkeypatch):
    monkeypatch.setattr("app.config.PRESTASHOP_BASE_URL", "https://shop.test")
    monkeypatch.setattr("app.config.PRESTASHOP_MEMBER_GROUP_IDS", "3")

    set_authenticate_override(
        lambda email, password: PrestaShopCustomer(
            customer_id="99",
            email=email,
            group_ids={1},
        )
    )
    init_db()
    clear_sessions()
    _wipe_accounts()
    client = _client()
    client.get("/v1/auth/me")
    login = client.post(
        "/v1/auth/login",
        json={"email": "user@shop.test", "password": "password1"},
    )
    assert login.status_code == 200
    assert login.json()["tier"] == "registered"
    assert login.json()["entitlements"]["member_bonuses"] is False
