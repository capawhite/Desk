"""Correspondence chess: create, claim, moves, auth, images."""

from __future__ import annotations

import chess
from fastapi.testclient import TestClient

from app.db import SessionLocal, init_db
from app.main import app


def _client() -> TestClient:
    init_db()
    return TestClient(app)


def _create(client: TestClient, **kwargs):
    body = {"color": "white", "myName": "Alice", "opponentName": "Bob", **kwargs}
    res = client.post("/v1/play/games", json=body)
    assert res.status_code == 200, res.text
    return res.json()


def test_create_claim_and_move_roundtrip():
    client = _client()
    created = _create(client)
    game = created["game"]
    assert game["status"] == "waiting_opponent"
    assert game["yourSeat"] == "w"
    assert game["canMove"] is False
    assert "inviteUrl" in created
    assert "seatToken" in created
    assert "token" not in game
    assert "Token" not in str(game.keys())

    invite = created["inviteToken"]
    # Second client = Bob (no creator cookie)
    bob = TestClient(app)
    claim = bob.post(
        f"/v1/play/games/{game['id']}/claim",
        json={"inviteToken": invite, "name": "Bob"},
    )
    assert claim.status_code == 200, claim.text
    claimed = claim.json()
    assert claimed["seat"] == "b"
    assert claimed["game"]["status"] == "active"
    assert claimed["game"]["blackName"] == "Bob"

    # Double claim rejected
    again = bob.post(
        f"/v1/play/games/{game['id']}/claim",
        json={"inviteToken": invite, "name": "Eve"},
    )
    assert again.status_code == 409

    # Alice moves e2e4 (cookie from create still on client)
    move = client.post(
        f"/v1/play/games/{game['id']}/moves",
        json={"uci": "e2e4", "version": claimed["game"]["version"]},
    )
    assert move.status_code == 200, move.text
    body = move.json()
    assert body["created"] is True
    assert body["move"]["uci"] == "e2e4"
    assert body["move"]["san"] == "e4"
    assert body["game"]["ply"] == 1
    assert body["game"]["sideToMove"] == "b"
    assert "shareUrl" in body["move"]
    assert body["move"]["imageUrl"].endswith("/m/1.png")

    # Bob cannot move with Alice's version if wrong seat — use bob client
    # After Alice moved, version increased; Bob can move
    g = bob.get(f"/v1/play/games/{game['id']}").json()
    assert g["yourSeat"] == "b"
    assert g["canMove"] is True
    bob_move = bob.post(
        f"/v1/play/games/{game['id']}/moves",
        json={"uci": "e7e5", "version": g["version"]},
    )
    assert bob_move.status_code == 200, bob_move.text


def test_wrong_turn_and_illegal_and_unauthorized():
    client = _client()
    created = _create(client, color="white")
    game_id = created["game"]["id"]
    invite = created["inviteToken"]
    version = created["game"]["version"]

    bob = TestClient(app)
    bob.post(f"/v1/play/games/{game_id}/claim", json={"inviteToken": invite, "name": "Bob"})
    # Refresh version after claim
    g = client.get(f"/v1/play/games/{game_id}").json()
    version = g["version"]

    # Stranger cannot move
    stranger = TestClient(app)
    res = stranger.post(
        f"/v1/play/games/{game_id}/moves",
        json={"uci": "e2e4", "version": version},
    )
    assert res.status_code == 401

    # Bob cannot move on white's turn
    res = bob.post(
        f"/v1/play/games/{game_id}/moves",
        json={"uci": "e7e5", "version": version},
    )
    assert res.status_code == 403

    # Illegal move
    res = client.post(
        f"/v1/play/games/{game_id}/moves",
        json={"uci": "e2e5", "version": version},
    )
    assert res.status_code == 400


def test_idempotent_retry_same_move():
    client = _client()
    created = _create(client, color="white")
    game_id = created["game"]["id"]
    bob = TestClient(app)
    bob.post(
        f"/v1/play/games/{game_id}/claim",
        json={"inviteToken": created["inviteToken"], "name": "Bob"},
    )
    g = client.get(f"/v1/play/games/{game_id}").json()
    v = g["version"]
    first = client.post(
        f"/v1/play/games/{game_id}/moves",
        json={"uci": "e2e4", "version": v},
    )
    assert first.status_code == 200
    assert first.json()["created"] is True
    # Retry with old version + same UCI
    second = client.post(
        f"/v1/play/games/{game_id}/moves",
        json={"uci": "e2e4", "version": v},
    )
    assert second.status_code == 200
    assert second.json()["created"] is False
    assert second.json()["game"]["ply"] == 1


