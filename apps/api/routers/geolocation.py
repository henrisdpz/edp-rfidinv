from uuid import UUID

from fastapi import APIRouter, Depends, Query

from .. import positions
from ..dependencies import account, operator, connection

router = APIRouter()


@router.get("/geolocation/search")
def position_search(q: str = Query("", max_length=120), u=Depends(account), db=Depends(connection, scope="function")):
    return positions.search(db, q)


@router.get("/geolocation/assets/{uid}/history")
def position_history(uid: UUID, u=Depends(account), db=Depends(connection, scope="function")):
    return positions.history(db, uid)


@router.post("/geolocation/assets/{uid}/readings", status_code=201)
def position_reading(uid: UUID, data: positions.Coordinates, u=Depends(operator), db=Depends(connection, scope="function")):
    return positions.record(db, uid, data, u["app_user_id"])
