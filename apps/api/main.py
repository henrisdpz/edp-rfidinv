import csv
import io
import json
import logging
import os
import secrets
import time
from base64 import b64decode
from binascii import Error as Base64Error
from collections import Counter, defaultdict
from datetime import timedelta
from typing import Literal
from uuid import UUID, uuid4

import psycopg
import pyotp
from argon2.exceptions import VerificationError
from fastapi import (
    APIRouter,
    Body,
    Depends,
    FastAPI,
    Header,
    HTTPException,
    Query,
    Request,
    Response,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from starlette.exceptions import HTTPException as WebError

from starlette.responses import RedirectResponse
from . import positions, integrations
from .controls import Preferences, Policy, policy, check_access, scoped_table, ROLES, scoped_query, require_scope, LOCAL_CATALOG
from psycopg.types.json import Jsonb
from .catalog import fields, hasher, history, listing, save
from .database import (
    catalog,
    connect,
    digest,
    find,
    insert,
    key,
    one,
    schema,
    tables,
    update,
)
from .jobs import DUE, TODAY
from .rules import Session
from .service import assign, bind, device, lock, now, process, reference, retire

app = FastAPI(title="SmartTrack RFID", version="1.0")
oidc = integrations.register_oidc(app)
api = APIRouter(prefix="/api/v1")
metrics = Counter()
rates = defaultdict(int)


def problem(request, status, detail):
    return JSONResponse(
        dict(
            type="about:blank",
            title="Falha na solicitação",
            detail=detail,
            status=status,
            instance=request.url.path,
            request_id=request.state.rid,
        ),
        status,
        media_type="application/problem+json",
    )


@app.exception_handler(WebError)
async def http_error(request, exc):
    return problem(request, exc.status_code, exc.detail)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return problem(
        request,
        422,
        "Revise os dados enviados. "
        + ", ".join(".".join(map(str, e["loc"])) for e in exc.errors()[:3]),
    )


@app.exception_handler(psycopg.IntegrityError)
@app.exception_handler(psycopg.DataError)
async def conflict(request, exc):
    return problem(
        request,
        409,
        "Valor inválido, duplicado ou incompatível com os vínculos existentes.",
    )


@app.middleware("http")
async def logging_request(request: Request, call_next):
    start = time.monotonic()
    request.state.rid = str(uuid4())
    bucket = (request.client.host if request.client else "", int(start // 60))
    if len(rates) > 500:
        for k in list(rates):
            if k[1] != bucket[1]:
                rates.pop(k, None)
    rates[bucket] += 1
    if rates[bucket] > 600:
        response = problem(request, 429, "Aguarde um minuto.")
    else:
        try:
            response = await call_next(request)
        except psycopg.OperationalError:
            response = problem(request, 503, "Banco indisponível.")
    response.headers["X-Request-ID"] = request.state.rid
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    metrics[str(response.status_code)] += 1
    logging.getLogger("uvicorn.error").info(
        json.dumps(
            dict(
                request_id=request.state.rid,
                path=request.url.path,
                status=response.status_code,
                ms=round(1000 * (time.monotonic() - start)),
            )
        )
    )
    return response


def connection():
    with connect() as db:
        yield db


def account(request: Request, db=Depends(connection, scope="function")):
    token = request.cookies.get("rfid_session", "")
    u = one(
        db,
        """SELECT u.* FROM core.login_session s JOIN core.app_user u USING(app_user_id)
        WHERE digest=%s AND expires_at>now() AND is_active AND deleted_at IS NULL""",
        digest(token),
    )
    if not u:
        raise HTTPException(401, "Entre novamente.")
    db.execute(
        "SELECT set_config('app.actor',%s,true),set_config('app.request',%s,true)",
        (str(u["app_user_id"]), request.state.rid),
    )
    rules = policy(db)
    rules.check_ip(request)
    check_access(request, u, rules)
    return u


def operator(user=Depends(account)):
    if user["role"] not in ("ADMIN", "MANAGER", "OPERATOR"):
        raise HTTPException(403, "Perfil de consulta.")
    return user


def manager(user=Depends(operator)):
    if user["role"] == "OPERATOR":
        raise HTTPException(403, "Ação restrita à gestão.")
    return user


class Login(BaseModel):
    username: str
    password: str = Field(max_length=256)
    otp: str = ""


def identity(u):
    return dict(
        id=u["public_id"], username=u["username"], role=u["role"],
        avatar=u["avatar"], theme=u["theme"], preferences=u["preferences"],
        email=u["email"], mfa_enabled=u["mfa_enabled"], scoped=bool(u["scope_site"]),
    )


def issue(db, u, response):
    token = secrets.token_urlsafe(40)
    hours = policy(db).hours
    insert(db, "core.login_session", digest=digest(token), app_user_id=u["app_user_id"],
           expires_at=now()+timedelta(hours=hours))
    response.set_cookie(
        "rfid_session",
        token,
        httponly=True,
        samesite="strict",
        secure=os.getenv("RFID_HTTPS") == "1",
        max_age=hours*3600,
    )
    return identity(u)


def password_matches(user, password):
    try:
        return bool(user["password_hash"]) and hasher.verify(user["password_hash"], password)
    except VerificationError:
        return False


def record_auth_failure(db, user):
    count = user["failed_login_count"] + 1
    attempts = policy(db).attempts
    update(
        db, "core.app_user", "app_user_id", user["app_user_id"],
        failed_login_count=count % attempts,
        locked_until=now() + timedelta(minutes=15) if count >= attempts else None,
    )
    db.commit()


@api.post("/auth/login")
def login(data: Login, request: Request, response: Response, db=Depends(connection, scope="function")):
    u = one(
        db,
        "SELECT * FROM core.app_user WHERE username=%s AND is_active AND deleted_at IS NULL FOR UPDATE",
        data.username,
    )
    rules = policy(db)
    rules.check_ip(request)
    if u and (not u["locked_until"] or u["locked_until"] <= now()):
        if password_matches(u, data.password) and (
            (not u["mfa_enabled"] and u["role"] not in rules.mfa and u["role"] != "ADMIN")
            or (
                u["otp_secret"]
                and pyotp.TOTP(u["otp_secret"]).verify(data.otp, valid_window=1)
            )
        ):
            update(
                db,
                "core.app_user",
                "app_user_id",
                u["app_user_id"],
                failed_login_count=0,
                locked_until=None,
                last_login_at=now(),
            )
            insert(db, "core.login_history", app_user_id=u["app_user_id"])
            return issue(db, u, response)
        record_auth_failure(db, u)
    raise HTTPException(401, "Credenciais inválidas ou conta bloqueada.")


@api.get("/auth/provider")
def provider(db=Depends(connection,scope="function")):
    return {"enabled":integrations.enabled(oidc, policy(db))}


@api.get("/auth/oidc")
async def corporate(request: Request, db=Depends(connection,scope="function")):
    rules = policy(db)
    rules.check_ip(request)
    if not integrations.enabled(oidc, rules):
        raise HTTPException(404,"SSO indisponível.")
    return await oidc.authorize_redirect(request, os.environ["RFID_OIDC_CALLBACK"])


@api.get("/auth/oidc/callback")
async def callback(request: Request, db=Depends(connection,scope="function")):
    rules = policy(db)
    rules.check_ip(request)
    if not integrations.enabled(oidc, rules):
        raise HTTPException(404,"SSO indisponível.")
    sub, mfa = await integrations.subject(oidc,request,rules)
    u = one(db, """SELECT * FROM core.app_user WHERE external_subject=%s AND auth_provider=%s
             AND is_active AND deleted_at IS NULL AND (locked_until IS NULL OR locked_until<=now())
             FOR UPDATE""", sub, rules.issuer)
    if not u or ((u["mfa_enabled"] or u["role"] in rules.mfa) and not mfa):
        raise HTTPException(403,"Confira o vínculo da conta e o MFA corporativo.")
    uid = u["app_user_id"]
    update(db,"core.app_user","app_user_id",uid,failed_login_count=0,last_login_at=now())
    insert(db,"core.login_history",app_user_id=uid)
    response = RedirectResponse("/",status_code=303)
    issue(db,u,response)
    return response


@api.get("/auth/me")
def me(u=Depends(account)):
    return identity(u)


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=8, max_length=256)


@api.put("/auth/password")
def change_password(
    data: PasswordChange, request: Request, response: Response,
    u=Depends(account), db=Depends(connection, scope="function"),
):
    user_id = u["app_user_id"]
    user = one(db, "SELECT * FROM core.app_user WHERE app_user_id=%s FOR UPDATE", user_id)
    if not one(
        db, "SELECT 1 FROM core.login_session WHERE digest=%s AND expires_at>now()",
        digest(request.cookies.get("rfid_session", "")),
    ):
        raise HTTPException(401, "Entre novamente.")
    if user["locked_until"] and user["locked_until"] > now():
        raise HTTPException(429, "Conta bloqueada temporariamente. Tente novamente mais tarde.")
    if not password_matches(user, data.current_password):
        record_auth_failure(db, user)
        raise HTTPException(403, "A senha atual está incorreta.")
    policy(db).validate_password(data.new_password)
    if data.current_password == data.new_password:
        raise HTTPException(422, "Escolha uma senha diferente da atual.")
    user = update(
        db, "core.app_user", "app_user_id", user_id,
        password_hash=hasher.hash(data.new_password), failed_login_count=0, locked_until=None,
    )
    db.execute("DELETE FROM core.login_session WHERE app_user_id=%s", (user_id,))
    return issue(db, user, response)


class ProfileChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    preferences: Preferences | None = None
    email: str | None = Field(None, pattern=r"^[^@\s]+@[^@\s]+$", max_length=254)
    avatar: str | None = Field(default=None, max_length=350_000)
    theme: Literal["light", "dark"] | None = None


def validate_avatar(avatar):
    signatures = {
        "data:image/png;base64": b"\x89PNG\r\n\x1a\n",
        "data:image/jpeg;base64": b"\xff\xd8\xff",
        "data:image/webp;base64": b"RIFF",
    }
    prefix, _, content = avatar.partition(",")
    try:
        image = b64decode(content, validate=True)
    except (Base64Error, ValueError):
        image = b""
    if (
        prefix not in signatures or len(image) > 256 * 1024
        or not image.startswith(signatures[prefix])
        or (prefix == "data:image/webp;base64" and image[8:12] != b"WEBP")
    ):
        raise HTTPException(422, "Envie uma imagem PNG, JPEG ou WebP de até 256 KB.")


@api.patch("/auth/profile")
def change_profile(data: ProfileChange, u=Depends(account), db=Depends(connection, scope="function")):
    changes = data.model_dump(exclude_unset=True)
    if not changes or ("theme" in changes and data.theme is None):
        raise HTTPException(422, "Informe a foto ou um tema válido.")
    if "preferences" in changes:
        if data.preferences is None:
            raise HTTPException(422, "Preferências inválidas.")
        row = one(db,"SELECT preferences FROM core.app_user WHERE app_user_id=%s FOR UPDATE",u["app_user_id"])
        changes["preferences"] = Jsonb({**row["preferences"], **changes["preferences"]})
    if data.avatar is not None:
        validate_avatar(data.avatar)
    return identity(update(db, "core.app_user", "app_user_id", u["app_user_id"], **changes))


@api.post("/auth/logout")
def logout(request: Request, response: Response, db=Depends(connection, scope="function")):
    db.execute(
        "DELETE FROM core.login_session WHERE digest=%s",
        (digest(request.cookies.get("rfid_session", "")),),
    )
    response.delete_cookie("rfid_session")


@api.post("/auth/refresh")
def refresh(
    request: Request, response: Response, u=Depends(account), db=Depends(connection, scope="function")
):
    logout(request, response, db)
    return issue(db, u, response)


@api.get("/health")
def health():
    try:
        with connect() as db:
            db.execute("SELECT 1 FROM rfid.scan_session LIMIT 1")
        return {"status": "ok"}
    except psycopg.Error:
        raise HTTPException(503, "Banco indisponível.")


@api.get("/metrics")
def stats(u=Depends(manager)):
    return dict(requests=metrics)


@api.get("/schema")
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


@api.get("/records/{name}")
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


@api.post("/records/{name}")
def create(name: str, data: dict, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    vehicle = data.pop("initial_vehicle_id", None) if name == "equipment" else None
    require_scope(db,u,"vehicle",vehicle)
    created = save(db, name, u, data)
    if vehicle:
        assign(db, created["id"], vehicle, reason="Cadastro na hierarquia")
    return created


@api.patch("/records/{name}/{uid}")
def edit(name: str, uid: UUID, data: dict, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    return save(db, name, u, data, uid)


@api.delete("/records/{name}/{uid}")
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


@api.post("/tags/import")
def bulk(data: list[dict], u=Depends(manager), db=Depends(connection, scope="function")):
    if not 1 <= len(data) <= 5000:
        raise HTTPException(422, "Envie de 1 a 5.000 tags.")
    lock(db)
    return [save(db, "tag", u, item) for item in data]


MASTER_IMPORTS = {
    "location", "location_zone", "vehicle_compartment", "person", "supplier",
    "equipment_category", "equipment_model", "equipment_kit", "equipment_kit_item",
}


@api.post("/records/{name}/import")
def import_catalog(
    name: str,
    data: list[dict] = Body(min_length=1, max_length=1000),
    u=Depends(manager),
    db=Depends(connection, scope="function"),
):
    if name not in MASTER_IMPORTS:
        raise HTTPException(403, "Importação indisponível para este cadastro.")
    return import_batch(db, name, u, data)


@api.post("/readers/import")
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


class Binding(BaseModel):
    entity: Literal["equipment", "vehicle", "person"]
    owner_id: UUID
    reason: str = ""


@api.post("/tags/{uid}/bind")
def binding(uid: UUID, data: Binding, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    bind(db, uid, data.entity, data.owner_id, data.reason)


class Retirement(BaseModel):
    reason: str = Field(min_length=1)
    status: Literal["RETIRED", "DAMAGED", "LOST"] = "RETIRED"


@api.post("/tags/{uid}/retire")
def retirement(uid: UUID, data: Retirement, u=Depends(manager), db=Depends(connection, scope="function")):
    lock(db)
    retire(db, key(db, "tag", uid), data.reason, data.status)


@api.post("/readers/{uid}/revoke")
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


@api.post("/equipment/{uid}/assign")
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


@api.get("/sync/reference")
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


@api.post("/sessions")
def opening(
    data: Session,
    x_device_token: str = Header(),
    u=Depends(operator),
    db=Depends(connection, scope="function"),
):
    return process(db, u, data, x_device_token, True)


@api.post("/sync/sessions")
def sync(
    data: Session,
    x_device_token: str = Header(),
    u=Depends(operator),
    db=Depends(connection, scope="function"),
):
    return process(db, u, data, x_device_token)


@api.post("/sessions/{uid}/close")
def close(
    uid: UUID,
    data: Session,
    x_device_token: str = Header(),
    u=Depends(operator),
    db=Depends(connection, scope="function"),
):
    return process(db, u, data, x_device_token, path_id=uid)


@api.get("/sessions/{uid}")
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


@api.post("/sessions/{uid}/sign")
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


class Resolution(BaseModel):
    status: Literal["ACKNOWLEDGED", "RESOLVED", "IGNORED", "ESCALATED"]
    note: str = ""
    correct_assignment: bool = False


@api.post("/divergences/{uid}")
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


@api.post("/alerts/{uid}")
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


UNSEEN = """WITH events AS (
 SELECT r.equipment_id,r.result_status,s.started_at,
 count(*) FILTER (WHERE r.result_status<>'MISSING') OVER (PARTITION BY r.equipment_id ORDER BY s.started_at DESC,s.session_id DESC) seen
 FROM rfid.scan_result r JOIN rfid.scan_session s USING(session_id) WHERE s.ended_at IS NOT NULL
), gaps AS (
 SELECT equipment_id,count(*) streak,min(started_at) since FROM events WHERE seen=0 GROUP BY equipment_id
)
SELECT e.public_id id,e.asset_tag,e.name,e.last_seen_at,g.streak,g.since,
 (g.streak>=coalesce((o.settings->>'missing_sessions')::int,3) OR
 g.since<now()-make_interval(days=>coalesce((o.settings->>'missing_days')::int,30))) suspect
 FROM gaps g JOIN core.equipment e USING(equipment_id) JOIN core.organization o USING(organization_id)
 WHERE e.deleted_at IS NULL AND e.status<>'LOST'"""


@api.post("/equipment/{uid}/confirm-loss")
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


REPORTS = {
    "unseen": UNSEEN,
    "compliance": """SELECT s.public_id id,l.public_id site_id,l.name,v.plate,s.session_type,s.ended_at,s.expected_count,s.found_count,
        s.missing_count,s.extra_count,s.unknown_count,s.signed_at,s.is_compliant FROM rfid.scan_session s JOIN core.location l USING(location_id)
        LEFT JOIN core.vehicle v USING(vehicle_id) WHERE ended_at IS NOT NULL ORDER BY ended_at DESC""",
    "divergences": """SELECT r.public_id id,s.public_id session_id,l.public_id site_id,e.asset_tag,r.epc,r.result_status,r.resolution_status,s.ended_at
        FROM rfid.scan_result r JOIN rfid.scan_session s USING(session_id) JOIN core.location l USING(location_id) LEFT JOIN core.equipment e USING(equipment_id)
        WHERE result_status<>'OK' ORDER BY s.ended_at DESC""",
    "due": " UNION ALL ".join(
        f"SELECT public_id id,asset_tag,name,'{kind}' alert_type,{col} due_on FROM core.equipment WHERE deleted_at IS NULL AND {col}<={TODAY}+30"
        for col, kind in DUE.items()
    ),
    "schedule": f"""SELECT i.public_id id,l.public_id site_id,l.name,z.name zone,i.next_due_on,i.next_due_on<{TODAY} overdue
        FROM ops.inventory_schedule i JOIN core.location l USING(location_id)
        LEFT JOIN core.location_zone z ON z.location_zone_id=i.zone_id WHERE i.deleted_at IS NULL ORDER BY i.next_due_on""",
    "kits": """SELECT v.plate,coalesce(m.model_name,c.name) name,i.quantity_required,
        (SELECT count(*) FROM ops.equipment_assignment a JOIN core.equipment e USING(equipment_id)
        JOIN core.equipment_model em USING(equipment_model_id) WHERE a.is_current AND a.vehicle_id=v.vehicle_id
        AND em.equipment_category_id=i.equipment_category_id AND (i.equipment_model_id IS NULL OR em.equipment_model_id=i.equipment_model_id)) assigned
        FROM core.vehicle v JOIN ops.equipment_kit_item i ON i.equipment_kit_id=v.default_kit_id
        JOIN core.equipment_category c ON c.equipment_category_id=i.equipment_category_id
        LEFT JOIN core.equipment_model m ON m.equipment_model_id=i.equipment_model_id
        WHERE v.deleted_at IS NULL AND i.deleted_at IS NULL""",
}


@api.get("/reports/{name}")
def report(
    name: str, download: bool = False, u=Depends(account), db=Depends(connection, scope="function")
):
    denied = u.get("denied",{})
    if download and "export" in denied.get("reports",[]):
        raise HTTPException(403, "Exportação bloqueada.")
    related = {"compliance":["scan_session","vehicle","location"],"divergences":["scan_session","equipment"],
               "due":["equipment"],"unseen":["equipment","scan_session"],"kits":["equipment","vehicle"],"schedule":["location"]}
    if any("view" in denied.get(k,[]) for k in related.get(name,[])):
        raise HTTPException(403, "Consulta bloqueada.")
    if name not in REPORTS:
        raise HTTPException(404, "Relatório indisponível.")
    sql = REPORTS[name]
    cur = db.execute(scoped_query(sql,u))
    if not download:
        return cur.fetchall()
    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";")
    writer.writerow([c.name for c in cur.description])
    for row in cur:
        writer.writerow(
            [
                "'" + v
                if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@"))
                else v
                for v in row.values()
            ]
        )
    return Response(
        "\ufeff" + buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{name}.csv"'},
    )


@api.get("/geolocation/search")
def position_search(q: str = Query("", max_length=120), u=Depends(account), db=Depends(connection, scope="function")):
    return positions.search(db, q)


@api.get("/geolocation/assets/{uid}/history")
def position_history(uid: UUID, u=Depends(account), db=Depends(connection, scope="function")):
    return positions.history(db, uid)


@api.post("/geolocation/assets/{uid}/readings", status_code=201)
def position_reading(uid: UUID, data: positions.Coordinates, u=Depends(operator), db=Depends(connection, scope="function")):
    return positions.record(db, uid, data, u["app_user_id"])


@api.get("/notifications")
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


def admin(u=Depends(account)):
    if u["role"] != "ADMIN":
        raise HTTPException(403, "Acesso administrativo necessário.")
    return u


@api.get("/admin/settings")
def settings(u=Depends(admin), db=Depends(connection, scope="function")):
    health = one(db, """SELECT last_job_at,
        (SELECT count(*) FROM rfid.scan_session WHERE ended_at IS NULL) open_sessions
        FROM core.organization""")
    queue = one(db,"SELECT sum(queue_depth) total FROM rfid.reader WHERE is_active AND deleted_at IS NULL")
    return dict(policy=policy(db), version=app.version, queue=queue["total"],
                oidc_issuer=os.getenv("RFID_OIDC_ISSUER") if oidc else None,
                backup=integrations.backup_available(), **health)


@api.post("/admin/backup")
def backup(u=Depends(admin),db=Depends(connection,scope="function")):
    return integrations.backup(db)


@api.put("/admin/settings")
def configure(data: Policy, request: Request, u=Depends(admin), db=Depends(connection, scope="function")):
    lock(db)
    data.check_ip(request)
    if data.sso and not integrations.enabled(oidc,data):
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


@api.post("/admin/users/import")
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


@api.post("/admin/users/bulk")
def bulk_users(data: BulkUsers, u=Depends(admin), db=Depends(connection, scope="function")):
    lock(db)
    for uid in set(data.ids):
        values = dict(role=data.role, custom_role=None) if data.role else dict(is_active=False)
        if save(db, "app_user", u, values, uid).get("otp_secret"):
            raise HTTPException(409, "Configure o MFA individualmente.")
    return {"count": len(set(data.ids))}


@api.get("/auth/activity")
def activity(u=Depends(account), db=Depends(connection, scope="function")):
    def rows(sql):
        return db.execute(sql, (u["app_user_id"],)).fetchall()
    person = one(db, """SELECT public_id,full_name,email,phone,employee_code,job_title,document_id,license_number,
                 license_category,license_expires_on FROM core.person WHERE person_id=%s""",u["person_id"])
    return dict(profile=identity(u), person=person,
        sessions=rows("SELECT started_at,expires_at FROM core.login_session WHERE app_user_id=%s AND expires_at>now() ORDER BY started_at DESC"),
        logins=rows("SELECT logged_at FROM core.login_history WHERE app_user_id=%s ORDER BY logged_at DESC"),
        actions=rows("SELECT changed_at,table_name,action,record_pk FROM audit.audit_log WHERE changed_by=%s ORDER BY changed_at DESC"))


@api.post("/auth/end-all")
def end_all(u=Depends(account), db=Depends(connection, scope="function")):
    db.execute("DELETE FROM core.login_session WHERE app_user_id=%s", (u["app_user_id"],))
    return {"ok": True}


class Enrollment(BaseModel):
    password: str = Field(max_length=256)
    otp: str = ""


@api.post("/auth/mfa")
def enroll(data: Enrollment, u=Depends(account), db=Depends(connection, scope="function")):
    uid = u["app_user_id"]
    row = one(db, "SELECT * FROM core.app_user WHERE app_user_id=%s FOR UPDATE", uid)
    if row["mfa_enabled"] or (row["locked_until"] and row["locked_until"] > now()):
        raise HTTPException(409, "MFA já ativo ou conta bloqueada.")
    if not password_matches(row, data.password):
        record_auth_failure(db, row)
        raise HTTPException(403, "Senha incorreta.")
    if not data.otp:
        secret = pyotp.random_base32()
        update(db, "core.app_user", "app_user_id", uid, pending_otp=secret)
        return dict(secret=secret)
    if not row["pending_otp"] or not pyotp.TOTP(row["pending_otp"]).verify(data.otp, valid_window=1):
        record_auth_failure(db, row)
        raise HTTPException(422, "Código inválido.")
    update(db, "core.app_user", "app_user_id", uid, otp_secret=row["pending_otp"],
           pending_otp=None, mfa_enabled=True, failed_login_count=0)
    return end_all(u, db)



app.include_router(api)
app.mount("/field", StaticFiles(directory="apps/field", html=True))
app.mount("/auth-ui", StaticFiles(directory="apps/web/auth"))


@app.get("/index.html", include_in_schema=False)
@app.get("/", include_in_schema=False)
@app.get("/inventory/{page}", include_in_schema=False)
@app.get("/operations/{page}", include_in_schema=False)
@app.get("/monitoring/{page}", include_in_schema=False)
@app.get("/history/{page}", include_in_schema=False)
@app.get("/reports/{page}", include_in_schema=False)
@app.get("/master-data/{page}", include_in_schema=False)
@app.get("/system/{page}", include_in_schema=False)
def management():
    return FileResponse("frontend/dist/index.html")


app.mount("/assets", StaticFiles(directory="frontend/dist/assets", check_dir=False))
# Keep the offline shell URLs stable without exposing the management source.
@app.get("/common.js", include_in_schema=False)
def common_script():
    return FileResponse("apps/web/common.js", media_type="text/javascript")


@app.get("/style.css", include_in_schema=False)
def field_style():
    return FileResponse("apps/web/style.css", media_type="text/css")


@app.get("/logo.png", include_in_schema=False)
def logo():
    return FileResponse("apps/web/logo.png", media_type="image/png")
