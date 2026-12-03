from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Job(Base):
    __tablename__ = "jobs"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), default="local")
    username: Mapped[str] = mapped_column(String(128))
    status: Mapped[str] = mapped_column(String(32), default="queued")
    progress: Mapped[float] = mapped_column(Float, default=0.0)
    message: Mapped[str] = mapped_column(String(512), default="")
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    games_total: Mapped[int] = mapped_column(Integer, default=0)
    games_matched: Mapped[int] = mapped_column(Integer, default=0)
    games_skipped: Mapped[int] = mapped_column(Integer, default=0)
    positions_total: Mapped[int] = mapped_column(Integer, default=0)
    positions_done: Mapped[int] = mapped_column(Integer, default=0)
    pgn_text: Mapped[str] = mapped_column(Text, default="")
    result_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    finished_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class FenCache(Base):
    __tablename__ = "fen_cache"

    fen_key: Mapped[str] = mapped_column(String(128), primary_key=True)
    movetime_ms: Mapped[int] = mapped_column(Integer, primary_key=True)
    multipv_json: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Deck(Base):
    __tablename__ = "decks"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), default="local")
    name: Mapped[str] = mapped_column(String(200), default="Inbox")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class PackPref(Base):
    """Per-session curated pack enablement. Missing row = pack enabled (default on)."""

    __tablename__ = "pack_prefs"

    user_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    pack_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    enabled: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Account(Base):
    """Optional email/password account. Guest cookies remain the default."""

    __tablename__ = "accounts"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    # PrestaShop bridge (nullable for legacy local-only rows).
    prestashop_customer_id: Mapped[Optional[str]] = mapped_column(
        String(64), unique=True, nullable=True, index=True
    )
    # Comma-separated group ids cached at login /me refresh.
    prestashop_group_ids: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)


class SessionAccount(Base):
    """Links a browser session cookie to an account after register/login."""

    __tablename__ = "session_accounts"

    session_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    account_id: Mapped[str] = mapped_column(String(32), index=True)
    linked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Card(Base):
    __tablename__ = "cards"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), default="local")
    deck_id: Mapped[str] = mapped_column(String(40), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    source: Mapped[str] = mapped_column(String(32), default="auto")
    job_id: Mapped[Optional[str]] = mapped_column(String(40), nullable=True, index=True)

    game_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    white: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    black: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    result: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    event: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    move_number: Mapped[int] = mapped_column(Integer, default=1)
    ply: Mapped[int] = mapped_column(Integer, default=0)

    fen: Mapped[str] = mapped_column(Text)
    side_to_move: Mapped[str] = mapped_column(String(1))
    played_line_json: Mapped[str] = mapped_column(Text, default="[]")
    best_line_json: Mapped[str] = mapped_column(Text, default="[]")

    eval_before_cp: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    eval_before_mate: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    eval_after_played_cp: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    eval_after_played_mate: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    eval_after_best_cp: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    eval_after_best_mate: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    winpct_before: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    winpct_after_played: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    winpct_after_best: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    winpct_loss: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    tags_json: Mapped[str] = mapped_column(Text, default="[]")
    annotation_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    annotation_audio_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    clock_remaining_seconds: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    findability_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    severity: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)

    # Scheduling (FSRS)
    due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    preferred_mode: Mapped[str] = mapped_column(String(16), default="review")
    successful_reviews: Mapped[int] = mapped_column(Integer, default=0)
    reps: Mapped[int] = mapped_column(Integer, default=0)
    lapses: Mapped[int] = mapped_column(Integer, default=0)
    interval_days: Mapped[float] = mapped_column(Float, default=0.0)
    stability: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    difficulty: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    fsrs_state: Mapped[int] = mapped_column(Integer, default=0)
    fsrs_card_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    last_review_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    repeated_mistake_count: Mapped[int] = mapped_column(Integer, default=0)
