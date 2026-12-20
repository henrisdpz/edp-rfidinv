from contextlib import contextmanager, closing, nullcontext
from datetime import date
import re

from math import isfinite

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Response
from psycopg import Error, sql
from psycopg.types.json import Jsonb

from .postgres import MAINTENANCE_STATUS_CONSTRAINT, MAINTENANCE_STATUS_MESSAGE, PostgresConnection, begin_write
from .schema_fields import EDITABLE_TABLES, FOREIGN_KEYS, SOURCE, TABLE_DEFINITIONS, fields_for
from .stock import capture, check_status
from .structure_archive import REMOVABLE_TABLES, active_record_filter, archive_record, audit_record


# Base columns for browsing. Editable tables also expose their form fields from init.sql.
COLUMNS = {
    "core.organization": "organization_id legal_name trade_name country timezone is_active",
    "core.supplier": "supplier_id organization_id name contact_name email phone is_active",
    "core.location": "location_id organization_id code name address_line city state_province latitude longitude is_active",
    "core.location_zone": "location_zone_id location_id code name zone_type capacity_vehicles is_active",
    "core.vehicle": "vehicle_id organization_id fleet_code plate brand model base_location_id status is_active",
    "core.equipment_category": "equipment_category_id organization_id code name description is_critical requires_calibration is_active",
    "core.equipment_model": "equipment_model_id organization_id equipment_category_id manufacturer model_name part_number is_active",
    "core.equipment": "equipment_id organization_id equipment_model_id asset_tag serial_number name status condition home_location_id",
    "rfid.tag": "tag_id organization_id epc tid manufacturer chip_model status last_seen_at",
    "rfid.tag_binding": "tag_binding_id tag_id entity_type equipment_id vehicle_id location_id bound_at unbound_at",
    "rfid.reader": "reader_id organization_id location_id code name reader_type manufacturer model status last_heartbeat_at",
    "rfid.antenna": "antenna_id reader_id port_number name zone_id is_enabled",
    "rfid.scan_session": "session_id organization_id session_type status vehicle_id location_id started_at ended_at expected_count found_count missing_count",
    "rfid.scan_result": "scan_result_id session_id result_status equipment_id tag_id epc read_count last_read_at resolution_status",
    "ops.vehicle_location_assignment": "vehicle_location_assignment_id vehicle_id location_id assignment_type valid_from valid_to reason",
    "ops.equipment_assignment": "equipment_assignment_id equipment_id vehicle_id assigned_at unassigned_at is_current reason",
    "ops.alert": "alert_id organization_id alert_type severity status title equipment_id vehicle_id location_id raised_at",
    "ops.maintenance_order": "maintenance_order_id organization_id order_number maintenance_type status equipment_id vehicle_id reader_id scheduled_for",
    "audit.audit_log": "audit_id changed_at table_schema table_name record_pk action changed_by application_name",
}

CONSTRAINT_FIELDS = {
    name: columns.split(", ")
    for name, columns in re.findall(r"ADD CONSTRAINT (\w+) (?:UNIQUE|FOREIGN KEY) \(([\w, ]+)\)", SOURCE)
}
DOMAIN_FIELDS = {
    "country_code": ("country", "Use o código de duas letras, como BR para Brasil."),
    "postal_code": ("postal_code", "Informe um CEP válido."),
    "email": ("email", "Informe um endereço de e-mail válido."),
    "phone": ("phone", "Informe um telefone válido, com 7 a 20 caracteres."),
    "plate": ("plate", "Use 5 a 8 letras maiúsculas ou dígitos."),
    "epc_hex": ("epc", "Use 8 a 64 dígitos hexadecimais."),
    "tid_hex": ("tid", "Use 16 a 48 dígitos hexadecimais."),
}
FIELD_NAMES = {"country": "País", "postal_code": "CEP", "email": "E-mail", "phone": "Telefone",
               "plate": "Placa", "code": "Código", "organization_id": "Organização", "timezone": "Fuso horário",
               "latitude": "Latitude", "longitude": "Longitude", "port": "Porta", "status": "Situação",
               "asset_tag": "Patrimônio", "order_number": "Número da ordem"}


