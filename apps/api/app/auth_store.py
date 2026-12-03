"""Account persistence and guest→account claim/merge."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Iterable, Optional
from uuid import uuid4

from sqlalchemy import select, update

from app.auth_passwords import hash_password, verify_password
from app.db import SessionLocal
from app.models import Account, Card, Deck, Job, PackPref, SessionAccount

# Sentinel hash for PrestaShop-backed accounts (local bcrypt verify always fails).
PRESTASHOP_PASSWORD_SENTINEL = "!prestashop"


def guest_key(session_id: str) -> str:
    return f"s:{session_id}"


def account_key(account_id: str) -> str:
    return f"u:{account_id}"


def linked_account_id(session_id: str) -> Optional[str]:
    with SessionLocal() as db:
        row = db.get(SessionAccount, session_id)
        return row.account_id if row else None


def _detached(row: Account) -> Account:
    return Account(
        id=row.id,
        email=row.email,
        password_hash=row.password_hash,
        created_at=row.created_at,
        prestashop_customer_id=row.prestashop_customer_id,
        prestashop_group_ids=row.prestashop_group_ids,
    )


def get_account(account_id: str) -> Optional[Account]:
    with SessionLocal() as db:
        row = db.get(Account, account_id)
        if row is None:
            return None
        return _detached(row)


def get_account_by_email(email: str) -> Optional[Account]:
    normalized = email.strip().lower()
    with SessionLocal() as db:
        row = db.scalars(select(Account).where(Account.email == normalized)).first()
        if row is None:
            return None
        return _detached(row)


def get_account_by_prestashop_id(customer_id: str) -> Optional[Account]:
    with SessionLocal() as db:
        row = db.scalars(
            select(Account).where(Account.prestashop_customer_id == str(customer_id))
        ).first()
        if row is None:
            return None
        return _detached(row)


def create_account(email: str, password: str) -> Account:
    normalized = email.strip().lower()
    account = Account(
        id=uuid4().hex,
        email=normalized,
        password_hash=hash_password(password),
        created_at=datetime.now(timezone.utc),
        prestashop_customer_id=None,
        prestashop_group_ids=None,
    )
    with SessionLocal() as db:
        db.add(account)
        db.commit()
        db.refresh(account)
        return _detached(account)


def upsert_prestashop_account(
    *,
    customer_id: str,
    email: str,
    group_ids: Iterable[int],
) -> Account:
    """Create or update a Desk account linked to a PrestaShop customer."""
    normalized = email.strip().lower()
    cid = str(customer_id)
    groups_csv = ",".join(str(int(g)) for g in sorted({int(g) for g in group_ids}))
    with SessionLocal() as db:
        row = db.scalars(select(Account).where(Account.prestashop_customer_id == cid)).first()
        if row is None:
            row = db.scalars(select(Account).where(Account.email == normalized)).first()
        if row is None:
            row = Account(
                id=uuid4().hex,
                email=normalized,
                password_hash=PRESTASHOP_PASSWORD_SENTINEL,
                created_at=datetime.now(timezone.utc),
                prestashop_customer_id=cid,
                prestashop_group_ids=groups_csv or None,
            )
            db.add(row)
        else:
            row.email = normalized
            row.prestashop_customer_id = cid
            row.prestashop_group_ids = groups_csv or None
            # Stop issuing local passwords for PS-linked accounts.
            if not row.password_hash or row.password_hash.startswith("!"):
                row.password_hash = PRESTASHOP_PASSWORD_SENTINEL
        db.commit()
        db.refresh(row)
        return _detached(row)


def set_account_group_ids(account_id: str, group_ids: Iterable[int]) -> Optional[Account]:
    groups_csv = ",".join(str(int(g)) for g in sorted({int(g) for g in group_ids}))
    with SessionLocal() as db:
        row = db.get(Account, account_id)
        if row is None:
            return None
        row.prestashop_group_ids = groups_csv or None
        db.commit()
        db.refresh(row)
        return _detached(row)


def authenticate(email: str, password: str) -> Optional[Account]:
    """Local bcrypt login (legacy / when PrestaShop is unset)."""
    account = get_account_by_email(email)
    if account is None:
        return None
    if account.password_hash.startswith("!"):
        return None
    if not verify_password(password, account.password_hash):
        return None
    return account


def link_session(session_id: str, account_id: str) -> None:
    with SessionLocal() as db:
        row = db.get(SessionAccount, session_id)
        if row is None:
            db.add(
                SessionAccount(
                    session_id=session_id,
                    account_id=account_id,
                    linked_at=datetime.now(timezone.utc),
                )
            )
        else:
            row.account_id = account_id
            row.linked_at = datetime.now(timezone.utc)
        db.commit()


def unlink_session(session_id: str) -> None:
    with SessionLocal() as db:
        row = db.get(SessionAccount, session_id)
        if row is not None:
            db.delete(row)
            db.commit()


def _rekey_guest_into_account(guest_uid: str, acct_uid: str) -> None:
    """Move personal rows from guest user_id onto account."""
    with SessionLocal() as db:
        db.execute(update(Card).where(Card.user_id == guest_uid).values(user_id=acct_uid))
        db.execute(update(Deck).where(Deck.user_id == guest_uid).values(user_id=acct_uid))
        db.execute(update(Job).where(Job.user_id == guest_uid).values(user_id=acct_uid))

        # Pack prefs: user_id is part of the composite PK — copy then drop guest rows.
        guest_prefs = list(db.scalars(select(PackPref).where(PackPref.user_id == guest_uid)).all())
        for pref in guest_prefs:
            pack_id = pref.pack_id
            enabled = pref.enabled
            db.delete(pref)
            db.flush()
            if db.get(PackPref, (acct_uid, pack_id)) is None:
                db.add(
                    PackPref(
                        user_id=acct_uid,
                        pack_id=pack_id,
                        enabled=enabled,
                        updated_at=datetime.now(timezone.utc),
                    )
                )
        db.commit()


def claim_session_into_account(session_id: str, account_id: str) -> str:
    """Link session and merge guest `s:` rows into `u:` account. Returns account user_id."""
    guest_uid = guest_key(session_id)
    acct_uid = account_key(account_id)
    _rekey_guest_into_account(guest_uid, acct_uid)
    link_session(session_id, account_id)
    return acct_uid
