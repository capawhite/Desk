"""Correspondence chess JSON API + crawler HTML/PNG routes."""

from __future__ import annotations

from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse, Response as FastResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import PUBLIC_BASE_URL
from app.db import get_db
from app.play import service
from app.play.tokens import SEAT_COOKIE, parse_seat_cookie

router = APIRouter(tags=["play"])
api = APIRouter(prefix="/v1/play", tags=["play"])


class CreateGameIn(BaseModel):
    color: Literal["white", "black", "random"] = "random"
    white_name: Optional[str] = Field(None, alias="whiteName", max_length=64)
    black_name: Optional[str] = Field(None, alias="blackName", max_length=64)
    my_name: Optional[str] = Field(None, alias="myName", max_length=64)
    opponent_name: Optional[str] = Field(None, alias="opponentName", max_length=64)

    model_config = {"populate_by_name": True}


class ClaimIn(BaseModel):
    invite_token: str = Field(..., alias="inviteToken", min_length=8)
    name: Optional[str] = Field(None, max_length=64)

    model_config = {"populate_by_name": True}


class MoveIn(BaseModel):
    uci: str = Field(..., min_length=4, max_length=5)
    version: int = Field(..., ge=0)


class LastMoveOut(BaseModel):
    ply: int
    uci: str
    san: str
    from_sq: str = Field(alias="from")
    to_sq: str = Field(alias="to")
    share_url: str = Field(alias="shareUrl")
    image_url: str = Field(alias="imageUrl")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class GameOut(BaseModel):
    id: str
    white_name: Optional[str] = Field(alias="whiteName")
    black_name: Optional[str] = Field(alias="blackName")
    fen: str
    pgn: str
    ply: int
    version: int
    status: str
    result: Optional[str]
    side_to_move: str = Field(alias="sideToMove")
    your_seat: Optional[str] = Field(None, alias="yourSeat")
    can_move: bool = Field(alias="canMove")
    waiting_opponent: bool = Field(alias="waitingOpponent")
    last_move: Optional[LastMoveOut] = Field(None, alias="lastMove")
    invite_url: Optional[str] = Field(None, alias="inviteUrl")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class CreateGameOut(BaseModel):
    game: GameOut
    invite_token: str = Field(alias="inviteToken")
    invite_url: str = Field(alias="inviteUrl")
    seat_token: str = Field(alias="seatToken")
    seat: str
    seat_url: str = Field(alias="seatUrl")

    model_config = {"populate_by_name": True}


class ClaimOut(BaseModel):
    game: GameOut
    seat_token: str = Field(alias="seatToken")
    seat: str
    seat_url: str = Field(alias="seatUrl")

    model_config = {"populate_by_name": True}


class MoveOut(BaseModel):
    game: GameOut
    move: LastMoveOut
    created: bool

    model_config = {"populate_by_name": True}


def _raise(exc: service.PlayError) -> None:
    raise HTTPException(exc.status_code, exc.message)


def _seat_token_from_request(
    request: Request,
    game_id: str,
    x_play_token: Optional[str],
) -> Optional[str]:
    if x_play_token:
        return x_play_token.strip() or None
    parsed = parse_seat_cookie(request.cookies.get(SEAT_COOKIE))
    if parsed and parsed[0] == game_id:
        return parsed[1]
    return None


def _set_seat_cookie(response: Response, game_id: str, seat_token: str) -> None:
    response.set_cookie(
        SEAT_COOKIE,
        f"{game_id}:{seat_token}",
        httponly=True,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24 * 400,
    )


def _game_out(
    db: Session,
    game,
    *,
    seat: Optional[str] = None,
    invite_token: Optional[str] = None,
) -> GameOut:
    last = None
    if game.ply > 0:
        try:
            row = service.get_move(db, game.id, game.ply)
            last = LastMoveOut.model_validate(
                {
                    "ply": row.ply,
                    "uci": row.uci,
                    "san": row.san,
                    "from": row.from_sq,
                    "to": row.to_sq,
                    "shareUrl": service.share_url(game.id, row.ply),
                    "imageUrl": service.image_url(game.id, row.ply),
                    "createdAt": row.created_at.isoformat(),
                }
            )
        except service.PlayError:
            last = None

    turn = service.side_to_move(game.fen)
    can_move = (
        seat is not None
        and game.status == "active"
        and seat == turn
    )
    return GameOut.model_validate(
        {
            "id": game.id,
            "whiteName": game.white_name,
            "blackName": game.black_name,
            "fen": game.fen,
            "pgn": game.pgn or "",
            "ply": game.ply,
            "version": game.version,
            "status": game.status,
            "result": game.result,
            "sideToMove": turn,
            "yourSeat": seat,
            "canMove": can_move,
            "waitingOpponent": game.status == "waiting_opponent",
            "lastMove": last,
            "inviteUrl": service.invite_url(invite_token) if invite_token else None,
            "updatedAt": game.updated_at.isoformat(),
        }
    )


