from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from ..controls import require_scope
from ..database import find, key, update
from ..rules import Session
from ..service import device, lock, now, process, reference
from ..dependencies import account, operator, connection

router = APIRouter()


@router.get("/sync/reference")
def package(
    location_id: UUID,
    reader_id: UUID,
    x_device_token: str = Header(),
    u=Depends(operator),
    db=Depends(connection, scope="function"),
):
    require_scope(db,u,"location",location_id)
    require_scope(db,u,"reader",reader_id)
    loc = key(db, "location", location_id)
    rid = device(db, reader_id, x_device_token, loc)
    update(db, "rfid.reader", "reader_id", rid, last_sync_at=now(), app_version="1")
    return reference(db, loc,u)


@router.post("/sessions")
def opening(
    data: Session,
    x_device_token: str = Header(),
    u=Depends(operator),
    db=Depends(connection, scope="function"),
):
    return process(db, u, data, x_device_token, True)


@router.post("/sync/sessions")
def sync(
    data: Session,
    x_device_token: str = Header(),
    u=Depends(operator),
    db=Depends(connection, scope="function"),
):
    return process(db, u, data, x_device_token)


@router.post("/sessions/{uid}/close")
def close(
    uid: UUID,
    data: Session,
    x_device_token: str = Header(),
    u=Depends(operator),
    db=Depends(connection, scope="function"),
):
    return process(db, u, data, x_device_token, path_id=uid)


@router.get("/sessions/{uid}")
def detail(uid: UUID, u=Depends(account), db=Depends(connection, scope="function")):
    require_scope(db,u,"scan_session",uid)
    row = find(db, "scan_session", uid)
    return dict(
        id=uid,
        status=row["status"],
        summary=row["summary"],
        signature=row["signature"] if u["role"] in ("ADMIN", "MANAGER") else None,
    )


class Signature(BaseModel):
    driver_person_id: UUID
    signature: str = Field(min_length=1, max_length=100000)


@router.post("/sessions/{uid}/sign")
def sign(uid: UUID, data: Signature, u=Depends(operator), db=Depends(connection, scope="function")):
    lock(db)
    require_scope(db,u,"scan_session",uid)
    require_scope(db,u,"person",data.driver_person_id)
    s = find(db, "scan_session", uid)
    if s["signed_at"] or s["created_by"] != u["app_user_id"] or not s["ended_at"]:
        raise HTTPException(409, "Assinatura indisponível.")
    driver = key(db, "person", data.driver_person_id)
    update(
        db,
        "rfid.scan_session",
        "public_id",
        uid,
        signed_by_person_id=driver,
        driver_person_id=driver,
        signed_at=now(),
        signature=data.signature,
    )
