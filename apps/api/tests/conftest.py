"""Isolate API tests on a temporary SQLite DB (never touch data/grc.db)."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest

# Must run before any `app.*` import in test modules.
_FD, _TMP_DB_PATH = tempfile.mkstemp(prefix="desk_test_", suffix=".db")
os.close(_FD)
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB_PATH}"


@pytest.fixture(scope="session", autouse=True)
def _temp_sqlite_db():
    from app.db import init_db

    init_db()
    yield
    # Non-daemon job workers / Stockfish keep pytest alive without an explicit shutdown.
    try:
        from app.api.jobs import shutdown_job_executor

        shutdown_job_executor()
    except Exception:  # noqa: BLE001
        pass
    try:
        from app.engine.stockfish import shutdown_engine

        shutdown_engine()
    except Exception:  # noqa: BLE001
        pass
    path = Path(_TMP_DB_PATH)
    path.unlink(missing_ok=True)
    for suffix in ("-wal", "-shm", "-journal"):
        Path(str(path) + suffix).unlink(missing_ok=True)
