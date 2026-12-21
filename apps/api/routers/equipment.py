from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..database import key, update
from ..service import assign, bind, lock, retire
from ..dependencies import manager, connection

router = APIRouter()


class Binding(BaseModel):
    entity: Literal["equipment", "vehicle", "person"]
    owner_id: UUID
    reason: str = ""


@router.post("/tags/{uid}/bind")
def binding(uid: UUID, data: Binding, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    bind(db, uid, data.entity, data.owner_id, data.reason)


class Retirement(BaseModel):
    reason: str = Field(min_length=1)
    status: Literal["RETIRED", "DAMAGED", "LOST"] = "RETIRED"


@router.post("/tags/{uid}/retire")
def retirement(uid: UUID, data: Retirement, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    retire(db, key(db, "tag", uid), data.reason, data.status)


@router.post("/readers/{uid}/revoke")
def revoke(uid: UUID, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    update(
        db,
        "rfid.reader",
        "reader_id",
        key(db, "reader", uid),
        api_key_hash=None,
        is_active=False,
        status="DECOMMISSIONED",
    )


class Assignment(BaseModel):
    vehicle_id: UUID | None = None
    compartment_id: UUID | None = None
    location_id: UUID | None = None
    zone_id: UUID | None = None
    reason: str = ""


@router.post("/equipment/{uid}/assign")
def assignment(uid: UUID, data: Assignment, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    assign(
        db,
        uid,
        data.vehicle_id,
        data.compartment_id,
        data.location_id,
        data.zone_id,
        reason=data.reason,
    )
