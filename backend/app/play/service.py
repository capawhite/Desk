"""Correspondence chess: create, claim, move, rematch."""

from __future__ import annotations

import io
import random
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Literal, Optional

import chess
import chess.pgn
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import PUBLIC_BASE_URL
from app.models import CorrespondenceGame, CorrespondenceMove
from app.play.tokens import hash_token, new_id, new_token

ColorChoice = Literal["white", "black", "random"]
Seat = Literal["w", "b"]

START_FEN = chess.STARTING_FEN


class PlayError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _seat_from_color(color: ColorChoice) -> Seat:
    if color == "white":
        return "w"
    if color == "black":
        return "b"
    return random.choice(("w", "b"))


def _name(value: Optional[str], fallback: str) -> Optional[str]:
    if value is None:
        return None
    text = value.strip()[:64]
    return text or fallback


@dataclass
class CreateResult:
    game: CorrespondenceGame
    invite_token: str
    seat_token: str
    seat: Seat


@dataclass
class ClaimResult:
    game: CorrespondenceGame
    seat_token: str
    seat: Seat


def invite_url(invite_token: str) -> str:
    return f"{PUBLIC_BASE_URL}/play/invite/{invite_token}"


def share_url(game_id: str, ply: int) -> str:
    return f"{PUBLIC_BASE_URL}/play/g/{game_id}/m/{ply}"


def image_url(game_id: str, ply: int) -> str:
    return f"{PUBLIC_BASE_URL}/play/img/{game_id}/m/{ply}.png"


def seat_recovery_url(seat_token: str) -> str:
    return f"{PUBLIC_BASE_URL}/play/seat/{seat_token}"


def create_game(
    db: Session,
    *,
    color: ColorChoice = "random",
    white_name: Optional[str] = None,
    black_name: Optional[str] = None,
) -> CreateResult:
    creator_seat = _seat_from_color(color)
    white_tok = new_token()
    black_tok = new_token()
    invite_tok = new_token()

    w_name = _name(white_name, "White")
    b_name = _name(black_name, "Black")
    if creator_seat == "w":
        w_name = w_name or "White"
    else:
        b_name = b_name or "Black"

    game = CorrespondenceGame(
        id=new_id("g"),
        white_name=w_name,
        black_name=b_name,
        white_token_hash=hash_token(white_tok),
        black_token_hash=hash_token(black_tok),
        invite_token_hash=hash_token(invite_tok),
        creator_seat=creator_seat,
        start_fen=START_FEN,
        fen=START_FEN,
        pgn="",
        ply=0,
        version=0,
        status="waiting_opponent",
        result=None,
        created_at=_utcnow(),
        updated_at=_utcnow(),
    )
    db.add(game)
    db.commit()
    db.refresh(game)

    seat_token = white_tok if creator_seat == "w" else black_tok
    return CreateResult(game=game, invite_token=invite_tok, seat_token=seat_token, seat=creator_seat)


def get_game(db: Session, game_id: str) -> CorrespondenceGame:
    game = db.get(CorrespondenceGame, game_id)
    if not game:
        raise PlayError("Game not found", 404)
    return game


def find_by_invite(db: Session, invite_token: str) -> CorrespondenceGame:
    digest = hash_token(invite_token)
    game = db.scalar(
        select(CorrespondenceGame).where(CorrespondenceGame.invite_token_hash == digest)
    )
    if not game:
        raise PlayError("Invitation not found or already claimed", 404)
    return game


def find_by_seat_token(db: Session, seat_token: str) -> tuple[CorrespondenceGame, Seat]:
    digest = hash_token(seat_token)
    game = db.scalar(
        select(CorrespondenceGame).where(
            (CorrespondenceGame.white_token_hash == digest)
            | (CorrespondenceGame.black_token_hash == digest)
        )
    )
    if not game:
        raise PlayError("Seat not found", 404)
    seat: Seat = "w" if game.white_token_hash == digest else "b"
    return game, seat


def resolve_seat(game: CorrespondenceGame, raw_token: Optional[str]) -> Optional[Seat]:
    if not raw_token:
        return None
    digest = hash_token(raw_token)
    if digest == game.white_token_hash:
        return "w"
    if digest == game.black_token_hash:
        return "b"
    return None


def claim_invite(
    db: Session,
    *,
    game_id: str,
    invite_token: str,
    name: Optional[str] = None,
) -> ClaimResult:
    game = get_game(db, game_id)
    if game.invite_token_hash is None or game.invite_claimed_at is not None:
        raise PlayError("Invitation already claimed", 409)
    if hash_token(invite_token) != game.invite_token_hash:
        raise PlayError("Invalid invitation", 403)

    opponent_seat: Seat = "b" if game.creator_seat == "w" else "w"
    display = _name(name, "Black" if opponent_seat == "b" else "White")
    if opponent_seat == "w":
        game.white_name = display or game.white_name or "White"
        # Opponent gets the unused white seat token — regenerate so only claimer knows it
        seat_token = new_token()
        game.white_token_hash = hash_token(seat_token)
    else:
        game.black_name = display or game.black_name or "Black"
        seat_token = new_token()
        game.black_token_hash = hash_token(seat_token)

    game.invite_token_hash = None
    game.invite_claimed_at = _utcnow()
    game.status = "active"
    game.updated_at = _utcnow()
    game.version += 1
    db.commit()
    db.refresh(game)
    return ClaimResult(game=game, seat_token=seat_token, seat=opponent_seat)


