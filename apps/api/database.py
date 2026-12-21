import hashlib
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from fastapi import HTTPException
from psycopg.rows import dict_row

load_dotenv(".env.rfid")
schema = json.loads(Path("db/schema.json").read_text(encoding="utf8"))
tables = schema["tables"]


def field(label, ref=None, typ="bigint", required=False):
    return dict(label=label, ref=ref, type=typ, required=required)


tables["app_user"]["fields"].update(
    scope_site=field("Sede de acesso", "location"),
    scope_zone=field("Zona de acesso", "location_zone"),
    custom_role=field("Perfil personalizado", typ="custom_role"),
)
tables["inventory_schedule"] = dict(
    table="ops.inventory_schedule",
    pk="inventory_schedule_id",
    fields={
        "location_id": field("Sede", "location", required=True),
        "zone_id": field("Zona", "location_zone"),
        "frequency_days": field("Intervalo em dias", typ="integer", required=True),
        "next_due_on": field("Próximo inventário", typ="date", required=True),
        "responsible_person_id": field("Responsável", "person", required=True),
    },
)
tables["equipment"]["fields"]["current_zone_id"] = field("Zona atual", "location_zone")
tables["maintenance_order"]["fields"]["custom_type"] = field("Tipo personalizado",typ="custom_type")
tables["reader"]["fields"].update(
    queue_depth=field("Fila na última sincronização",typ="integer"),
    last_sync_at=field("Último envio", typ="timestamptz"),
    app_version=field("Versão", typ="text"),
)
tables["scan_session"]["fields"]["include_vehicles"] = field(
    "Incluir veículos", typ="boolean"
)
tables["equipment"]["fields"]["parent_id"] = field("Ativo pai", "equipment")
catalog = set(
    "location location_zone vehicle vehicle_compartment equipment_category equipment_model equipment person supplier equipment_kit equipment_kit_item maintenance_order inventory_schedule reader tag app_user".split()
)
for name in catalog:
    tables[name]["fields"]["deleted_at"] = field("Arquivado", typ="timestamptz")


def connect():
    return psycopg.connect(
        os.environ["RFID_DATABASE_URL"], row_factory=dict_row, options="-c timezone=UTC"
    )


def one(db, sql, *args):
    return db.execute(sql, args).fetchone()


def insert(db, name, /, **data):
    cols = ", ".join(data)
    marks = ", ".join(["%s"] * len(data))
    return one(
        db, f"INSERT INTO {name} ({cols}) VALUES ({marks}) RETURNING *", *data.values()
    )


def update(db, name, pk, key, /, **data):
    sets = ", ".join(f"{k}=%s" for k in data)
    return one(
        db, f"UPDATE {name} SET {sets} WHERE {pk}=%s RETURNING *", *data.values(), key
    )


def find(db, name, uid):
    if uid is None:
        return None
    t = tables[name]
    active = " AND deleted_at IS NULL" if "deleted_at" in t["fields"] else ""
    row = one(db, f"SELECT * FROM {t['table']} WHERE public_id=%s{active}", uid)
    if not row:
        raise HTTPException(404, "Registro indisponível.")
    return row


def key(db, name, uid):
    if uid is None:
        return None
    try:
        from uuid import UUID

        public = UUID(str(uid))
    except ValueError:
        raise HTTPException(422, "Informe um UUID válido.")
    return find(db, name, public)[tables[name]["pk"]]


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def partitions(db):
    month = datetime.now(timezone.utc).replace(
        day=1, hour=0, minute=0, second=0, microsecond=0
    )
    for i in range(-12, 3):
        year, month_index = divmod(month.year * 12 + month.month - 1 + i, 12)
        start = month.replace(year=year, month=month_index + 1)
        end = (start + timedelta(days=32)).replace(day=1)
        db.execute(
            f"CREATE TABLE IF NOT EXISTS rfid.events_{start:%Y%m} PARTITION OF rfid.read_event FOR VALUES FROM ('{start}') TO ('{end}')"
        )
    months = one(db, "SELECT coalesce((settings->>'retention')::int,12) n FROM core.organization")["n"]
    year, idx = divmod(month.year * 12 + month.month - 1 - months, 12)
    cutoff = month.replace(year=year, month=idx+1)
    for r in db.execute(
        "SELECT relname FROM pg_class WHERE relnamespace='rfid'::regnamespace AND relname ~ '^events_[0-9]{6}$' AND relispartition"
    ):
        if r["relname"] < f"events_{cutoff:%Y%m}":
            db.execute("DROP TABLE rfid." + r["relname"])


def migrate():
    with connect() as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS public.rfid_version(name text primary key)"
        )
        for path in sorted(Path("db/migrations").glob("*.sql")):
            db.execute("LOCK TABLE public.rfid_version IN EXCLUSIVE MODE")
            if not one(
                db, "SELECT name FROM public.rfid_version WHERE name=%s", path.name
            ):
                db.execute(path.read_text(encoding="utf8"))
                insert(db, "public.rfid_version", name=path.name)
            db.commit()
        partitions(db)


if __name__ == "__main__":
    migrate()
