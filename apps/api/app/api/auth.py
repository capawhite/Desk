"""Optional email/password accounts (guest cookie remains default)."""

from __future__ import annotations

from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app import catalog
from app.auth_passwords import MIN_PASSWORD_LEN
from app.auth_store import (
    account_key,
    authenticate,
    claim_session_into_account,
    create_account,
    get_account,
    get_account_by_email,
    guest_key,
    linked_account_id,
    unlink_session,
)
from app.config import COOKIE_SECURE

router = APIRouter(prefix="/v1/auth", tags=["auth"])


class AuthCredentials(BaseModel):
    email: str = Field(..., min_length=3, max_length=320)
    password: str = Field(..., min_length=MIN_PASSWORD_LEN, max_length=128)


class MeOut(BaseModel):
    authenticated: bool
    email: Optional[str] = None
    user_id: str


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def _me(session_id: str) -> MeOut:
    account_id = linked_account_id(session_id)
    if account_id:
        account = get_account(account_id)
        return MeOut(
            authenticated=True,
            email=account.email if account else None,
            user_id=account_key(account_id),
        )
    return MeOut(authenticated=False, email=None, user_id=guest_key(session_id))


@router.get("/me", response_model=MeOut)
def me(request: Request) -> MeOut:
    sid = catalog.session_id_from(request)
    return _me(sid)


@router.post("/register", response_model=MeOut)
def register(body: AuthCredentials, request: Request) -> MeOut:
    email = _normalize_email(body.email)
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(400, "Enter a valid email address.")
    if get_account_by_email(email) is not None:
        raise HTTPException(409, "An account with this email already exists.")
    sid = catalog.session_id_from(request)
    account = create_account(email, body.password)
    claim_session_into_account(sid, account.id)
    catalog.drop_session(sid)
    return _me(sid)


@router.post("/login", response_model=MeOut)
def login(body: AuthCredentials, request: Request) -> MeOut:
    email = _normalize_email(body.email)
    account = authenticate(email, body.password)
    if account is None:
        raise HTTPException(401, "Invalid email or password.")
    sid = catalog.session_id_from(request)
    claim_session_into_account(sid, account.id)
    catalog.drop_session(sid)
    return _me(sid)


@router.post("/logout", response_model=MeOut)
def logout(request: Request, response: Response) -> MeOut:
    sid = catalog.session_id_from(request)
    unlink_session(sid)
    catalog.drop_session(sid)
    # Rotate to a fresh guest cookie so the browser no longer sees account data.
    fresh = uuid4().hex
    request.state.session_id = fresh
    response.set_cookie(
        catalog.COOKIE,
        fresh,
        httponly=True,
        samesite="lax",
        path="/",
        secure=COOKIE_SECURE,
    )
    return MeOut(authenticated=False, email=None, user_id=guest_key(fresh))
