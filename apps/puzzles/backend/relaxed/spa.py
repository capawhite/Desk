"""Serve the Vite build from the same origin as the API."""

from __future__ import annotations

import mimetypes
from pathlib import Path
from typing import Optional

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse

from relaxed.config import web_dist

mimetypes.add_type("application/wasm", ".wasm")

_API_PREFIXES = ("v1/", "docs", "redoc", "openapi.json", "health")


def _safe_file(dist: Path, relative: str) -> Optional[Path]:
    if not relative or relative.endswith("/"):
        return None
    candidate = (dist / relative).resolve()
    try:
        candidate.relative_to(dist.resolve())
    except ValueError:
        return None
    return candidate if candidate.is_file() else None


def spa_response(full_path: str = ""):
    dist = web_dist()
    if full_path.startswith(_API_PREFIXES):
        return JSONResponse({"detail": "Not Found"}, status_code=404)
    found = _safe_file(dist, full_path)
    if found is not None:
        headers = {}
        if full_path.startswith("assets/"):
            headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return FileResponse(found, headers=headers)
    index = dist / "index.html"
    if index.is_file():
        # HTML entry must revalidate so embeds pick up new hashed assets.
        return FileResponse(
            index,
            headers={"Cache-Control": "no-cache"},
        )
    return JSONResponse({"service": "relaxed", "ui": "not built"})


def mount_spa(app: FastAPI) -> None:
    @app.get("/")
    def spa_root():
        return spa_response("")

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str):
        return spa_response(full_path)