@api.post("/games", response_model=CreateGameOut)
def create_game(
    body: CreateGameIn,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
):
    color = body.color
    # Resolve myName onto creator seat after seat known via a pre-roll.
    creator_seat = service._seat_from_color(color)  # noqa: SLF001
    white_name, black_name = body.white_name, body.black_name
    if body.my_name:
        if creator_seat == "w":
            white_name = body.my_name
        else:
            black_name = body.my_name
    if body.opponent_name:
        if creator_seat == "w":
            black_name = body.opponent_name
        else:
            white_name = body.opponent_name

    # Force the pre-chosen seat by passing white/black instead of random.
    forced: Literal["white", "black"] = "white" if creator_seat == "w" else "black"
    try:
        result = service.create_game(
            db,
            color=forced,
            white_name=white_name,
            black_name=black_name,
        )
    except service.PlayError as exc:
        _raise(exc)
        raise

    _set_seat_cookie(response, result.game.id, result.seat_token)
    game_out = _game_out(db, result.game, seat=result.seat, invite_token=result.invite_token)
    return CreateGameOut.model_validate(
        {
            "game": game_out,
            "inviteToken": result.invite_token,
            "inviteUrl": service.invite_url(result.invite_token),
            "seatToken": result.seat_token,
            "seat": result.seat,
            "seatUrl": service.seat_recovery_url(result.seat_token),
        }
    )


@api.post("/games/{game_id}/claim", response_model=ClaimOut)
def claim_game(
    game_id: str,
    body: ClaimIn,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
):
    try:
        result = service.claim_invite(
            db, game_id=game_id, invite_token=body.invite_token, name=body.name
        )
    except service.PlayError as exc:
        _raise(exc)
        raise
    _set_seat_cookie(response, result.game.id, result.seat_token)
    return ClaimOut.model_validate(
        {
            "game": _game_out(db, result.game, seat=result.seat),
            "seatToken": result.seat_token,
            "seat": result.seat,
            "seatUrl": service.seat_recovery_url(result.seat_token),
        }
    )


@api.get("/games/{game_id}", response_model=GameOut)
def get_game(
    game_id: str,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    x_play_token: Annotated[Optional[str], Header()] = None,
):
    try:
        game = service.get_game(db, game_id)
    except service.PlayError as exc:
        _raise(exc)
        raise
    token = _seat_token_from_request(request, game_id, x_play_token)
    seat = service.resolve_seat(game, token)
    return _game_out(db, game, seat=seat)


@api.post("/games/{game_id}/moves", response_model=MoveOut)
def post_move(
    game_id: str,
    body: MoveIn,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    x_play_token: Annotated[Optional[str], Header()] = None,
):
    try:
        game = service.get_game(db, game_id)
    except service.PlayError as exc:
        _raise(exc)
        raise
    token = _seat_token_from_request(request, game_id, x_play_token)
    seat = service.resolve_seat(game, token)
    if seat is None:
        raise HTTPException(401, "Seat authorization required")
    try:
        game, move, created = service.apply_move(
            db, game_id=game_id, uci=body.uci, version=body.version, seat=seat
        )
    except service.PlayError as exc:
        _raise(exc)
        raise
    last = LastMoveOut.model_validate(
        {
            "ply": move.ply,
            "uci": move.uci,
            "san": move.san,
            "from": move.from_sq,
            "to": move.to_sq,
            "shareUrl": service.share_url(game.id, move.ply),
            "imageUrl": service.image_url(game.id, move.ply),
            "createdAt": move.created_at.isoformat(),
        }
    )
    return MoveOut.model_validate(
        {
            "game": _game_out(db, game, seat=seat),
            "move": last,
            "created": created,
        }
    )


@api.post("/games/{game_id}/rematch", response_model=CreateGameOut)
def rematch(
    game_id: str,
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    x_play_token: Annotated[Optional[str], Header()] = None,
):
    try:
        game = service.get_game(db, game_id)
    except service.PlayError as exc:
        _raise(exc)
        raise
    token = _seat_token_from_request(request, game_id, x_play_token)
    seat = service.resolve_seat(game, token)
    if seat is None:
        raise HTTPException(401, "Seat authorization required")
    try:
        result = service.rematch(db, game_id=game_id, seat=seat)  # type: ignore[arg-type]
    except service.PlayError as exc:
        _raise(exc)
        raise
    _set_seat_cookie(response, result.game.id, result.seat_token)
    return CreateGameOut.model_validate(
        {
            "game": _game_out(
                db, result.game, seat=result.seat, invite_token=result.invite_token
            ),
            "inviteToken": result.invite_token,
            "inviteUrl": service.invite_url(result.invite_token),
            "seatToken": result.seat_token,
            "seat": result.seat,
            "seatUrl": service.seat_recovery_url(result.seat_token),
        }
    )


