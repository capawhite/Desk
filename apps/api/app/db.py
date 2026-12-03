from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import DATABASE_URL


def _engine_url(url: str) -> str:
    """Render hands out postgres(ql):// URLs; use psycopg2 (in requirements)."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg2://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg2://" + url[len("postgresql://") :]
    return url


_ENGINE_URL = _engine_url(DATABASE_URL)
_is_sqlite = _ENGINE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if _is_sqlite else {}
# Render Postgres drops idle SSL connections during long Stockfish imports;
# pre_ping + recycle avoid "SSL connection has been closed unexpectedly" 500s.
_engine_kwargs: dict = {"connect_args": connect_args}
if not _is_sqlite:
    _engine_kwargs.update(pool_pre_ping=True, pool_recycle=280)
engine = create_engine(_ENGINE_URL, **_engine_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _migrate_sqlite() -> None:
    if not _ENGINE_URL.startswith("sqlite"):
        return
    card_alters = [
        ("fsrs_state", "INTEGER DEFAULT 0"),
        ("fsrs_card_json", "TEXT"),
        ("last_review_at", "DATETIME"),
    ]
    account_alters = [
        ("prestashop_customer_id", "VARCHAR(64)"),
        ("prestashop_group_ids", "VARCHAR(256)"),
    ]
    with engine.begin() as conn:
        cols = {row[1] for row in conn.execute(text("PRAGMA table_info(cards)")).fetchall()}
        for name, decl in card_alters:
            if name not in cols:
                conn.execute(text(f"ALTER TABLE cards ADD COLUMN {name} {decl}"))
        tables = {
            row[0]
            for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type='table'")
            ).fetchall()
        }
        if "accounts" in tables:
            acct_cols = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(accounts)")).fetchall()
            }
            for name, decl in account_alters:
                if name not in acct_cols:
                    conn.execute(text(f"ALTER TABLE accounts ADD COLUMN {name} {decl}"))
            # Unique index for PrestaShop customer id (SQLite allows multiple NULLs).
            indexes = {
                row[1]
                for row in conn.execute(text("PRAGMA index_list(accounts)")).fetchall()
            }
            if "ix_accounts_prestashop_customer_id" not in indexes:
                conn.execute(
                    text(
                        "CREATE UNIQUE INDEX IF NOT EXISTS "
                        "ix_accounts_prestashop_customer_id "
                        "ON accounts (prestashop_customer_id)"
                    )
                )


def init_db() -> None:
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _migrate_sqlite()
