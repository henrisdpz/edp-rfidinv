from datetime import datetime, timezone

from fastapi import HTTPException
from psycopg.types.json import Jsonb

from .controls import policy, scoped_query, require_scope
from .database import digest, find, insert, key, one, update
from .rules import classify


def now():
    return datetime.now(timezone.utc)


def lock(db):
    db.execute("SELECT pg_advisory_xact_lock(720361)")


def device(db, uid, token, location):
    reader = find(db, "reader", uid)
    if (
        not token
        or reader["api_key_hash"] != digest(token)
        or not reader["is_active"]
        or reader["location_id"] != location
        or reader["reader_type"] != "HANDHELD"
    ):
        raise HTTPException(403, "Coletor não autorizado para esta sede.")
    return reader["reader_id"]


def reference(db, location,user=None):
    def rows(sql, *args):
        return db.execute(scoped_query(sql,user), args).fetchall()

    return dict(
        version=now().isoformat(),
        signature_required=policy(db).signature,
        zones=rows(
            "SELECT public_id::text id,name FROM core.location_zone WHERE deleted_at IS NULL AND location_id=%s",
            location,
        ),
        vehicles=rows("""SELECT v.public_id::text id,v.plate,l.public_id::text location,z.public_id::text zone
            FROM core.vehicle v LEFT JOIN core.location l ON l.location_id=v.current_location_id
            LEFT JOIN core.location_zone z ON z.location_zone_id=v.current_zone_id WHERE v.deleted_at IS NULL"""),
        drivers=rows(
            "SELECT public_id::text id,full_name name FROM core.person WHERE deleted_at IS NULL AND is_active"
        ),
        equipment=rows("""SELECT e.public_id::text id,e.name,e.asset_tag,e.status,e.condition,
            l.public_id::text location,z.public_id::text zone,v.public_id::text vehicle,
            m.public_id::text model,c.public_id::text category FROM core.equipment e
            JOIN core.equipment_model m USING(equipment_model_id) JOIN core.equipment_category c USING(equipment_category_id)
            LEFT JOIN core.location l ON l.location_id=e.current_location_id
            LEFT JOIN core.location_zone z ON z.location_zone_id=e.current_zone_id
            LEFT JOIN ops.equipment_assignment a ON a.equipment_id=e.equipment_id AND a.is_current
            LEFT JOIN core.vehicle v ON v.vehicle_id=a.vehicle_id WHERE e.deleted_at IS NULL"""),
        tags=rows("""SELECT t.public_id::text id,t.epc,t.status,e.public_id::text equipment,v.public_id::text vehicle,
            p.public_id::text person FROM rfid.tag t LEFT JOIN rfid.tag_binding b ON b.tag_id=t.tag_id AND b.is_current
            LEFT JOIN core.equipment e USING(equipment_id) LEFT JOIN core.vehicle v USING(vehicle_id)
            LEFT JOIN core.person p USING(person_id) WHERE t.deleted_at IS NULL"""),
        kits=rows("""SELECT v.public_id::text vehicle,c.public_id::text category,m.public_id::text model,
            coalesce(m.model_name,c.name) name,i.quantity_required quantity,i.is_mandatory mandatory
            FROM core.vehicle v JOIN ops.equipment_kit_item i ON i.equipment_kit_id=v.default_kit_id
            JOIN core.equipment_category c ON c.equipment_category_id=i.equipment_category_id
            LEFT JOIN core.equipment_model m ON m.equipment_model_id=i.equipment_model_id WHERE i.deleted_at IS NULL"""),
    )


def alert(db, kind, code, title, **data):
    return one(
        db,
        """SELECT alert_id FROM ops.alert WHERE dedup_key=%s AND
            (status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS') OR
             raised_at>now()-make_interval(hours=>%s)) ORDER BY raised_at DESC LIMIT 1""",
        code, policy(db).dedup,
    ) or insert(db, "ops.alert", alert_type=kind, dedup_key=code, title=title, **data)