# --- Crawler / share pages (mounted on main router) ---


def _is_crawler(user_agent: str) -> bool:
    ua = user_agent.lower()
    needles = (
        "whatsapp",
        "facebookexternalhit",
        "facebot",
        "twitterbot",
        "slackbot",
        "discordbot",
        "telegrambot",
        "linkedinbot",
        "preview",
    )
    return any(n in ua for n in needles)


@router.get("/play/invite/{invite_token}", response_class=HTMLResponse)
def invite_page(
    invite_token: str,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
):
    from app.play.og import render_invite_html

    try:
        game = service.find_by_invite(db, invite_token)
    except service.PlayError as exc:
        raise HTTPException(exc.status_code, exc.message) from exc
    white, black = service.display_names(game)
    # Relative hash URL so Vite proxy and production same-origin both work.
    spa = f"/#/play/{game.id}?invite={invite_token}"
    html = render_invite_html(
        game_id=game.id,
        white_name=white,
        black_name=black,
        invite_url=service.invite_url(invite_token),
        spa_url=f"{PUBLIC_BASE_URL}{spa}",
        image_url=f"{PUBLIC_BASE_URL}/play/img/start.png",
    )
    if _is_crawler(request.headers.get("user-agent", "")):
        return HTMLResponse(html)
    return RedirectResponse(spa, status_code=302)


@router.get("/play/g/{game_id}/m/{ply}", response_class=HTMLResponse)
def move_share_page(
    game_id: str,
    ply: int,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
):
    from app.play.og import render_move_html

    try:
        game = service.get_game(db, game_id)
        move = service.get_move(db, game_id, ply)
    except service.PlayError as exc:
        raise HTTPException(exc.status_code, exc.message) from exc
    white, black = service.display_names(game)
    spa = f"/#/play/{game_id}"
    html = render_move_html(
        game_id=game_id,
        ply=ply,
        white_name=white,
        black_name=black,
        san=move.san,
        share_url=service.share_url(game_id, ply),
        image_url=service.image_url(game_id, ply),
        spa_url=f"{PUBLIC_BASE_URL}{spa}",
        current_ply=game.ply,
        status=game.status,
    )
    if _is_crawler(request.headers.get("user-agent", "")):
        return HTMLResponse(html)
    return RedirectResponse(spa, status_code=302)


@router.get("/play/img/{game_id}/m/{ply}.png")
def move_image(
    game_id: str,
    ply: int,
    db: Annotated[Session, Depends(get_db)],
):
    from app.play.board_image import render_move_png

    try:
        game = service.get_game(db, game_id)
        move = service.get_move(db, game_id, ply)
    except service.PlayError as exc:
        raise HTTPException(exc.status_code, exc.message) from exc
    white, black = service.display_names(game)
    # Orientation: show from the opponent-to-move perspective after this ply.
    turn = service.side_to_move(move.fen_after)
    orientation = "black" if turn == "b" else "white"
    caption_turn = "Your turn"
    if game.ply == ply and game.status != "active":
        caption_turn = f"Game over{': ' + game.result if game.result else ''}"
    elif game.ply > ply:
        caption_turn = f"After {move.san}"
    png = render_move_png(
        fen=move.fen_after,
        from_sq=move.from_sq,
        to_sq=move.to_sq,
        white_name=white,
        black_name=black,
        caption=caption_turn,
        orientation=orientation,
    )
    return FastResponse(
        png,
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@router.get("/play/img/start.png")
def start_image():
    from app.play.board_image import render_move_png

    png = render_move_png(
        fen=service.START_FEN,
        from_sq=None,
        to_sq=None,
        white_name="White",
        black_name="Black",
        caption="Challenge a friend",
        orientation="white",
    )
    return FastResponse(
        png,
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.get("/play/seat/{seat_token}")
def seat_recovery(
    seat_token: str,
    db: Annotated[Session, Depends(get_db)],
):
    try:
        game, _seat = service.find_by_seat_token(db, seat_token)
    except service.PlayError as exc:
        raise HTTPException(exc.status_code, exc.message) from exc
    spa = f"/#/play/{game.id}"
    redirect = RedirectResponse(spa, status_code=302)
    _set_seat_cookie(redirect, game.id, seat_token)
    return redirect


router.include_router(api)
