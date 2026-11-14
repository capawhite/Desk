from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from typing import Annotated, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import catalog, store
from app.config import MAX_LICHESS_GAMES, MAX_PGN_BYTES
from app.db import get_db
from app.engine.stockfish import engine_available
from app.chesscom import ChessComError, fetch_recent_games as fetch_chesscom_games
from app.lichess import LichessError, fetch_recent_games as fetch_lichess_games
from app.limits import assert_can_import
from app.models import Job
from app.pipeline.analyze_job import run_analyze_job

router = APIRouter(prefix="/v1/jobs", tags=["jobs"])
_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="grc-analyze")


class JobCreateBody(BaseModel):
    username: str = Field(min_length=1, max_length=128)
    pgn: str = Field(min_length=1)


class LichessImportBody(BaseModel):
    username: str = Field(min_length=1, max_length=128)
    max_games: int = Field(default=MAX_LICHESS_GAMES, ge=1, le=30)


class ChessComImportBody(BaseModel):
    username: str = Field(min_length=1, max_length=128)
    max_games: int = Field(default=MAX_LICHESS_GAMES, ge=1, le=30)


class JobOut(BaseModel):
    id: str
    status: str
    progress: float
    message: str
    error: Optional[str]
    username: str
    games_total: int
    games_matched: int
    games_skipped: int
    positions_total: int
    positions_done: int
    result: Optional[dict] = None


def _job_out(job: Job) -> JobOut:
    result = None
    if job.result_json:
        try:
            result = json.loads(job.result_json)
        except json.JSONDecodeError:
            result = None
    return JobOut(
        id=job.id,
        status=job.status,
        progress=job.progress,
        message=job.message,
        error=job.error,
        username=job.username,
        games_total=job.games_total,
        games_matched=job.games_matched,
        games_skipped=job.games_skipped,
        positions_total=job.positions_total,
        positions_done=job.positions_done,
        result=result,
    )


def _assert_pgn_size(pgn: str) -> None:
    size = len(pgn.encode("utf-8"))
    if size > MAX_PGN_BYTES:
        raise HTTPException(
            413,
            f"PGN is too large ({size} bytes). Maximum is {MAX_PGN_BYTES} bytes.",
        )


def _owned_job(db: Session, job_id: str, session_id: str) -> Job:
    job = db.get(Job, job_id)
    if not job or job.user_id != store.user_key(session_id):
        raise HTTPException(404, "Job not found")
    return job


def _new_job(db: Session, username: str, pgn: str, session_id: str) -> Job:
    assert_can_import(session_id)
    job = Job(
        id=f"job_{uuid4().hex[:16]}",
        user_id=store.user_key(session_id),
        username=username.strip(),
        pgn_text=pgn,
        status="queued",
        message="Queued…",
        progress=0.0,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    _executor.submit(run_analyze_job, job.id, session_id)
    return job


@router.post("", response_model=JobOut)
async def create_job_json(
    body: JobCreateBody,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
):
    if not body.pgn.strip():
        raise HTTPException(422, "PGN is empty")
    _assert_pgn_size(body.pgn)
    return _job_out(_new_job(db, body.username, body.pgn, catalog.session_id_from(request)))


@router.post("/upload", response_model=JobOut)
async def create_job_upload(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    username: Annotated[str, Form()],
    file: UploadFile = File(...),
):
    raw = await file.read()
    if len(raw) > MAX_PGN_BYTES:
        raise HTTPException(
            413,
            f"PGN is too large ({len(raw)} bytes). Maximum is {MAX_PGN_BYTES} bytes.",
        )
    try:
        pgn = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(422, "PGN must be UTF-8 text") from exc
    if not pgn.strip():
        raise HTTPException(422, "PGN file is empty")
    return _job_out(_new_job(db, username, pgn, catalog.session_id_from(request)))


@router.post("/lichess", response_model=JobOut)
def import_lichess(
    body: LichessImportBody,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
):
    # Cap by server MAX_LICHESS_GAMES (env) and body (1–30).
    count = max(1, min(int(body.max_games), MAX_LICHESS_GAMES, 30))
    try:
        pgn = fetch_lichess_games(body.username, max_games=count)
    except LichessError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc
    return _job_out(_new_job(db, body.username, pgn, catalog.session_id_from(request)))


@router.post("/chesscom", response_model=JobOut)
def import_chesscom(
    body: ChessComImportBody,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
):
    count = max(1, min(int(body.max_games), MAX_LICHESS_GAMES, 30))
    try:
        pgn = fetch_chesscom_games(body.username, max_games=count)
    except ChessComError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc
    return _job_out(_new_job(db, body.username, pgn, catalog.session_id_from(request)))


@router.get("/{job_id}", response_model=JobOut)
def get_job(job_id: str, request: Request, db: Annotated[Session, Depends(get_db)]):
    sid = catalog.session_id_from(request)
    return _job_out(_owned_job(db, job_id, sid))


@router.get("")
def list_jobs(request: Request, db: Annotated[Session, Depends(get_db)], limit: int = 20):
    sid = catalog.session_id_from(request)
    uid = store.user_key(sid)
    rows = (
        db.query(Job)
        .filter(Job.user_id == uid)
        .order_by(Job.created_at.desc())
        .limit(min(limit, 100))
        .all()
    )
    return {"data": [_job_out(j) for j in rows], "engine_available": engine_available()}
