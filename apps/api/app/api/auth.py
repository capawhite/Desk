"""Optional email/password accounts (guest cookie remains default).

When PrestaShop is configured, login/register verify against the shop and
upsert a Desk account keyed by PrestaShop customer id. Otherwise local bcrypt
accounts remain available (legacy / local-dev).
"""

from __future__ import annotations

import logging
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator

from app import catalog
from app import prestashop
from app.auth_passwords import MAX_PASSWORD_BYTES, MIN_PASSWORD_LEN
from app.auth_store import (
    account_key,
    authenticate,
    claim_session_into_account,
    create_account,
    get_account,
    get_account_by_email,
    guest_key,
    link_session,
    linked_account_id,
    set_account_group_ids,
    unlink_session,
    upsert_prestashop_account,
)
from app.config import COOKIE_SECURE
from app.entitlements import (
    entitlements_for,
    limits_for,
    parse_group_ids_csv,
    tier_for_account,
)
from app.limits import assert_can_login, assert_can_register, client_ip_from
from app.prestashop import PrestaShopAuthError, PrestaShopError

log = logging.getLogger("grc.auth")

router = APIRouter(prefix="/v1/auth", tags=["auth"])


class AuthCredentials(BaseModel):
    email: str = Field(..., min_length=3, max_length=320)
    password: str = Field(..., min_length=MIN_PASSWORD_LEN, max_length=MAX_PASSWORD_BYTES)

    @field_validator("password")
    @classmethod
    def password_within_bcrypt_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > MAX_PASSWORD_BYTES:
            raise ValueError(
                f"Password must be at most {MAX_PASSWORD_BYTES} bytes (bcrypt limit)."
            )
        return value


class TierLimitsOut(BaseModel):
    personal_cards: int
    imports_per_day: int


class EntitlementsOut(BaseModel):
    member_bonuses: bool


class MeOut(BaseModel):
    authenticated: bool
    email: Optional[str] = None
    user_id: str
    tier: str = "guest"
    limits: TierLimitsOut
    entitlements: EntitlementsOut


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def _me_payload(
    *,
    authenticated: bool,
    email: Optional[str],
    user_id: str,
    group_ids: set[int] | None = None,
) -> MeOut:
    tier = tier_for_account(authenticated=authenticated, group_ids=group_ids)
    lim = limits_for(tier)
    ent = entitlements_for(tier)
    return MeOut(
        authenticated=authenticated,
        email=email,
        user_id=user_id,
        tier=tier,
        limits=TierLimitsOut(
            personal_cards=lim.personal_cards,
            imports_per_day=lim.imports_per_day,
        ),
        entitlements=EntitlementsOut(member_bonuses=ent.member_bonuses),
    )


def _refresh_groups_soft(account) -> set[int]:
    """Best-effort group refresh from PrestaShop; keep cache on failure."""
    cached = parse_group_ids_csv(getattr(account, "prestashop_group_ids", None))
    cid = getattr(account, "prestashop_customer_id", None)
    if not cid or not prestashop.configured():
        return cached
    try:
        groups = prestashop.customer_groups(str(cid))
        if groups or groups == set():
            # Empty set is still a successful fetch — update cache.
            set_account_group_ids(account.id, groups)
            return groups
    except PrestaShopError as exc:
        log.info("prestashop group refresh skipped: %s", exc)
    return cached


def _me(session_id: str) -> MeOut:
    account_id = linked_account_id(session_id)
    if account_id:
        account = get_account(account_id)
        groups = _refresh_groups_soft(account) if account else set()
        return _me_payload(
            authenticated=True,
            email=account.email if account else None,
            user_id=account_key(account_id),
            group_ids=groups,
        )
    return _me_payload(
        authenticated=False,
        email=None,
        user_id=guest_key(session_id),
        group_ids=None,
    )


def _set_session_cookie(response: Response, session_id: str) -> None:
    response.set_cookie(
        catalog.COOKIE,
        session_id,
        httponly=True,
        samesite="lax",
        path="/",
        secure=COOKIE_SECURE,
    )


def _rotate_authenticated_session(
    request: Request, response: Response, old_sid: str, account_id: str
) -> str:
    """Claim guest data, then issue a fresh session cookie (fixation hardening)."""
    claim_session_into_account(old_sid, account_id)
    catalog.drop_session(old_sid)
    fresh = uuid4().hex
    unlink_session(old_sid)
    link_session(fresh, account_id)
    request.state.session_id = fresh
    _set_session_cookie(response, fresh)
    return fresh


def _account_from_prestashop(customer: prestashop.PrestaShopCustomer):
    return upsert_prestashop_account(
        customer_id=customer.customer_id,
        email=customer.email,
        group_ids=customer.group_ids,
    )


@router.get("/me", response_model=MeOut)
def me(request: Request) -> MeOut:
    sid = catalog.session_id_from(request)
    return _me(sid)


@router.post("/register", response_model=MeOut)
def register(body: AuthCredentials, request: Request, response: Response) -> MeOut:
    assert_can_register(client_ip_from(request))
    email = _normalize_email(body.email)
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(400, "Enter a valid email address.")

    sid = catalog.session_id_from(request)

    if prestashop.configured():
        try:
            customer = prestashop.register(email, body.password)
        except PrestaShopAuthError as exc:
            detail = str(exc) or "Registration was rejected by the shop."
            status = 409 if "exist" in detail.lower() else 400
            raise HTTPException(status, detail) from exc
        except PrestaShopError as exc:
            log.warning("prestashop register failed: %s", exc)
            raise HTTPException(503, "Shop authentication is temporarily unavailable.") from exc
        account = _account_from_prestashop(customer)
    else:
        if get_account_by_email(email) is not None:
            raise HTTPException(409, "An account with this email already exists.")
        account = create_account(email, body.password)

    fresh = _rotate_authenticated_session(request, response, sid, account.id)
    return _me(fresh)


@router.post("/login", response_model=MeOut)
def login(body: AuthCredentials, request: Request, response: Response) -> MeOut:
    assert_can_login(client_ip_from(request))
    email = _normalize_email(body.email)
    sid = catalog.session_id_from(request)

    if prestashop.configured():
        try:
            customer = prestashop.authenticate(email, body.password)
        except PrestaShopAuthError as exc:
            raise HTTPException(401, "Invalid email or password.") from exc
        except PrestaShopError as exc:
            log.warning("prestashop login failed: %s", exc)
            raise HTTPException(503, "Shop authentication is temporarily unavailable.") from exc
        account = _account_from_prestashop(customer)
    else:
        account = authenticate(email, body.password)
        if account is None:
            raise HTTPException(401, "Invalid email or password.")

    fresh = _rotate_authenticated_session(request, response, sid, account.id)
    return _me(fresh)


@router.post("/logout", response_model=MeOut)
def logout(request: Request, response: Response) -> MeOut:
    sid = catalog.session_id_from(request)
    unlink_session(sid)
    catalog.drop_session(sid)
    # Rotate to a fresh guest cookie so the browser no longer sees account data.
    fresh = uuid4().hex
    request.state.session_id = fresh
    _set_session_cookie(response, fresh)
    return _me_payload(
        authenticated=False,
        email=None,
        user_id=guest_key(fresh),
        group_ids=None,
    )