def field_name(key):
    return FIELD_NAMES.get(key, key.replace("_", " ").capitalize())


def write_error(error):
    diagnostic = error.diag
    constraint = diagnostic.constraint_name or ""
    state = error.sqlstate or ""
    if constraint == MAINTENANCE_STATUS_CONSTRAINT:
        return HTTPException(409, MAINTENANCE_STATUS_MESSAGE)
    fields = CONSTRAINT_FIELDS.get(constraint, [])
    if not fields and diagnostic.column_name:
        fields = [diagnostic.column_name]
    label = ", ".join(field_name(field) for field in fields)
    if state == "23505":
        return HTTPException(409, f"Já existe um registro com esta combinação de campos: {label}." if label else
                             "Já existe um registro com os mesmos valores em um campo que precisa ser único.")
    if state == "23503":
        return HTTPException(409, f"{label}: o registro vinculado não existe ou ainda está em uso." if label else
                             "Um registro vinculado não existe ou ainda está em uso.")
    if state == "23502" and label:
        return HTTPException(422, f"Preencha o campo {label}.")
    domain = DOMAIN_FIELDS.get(diagnostic.datatype_name or constraint.removesuffix("_check"))
    if domain:
        return HTTPException(422, f"{field_name(domain[0])}: {domain[1]}")
    if state[:2] in {"22", "23"}:
        if label:
            return HTTPException(422, f"{label}: valor fora do formato ou do limite permitido.")
        # Constraint names come from SQL metadata, never from submitted values.
        matches = [key for key in FIELD_NAMES if re.search(r"(?:^|_)" + key + r"(?:_|$)", constraint)]
        if matches:
            return HTTPException(422, f"Confira o valor de {', '.join(map(field_name, matches))}.")
        if constraint:
            return HTTPException(422, f"Os dados não atendem à regra {constraint}.")
        return HTTPException(422, "O valor está fora do formato ou do limite permitido pelo cadastro.")
    return None

def get_table(table):
    if table not in COLUMNS:
        raise HTTPException(404, "Tabela não disponível.")
    columns = COLUMNS[table].split()
    columns.extend(field["name"] for field in fields_for(table) if field["name"] not in columns)
    return sql.Identifier(*table.split(".")), columns


def validate_values(table, values, creating):
    fields = {field["name"]: field for field in fields_for(table) if not field["readOnly"]}
    if not values or values.keys() - fields.keys():
        raise HTTPException(422, "Confira os campos editáveis desta tabela.")
    if creating:
        missing = [field_name(name) for name, field in fields.items() if field["required"] and name not in values]
        if missing:
            raise HTTPException(422, "Preencha os campos obrigatórios: " + ", ".join(missing) + ".")
    cleaned = {}
    for key, value in values.items():
        field = fields[key]
        if isinstance(value, str):
            value = value.strip() or None
        if value is None:
            if not field["nullable"]:
                raise HTTPException(422, f"Preencha o campo {field_name(key)}.")
        else:
            kind = field["type"]
            if field["choices"]:
                valid = value in field["choices"]
            elif kind == "boolean":
                valid = type(value) is bool
            elif kind == "json":
                valid = isinstance(value, (dict, list))
            elif kind == "number":
                valid = type(value) is int or (field["decimal"] and type(value) is float and isfinite(value))
                if field["reference"]:
                    valid = valid and 0 < value < 2**53
                if key in {"latitude", "last_latitude", "longitude", "last_longitude"}:
                    limit = 90 if key.endswith("latitude") else 180
                    valid = valid and -limit <= value <= limit
            else:
                valid = isinstance(value, str)
            if not valid:
                raise HTTPException(422, f"Valor inválido para {field_name(key)}.")
            definition = TABLE_DEFINITIONS[table][key]
            if definition.startswith("core.country_code") and not re.fullmatch(r"[A-Za-z]{2}", value):
                raise HTTPException(422, "País: informe o código de duas letras, como BR para Brasil.")
            if definition.startswith("core.country_code"):
                value = value.upper()
            if kind == "date":
                try:
                    value = date.fromisoformat(value).isoformat()
                except ValueError as error:
                    raise HTTPException(422, f"{field_name(key)}: use uma data válida no formato AAAA-MM-DD.") from error
        cleaned[key] = value
    return cleaned


