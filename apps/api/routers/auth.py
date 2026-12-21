import os
import secrets
from base64 import b64decode
from binascii import Error as Base64Error
from datetime import timedelta
from typing import Literal

import pyotp
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from starlette.responses import RedirectResponse
from psycopg.types.json import Jsonb

from .. import integrations
from ..controls import Preferences, policy
from ..catalog import hasher
from ..database import digest, insert, one, update
from ..service import now
from ..dependencies import account, connection

router = APIRouter()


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


@router.post("/auth/login")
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


@router.get("/auth/provider")
def provider(request: Request, db=Depends(connection,scope="function")):
    return {"enabled":integrations.enabled(request.app.state.oidc, policy(db))}


@router.get("/auth/oidc")
async def corporate(request: Request, db=Depends(connection,scope="function")):
    rules = policy(db)
    rules.check_ip(request)
    if not integrations.enabled(request.app.state.oidc, rules):
        raise HTTPException(404,"SSO indisponível.")
    return await request.app.state.oidc.authorize_redirect(request, os.environ["RFID_OIDC_CALLBACK"])


@router.get("/auth/oidc/callback")
async def callback(request: Request, db=Depends(connection,scope="function")):
    rules = policy(db)
    rules.check_ip(request)
    if not integrations.enabled(request.app.state.oidc, rules):
        raise HTTPException(404,"SSO indisponível.")
    sub, mfa = await integrations.subject(request.app.state.oidc,request,rules)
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


@router.get("/auth/me")
def me(u=Depends(account)):
    return identity(u)


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=8, max_length=256)


@router.put("/auth/password")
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


@router.patch("/auth/profile")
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


@router.post("/auth/logout")
def logout(request: Request, response: Response, db=Depends(connection, scope="function")):
    db.execute(
        "DELETE FROM core.login_session WHERE digest=%s",
        (digest(request.cookies.get("rfid_session", "")),),
    )
    response.delete_cookie("rfid_session")


@router.post("/auth/refresh")
def refresh(
    request: Request, response: Response, u=Depends(account), db=Depends(connection, scope="function")
):
    logout(request, response, db)
    return issue(db, u, response)


@router.get("/auth/activity")
def activity(u=Depends(account), db=Depends(connection, scope="function")):
    def rows(sql):
        return db.execute(sql, (u["app_user_id"],)).fetchall()
    person = one(db, """SELECT public_id,full_name,email,phone,employee_code,job_title,document_id,license_number,
                 license_category,license_expires_on FROM core.person WHERE person_id=%s""",u["person_id"])
    return dict(profile=identity(u), person=person,
        sessions=rows("SELECT started_at,expires_at FROM core.login_session WHERE app_user_id=%s AND expires_at>now() ORDER BY started_at DESC"),
        logins=rows("SELECT logged_at FROM core.login_history WHERE app_user_id=%s ORDER BY logged_at DESC"),
        actions=rows("SELECT changed_at,table_name,action,record_pk FROM audit.audit_log WHERE changed_by=%s ORDER BY changed_at DESC"))


@router.post("/auth/end-all")
def end_all(u=Depends(account), db=Depends(connection, scope="function")):
    db.execute("DELETE FROM core.login_session WHERE app_user_id=%s", (u["app_user_id"],))
    return {"ok": True}


class Enrollment(BaseModel):
    password: str = Field(max_length=256)
    otp: str = ""


@router.post("/auth/mfa")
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