def assign(
    db,
    equipment,
    vehicle=None,
    compartment=None,
    location=None,
    zone=None,
    session=None,
    reason=None,
):
    e = find(db, "equipment", equipment)
    eid = e["equipment_id"]
    old = e["current_vehicle_id"]
    v = find(db, "vehicle", vehicle)
    vid = v["vehicle_id"] if v else None
    box = find(db, "vehicle_compartment", compartment)
    if box and box["vehicle_id"] != vid:
        raise HTTPException(422, "Compartimento de outro veículo.")
    loc = (
        v["current_location_id"]
        if v
        else key(db, "location", location) or e["home_location_id"]
    )
    z = find(db, "location_zone", zone)
    if z and z["location_id"] != loc:
        raise HTTPException(422, "Zona de outra sede.")
    stamp = now()
    db.execute(
        "UPDATE ops.equipment_assignment SET unassigned_at=%s WHERE equipment_id=%s AND is_current",
        (stamp, eid),
    )
    cid = box["vehicle_compartment_id"] if box else None
    if v:
        insert(
            db,
            "ops.equipment_assignment",
            equipment_id=eid,
            vehicle_id=vid,
            compartment_id=cid,
            assigned_at=stamp,
            source_session_id=session,
            reason=reason,
        )
    update(
        db,
        "core.equipment",
        "equipment_id",
        eid,
        current_vehicle_id=vid,
        current_compartment_id=cid,
        current_location_id=loc,
        current_zone_id=v["current_zone_id"] if v else z and z["location_zone_id"],
        status="ASSIGNED" if v else "IN_STOCK",
    )
    kind = (
        ("TRANSFER_VEHICLE" if old else "LOAD")
        if v
        else ("UNLOAD" if old else "TRANSFER_LOCATION")
    )
    insert(
        db,
        "ops.movement",
        equipment_id=eid,
        movement_type=kind,
        occurred_at=stamp,
        from_vehicle_id=old,
        to_vehicle_id=vid,
        from_location_id=e["current_location_id"],
        to_location_id=loc,
        session_id=session,
        notes=reason,
    )


def retire(db, tid, reason, status="RETIRED"):
    db.execute(
        "UPDATE rfid.tag_binding SET unbound_at=clock_timestamp(),unbind_reason=%s WHERE tag_id=%s AND is_current",
        (reason, tid),
    )
    db.execute(
        "UPDATE core.equipment SET current_tag_id=NULL WHERE current_tag_id=%s", (tid,)
    )
    update(
        db,
        "rfid.tag",
        "tag_id",
        tid,
        status=status,
        retired_reason=reason,
        retired_at=now(),
    )


def bind(db, uid, entity, owner, reason):
    tag = find(db, "tag", uid)
    if tag["status"] not in ("NEW", "ENCODED"):
        raise HTTPException(409, "Tag indisponível.")
    target = key(db, entity, owner)
    column = entity + "_id"
    previous = one(
        db,
        f"SELECT tag_id FROM rfid.tag_binding WHERE {column}=%s AND is_current",
        target,
    )
    if previous:
        rules = policy(db)
        if rules.replacement:
            raise HTTPException(409, "Retire a tag atual antes de vincular a nova.")
        if rules.lists.get("tag") and reason.strip() not in rules.lists["tag"].splitlines():
            raise HTTPException(422, "Selecione um motivo de troca cadastrado.")
        if not reason.strip():
            raise HTTPException(422, "Informe o motivo da troca.")
        retire(db, previous["tag_id"], reason)
    tid = tag["tag_id"]
    if tag["status"] == "NEW":
        update(db, "rfid.tag", "tag_id", tid, status="ENCODED", encoded_at=now())
    insert(
        db,
        "rfid.tag_binding",
        tag_id=tid,
        entity_type=entity.upper(),
        bound_at=now(),
        **{column: target},
    )
    update(db, "rfid.tag", "tag_id", tid, status="ACTIVE", activated_at=now())
    if entity == "equipment":
        update(db, "core.equipment", "equipment_id", target, current_tag_id=tid)


