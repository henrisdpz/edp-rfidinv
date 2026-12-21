import secrets

import pyotp
from argon2 import PasswordHasher
from fastapi import HTTPException
from psycopg.types.json import Jsonb

from .controls import policy, scoped_table, require_scope
from .database import catalog, digest, find, insert, key, one, tables, update
from .service import now

hasher = PasswordHasher()
private = set(
    "document_id license_number license_category license_expires_on phone email tax_id".split()
)
hidden = set(
    "organization_id created_by updated_by deleted_at password_hash access_password_enc kill_password_enc api_key_hash external_subject config old_data new_data record_pk details dedup_key read_event_id antenna_id".split()
)
protected = set(
    "created_at updated_at failed_login_count locked_until last_login_at mfa_enabled auth_provider queue_depth last_sync_at app_version reader_type last_heartbeat_at last_ip encoded_at activated_at retired_at retired_reason read_count_total last_rssi_dbm current_tag_id current_compartment_id current_vehicle_id started_at completed_at".split()
)
history = set(
    "tag_binding scan_session scan_result movement equipment_assignment vehicle_location_assignment alert audit_log".split()
)


def fields(name, role, write=False):
    if (
        name not in catalog | history
        or (name == "app_user" and role != "ADMIN")
        or (name == "audit_log" and role not in ("ADMIN", "AUDITOR"))
    ):
        raise HTTPException(403, "Acesso restrito.")
    t = tables[name]
    result = {}
    for k, f in t["fields"].items():
        if (
            k in hidden
            or k in (t["pk"], "public_id")
            or (k in private and role not in ("ADMIN", "MANAGER"))
        ):
            continue
        if write and (
            k in protected
            or k.startswith("last_seen")
            or (k == "status" and name in ("equipment", "tag", "reader"))
        ):
            continue
        result[k] = f
    if write and name == "app_user":
        result["password"] = dict(type="password", label="Senha")
    return result


def listing(db, name, role, cursor=None, limit=100, q="", sort="asc", parent=None, user=None):
    user = user or {"scope_site": None}
    columns = fields(name, role)
    t = tables[name]
    if "personal" in user.get("denied", {}).get("sensitive", []):
        protected_data = private | {"full_name","employee_code","job_title","address_line","notes","signature"}
        columns = {k:v for k,v in columns.items() if k not in protected_data}
    selects = ["x.public_id AS id"]
    joins = []
    for k, f in columns.items():
        if f.get("ref"):
            target = tables[f["ref"]]
            joins.append(
                f"LEFT JOIN {scoped_table(f['ref'],user)} j{k} ON j{k}.{target['pk']}=x.{k}"
            )
            selects.append(f"j{k}.public_id AS {k}")
        else:
            selects.append(f"x.{k}")
    where = ["true"]
    args = []
    if "deleted_at" in t["fields"]:
        where.append("x.deleted_at IS NULL")
    if cursor:
        where.append("x.public_id " + (">" if sort == "asc" else "<") + " %s")
        args.append(cursor)
    if parent:
        if "session_id" not in columns:
            raise HTTPException(422, "Filtro indisponível.")
        where.append("jsession_id.public_id=%s")
        args.append(parent)
    sql = f"SELECT {','.join(selects)} FROM {scoped_table(name, user)} x {' '.join(joins)} WHERE {' AND '.join(where)}"
    if q:
        sql = f"SELECT * FROM ({sql}) visible WHERE to_jsonb(visible)::text ILIKE %s"
        args.append("%" + q + "%")
    direction = "ASC" if sort == "asc" else "DESC"
    records = db.execute(
        sql + f" ORDER BY id {direction} LIMIT %s", args + [limit + 1]
    ).fetchall()
    return dict(
        items=records[:limit],
        next_cursor=records[limit - 1]["id"] if len(records) > limit else None,
    )


def validate_zone(db, zone, location):
    if zone and not one(
        db,
        "SELECT 1 FROM core.location_zone WHERE location_zone_id=%s AND location_id=%s",
        zone, location,
    ):
        raise HTTPException(422, "Zona incompatível com a sede.")


