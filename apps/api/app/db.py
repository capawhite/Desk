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
connect_args = {"check_same_thread": False} if _ENGINE_URL.startswith("sqlite") else {}
engine = create_engine(_ENGINE_URL, connect_args=connect_args)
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
    alters = [
        ("fsrs_state", "INTEGER DEFAULT 0"),
        ("fsrs_card_json", "TEXT"),
        ("last_review_at", "DATETIME"),
    ]
    with engine.begin() as conn:
        cols = {row[1] for row in conn.execute(text("PRAGMA table_info(cards)")).fetchall()}
        for name, decl in alters:
            if name not in cols:
                conn.execute(text(f"ALTER TABLE cards ADD COLUMN {name} {decl}"))
        # Correspondence games (added after initial ship).
        tables = {
            row[0]
            for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type='table'")
            ).fetchall()
        }
        if "correspondence_games" in tables:
            gcols = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(correspondence_games)")).fetchall()
            }
            if "start_fen" not in gcols:
                conn.execute(
                    text(
                        "ALTER TABLE correspondence_games ADD COLUMN start_fen TEXT "
                        "DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'"
                    )
                )


def init_db() -> None:
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _migrate_sqlite()
