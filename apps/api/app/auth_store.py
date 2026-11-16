"""Account persistence and guest→account claim/merge."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from sqlalchemy import delete, select, update

from app.auth_passwords import hash_password, verify_password
from app.db import SessionLocal
from app.models import Account, Card, Deck, Job, PackPref, SessionAccount


def guest_key(session_id: str) -> str:
    return f"s:{session_id}"


def account_key(account_id: str) -> str:
    return f"u:{account_id}"


def linked_account_id(session_id: str) -> Optional[str]:
    with SessionLocal() as db:
        row = db.get(SessionAccount, session_id)
        return row.account_id if row else None


def get_account(account_id: str) -> Optional[Account]:
    with SessionLocal() as db:
        row = db.get(Account, account_id)
        if row is None:
            return None
        return Account(
            id=row.id,
            email=row.email,
            password_hash=row.password_hash,
            created_at=row.created_at,
        )


def get_account_by_email(email: str) -> Optional[Account]:
    normalized = email.strip().lower()
    with SessionLocal() as db:
        row = db.scalars(select(Account).where(Account.email == normalized)).first()
        if row is None:
            return None
        return Account(
            id=row.id,
            email=row.email,
            password_hash=row.password_hash,
            created_at=row.created_at,
        )


def create_account(email: str, password: str) -> Account:
    normalized = email.strip().lower()
    account = Account(
        id=uuid4().hex,
        email=normalized,
        password_hash=hash_password(password),
        created_at=datetime.now(timezone.utc),
    )
    with SessionLocal() as db:
        db.add(account)
        db.commit()
        db.refresh(account)
        return Account(
            id=account.id,
            email=account.email,
            password_hash=account.password_hash,
            created_at=account.created_at,
        )


def authenticate(email: str, password: str) -> Optional[Account]:
    account = get_account_by_email(email)
    if account is None:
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
