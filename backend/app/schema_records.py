from contextlib import contextmanager, closing, nullcontext

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from psycopg import Error, sql

from .postgres import PostgresConnection, begin_write


# Fields exposed by the API. Secrets, raw payloads and audit snapshots stay in PostgreSQL.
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

# An exclamation point marks a field required when creating a record.
WRITABLE = {
    "core.organization": "legal_name! trade_name tax_id country timezone is_active",
    "core.supplier": "organization_id! name! tax_id contact_name email phone website is_active notes",
    "core.location": (
        "organization_id! code! name! type address_line! number complement district postal_code city! state_province "
        "country latitude longitude geofence_radius_m timezone phone email cost_center opened_on closed_on is_active notes"
    ),
    "core.location_zone": "location_id! code! name! zone_type has_rfid_coverage capacity_vehicles is_active notes",
    "core.vehicle": (
        "organization_id! fleet_code! plate! brand! model! base_location_id! renavam chassis_vin year_manufacture "
        "year_model color category ownership_type status capacity_kg capacity_m3 seats insurance_policy_number "
        "insurance_expires_on licensing_expires_on acquired_on acquisition_cost currency sold_on is_active notes"
    ),
    "core.equipment_category": (
        "organization_id! code! name! description is_critical requires_calibration "
        "calibration_interval_days maintenance_interval_days is_active"
    ),
    "core.equipment_model": (
        "organization_id! equipment_category_id! manufacturer! model_name! part_number description "
        "weight_kg length_mm width_mm height_mm unit_cost currency datasheet_url is_active"
    ),
    "core.equipment": "organization_id! equipment_model_id! asset_tag! serial_number name! home_location_id! status condition",
    "rfid.tag": (
        "organization_id! epc! tid manufacturer chip_model memory_user_bits printed_code lot_number "
        "status is_locked retired_reason battery_pct notes"
    ),
    "rfid.reader": (
        "organization_id! location_id! code! name! reader_type manufacturer model serial_number "
        "mac_address ip_address hostname port firmware_version antenna_count max_tx_power_dbm "
        "default_direction status installed_on warranty_expires_on is_active notes"
    ),
    "rfid.antenna": (
        "reader_id! port_number! name zone_id gain_dbi tx_power_dbm rx_sensitivity_dbm beam_angle_deg "
        "mounting_position mounting_height_cm azimuth_deg tilt_deg cable_loss_db is_enabled notes"
    ),
    "ops.maintenance_order": "organization_id! order_number! maintenance_type! equipment_id vehicle_id reader_id",
}

REFERENCES = {
    "organization_id": "core.organization", "location_id": "core.location",
    "base_location_id": "core.location", "home_location_id": "core.location",
    "equipment_category_id": "core.equipment_category", "equipment_model_id": "core.equipment_model",
    "zone_id": "core.location_zone",
    "reader_id": "rfid.reader", "equipment_id": "core.equipment", "vehicle_id": "core.vehicle",
}
BOOLEAN_FIELDS = {"is_critical", "requires_calibration", "is_enabled", "is_active", "has_rfid_coverage", "is_locked"}
DECIMAL_FIELDS = {
    "latitude", "longitude", "capacity_kg", "capacity_m3", "acquisition_cost", "unit_cost", "weight_kg",
    "max_tx_power_dbm", "gain_dbi", "tx_power_dbm", "rx_sensitivity_dbm", "cable_loss_db",
}
NUMBER_FIELDS = {
    "capacity_vehicles", "port_number", "geofence_radius_m", "year_manufacture", "year_model", "seats",
    "calibration_interval_days", "maintenance_interval_days", "length_mm", "width_mm", "height_mm",
    "memory_user_bits", "battery_pct", "port", "antenna_count", "beam_angle_deg", "mounting_height_cm",
    "azimuth_deg", "tilt_deg", *DECIMAL_FIELDS,
}
DATE_FIELDS = {
    "opened_on", "closed_on", "insurance_expires_on", "licensing_expires_on", "acquired_on",
    "sold_on", "installed_on", "warranty_expires_on",
}
CHOICES = {
    "type": "HEADQUARTERS BRANCH WAREHOUSE DISTRIBUTION_CENTER GARAGE YARD WORKSHOP CUSTOMER_SITE OTHER".split(),
    "zone_type": "DOCK STORAGE PARKING GATE WORKSHOP OFFICE LABORATORY OTHER".split(),
    "condition": "NEW GOOD FAIR POOR DAMAGED".split(),
    "maintenance_type": "PREVENTIVE CORRECTIVE CALIBRATION INSPECTION UPGRADE".split(),
    "reader_type": "FIXED_PORTAL FIXED_SINGLE_ANTENNA HANDHELD VEHICLE_MOUNTED DESKTOP_ENCODER GATEWAY_BLE".split(),
    "default_direction": "IN OUT UNKNOWN".split(),
    "category": "LIGHT_DUTY_VEHICLE MEDIUM_DUTY_VEHICLE HEAVY_DUTY_VEHICLE OTHER".split(),
    "ownership_type": "OWNED LEASED RENTED THIRD_PARTY".split(),
}
STATUSES = {
    "core.equipment": "IN_STOCK ASSIGNED IN_TRANSIT IN_MAINTENANCE LOANED QUARANTINE LOST DISCARDED".split(),
    "core.vehicle": "ACTIVE INACTIVE IN_MAINTENANCE RESERVED SOLD SCRAPPED STOLEN".split(),
    "rfid.tag": "NEW ENCODED ACTIVE DAMAGED LOST RETIRED".split(),
    "rfid.reader": "ONLINE OFFLINE DEGRADED MAINTENANCE DECOMMISSIONED".split(),
}
NON_NULL_OPTIONAL = {"country", "timezone", "status", "currency", "antenna_count", *BOOLEAN_FIELDS, *CHOICES}
INTEGER_LIMITS = {
    "capacity_vehicles": (0, 2**31),
    "port": (1, 65536),
    "port_number": (1, 2**15),
    "antenna_count": (1, 2**15),
    "battery_pct": (0, 101),
    "azimuth_deg": (0, 360),
}


