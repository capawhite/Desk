"""Session cookie Secure flag follows COOKIE_SECURE / ENV=production."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_cookie_not_secure_by_default():
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    set_cookie = res.headers.get("set-cookie", "")
    if "grc_session" not in set_cookie:
        # Cookie only set when fresh; force new client without cookies.
        client2 = TestClient(app)
        res = client2.get("/health")
        set_cookie = res.headers.get("set-cookie", "")
    assert "grc_session" in set_cookie
    assert "Secure" not in set_cookie


def test_cookie_secure_when_flag_enabled(monkeypatch):
    monkeypatch.setattr("app.main.COOKIE_SECURE", True)
    client = TestClient(app)
    res = client.get("/health")
    set_cookie = res.headers.get("set-cookie", "")
    assert "grc_session" in set_cookie
    assert "Secure" in set_cookie