def save(db, name, user, data, uid=None):
    if name not in catalog:
        raise HTTPException(403, "Cadastro indisponível.")
    allowed = fields(name, user["role"], True)
    if "personal" in user.get("denied",{}).get("sensitive",[]) and set(data) & private:
        raise HTTPException(403,"Dados pessoais protegidos.")
    if not data or set(data) - allowed.keys():
        raise HTTPException(422, "Campos inválidos ou protegidos.")
    t = tables[name]
    require_scope(db,user,name,uid)
    old = find(db, name, uid) if uid else {}
    values = {}
    extra = {}
    for k, v in data.items():
        f = allowed[k]
        if f.get("ref"):
            require_scope(db,user,f["ref"],v)
            v = key(db, f["ref"], v)
        elif f["type"] == "jsonb":
            v = Jsonb(v)
        elif isinstance(v, (dict, list)):
            raise HTTPException(422, "Tipo inválido.")
        if k in ("epc", "tid", "plate") and isinstance(v, str):
            v = v.strip().upper()
        values[k] = v
    merged = {**old, **values}
    if name == "equipment_kit_item" and merged.get("equipment_model_id"):
        if not one(
            db,
            "SELECT 1 FROM core.equipment_model WHERE equipment_model_id=%s AND equipment_category_id=%s",
            merged["equipment_model_id"],
            merged.get("equipment_category_id"),
        ):
            raise HTTPException(422, "Modelo incompatível com a categoria.")
    if name=="equipment" and values.get("status") in ("LOST","RETIRED") and "loss" in user.get("denied",{}).get(name,[]):
        raise HTTPException(403,"Baixa bloqueada.")
    if name == "equipment":
        if uid and values.get("parent_id") and one(db, """
            WITH RECURSIVE ancestors AS (
              SELECT equipment_id,parent_id FROM core.equipment WHERE equipment_id=%s
              UNION
              SELECT e.equipment_id,e.parent_id FROM core.equipment e
              JOIN ancestors a ON e.equipment_id=a.parent_id
            ) SELECT 1 FROM ancestors WHERE equipment_id=%s""",
            values["parent_id"],old["equipment_id"]):
            raise HTTPException(422,"O ativo pai não pode ser o próprio equipamento nem um descendente.")
        if not uid:
            values.setdefault("current_location_id", values.get("home_location_id"))
        if (
            uid
            and old["current_vehicle_id"]
            and any(
                k in values and values[k] != old[k]
                for k in ("current_location_id", "current_zone_id")
            )
        ):
            raise HTTPException(409, "Use a transferência de veículo.")
        validate_zone(
            db,
            merged.get("current_zone_id"),
            values.get("current_location_id", old.get("current_location_id")),
        )
    if name == "vehicle":
        validate_zone(
            db, merged.get("current_zone_id"), merged.get("current_location_id")
        )
        if uid and merged["base_location_id"] != old["base_location_id"]:
            db.execute(
                "UPDATE ops.vehicle_location_assignment SET valid_to=clock_timestamp() WHERE vehicle_id=%s AND valid_to IS NULL AND assignment_type='BASE'",
                (old["vehicle_id"],),
            )
    if name in ("reader", "inventory_schedule"):
        validate_zone(db, merged.get("zone_id"), merged.get("location_id"))
    if name == "reader" and not uid:
        extra["device_token"] = secrets.token_urlsafe(32)
        values["api_key_hash"] = digest(extra["device_token"])
    if name == "tag" and uid and any(merged[k] != old[k] for k in ("epc", "tid")):
        raise HTTPException(409, "Substitua a tag para alterar o EPC ou TID.")
    if name == "tag" and values.get("epc"):
        size = policy(db).epc
        if size and len(values["epc"]) != size:
            raise HTTPException(422, f"O EPC deve ter {size} caracteres.")
    if name == "inventory_schedule" and not uid and not values.get("frequency_days"):
        location = one(db, "SELECT type FROM core.location WHERE location_id=%s", values.get("location_id"))
        if not location:
            raise HTTPException(422,"Informe a sede.")
        values["frequency_days"] = policy(db).frequencies.get(location["type"], 30)
    if name == "reader" and not uid:
        values.setdefault("max_tx_power_dbm", policy(db).power)
    if name == "app_user":
        rules = policy(db)
        validate_zone(db, merged.get("scope_zone"), merged.get("scope_site"))
        custom = merged.get("custom_role")
        if custom and (custom in ("ADMIN","MANAGER","OPERATOR","VIEWER","AUDITOR") or
                       rules.profiles.get(custom, {}).get("base") != [merged.get("role")]):
            raise HTTPException(422, "Confira o perfil base e o personalizado.")
        if merged.get("role") == "ADMIN" and (custom or merged.get("scope_site")):
            raise HTTPException(422, "Administradores precisam de acesso global.")
        password = values.pop("password", None)
        if not uid or password:
            rules.validate_password(password)
            values["password_hash"] = hasher.hash(password)
        if (
            uid
            and old["app_user_id"] == user["app_user_id"]
            and (not merged["is_active"] or merged["role"] != "ADMIN")
        ):
            raise HTTPException(
                409, "Não é possível desativar ou rebaixar sua própria conta."
            )
        if merged.get("role") == "SERVICE":
            raise HTTPException(422, "Perfil reservado.")
        if (merged.get("role","VIEWER") in rules.mfa or merged.get("role") == "ADMIN") and not old.get("otp_secret"):
            extra["otp_secret"] = pyotp.random_base32()
            values.update(otp_secret=extra["otp_secret"], mfa_enabled=True)
        if uid and (
            any(k in values for k in ("scope_site","scope_zone","custom_role")) or password or merged["role"] != old["role"] or not merged["is_active"]
        ):
            db.execute(
                "DELETE FROM core.login_session WHERE app_user_id=%s",
                (old["app_user_id"],),
            )
    if name == "maintenance_order":
        if values.get("custom_type") and values["custom_type"] != old.get("custom_type") and values["custom_type"] not in policy(db).lists.get("maintenance","").splitlines():
            raise HTTPException(422,"Tipo de manutenção não cadastrado.")
        if merged.get("status") == "COMPLETED" and "approve" in user.get("denied",{}).get(name,[]):
            raise HTTPException(403,"Aprovação de manutenção bloqueada.")
        if merged.get("status") == "IN_PROGRESS" and not old.get("started_at"):
            values["started_at"] = now()
        if merged.get("status") == "COMPLETED" and not old.get("completed_at"):
            values["completed_at"] = now()
            if merged.get("equipment_id") and merged.get("next_due_on"):
                col = (
                    "next_calibration_due_on"
                    if merged["maintenance_type"] == "CALIBRATION"
                    else "next_maintenance_due_on"
                )
                update(
                    db,
                    "core.equipment",
                    "equipment_id",
                    merged["equipment_id"],
                    **{col: merged["next_due_on"]},
                )
    row = (
        update(db, t["table"], t["pk"], old[t["pk"]], **values)
        if uid
        else insert(db, t["table"], **values)
    )
    if name == "vehicle" and old.get("base_location_id") != row["base_location_id"]:
        insert(
            db,
            "ops.vehicle_location_assignment",
            vehicle_id=row["vehicle_id"],
            location_id=row["base_location_id"],
            valid_from=now(),
        )
    require_scope(db,user,name,row["public_id"])
    return dict(id=row["public_id"], **extra)