def check_relationships(db, table, values, record_id):
    if table == "core.location" and (values.get("latitude") is None) != (values.get("longitude") is None):
        raise HTTPException(422, "Informe latitude e longitude juntas.")
    targets = ("equipment_id", "vehicle_id", "reader_id")
    if table == "ops.maintenance_order" and sum(values.get(target) is not None for target in targets) != 1:
        raise HTTPException(422, "Selecione um único alvo da manutenção: equipamento, veículo ou leitor.")
    if table == "ops.maintenance_order" and values.get("status") == "IN_PROGRESS" and values.get("equipment_id") is not None:
        if not db.execute("SELECT 1 FROM core.equipment WHERE equipment_id = %s AND deleted_at IS NULL",
                          (values["equipment_id"],)).fetchone():
            raise HTTPException(409, "O equipamento já foi removido do inventário.")
    parent_field = {"core.location": "parent_location_id", "core.equipment_category": "parent_category_id"}.get(table)
    if parent_field and record_id is not None and values.get(parent_field) is not None:
        target, key = FOREIGN_KEYS[table, parent_field]
        parent, identity = map(sql.Identifier, (parent_field, key))
        relation = sql.Identifier(*target.split("."))
        ancestors = sql.SQL(
            "WITH RECURSIVE ancestors(id, parent_id) AS ("
            "SELECT {}, {} FROM {} WHERE {} = %s UNION "
            "SELECT entry.{}, entry.{} FROM {} entry JOIN ancestors ON entry.{} = ancestors.parent_id"
            ") SELECT 1 FROM ancestors WHERE id = %s"
        ).format(identity, parent, relation, identity, identity, parent, relation, identity)
        if db.execute(ancestors, (values[parent_field], record_id)).fetchone():
            raise HTTPException(422, "O registro superior não pode ser o próprio registro nem um descendente.")
    organization = values.get("organization_id")
    if organization is not None:
        for field, value in values.items():
            target = FOREIGN_KEYS.get((table, field))
            if value is None or not target or target[0] == "core.organization":
                continue
            reference_table, reference_key = target
            if "organization_id" not in TABLE_DEFINITIONS[reference_table]:
                continue
            query = sql.SQL("SELECT 1 FROM {} WHERE {} = %s AND organization_id = %s").format(
                sql.Identifier(*reference_table.split(".")), sql.Identifier(reference_key),
            )
            if not db.execute(query, (value, organization)).fetchone():
                raise HTTPException(422, f"O vínculo {field} deve pertencer à mesma organização.")

    if table == "core.vehicle" and values.get("current_zone_id") is not None:
        location_id = values.get("current_location_id") or values["base_location_id"]
        if not db.execute(
            "SELECT 1 FROM core.location_zone WHERE location_zone_id = %s AND location_id = %s",
            (values["current_zone_id"], location_id),
        ).fetchone():
            raise HTTPException(422, "A zona atual deve pertencer à localização atual do veículo.")