def get_table(table):
    if table not in COLUMNS:
        raise HTTPException(404, "Tabela não disponível.")
    columns = COLUMNS[table].split()
    columns.extend(field["name"] for field in fields_for(table) if field["name"] not in columns)
    return sql.Identifier(*table.split(".")), columns


def fields_for(table):
    return [
        {"name": name, "required": spec.endswith("!"), "reference": REFERENCES.get(name),
         "choices": STATUSES.get(table) if name == "status" else CHOICES.get(name),
         "type": "boolean" if name in BOOLEAN_FIELDS else "number" if name in NUMBER_FIELDS or name in REFERENCES
         else "date" if name in DATE_FIELDS else "text", "decimal": name in DECIMAL_FIELDS}
        for spec in WRITABLE.get(table, "").split()
        for name in [spec.rstrip("!")]
    ]


def validate_values(table, values, creating):
    fields = {field["name"]: field for field in fields_for(table)}
    if not values or values.keys() - fields.keys():
        raise HTTPException(422, "Confira os campos editáveis desta tabela.")
    if creating and any(field["required"] and field["name"] not in values for field in fields.values()):
        raise HTTPException(422, "Preencha os campos obrigatórios.")
    cleaned = {}
    for key, value in values.items():
        field = fields[key]
        if isinstance(value, str):
            value = value.strip() or None
        if value is None and (field["required"] or key in NON_NULL_OPTIONAL):
            raise HTTPException(422, f"Preencha {key}.")
        if value is not None:
            if field["choices"]:
                valid = value in field["choices"]
            elif field["type"] == "boolean":
                valid = type(value) is bool
            elif key in {"latitude", "longitude"}:
                limit = 90 if key == "latitude" else 180
                valid = type(value) in {int, float} and -limit <= value <= limit
            elif key in DECIMAL_FIELDS:
                valid = type(value) in {int, float} and -10**12 < value < 10**12
            elif field["type"] == "number":
                minimum, limit = (1, 2**53) if field["reference"] else INTEGER_LIMITS.get(key, (-2**31, 2**31))
                valid = type(value) is int and minimum <= value < limit
            else:
                valid = isinstance(value, str) and len(value) <= (1000 if key in {"description", "notes"} else 180)
            if not valid:
                raise HTTPException(422, f"Valor inválido para {key}.")
        cleaned[key] = value
    return cleaned


