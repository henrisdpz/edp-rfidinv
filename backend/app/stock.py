"""Stock is derived from serialized assets. A movement and its source write commit together."""

import asyncio
import time
from contextlib import closing
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from .queries import summary
from .postgres import INTEGRITY_ERRORS, PostgresConnection, begin_write

DAY = 86400
SENSITIVE = {"LOST", "DISCARDED"}
TARGET = {"LOSS": "LOST", "RESTORE": "IN_STOCK", "WRITE_OFF": "ARCHIVED"}


def check_status(before, after):
    if before != after and (before in SENSITIVE or after in SENSITIVE):
        raise HTTPException(409, "Solicite o ajuste ou a baixa na tabela de equipamentos.")


# Use the same comparison for CSV imports, maintenance orders and vehicle transfers.
CAPTURE = """
    INSERT INTO stock_event(at_time, actor, request_id, asset_id, asset_tag, name, kind,
        previous_status, previous_place, previous_key, previous_category, status,
        place_key, organization, place, category_key, category, vehicle)
    SELECT ?, ?, ?, u.asset_id, u.asset_tag, u.name,
        CASE WHEN p.id IS NULL THEN 'RECEIPT'
             WHEN u.status = 'LOST' AND p.status <> u.status THEN 'LOSS'
             WHEN p.status = 'LOST' AND u.status = 'IN_STOCK' THEN 'RESTORE'
             WHEN p.status = 'IN_STOCK' AND u.status IN ('ASSIGNED','LOANED') THEN 'ISSUE'
             WHEN p.status <> 'IN_STOCK' AND u.status = 'IN_STOCK' THEN 'RETURN'
             WHEN p.place_key <> u.place_key OR p.vehicle IS DISTINCT FROM u.vehicle THEN 'TRANSFER'
             WHEN p.category_key <> u.category_key THEN 'RECLASSIFY'
             ELSE 'STATUS' END,
        p.status, p.place, p.place_key, p.category_key, u.status, u.place_key,
        u.organization, u.place, u.category_key, u.category, u.vehicle
    FROM stock_units u LEFT JOIN stock_last p ON p.asset_id = u.asset_id
    WHERE (p.id IS NULL OR p.status <> u.status OR p.place_key <> u.place_key
       OR p.category_key <> u.category_key OR p.vehicle IS DISTINCT FROM u.vehicle)
"""


def capture(db, actor, request_id=None):
    if request_id is None:
        db.execute(CAPTURE, (int(time.time()), actor, None))
    else:
        sql = CAPTURE + " AND u.asset_id = (SELECT asset_id FROM stock_request WHERE id = ?)"
        db.execute(sql, (int(time.time()), actor, request_id, request_id))
    db.execute("""
        UPDATE stock_request SET state = 'STALE', reviewed_at = ?
        WHERE state = 'PENDING' AND EXISTS (
            SELECT 1 FROM stock_last e WHERE e.asset_id = stock_request.asset_id
            AND e.id <> stock_request.version_id)
    """, (int(time.time()),))


class Policy(BaseModel):
    place_key: str = Field(max_length=300)
    category_key: str = Field(max_length=180)
    reorder_point: int = Field(ge=0, le=1000000)
    safety_stock: int = Field(ge=0, le=1000000)
    lead_days: int = Field(ge=1, le=365)