def test_castling_en_passant_promotion_and_checkmate():
    init_db()
    db = SessionLocal()
    try:
        from app.play import service

        def _setup(fen: str):
            created = service.create_game(db, color="white", white_name="W", black_name="B")
            service.claim_invite(
                db, game_id=created.game.id, invite_token=created.invite_token, name="B"
            )
            game = service.get_game(db, created.game.id)
            game.start_fen = fen
            game.fen = fen
            game.ply = 0
            game.status = "active"
            db.commit()
            db.refresh(game)
            return game

        # Castling
        game = _setup("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")
        _g, m, _ = service.apply_move(
            db, game_id=game.id, uci="e1g1", version=game.version, seat="w"
        )
        assert m.san in ("O-O", "0-0")

        # En passant
        game2 = _setup("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2")
        _g2, m2, _ = service.apply_move(
            db, game_id=game2.id, uci="e5d6", version=game2.version, seat="w"
        )
        assert "d6" in m2.san or m2.uci == "e5d6"

        # Promotion auto-queen
        game3 = _setup("8/4P3/8/8/8/8/8/4K2k w - - 0 1")
        _g3, m3, _ = service.apply_move(
            db, game_id=game3.id, uci="e7e8", version=game3.version, seat="w"
        )
        assert m3.uci == "e7e8q"

        # Scholar's mate
        created4 = service.create_game(db, color="white")
        service.claim_invite(
            db, game_id=created4.game.id, invite_token=created4.invite_token, name="B"
        )
        seq = ["e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g8f6", "h5f7"]
        game4 = service.get_game(db, created4.game.id)
        seats = ["w", "b", "w", "b", "w", "b", "w"]
        for uci, seat in zip(seq, seats):
            game4 = service.get_game(db, created4.game.id)
            service.apply_move(
                db, game_id=game4.id, uci=uci, version=game4.version, seat=seat  # type: ignore[arg-type]
            )
        game4 = service.get_game(db, created4.game.id)
        assert game4.status == "checkmate"
        assert game4.result == "1-0"
        board = chess.Board(game4.fen)
        assert board.is_checkmate()
    finally:
        db.close()


def test_public_get_has_no_secrets_and_image_ok():
    client = _client()
    created = _create(client)
    game_id = created["game"]["id"]
    bob = TestClient(app)
    bob.post(
        f"/v1/play/games/{game_id}/claim",
        json={"inviteToken": created["inviteToken"], "name": "Bob"},
    )
    g = client.get(f"/v1/play/games/{game_id}").json()
    client.post(
        f"/v1/play/games/{game_id}/moves",
        json={"uci": "e2e4", "version": g["version"]},
    )

    public = TestClient(app).get(f"/v1/play/games/{game_id}")
    assert public.status_code == 200
    data = public.json()
    assert data["yourSeat"] is None
    assert data["canMove"] is False
    blob = public.text.lower()
    assert "seattoken" not in blob
    assert "invitetoken" not in blob
    assert created["seatToken"].lower() not in blob

    img = client.get(f"/play/img/{game_id}/m/1.png")
    assert img.status_code == 200
    assert img.headers["content-type"].startswith("image/png")
    assert img.content[:8] == b"\x89PNG\r\n\x1a\n"

    og = client.get(
        f"/play/g/{game_id}/m/1",
        headers={"User-Agent": "WhatsApp/2.0"},
        follow_redirects=False,
    )
    assert og.status_code == 200
    assert "og:image" in og.text
    assert f"/play/img/{game_id}/m/1.png" in og.text


def test_version_conflict_different_move():
    client = _client()
    created = _create(client)
    game_id = created["game"]["id"]
    bob = TestClient(app)
    bob.post(
        f"/v1/play/games/{game_id}/claim",
        json={"inviteToken": created["inviteToken"], "name": "Bob"},
    )
    g = client.get(f"/v1/play/games/{game_id}").json()
    v = g["version"]
    client.post(f"/v1/play/games/{game_id}/moves", json={"uci": "e2e4", "version": v})
    # Stale version with different move
    res = client.post(
        f"/v1/play/games/{game_id}/moves",
        json={"uci": "d2d4", "version": v},
    )
    assert res.status_code == 409
