from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..controls import policy, scoped_table
from ..database import find, insert, one, update
from ..service import assign, lock, now
from ..dependencies import account, manager, connection
from ..report_queries import UNSEEN

router = APIRouter()


class Resolution(BaseModel):
    status: Literal["ACKNOWLEDGED", "RESOLVED", "IGNORED", "ESCALATED"]
    note: str = ""
    correct_assignment: bool = False


@router.post("/divergences/{uid}")
def resolve(uid: UUID, data: Resolution, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    r = find(db, "scan_result", uid)
    rules = policy(db)
    if data.status != "IGNORED" and "resolve" in u.get("denied", {}).get("scan_result", []):
        raise HTTPException(403, "Sem permissão para resolver.")
    if data.status == "IGNORED":
        if "ignore" in u.get("denied", {}).get("scan_result", []):
            raise HTTPException(403, "Sem permissão para ignorar.")
        if rules.lists.get("ignore") and data.note and data.note.strip() not in rules.lists["ignore"].splitlines():
            raise HTTPException(422, "Use um motivo cadastrado.")
    if (not data.note.strip() and (rules.justification or data.status != "IGNORED")) or r["resolution_status"] in ("IGNORED", "RESOLVED"):
        raise HTTPException(409, "Confira a justificativa e a situação da divergência.")
    if data.correct_assignment:
        if (
            data.status != "RESOLVED"
            or r["result_status"] not in ("EXTRA", "WRONG_VEHICLE")
            or not r["equipment_id"]
        ):
            raise HTTPException(422, "Correção indisponível.")
        s = one(
            db,
            """SELECT e.public_id equipment,v.public_id vehicle,l.public_id location,z.public_id zone
            FROM rfid.scan_session s JOIN core.equipment e ON e.equipment_id=%s
            JOIN core.location l USING(location_id) LEFT JOIN core.vehicle v USING(vehicle_id)
            LEFT JOIN core.location_zone z ON z.location_zone_id=s.zone_id WHERE s.session_id=%s""",
            r["equipment_id"],
            r["session_id"],
        )
        assign(
            db,
            s["equipment"],
            s["vehicle"],
            location=s["location"],
            zone=s["zone"] if not s["vehicle"] else None,
            session=r["session_id"],
            reason=data.note,
        )
    update(
        db,
        "rfid.scan_result",
        "public_id",
        uid,
        resolution_status=data.status,
        resolution_note=data.note,
        resolved_by=u["app_user_id"],
        resolved_at=now(),
    )


@router.post("/alerts/{uid}")
def change_alert(
    uid: UUID, data: Resolution, u=Depends(manager), db=Depends(connection, scope="function")
):
    lock(db)
    find(db, "alert", uid)
    if not data.note.strip() or data.status not in ("ACKNOWLEDGED", "RESOLVED"):
        raise HTTPException(422, "Situação inválida.")
    prefix = "acknowledged" if data.status == "ACKNOWLEDGED" else "resolved"
    update(
        db,
        "ops.alert",
        "public_id",
        uid,
        status=data.status,
        resolution_note=data.note,
        **{prefix + "_by": u["app_user_id"], prefix + "_at": now()},
    )


@router.post("/equipment/{uid}/confirm-loss")
def loss(uid: UUID, data: dict | None = None, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    reason = (data or {}).get("reason")
    reasons = policy(db).lists.get("loss","").splitlines()
    if reasons and reason not in reasons:
        raise HTTPException(422,"Informe o motivo de baixa.")
    if not one(db, f"SELECT 1 FROM ({UNSEEN}) x WHERE suspect AND id=%s", uid):
        raise HTTPException(409, "Critério de perda ainda não atendido.")
    e = find(db, "equipment", uid)
    db.execute(
        "UPDATE ops.equipment_assignment SET unassigned_at=clock_timestamp() WHERE equipment_id=%s AND is_current",
        (e["equipment_id"],),
    )
    update(
        db,
        "core.equipment",
        "public_id",
        uid,
        status="LOST",
        current_vehicle_id=None,
        current_compartment_id=None,
        current_location_id=None,
        current_zone_id=None,
    )
    insert(
        db,
        "ops.movement",
        equipment_id=e["equipment_id"],
        movement_type="LOSS", notes=reason,
        occurred_at=now(),
        from_vehicle_id=e["current_vehicle_id"],
    )


@router.get("/notifications")
def notifications(u=Depends(account), db=Depends(connection,scope="function")):
    rules = policy(db)
    alerts = scoped_table("alert",u)
    rows = db.execute(f"""SELECT a.public_id id,a.alert_type,a.severity,l.public_id site
        FROM {alerts} a LEFT JOIN core.equipment e USING(equipment_id)
        LEFT JOIN core.location l ON l.location_id=coalesce(a.location_id,e.current_location_id,e.home_location_id)
        WHERE a.status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS') ORDER BY a.raised_at DESC""")
    ids = []
    for row in rows:
        channels = rules.channels.get(row["alert_type"])
        recipients = rules.recipients.get(str(row["site"]))
        if channels is not None and row["severity"] not in channels:
            continue
        if not recipients or str(u["public_id"]) in recipients.split(","):
            ids.append(row["id"])
    return ids
