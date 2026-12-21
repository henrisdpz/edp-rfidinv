from fastapi import Depends, HTTPException, Request

from .controls import policy, check_access
from .database import connect, digest, one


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


def admin(u=Depends(account)):
    if u["role"] != "ADMIN":
        raise HTTPException(403, "Acesso administrativo necessário.")
    return u
