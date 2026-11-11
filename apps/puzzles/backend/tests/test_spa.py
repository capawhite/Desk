from pathlib import Path

from fastapi.responses import FileResponse
from fastapi.testclient import TestClient

from relaxed.main import app
from relaxed.spa import spa_response

client = TestClient(app)


def test_root_without_build_is_honest(monkeypatch, tmp_path):
    monkeypatch.setenv("WEB_DIST", str(tmp_path / "missing"))
    res = client.get("/")
    assert res.status_code == 200
    assert res.json()["ui"] == "not built"


def test_spa_serves_index_and_assets(monkeypatch, tmp_path):
    (tmp_path / "index.html").write_text("<!doctype html><title>Relaxed</title>", encoding="utf-8")
    assets = tmp_path / "assets"
    assets.mkdir()
    (assets / "app.js").write_text("window.relaxed=1", encoding="utf-8")
    engine = tmp_path / "engine"
    engine.mkdir()
    (engine / "stockfish.wasm").write_bytes(b"\x00asm")
    monkeypatch.setenv("WEB_DIST", str(tmp_path))

    home = client.get("/")
    assert home.status_code == 200
    assert "Relaxed" in home.text
    assert home.headers["content-type"].startswith("text/html")
    assert home.headers.get("cache-control") == "no-cache"

    settings = client.get("/settings")
    assert settings.status_code == 200
    assert "Relaxed" in settings.text
    assert settings.headers.get("cache-control") == "no-cache"

    js = client.get("/assets/app.js")
    assert js.status_code == 200
    assert js.text == "window.relaxed=1"
    assert "immutable" in js.headers.get("cache-control", "")

    wasm = client.get("/engine/stockfish.wasm")
    assert wasm.status_code == 200
    assert wasm.headers["content-type"].startswith("application/wasm")


def test_spa_does_not_shadow_api(monkeypatch, tmp_path):
    (tmp_path / "index.html").write_text("<html>ui</html>", encoding="utf-8")
    monkeypatch.setenv("WEB_DIST", str(tmp_path))
    meta = client.get("/v1/meta")
    assert meta.status_code == 200
    assert meta.json()["milestone"] == "M6"
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["service"] == "relaxed"


def test_spa_rejects_path_escape(monkeypatch, tmp_path):
    (tmp_path / "index.html").write_text("ok", encoding="utf-8")
    monkeypatch.setenv("WEB_DIST", str(tmp_path))
    outside = tmp_path.parent / "secret.txt"
    outside.write_text("nope", encoding="utf-8")
    response = spa_response("../secret.txt")
    assert isinstance(response, FileResponse)
    assert Path(response.path).resolve() == (tmp_path / "index.html").resolve()