def check_relationships(db, table, values):
    if table == "core.location" and (values.get("latitude") is None) != (values.get("longitude") is None):
        raise HTTPException(422, "Informe latitude e longitude juntas.")
    targets = ("equipment_id", "vehicle_id", "reader_id")
    if table == "ops.maintenance_order" and sum(values.get(target) is not None for target in targets) != 1:
        raise HTTPException(422, "Selecione um único alvo da manutenção: equipamento, veículo ou leitor.")
    organization = values.get("organization_id")
    if organization is None:
        return
    for field in ("location_id", "base_location_id", "home_location_id", "equipment_category_id",
                  "equipment_model_id", *targets):
        if values.get(field) is None:
            continue
        query = sql.SQL("SELECT 1 FROM {} WHERE {} = %s AND organization_id = %s").format(
            sql.Identifier(*REFERENCES[field].split(".")), sql.Identifier(field if "location" not in field else "location_id"),
        )
        if not db.execute(query, (values[field], organization)).fetchone():
            raise HTTPException(422, f"O vínculo {field} deve pertencer à mesma organização.")


def build_router(connect, require_admin):
    router = APIRouter(prefix="/api/schema", dependencies=[Depends(require_admin)])

    @contextmanager
    def database(write=False):
        with closing(connect()) as connection:
            if not isinstance(connection, PostgresConnection):
                raise HTTPException(503, "Os registros do init.sql exigem PostgreSQL.")
            with connection:
                try:
                    if write:
                        begin_write(connection)
                    yield connection.connection
                except Error as error:
                    if (error.sqlstate or "")[:2] in {"22", "23"}:
                        raise HTTPException(409, "O banco rejeitou os dados. Confira formatos, vínculos e valores duplicados.") from error
                    raise

    @router.get("/{table}")
    def list_records(table: str, q: str = Query(default="", max_length=120),
                     offset: int = Query(default=0, ge=0), limit: int = Query(default=25, ge=1, le=100)):
        relation, columns = get_table(table)
        names = sql.SQL(", ").join(map(sql.Identifier, columns))
        terms = sql.SQL(", ").join(sql.SQL("{}::text").format(sql.Identifier(column)) for column in columns)
        statement = sql.SQL(
            "SELECT {} FROM {} WHERE strpos(lower(concat_ws(' ', {})), lower(%s)) > 0 "
            "ORDER BY {} DESC LIMIT %s OFFSET %s"
        ).format(names, relation, terms, sql.Identifier(columns[0]))
        with database() as db:
            records = db.execute(statement, (q.strip(), limit + 1, offset)).fetchall()
        return {"columns": columns, "rows": records[:limit], "has_more": len(records) > limit, "fields": fields_for(table)}

    def save(table, values, administrator, record_id=None, *, connection=None):
        relation, columns = get_table(table)
        if table not in WRITABLE:
            raise HTTPException(405, "Tabela disponível somente para consulta.")
        identity = sql.Identifier(columns[0])
        values = validate_values(table, values, creating=record_id is None)
        with (database(write=True) if connection is None else nullcontext(connection)) as db:
            current = None
            if record_id is not None:
                projection = sql.SQL(", ").join(map(sql.Identifier, columns))
                current = db.execute(sql.SQL("SELECT {} FROM {} WHERE {} = %s FOR UPDATE").format(
                    projection, relation, identity), (record_id,)).fetchone()
                if not current:
                    raise HTTPException(404, "Registro não encontrado.")
                if "organization_id" in values and values["organization_id"] != current.get("organization_id"):
                    raise HTTPException(422, "A organização do registro é fixa após o cadastro.")
            check_relationships(db, table, {**(current or {}), **values})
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
            namespace, name = table.split(".")
            db.execute(
                "INSERT INTO audit.audit_log(table_schema, table_name, record_pk, action, changed_by, application_name) "
                "VALUES (%s, %s, %s, %s, %s, 'inventario')",
                (namespace, name, str(record_id), "INSERT" if current is None else "UPDATE", administrator.id),
            )
        return {"id": record_id}

    @router.post("/{table}", status_code=201)
    def create_record(table: str, values: dict, administrator=Depends(require_admin)):
        return save(table, values, administrator)

    @router.post("/{table}/import", status_code=201)
    def import_records(table: str, rows: list[dict] = Body(min_length=1, max_length=1000),
                       administrator=Depends(require_admin)):
        with database(write=True) as db:
            for line, values in enumerate(rows, start=2):
                try:
                    save(table, values, administrator, connection=db)
                except HTTPException as error:
                    raise HTTPException(error.status_code, f"Linha {line}: {error.detail}") from error
                except Error as error:
                    if (error.sqlstate or "")[:2] in {"22", "23"}:
                        raise HTTPException(409, f"Linha {line}: confira formatos, vínculos e valores duplicados.") from error
                    raise
        return {"count": len(rows)}

    @router.patch("/{table}/{record_id}")
    def update_record(table: str, record_id: int, values: dict, administrator=Depends(require_admin)):
        return save(table, values, administrator, record_id)

    return router
