import logging
import time

from .database import connect, partitions
from .service import alert, lock

TODAY = "(now() AT TIME ZONE 'America/Sao_Paulo')::date"
DUE = {
    "next_calibration_due_on": "CALIBRATION_DUE",
    "next_maintenance_due_on": "MAINTENANCE_DUE",
    "warranty_expires_on": "WARRANTY_EXPIRING",
}


def run(db):
    lock(db)
    partitions(db)
    db.execute("DELETE FROM core.login_session WHERE expires_at<now()")
    for r in db.execute(
        f"SELECT * FROM ops.inventory_schedule WHERE deleted_at IS NULL AND next_due_on<{TODAY}"
    ):
        alert(
            db,
            "INVENTORY_OVERDUE",
            f"inventory:{r['public_id']}:{r['next_due_on']}",
            "Inventário atrasado",
            location_id=r["location_id"],
            message=str(r["next_due_on"]),
        )
    for col, kind in DUE.items():
        for r in db.execute(
            f"SELECT * FROM core.equipment WHERE deleted_at IS NULL AND {col}<={TODAY}+30"
        ):
            alert(
                db,
                kind,
                f"{kind}:{r['public_id']}:{r[col]}",
                r["name"] + " · " + str(r[col]),
                equipment_id=r["equipment_id"],
            )
    db.execute(
        f"UPDATE ops.maintenance_order SET status='OVERDUE' WHERE scheduled_for<{TODAY} AND status='SCHEDULED' AND deleted_at IS NULL"
    )


if __name__ == "__main__":
    while True:
        try:
            with connect() as db:
                run(db)
        except Exception:
            logging.exception("Falha na rotina de inventário")
        time.sleep(3600)
