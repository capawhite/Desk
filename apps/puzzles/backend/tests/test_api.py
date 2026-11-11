from fastapi.testclient import TestClient

from relaxed.main import app

client = TestClient(app)


def test_health_ok():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["service"] == "relaxed"
    assert body["puzzle_count"] >= 15


def test_list_puzzles():
    res = client.get("/v1/puzzles")
    assert res.status_code == 200
    body = res.json()
    assert body["count"] == len(body["data"])
    assert body["count"] >= 15
    first = body["data"][0]
    assert "start_fen" in first
    assert "tree" in first
    assert first["start_fen"].split()[1] == "w"


def test_get_puzzle_and_theme_filter():
    listed = client.get("/v1/puzzles").json()["data"]
    puzzle_id = listed[0]["id"]
    detail = client.get(f"/v1/puzzles/{puzzle_id}")
    assert detail.status_code == 200
    assert detail.json()["id"] == puzzle_id

    mates = client.get("/v1/puzzles", params={"theme": "mate"})
    assert mates.status_code == 200
    assert mates.json()["count"] >= 1
    assert all("mate" in [t.lower() for t in p["themes"]] for p in mates.json()["data"])


def test_missing_puzzle():
    res = client.get("/v1/puzzles/does-not-exist")
    assert res.status_code == 404


def test_meta_lists_themes():
    res = client.get("/v1/meta")
    assert res.status_code == 200
    body = res.json()
    assert body["milestone"] == "M6"
    assert "mate" in body["themes"]
    assert body["rating"]["min"] <= body["rating"]["max"]
    assert isinstance(body.get("theme_counts"), dict)
    assert body["theme_counts"].get("mate", 0) >= 1