class Proposal(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    asset_ids: list[int] = Field(min_length=1, max_length=1000)
    action: Literal["LOSS", "RESTORE", "WRITE_OFF"]
    reason: str = Field(min_length=3, max_length=500)


class Decision(BaseModel):
    approve: bool


BALANCES = """
    WITH amounts AS (
        SELECT u.place_key, u.category_key, max(u.organization) AS organization,
            max(u.place) AS place, max(u.category) AS category,
            count(*) AS registered,
            sum(CASE WHEN u.status = 'IN_STOCK' THEN 1 ELSE 0 END) AS available,
            min(CASE WHEN u.status = 'IN_STOCK' THEN e.at_time END) AS oldest,
            sum(CASE WHEN u.status = 'IN_STOCK' AND e.at_time IS NULL THEN 1 ELSE 0 END) AS unknown,
            sum(CASE WHEN u.status = 'IN_STOCK' AND e.at_time <= ? THEN 1 ELSE 0 END) AS aged
        FROM stock_units u LEFT JOIN stock_last e ON e.asset_id = u.asset_id
        GROUP BY u.place_key, u.category_key
    ), demand AS (
        SELECT previous_key AS place_key, previous_category AS category_key, count(*) AS issued
        FROM stock_event WHERE kind = 'ISSUE' AND at_time >= ?
        GROUP BY previous_key, previous_category
    ), keys AS (
        SELECT place_key, category_key FROM amounts
        UNION SELECT place_key, category_key FROM stock_policy
        UNION SELECT place_key, category_key FROM demand
    )
    SELECT k.place_key, k.category_key, coalesce(a.organization,p.organization,h.organization) AS organization,
        coalesce(a.place,p.place,h.place) AS place, coalesce(a.category,p.category,h.category) AS category,
        coalesce(a.registered,0) AS registered, coalesce(a.available,0) AS available,
        a.oldest, coalesce(a.unknown,0) AS unknown, coalesce(a.aged,0) AS aged,
        coalesce(d.issued,0) AS issued, p.reorder_point,
        coalesce(p.safety_stock,0) AS safety_stock, coalesce(p.lead_days,7) AS lead_days
    FROM keys k LEFT JOIN amounts a USING(place_key,category_key)
    LEFT JOIN stock_policy p USING(place_key,category_key)
    LEFT JOIN demand d USING(place_key,category_key)
    LEFT JOIN stock_event h ON a.place_key IS NULL AND p.place_key IS NULL AND h.id = (
        SELECT max(id) FROM stock_event WHERE place_key = k.place_key AND category_key = k.category_key)
"""


def balances(db, now):
    rows = []
    for data in db.execute(BALANCES, (now - 90 * DAY, now - 30 * DAY)):
        row = dict(data)
        oldest = row.pop("oldest")
        row["age_days"] = max(0, (now - oldest) // DAY) if oldest is not None else None
        projected = (row["issued"] * row["lead_days"] + 29) // 30
        row["projected"] = projected
        point = row["reorder_point"]
        row["low"] = point is not None and row["available"] <= point
        row["suggested"] = max(0, max(projected + row["safety_stock"], (point + 1) if row["low"] else 0)
                               - row["available"])
        rows.append(row)
    return sorted(rows, key=lambda r: (not r["low"], -r["suggested"], r["place"], r["category"]))


def daily_flows(db, now):
    # UTC calendar days. Opening balances have no timestamp and are not receipts.
    today = now // DAY
    start = today - 29
    rows = db.execute("""
        SELECT CAST(at_time / 86400 AS INTEGER) AS day_number,
               sum(CASE WHEN status = 'IN_STOCK' THEN 1 ELSE 0 END) AS incoming,
               sum(CASE WHEN previous_status = 'IN_STOCK' THEN 1 ELSE 0 END) AS outgoing
        FROM stock_event
        WHERE at_time >= ? AND at_time <= ?
          AND (status = 'IN_STOCK' OR previous_status = 'IN_STOCK')
          AND status IS DISTINCT FROM previous_status
        GROUP BY 1
    """, (start * DAY, now))
    by_day = {row["day_number"]: dict(row) for row in rows}
    return [by_day.get(day, {"day_number": day, "incoming": 0, "outgoing": 0})
            for day in range(start, today + 1)]


def validate_action(action, status):
    if action == "RESTORE" and status != "LOST":
        raise HTTPException(409, "Somente um ativo extraviado pode ser reintegrado.")
    if action == "LOSS" and status in ("LOST", "DISCARDED"):
        raise HTTPException(409, "O ativo já está extraviado ou descartado.")


def build_stock_router(connect, current_user, require_editor, require_admin, archive):
    router = APIRouter(prefix="/api/stock")

    @router.get("/updates")
    async def updates(request: Request, user=Depends(current_user)):
        # Only a refresh signal travels over SSE. Reads always recheck the session.
        async def stream():
            yield ": connected\n\n"
            while not await request.is_disconnected():
                event = request.app.state.stock_change
                try:
                    await asyncio.wait_for(event.wait(), timeout=20)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
                else:
                    yield "data: refresh\n\n"
        return StreamingResponse(stream(), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @router.get("")
    def overview(dashboard: bool = False, user=Depends(current_user)):
        now = int(time.time())
        with closing(connect()) as db:
            rows = balances(db, now)
            pending = db.execute("SELECT count(*) AS n FROM stock_request WHERE state = 'PENDING'").fetchone()["n"]
            result = {"groups": rows, "pending": pending, "as_of": now}
            if dashboard:
                result["summary"] = summary(db)
                result["flows"] = daily_flows(db, now)
            return result

    @router.get("/events")
    def events(before: int | None = Query(None, gt=0), q: str = Query("", max_length=120),
               user=Depends(current_user)):
        with closing(connect()) as db:
            params = []
            where = ["e.kind <> 'OPENING'"]
            if before is not None:
                where.append("e.id < ?")
                params.append(before)
            if q.strip():
                where.append("lower(e.asset_tag || ' ' || e.name) LIKE lower(?) ESCAPE '!'")
                params.append("%" + q.strip().replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%")
            rows = db.execute(f"""
                SELECT e.*, r.reason, r.requester FROM stock_event e
                LEFT JOIN stock_request r ON r.id = e.request_id
                WHERE {' AND '.join(where)} ORDER BY e.id DESC LIMIT 51
            """, tuple(params))
            items = [dict(row) for row in rows]
            return {"rows": items[:50], "more": len(items) > 50}

    @router.put("/policy")
    def policy(data: Policy, admin=Depends(require_admin)):
        if data.safety_stock > data.reorder_point:
            raise HTTPException(422, "O ponto de reposição deve cobrir o estoque de segurança.")
        with closing(connect()) as db, db:
            begin_write(db)
            row = next((r for r in balances(db, int(time.time())) if r["place_key"] == data.place_key
                        and r["category_key"] == data.category_key), None)
            if not row:
                raise HTTPException(404, "Grupo de estoque não encontrado.")
            db.execute("""
                INSERT INTO stock_policy(place_key,category_key,organization,place,category,reorder_point,safety_stock,lead_days)
                VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(place_key,category_key) DO UPDATE SET
                    reorder_point=excluded.reorder_point, safety_stock=excluded.safety_stock,
                    lead_days=excluded.lead_days, organization=excluded.organization,
                    place=excluded.place, category=excluded.category
            """, (data.place_key, data.category_key, row["organization"], row["place"], row["category"],
                  data.reorder_point, data.safety_stock, data.lead_days))
        return data

    @router.get("/requests")
    def requests(offset: int = Query(0, ge=0), user=Depends(require_editor)):
        with closing(connect()) as db:
            rows = db.execute("""
                SELECT * FROM stock_request ORDER BY CASE WHEN state='PENDING' THEN 0 ELSE 1 END, id DESC
                LIMIT 51 OFFSET ?
            """, (offset,))
            items = [dict(row) for row in rows]
            return {"rows": items[:50], "more": len(items) > 50}

    def apply_decision(db, req, admin, now):
        request_id = req["id"]
        asset = req["asset_id"]
        if req["action"] == "WRITE_OFF":
            archive(db, asset, admin.id)
            db.execute("""
                INSERT INTO stock_event(at_time,actor,request_id,asset_id,asset_tag,name,kind,previous_status,
                    previous_place,previous_key,previous_category,status,place_key,organization,place,category_key,category,vehicle)
                SELECT ?,?,?,asset_id,asset_tag,name,'WRITE_OFF',status,place,place_key,category_key,
                       'ARCHIVED',place_key,organization,place,category_key,category,vehicle
                FROM stock_last WHERE asset_id=?
            """, (now, admin.username, request_id, asset))
        else:
            try:
                db.execute("UPDATE equipment SET status=?, vehicle_id=NULL WHERE id=?",
                           (TARGET[req["action"]], asset))
            except INTEGRITY_ERRORS as exc:
                raise HTTPException(409, "Confira os vínculos e as ordens de manutenção em execução.") from exc
            capture(db, admin.username, request_id)

    @router.post("/requests", status_code=201)
    def propose(data: Proposal, editor=Depends(require_editor)):
        ids = sorted(set(data.asset_ids))
        marks = ",".join("?" for _ in ids)
        with closing(connect()) as db, db:
            begin_write(db)
            units = db.execute(f"""
                SELECT u.*, e.id AS version_id, r.id AS pending
                FROM stock_units u JOIN stock_last e ON e.asset_id = u.asset_id
                LEFT JOIN stock_request r ON r.asset_id = u.asset_id AND r.state = 'PENDING'
                WHERE u.asset_id IN ({marks})
            """, tuple(ids)).fetchall()
            if len(units) != len(ids):
                raise HTTPException(409, "Atualize a lista. Um dos ativos não está disponível.")
            now = int(time.time())
            values = []
            for unit in units:
                if unit["pending"]:
                    raise HTTPException(409, f"Já existe uma solicitação pendente para {unit['asset_tag']}.")
                validate_action(data.action, unit["status"])
                values.append((unit["asset_id"], unit["asset_tag"], unit["name"], unit["place"], unit["status"],
                               unit["version_id"], data.action, data.reason, editor.username, now))
            statement = """
                INSERT INTO stock_request(asset_id,asset_tag,name,place,previous_status,version_id,action,reason,requester,requested_at)
                VALUES (?,?,?,?,?,?,?,?,?,?)
            """
            if isinstance(db, PostgresConnection):
                with db.connection.cursor() as cursor:
                    cursor.executemany(statement.replace("?", "%s"), values)
            else:
                db.executemany(statement, values)
            automatic = editor.role == "admin"
            if automatic:
                # The requester authorizes the operation. No second reviewer is recorded.
                approved = db.execute(f"""
                    UPDATE stock_request SET state='APPROVED', reviewed_at=?
                    WHERE state='PENDING' AND requester=? AND asset_id IN ({marks})
                    RETURNING id, asset_id, action
                """, (now, editor.username, *ids)).fetchall()
                for req in approved:
                    apply_decision(db, req, editor, now)
        return {"count": len(ids), "state": "APPROVED" if automatic else "PENDING"}

    @router.post("/requests/{request_id}/decision")
    def decide(request_id: int, data: Decision, admin=Depends(require_admin)):
        with closing(connect()) as db, db:
            begin_write(db)
            req = db.execute("SELECT * FROM stock_request WHERE id = ?", (request_id,)).fetchone()
            if not req or req["state"] != "PENDING":
                raise HTTPException(409, "Esta solicitação não está mais pendente.")
            if req["requester"] == admin.username:
                raise HTTPException(403, "Outro administrador deve decidir esta solicitação.")
            state = "REJECTED"
            if data.approve:
                unit = db.execute("""
                    SELECT u.*, e.id AS version_id FROM stock_units u JOIN stock_last e ON e.asset_id = u.asset_id
                    WHERE u.asset_id = ?
                """, (req["asset_id"],)).fetchone()
                state = "APPROVED" if unit and all(unit[k] == req[k] for k in (
                    "version_id", "asset_tag", "place", "name"
                )) and unit["status"] == req["previous_status"] else "STALE"
            now = int(time.time())
            db.execute("UPDATE stock_request SET state=?, reviewer=?, reviewed_at=? WHERE id=?",
                       (state, admin.username, now, request_id))
            if state == "APPROVED":
                apply_decision(db, req, admin, now)
            return {"state": state}

    return router
