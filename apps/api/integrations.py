"""Provider credentials and the destination for backups stay on the server."""
import os
import shutil
import subprocess
from pathlib import Path
from uuid import uuid4

import psycopg
from fastapi import HTTPException
from starlette.middleware.sessions import SessionMiddleware

from .database import one


def register_oidc(app):
    issuer = os.getenv("RFID_OIDC_ISSUER", "")
    redirect = os.getenv("RFID_OIDC_CALLBACK", "")
    key = os.getenv("RFID_OIDC_SESSION_KEY", "")
    if not (issuer.startswith("https://") and redirect.startswith("https://") and
            len(key) >= 32 and os.getenv("RFID_OIDC_CLIENT_ID") and os.getenv("RFID_OIDC_SECRET")):
        return None
    from authlib.integrations.starlette_client import OAuth

    app.add_middleware(SessionMiddleware, secret_key=key, session_cookie="rfid_oidc",
                       https_only=True, same_site="lax", max_age=600)
    return OAuth().register(
        name="corporate", client_id=os.environ["RFID_OIDC_CLIENT_ID"],
        client_secret=os.environ["RFID_OIDC_SECRET"],
        server_metadata_url=issuer.rstrip("/")+"/.well-known/openid-configuration",
        client_kwargs={"scope":"openid", "code_challenge_method":"S256", "timeout":10},
    )


def enabled(client, rules):
    return bool(client and rules.sso == "OIDC" and rules.issuer == os.getenv("RFID_OIDC_ISSUER"))


async def subject(client, request, rules):
    try:
        token = await client.authorize_access_token(request, claims_options={
            "iss": {"essential": True, "value": rules.issuer},
        })
        claims = token["userinfo"]
        if not token.get("id_token") or not claims.get("sub") or claims["iss"] != rules.issuer:
            raise ValueError()
        return claims["sub"], "mfa" in claims.get("amr", [])
    except Exception as error:
        raise HTTPException(401, "Identidade corporativa inválida ou expirada.") from error


def backup_available():
    return bool(os.getenv("RFID_BACKUP_DIR") and shutil.which("pg_dump"))


def backup(db):
    if not backup_available():
        raise HTTPException(503, "Configure RFID_BACKUP_DIR e pg_dump no servidor.")
    if not one(db,"SELECT pg_try_advisory_xact_lock(720362) available")["available"]:
        raise HTTPException(409,"Já existe um backup em andamento.")
    folder = Path(os.environ["RFID_BACKUP_DIR"])
    connection = psycopg.conninfo.conninfo_to_dict(os.environ["RFID_DATABASE_URL"])
    env = os.environ.copy()
    env.update({("PGDATABASE" if k=="dbname" else "PG"+k.upper()):v for k,v in connection.items()})
    name = f"inventory-{uuid4()}.dump"
    target = folder / name
    pending = target.with_suffix(".partial")
    try:
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        with pending.open("xb") as output:
            if os.name != "nt":
                os.fchmod(output.fileno(),0o600)
            subprocess.run(["pg_dump","--format=custom","--no-password"], stdout=output,
                           env=env, check=True, timeout=600)
        pending.rename(target)
    except (OSError, subprocess.SubprocessError) as error:
        raise HTTPException(503,"Falha no backup. Confira o log do servidor.") from error
    return {"name":name}
