import os
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from psycopg.types.json import Jsonb

from .. import integrations
from ..controls import Policy, policy, ROLES
from ..catalog import save
from ..database import one
from ..service import lock
from ..dependencies import admin, connection

router = APIRouter()


@router.get("/admin/settings")
def settings(request: Request, u=Depends(admin), db=Depends(connection, scope="function")):
    health = one(db, """SELECT last_job_at,
        (SELECT count(*) FROM rfid.scan_session WHERE ended_at IS NULL) open_sessions
        FROM core.organization""")
    queue = one(db,"SELECT sum(queue_depth) total FROM rfid.reader WHERE is_active AND deleted_at IS NULL")
    return dict(policy=policy(db), version=request.app.version, queue=queue["total"],
                oidc_issuer=os.getenv("RFID_OIDC_ISSUER") if request.app.state.oidc else None,
                backup=integrations.backup_available(), **health)


@router.post("/admin/backup")
def backup(u=Depends(admin),db=Depends(connection,scope="function")):
    return integrations.backup(db)


@router.put("/admin/settings")
def configure(data: Policy, request: Request, u=Depends(admin), db=Depends(connection, scope="function")):
    lock(db)
    data.check_ip(request)
    if data.sso and not integrations.enabled(request.app.state.oidc,data):
        raise HTTPException(422,"Configure o provedor OIDC no servidor.")
    if "ADMIN" not in data.mfa or any(role not in ROLES for role in data.mfa):
        raise HTTPException(422, "MFA obrigatório para administradores.")
    if one(db, """SELECT 1 FROM core.app_user WHERE is_active AND deleted_at IS NULL
               AND role::text=ANY(%s) AND otp_secret IS NULL""", data.mfa):
        raise HTTPException(409, "Ative o MFA nas contas desses perfis antes de torná-lo obrigatório.")
    for row in db.execute("SELECT DISTINCT role,custom_role FROM core.app_user WHERE custom_role IS NOT NULL AND deleted_at IS NULL"):
        if data.profiles.get(row["custom_role"], {}).get("base") != [row["role"]]:
            raise HTTPException(409, "Perfil personalizado em uso.")
    db.execute("UPDATE core.organization SET settings=settings || %s", (Jsonb(data.model_dump()),))
    return data


@router.post("/admin/users/import")
def import_users(data: list[dict] = Body(min_length=1, max_length=200), u=Depends(admin), db=Depends(connection, scope="function")):
    lock(db)
    result = []
    for line, item in enumerate(data, 2):
        if item.get("role", "VIEWER") not in ROLES[1:] or item.get("role","VIEWER") in policy(db).mfa:
            raise HTTPException(422, f"Linha {line}. Cadastre perfis com MFA individualmente.")
        result.append(save(db, "app_user", u, item))
    return result


class BulkUsers(BaseModel):
    ids: list[UUID] = Field(min_length=1, max_length=500)
    role: Literal["MANAGER", "OPERATOR", "AUDITOR", "VIEWER"] | None = None


@router.post("/admin/users/bulk")
def bulk_users(data: BulkUsers, u=Depends(admin), db=Depends(connection, scope="function")):
    lock(db)
    for uid in set(data.ids):
        values = dict(role=data.role, custom_role=None) if data.role else dict(is_active=False)
        if save(db, "app_user", u, values, uid).get("otp_secret"):
            raise HTTPException(409, "Configure o MFA individualmente.")
    return {"count": len(set(data.ids))}