def _last_move(db: Session, game_id: str) -> Optional[CorrespondenceMove]:
    return db.scalar(
        select(CorrespondenceMove)
        .where(CorrespondenceMove.game_id == game_id)
        .order_by(CorrespondenceMove.ply.desc())
        .limit(1)
    )


def get_move(db: Session, game_id: str, ply: int) -> CorrespondenceMove:
    move = db.scalar(
        select(CorrespondenceMove).where(
            CorrespondenceMove.game_id == game_id,
            CorrespondenceMove.ply == ply,
        )
    )
    if not move:
        raise PlayError("Move not found", 404)
    return move


def _status_from_board(board: chess.Board) -> tuple[str, Optional[str]]:
    if board.is_checkmate():
        # Side to move is mated; winner is the other side.
        result = "0-1" if board.turn == chess.WHITE else "1-0"
        return "checkmate", result
    if board.is_stalemate():
        return "stalemate", "1/2-1/2"
    if board.is_insufficient_material() or board.can_claim_fifty_moves() or board.is_repetition():
        return "draw", "1/2-1/2"
    if board.is_game_over():
        return "draw", board.result()
    return "active", None


def _pgn_from_moves(game: CorrespondenceGame, moves: list[CorrespondenceMove]) -> str:
    start = game.start_fen or START_FEN
    board = chess.Board(start)
    pgn_game = chess.pgn.Game()
    pgn_game.setup(board)
    pgn_game.headers["Event"] = "Correspondence"
    pgn_game.headers["White"] = game.white_name or "White"
    pgn_game.headers["Black"] = game.black_name or "Black"
    if game.result:
        pgn_game.headers["Result"] = game.result
    else:
        pgn_game.headers["Result"] = "*"
    node = pgn_game
    for m in moves:
        move = chess.Move.from_uci(m.uci)
        node = node.add_variation(move)
        board.push(move)
    exporter = io.StringIO()
    print(pgn_game, file=exporter, end="")
    return exporter.getvalue().strip()


def apply_move(
    db: Session,
    *,
    game_id: str,
    uci: str,
    version: int,
    seat: Seat,
) -> tuple[CorrespondenceGame, CorrespondenceMove, bool]:
    """Apply a move. Returns (game, move, created). created=False if idempotent retry."""
    game = get_game(db, game_id)
    if game.status == "waiting_opponent":
        raise PlayError("Waiting for opponent to accept", 409)

    uci = uci.strip().lower()

    # Idempotent / version checks before turn so retries after a successful move work.
    if version < game.version:
        last = _last_move(db, game.id)
        if last and last.uci == uci and version == game.version - 1:
            return game, last, False
        raise PlayError("Game version conflict", 409)
    if version != game.version:
        raise PlayError("Game version conflict", 409)

    if game.status not in ("active",):
        raise PlayError("Game is finished", 409)

    expected_turn: Seat = "w" if chess.Board(game.fen).turn == chess.WHITE else "b"
    if seat != expected_turn:
        raise PlayError("Not your turn", 403)

    if len(uci) == 4:
        # Auto-queen promotions (MVP).
        board_probe = chess.Board(game.fen)
        try:
            probe = chess.Move.from_uci(uci)
        except ValueError as exc:
            raise PlayError("Invalid move", 400) from exc
        piece = board_probe.piece_at(probe.from_square)
        if piece and piece.piece_type == chess.PAWN:
            to_rank = chess.square_rank(probe.to_square)
            if (piece.color == chess.WHITE and to_rank == 7) or (
                piece.color == chess.BLACK and to_rank == 0
            ):
                uci = uci + "q"

    try:
        board = chess.Board(game.fen)
    except ValueError as exc:
        raise PlayError("Corrupt game position", 500) from exc

    try:
        move = chess.Move.from_uci(uci)
    except ValueError as exc:
        raise PlayError("Invalid move", 400) from exc
    if move not in board.legal_moves:
        raise PlayError("Illegal move", 400)

    san = board.san(move)
    board.push(move)
    fen_after = board.fen()
    status, result = _status_from_board(board)

    row = CorrespondenceMove(
        id=new_id("m"),
        game_id=game.id,
        ply=game.ply + 1,
        uci=uci,
        san=san,
        fen_after=fen_after,
        from_sq=chess.square_name(move.from_square),
        to_sq=chess.square_name(move.to_square),
        created_at=_utcnow(),
    )
    db.add(row)

    game.fen = fen_after
    game.ply = row.ply
    game.version += 1
    game.status = status
    game.result = result
    game.updated_at = _utcnow()

    db.flush()
    prior = list(
        db.scalars(
            select(CorrespondenceMove)
            .where(CorrespondenceMove.game_id == game.id)
            .order_by(CorrespondenceMove.ply.asc())
        ).all()
    )
    game.pgn = _pgn_from_moves(game, prior)

    db.commit()
    db.refresh(game)
    db.refresh(row)
    return game, row, True


def rematch(
    db: Session,
    *,
    game_id: str,
    seat: Seat,
) -> CreateResult:
    old = get_game(db, game_id)
    if old.status in ("waiting_opponent", "active"):
        raise PlayError("Game is still in progress", 409)

    # Creator of rematch keeps same seat; opponent gets invite.
    color: ColorChoice = "white" if seat == "w" else "black"
    result = create_game(
        db,
        color=color,
        white_name=old.white_name,
        black_name=old.black_name,
    )
    return result


def side_to_move(fen: str) -> Seat:
    return "w" if fen.split()[1] == "w" else "b"


def display_names(game: CorrespondenceGame) -> tuple[str, str]:
    return game.white_name or "White", game.black_name or "Black"