def build_router(connect, require_admin):
    router = APIRouter(prefix="/api/schema", dependencies=[Depends(require_admin)])

    stock_tables = {"core.equipment", "core.vehicle", "core.equipment_model", "ops.maintenance_order", "core.location"}

    @contextmanager
    def database(write=False, actor=None):
        with closing(connect()) as connection:
            if not isinstance(connection, PostgresConnection):
                raise HTTPException(503, "Os registros do init.sql exigem PostgreSQL.")
            with connection:
                try:
                    if write:
                        begin_write(connection)
                    yield connection.connection
                    if actor:
                        capture(connection, actor)
                except Error as error:
                    if failure := write_error(error):
                        raise failure from error
                    raise

    @router.get("/{table}")
    def list_records(table: str, q: str = Query(default="", max_length=120),
                     offset: int = Query(default=0, ge=0), limit: int = Query(default=25, ge=1, le=100)):
        relation, columns = get_table(table)
        names = sql.SQL(", ").join(map(sql.Identifier, columns))
        terms = sql.SQL(", ").join(sql.SQL("{}::text").format(sql.Identifier(column)) for column in columns)
        active = active_record_filter(table)
        statement = sql.SQL(
            "SELECT {} FROM {} WHERE strpos(lower(concat_ws(' ', {})), lower(%s)) > 0{} "
            "ORDER BY {} DESC LIMIT %s OFFSET %s"
        ).format(names, relation, terms, active, sql.Identifier(columns[0]))
        with database() as db:
            records = db.execute(statement, (q.strip(), limit + 1, offset)).fetchall()
        return {"columns": columns, "rows": records[:limit], "has_more": len(records) > limit,
                "fields": fields_for(table), "can_remove": table in REMOVABLE_TABLES and table != "core.equipment"}

    @router.get("/{table}/options")
    def reference_options(table: str, q: str = Query(default="", max_length=120),
                          selected: int | None = Query(default=None, gt=0, lt=2**53)):
        relation, columns = get_table(table)
        if table not in {target for target, _ in FOREIGN_KEYS.values()}:
            raise HTTPException(404, "Referência não disponível.")
        identity = sql.Identifier(columns[0])
        label_columns = [name for name in ("trade_name", "legal_name", "name", "model_name", "asset_tag", "code", "plate", "epc") if name in columns]
        label = sql.SQL("concat_ws(' · ', {})").format(sql.SQL(", ").join(
            sql.SQL("nullif({}::text, '')").format(sql.Identifier(name)) for name in [*label_columns, columns[0]]
        ))
        active = active_record_filter(table)
        if table not in REMOVABLE_TABLES and "deleted_at" in TABLE_DEFINITIONS[table]:
            active = sql.SQL(" AND deleted_at IS NULL")
        from_text = "áàâãäéèêëíìîïóòôõöúùûüç"
        to_text = "aaaaaeeeeiiiiooooouuuuc"
        search = sql.SQL(
            "SELECT {} AS value, {} AS label FROM {} "
            "WHERE strpos(translate(lower({}), %s, %s), translate(lower(%s), %s, %s)) > 0{} "
            "ORDER BY label LIMIT 100"
        ).format(identity, label, relation, label, active)
        with database() as db:
            rows = db.execute(search, (from_text, to_text, q.strip(), from_text, to_text)).fetchall()
            if selected is not None and not any(row["value"] == selected for row in rows):
                current = db.execute(sql.SQL("SELECT {} AS value, {} AS label FROM {} WHERE {} = %s").format(
                    identity, label, relation, identity,
                ), (selected,)).fetchone()
                if current:
                    rows.append(current)
        return rows

    def save(table, values, administrator, record_id=None, *, connection=None):
        relation, columns = get_table(table)
        if table not in EDITABLE_TABLES:
            raise HTTPException(405, "Tabela disponível somente para consulta.")
        identity = sql.Identifier(columns[0])
        values = validate_values(table, values, creating=record_id is None)
        with (database(write=True, actor=administrator.username if table in stock_tables else None) if connection is None else nullcontext(connection)) as db:
            if "timezone" in values and not db.execute(
                "SELECT 1 FROM pg_timezone_names WHERE name = %s", (values["timezone"],),
            ).fetchone():
                raise HTTPException(422, "Fuso horário: selecione um fuso IANA, como America/Sao_Paulo.")
            current = None
            if record_id is not None:
                projection = sql.SQL(", ").join(map(sql.Identifier, columns))
                active = active_record_filter(table)
                current = db.execute(sql.SQL("SELECT {} FROM {} WHERE {} = %s{} FOR UPDATE").format(
                    projection, relation, identity, active), (record_id,)).fetchone()
                if not current:
                    raise HTTPException(404, "Registro não encontrado.")
                if "organization_id" in values and values["organization_id"] != current.get("organization_id"):
                    raise HTTPException(422, "A organização do registro é fixa após o cadastro.")
            if table == "core.equipment":
                before = current["status"] if current else None
                check_status(before, values.get("status", before))
                if any(values.get(k) != (current or {}).get(k) for k in ("disposed_on", "disposal_reason") if k in values):
                    raise HTTPException(409, "Solicite a baixa na tabela de equipamentos.")
            for field, value in values.items():
                reference = FOREIGN_KEYS.get((table, field))
                if value is None or not reference or reference[0] not in REMOVABLE_TABLES:
                    continue
                if current is not None and current.get(field) == value:
                    continue
                target, key = reference
                query = sql.SQL("SELECT 1 FROM {} WHERE {} = %s AND deleted_at IS NULL").format(
                    sql.Identifier(*target.split(".")), sql.Identifier(key),
                )
                if not db.execute(query, (value,)).fetchone():
                    raise HTTPException(422, f"Selecione um registro disponível para {field}.")
            check_relationships(db, table, {**(current or {}), **values}, record_id)
            if "updated_by" in TABLE_DEFINITIONS[table]:
                values["updated_by"] = administrator.id
            if current is None and "created_by" in TABLE_DEFINITIONS[table]:
                values["created_by"] = administrator.id
            values = {key: Jsonb(value) if isinstance(value, (dict, list)) else value for key, value in values.items()}
            if current is None:
                names = sql.SQL(", ").join(map(sql.Identifier, values))
                args = sql.SQL(", ").join([sql.Placeholder()] * len(values))
                row = db.execute(sql.SQL("INSERT INTO {} ({}) VALUES ({}) RETURNING {}").format(
                    relation, names, args, identity), tuple(values.values())).fetchone()
                record_id = row[columns[0]]
            else:
                assignments = sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(key)) for key in values)
                db.execute(sql.SQL("UPDATE {} SET {} WHERE {} = %s").format(
                    relation, assignments, identity), (*values.values(), record_id))
            audit_record(db, table, record_id, "INSERT" if current is None else "UPDATE", administrator.id)
        return {"id": record_id}

    @router.post("/{table}", status_code=201)
    def create_record(table: str, values: dict, administrator=Depends(require_admin)):
        return save(table, values, administrator)

    @router.post("/{table}/import", status_code=201)
    def import_records(table: str, rows: list[dict] = Body(min_length=1, max_length=1000),
                       administrator=Depends(require_admin)):
        with database(write=True, actor=administrator.username if table in stock_tables else None) as db:
            for line, values in enumerate(rows, start=2):
                try:
                    save(table, values, administrator, connection=db)
                except HTTPException as error:
                    raise HTTPException(error.status_code, f"Linha {line}: {error.detail}") from error
                except Error as error:
                    if failure := write_error(error):
                        raise HTTPException(failure.status_code, f"Linha {line}: {failure.detail}") from error
                    raise
        return {"count": len(rows)}

    @router.patch("/{table}/{record_id}")
    def update_record(table: str, record_id: int, values: dict, administrator=Depends(require_admin)):
        return save(table, values, administrator, record_id)

    @router.delete("/{table}/{record_id}", status_code=204)
    def remove_record(table: str, record_id: int, administrator=Depends(require_admin)):
        get_table(table)
        if table == "core.equipment":
            raise HTTPException(409, "Solicite a baixa na tabela de equipamentos.")
        with database(write=True, actor=administrator.username if table in stock_tables else None) as db:
            archive_record(db, table, record_id, administrator.id)
        return Response(status_code=204)

    return router
