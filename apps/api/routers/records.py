from typing import Literal
from uuid import UUID

import psycopg
from fastapi import APIRouter, Body, Depends, HTTPException, Query

from ..controls import policy, ROLES, require_scope, LOCAL_CATALOG
from ..catalog import fields, history, listing, save
from ..database import catalog, find, one, schema, tables, update
from ..service import assign, lock, now
from ..dependencies import account, manager, connection

router = APIRouter()


@router.get("/schema")
def metadata(u=Depends(account), db=Depends(connection, scope="function")):
    rules = policy(db)
    names = catalog | history
    if u["role"] != "ADMIN":
        names = names - {"app_user"}
    if u["role"] not in ("ADMIN", "AUDITOR"):
        names = names - {"audit_log"}
    return dict(
        password_policy=dict(minimum=rules.minimum, hint=rules.password_hint()),
        denied=u.get("denied", {}),
        lists=rules.lists, justification=rules.justification,
        enums={**schema["enums"], "custom_type":{v:v for v in rules.lists.get("maintenance","").splitlines()}, "custom_role": {k:k for k in rules.profiles if k not in ROLES} if u["role"]=="ADMIN" else {}},
        entities={
            n: dict(
                columns=fields(n, u["role"]),
                form=fields(n, u["role"], True)
                if (not u["scope_site"] or n in LOCAL_CATALOG) and n in catalog and u["role"] in ("ADMIN", "MANAGER")
                else {},
            )
            for n in sorted(names)
        },
    )


@router.get("/records/{name}")
def records(
    name: str,
    cursor: UUID | None = None,
    limit: int = Query(100, ge=1, le=500),
    q: str = "",
    sort: Literal["asc", "desc"] = "asc",
    session_id: UUID | None = None,
    u=Depends(account),
    db=Depends(connection, scope="function"),
):
    return listing(db, name, u["role"], cursor, limit, q, sort, session_id, u)


@router.post("/records/{name}")
def create(name: str, data: dict, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    vehicle = data.pop("initial_vehicle_id", None) if name == "equipment" else None
    require_scope(db,u,"vehicle",vehicle)
    created = save(db, name, u, data)
    if vehicle:
        assign(db, created["id"], vehicle, reason="Cadastro na hierarquia")
    return created


@router.patch("/records/{name}/{uid}")
def edit(name: str, uid: UUID, data: dict, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    return save(db, name, u, data, uid)


@router.delete("/records/{name}/{uid}")
def archive(name: str, uid: UUID, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    fields(name, u["role"])
    if name=="equipment" and "loss" in u.get("denied",{}).get(name,[]):
        raise HTTPException(403,"Baixa bloqueada.")
    if name not in catalog or name == "tag" or uid == u["public_id"]:
        raise HTTPException(409, "Registro protegido.")
    row = find(db, name, uid)
    t = tables[name]
    if name == "equipment":
        db.execute("UPDATE core.equipment SET parent_id=NULL WHERE parent_id=%s AND deleted_at IS NULL",
                   (row["equipment_id"],))
    for other in catalog | {"equipment_assignment", "tag_binding"}:
        target = tables[other]
        for k, f in target["fields"].items():
            if f.get("ref") == name:
                active = "is_current" if other not in catalog else "deleted_at IS NULL"
                if one(
                    db,
                    f"SELECT 1 FROM {target['table']} WHERE {k}=%s AND {active} LIMIT 1",
                    row[t["pk"]],
                ):
                    raise HTTPException(409, "Remova os vínculos ativos primeiro.")
    update(db, t["table"], "public_id", uid, deleted_at=now())


@router.post("/tags/import")
def bulk(data: list[dict], u=Depends(manager), db=Depends(connection, scope="function")):
    if not 1 <= len(data) <= 5000:
        raise HTTPException(422, "Envie de 1 a 5.000 tags.")
    lock(db)
    return [save(db, "tag", u, item) for item in data]


MASTER_IMPORTS = {
    "location", "location_zone", "vehicle_compartment", "person", "supplier",
    "equipment_category", "equipment_model", "equipment_kit", "equipment_kit_item",
}


@router.post("/records/{name}/import")
def import_catalog(
    name: str,
    data: list[dict] = Body(min_length=1, max_length=1000),
    u=Depends(manager),
    db=Depends(connection, scope="function"),
):
    if name not in MASTER_IMPORTS:
        raise HTTPException(403, "Importação indisponível para este cadastro.")
    return import_batch(db, name, u, data)


@router.post("/readers/import")
def import_readers(
    data: list[dict] = Body(min_length=1, max_length=1000),
    u=Depends(manager),
    db=Depends(connection, scope="function"),
):
    return import_batch(db, "reader", u, data)


def import_batch(db, name, u, data):
    lock(db)
    created = []
    for line, row in enumerate(data, start=2):
        try:
            created.append(save(db, name, u, row))
        except HTTPException as exc:
            raise HTTPException(exc.status_code, f"Linha {line}: {exc.detail}") from exc
        except (psycopg.IntegrityError, psycopg.DataError) as exc:
            raise HTTPException(409, f"Linha {line}: valor inválido, duplicado ou incompatível.") from exc
    return created