def process(db, user, s, token, opening=False, path_id=None):
    lock(db)
    for entity,uid in [("location",s.location_id),("reader",s.reader_id),("vehicle",s.vehicle_id),
                       ("location_zone",s.zone_id),("person",s.driver_person_id)]:
        require_scope(db,user,entity,uid)
    if user.get("scope_zone") and not s.zone_id:
        raise HTTPException(403,"Informe a zona de acesso.")
    loc = key(db, "location", s.location_id)
    reader = device(db, s.reader_id, token, loc)
    row = one(
        db,
        "SELECT * FROM rfid.scan_session WHERE client_session_uuid=%s",
        s.client_session_uuid,
    )
    if path_id and (not row or row["public_id"] != path_id):
        raise HTTPException(409, "Sessão incompatível.")
    if row:
        require_scope(db,user,"scan_session",row["public_id"])
        if row["reader_id"] != reader or row["created_by"] != user["app_user_id"]:
            raise HTTPException(403, "Sessão de outro usuário ou coletor.")
        if row["summary"]:
            return row["summary"]
    v = find(db, "vehicle", s.vehicle_id)
    vid = v and v["vehicle_id"]
    zone = find(db, "location_zone", s.zone_id)
    zid = zone and zone["location_zone_id"]
    if zone and zone["location_id"] != loc:
        raise HTTPException(422, "Zona de outra sede.")
    if row and (
        row["vehicle_id"],
        row["zone_id"],
        row["session_type"],
        row["include_vehicles"],
    ) != (vid, zid, s.session_type, s.include_vehicles):
        raise HTTPException(409, "Escopo alterado.")
    driver = key(db, "person", s.driver_person_id)
    if not row:
        row = insert(
            db,
            "rfid.scan_session",
            client_session_uuid=s.client_session_uuid,
            session_type=s.session_type,
            reader_id=reader,
            location_id=loc,
            vehicle_id=vid,
            zone_id=zid,
            include_vehicles=s.include_vehicles,
            created_by=user["app_user_id"],
            operator_person_id=user["person_id"],
            driver_person_id=driver,
            equipment_kit_id=v and v["default_kit_id"],
            started_at=s.started_at,
            app_version=s.app_version,
        )
    public = str(row["public_id"])
    if opening:
        return dict(id=public)
    sid = row["session_id"]
    ref = reference(db, loc,user)
    rules = policy(db)
    if rules.signature and not s.signature:
        raise HTTPException(422,"Assinatura obrigatória. Atualize a referência do coletor.")
    if rules.epc and any(len(r.epc) != rules.epc for r in s.reads):
        raise HTTPException(422, f"O EPC deve ter {rules.epc} caracteres.")
    s = s.model_copy(update={"reads": [r for r in s.reads if r.rssi is None or r.rssi >= rules.rssi]})
    result = classify(ref, s.model_dump(mode="json"))
    result["id"] = public
    ids = {
        t["epc"]: t["tag_id"]
        for t in db.execute(scoped_query("SELECT epc,tag_id FROM rfid.tag WHERE deleted_at IS NULL",user))
    }
    assets = {
        str(e["public_id"]): e
        for e in db.execute(
            "SELECT equipment_id,current_vehicle_id,public_id FROM core.equipment"
        )
    }
    stamp = now()
    if row["started_at"] > stamp or any(r.read_at > stamp for r in s.reads):
        raise HTTPException(422, "Verifique o relógio do coletor.")
    with db.cursor() as cur:
        cur.executemany(
            """INSERT INTO rfid.read_event(read_at,reader_id,session_id,tag_id,epc,tid,rssi_dbm,
            source,location_id,vehicle_id,is_processed,processed_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true,%s)""",
            [
                (
                    r.read_at,
                    reader,
                    sid,
                    ids.get(r.epc),
                    r.epc,
                    r.tid,
                    r.rssi,
                    r.source,
                    loc,
                    vid,
                    stamp,
                )
                for r in s.reads
            ],
        )
    db.execute(
        """UPDATE rfid.tag t SET read_count_total=read_count_total+x.n,
        last_seen_reader_id=CASE WHEN t.last_seen_at>x.dt THEN t.last_seen_reader_id ELSE %s END,
        last_rssi_dbm=CASE WHEN t.last_seen_at>x.dt THEN t.last_rssi_dbm ELSE x.rssi END,
        last_seen_at=greatest(t.last_seen_at,x.dt) FROM
        (SELECT tag_id,count(*) n,max(read_at) dt,(array_agg(rssi_dbm ORDER BY read_at DESC))[1] rssi
         FROM rfid.read_event WHERE session_id=%s GROUP BY tag_id) x WHERE t.tag_id=x.tag_id""",
        (reader, sid),
    )

    def warn(kind, code, title, **data):
        return alert(
            db,
            kind,
            public + ":" + code,
            title,
            session_id=sid,
            location_id=loc,
            vehicle_id=vid,
            **data,
        )["alert_id"]

    for item in result["results"]:
        e = assets.get(item["equipment_id"])
        eid = e and e["equipment_id"]
        status = item["result_status"]
        tid = ids.get(item.get("epc"))
        warnings = {
            "MISSING": ("EQUIPMENT_MISSING", "Equipamento ausente"),
            "WRONG_VEHICLE": ("WRONG_VEHICLE", "Veículo incorreto"),
            "UNKNOWN_TAG": ("UNKNOWN_TAG_DETECTED", "EPC desconhecido"),
        }
        aid = None
        if status in warnings:
            kind, title = warnings[status]
            aid = warn(
                kind,
                status + str(item.get("epc") or item["equipment_id"]),
                title,
                equipment_id=eid,
                tag_id=tid,
                message=item.get("epc"),
            )
        saved = insert(
            db,
            "rfid.scan_result",
            **{**item, "equipment_id": eid},
            session_id=sid,
            tag_id=tid,
            expected_vehicle_id=e and e["current_vehicle_id"],
            found_vehicle_id=vid if status != "MISSING" else None,
            resolution_status="RESOLVED" if status == "OK" else "PENDING",
            alert_id=aid,
        )
        item["id"] = str(saved["public_id"])
        if eid and status != "MISSING":
            db.execute(
                """UPDATE core.equipment SET last_seen_at=%s,last_seen_reader_id=%s,last_seen_location_id=%s,
                last_seen_vehicle_id=%s WHERE equipment_id=%s AND (last_seen_at IS NULL OR last_seen_at<=%s)""",
                (item["last_read_at"], reader, loc, vid, eid, item["last_read_at"]),
            )
            if (
                status == "OK"
                and s.session_type in ("VEHICLE_CHECK_IN", "VEHICLE_CHECK_OUT")
                and item["equipment_id"] not in result["conflicts"]
            ):
                outgoing = s.session_type.endswith("OUT")
                insert(
                    db,
                    "ops.movement",
                    equipment_id=eid,
                    movement_type="CHECK_OUT" if outgoing else "CHECK_IN",
                    occurred_at=item["last_read_at"],
                    session_id=sid,
                    reader_id=reader,
                    detection_method="RFID_HANDHELD",
                    from_location_id=loc if outgoing else None,
                    to_location_id=None if outgoing else loc,
                    from_vehicle_id=vid,
                    to_vehicle_id=vid,
                )
    if result["kit_incomplete"]:
        warn("KIT_INCOMPLETE", "kit", "Kit incompleto", details=Jsonb(result["kit"]))
    for uid in result["conflicts"]:
        warn(
            "WRONG_VEHICLE",
            "change:" + uid,
            "Atribuição alterada durante a coleta",
            equipment_id=assets[uid]["equipment_id"],
        )
    if vid and s.session_type in ("VEHICLE_CHECK_IN", "VEHICLE_CHECK_OUT"):
        parked = s.session_type.endswith("IN")
        db.execute(
            """UPDATE core.vehicle SET current_location_id=%s,current_zone_id=%s,last_position_at=%s
            WHERE vehicle_id=%s AND (last_position_at IS NULL OR last_position_at<=%s)""",
            (
                loc if parked else None,
                zid if parked else None,
                s.started_at,
                vid,
                s.started_at,
            ),
        )
    if s.session_type == "LOCATION_INVENTORY":
        db.execute(
            """UPDATE ops.inventory_schedule SET next_due_on=(%s::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date+frequency_days
            WHERE location_id=%s AND zone_id IS NOT DISTINCT FROM %s AND deleted_at IS NULL
            AND next_due_on<= (%s::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date+frequency_days""",
            (s.started_at, loc, zid, s.started_at),
        )
    update(
        db,
        "rfid.reader",
        "reader_id",
        reader,
        last_sync_at=stamp, queue_depth=s.queue_depth,
        app_version=s.app_version,
        status="ONLINE",
    )
    counts = {
        k: v for k, v in result.items() if k.endswith("_count") or k == "is_compliant"
    }
    update(
        db,
        "rfid.scan_session",
        "session_id",
        sid,
        **counts,
        ended_at=stamp,
        summary=Jsonb(result),
        driver_person_id=driver,
        signature=s.signature,
        signed_at=stamp if s.signature else None,
        signed_by_person_id=driver if s.signature else None,
        status="COMPLETED" if result["is_compliant"] else "COMPLETED_WITH_DIVERGENCE",
    )
    return result
