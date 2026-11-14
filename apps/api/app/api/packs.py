from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app import catalog

router = APIRouter(prefix="/v1/packs", tags=["packs"])


class PackOut(BaseModel):
    id: str
    name: str
    description: str
    enabled: bool
    card_count: int


class PackPatchIn(BaseModel):
    enabled: bool


@router.get("")
def list_packs(request: Request):
    sid = catalog.session_id_from(request)
    data = catalog.list_packs_for_session(sid)
    return {"data": data, "count": len(data)}


@router.patch("/{pack_id}", response_model=PackOut)
def patch_pack(pack_id: str, body: PackPatchIn, request: Request):
    sid = catalog.session_id_from(request)
    meta = catalog.get_pack_def(pack_id)
    if meta is None:
        raise HTTPException(404, "Pack not found")
    try:
        enabled = catalog.set_pack(sid, pack_id, bool(body.enabled))
    except KeyError as exc:
        raise HTTPException(404, "Pack not found") from exc
    return PackOut(
        id=pack_id,
        name=meta["name"],
        description=meta["description"],
        enabled=enabled,
        card_count=catalog.pack_card_count(pack_id),
    )
