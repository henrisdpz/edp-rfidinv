import re
from pathlib import Path


SOURCE = Path(__file__).with_name("init.sql").read_text(encoding="utf-8")
TABLE_DEFINITIONS = {}
for table, body in re.findall(r"^CREATE TABLE IF NOT EXISTS (\w+\.\w+) \(\n(.*?)^\);", SOURCE, re.M | re.S):
    TABLE_DEFINITIONS[table] = {
        name: definition.rstrip(",")
        for name, definition in re.findall(r"^    ([a-z][a-z_0-9]*) ([^\n]+)$", body, re.M)
    }

ENUMS = {
    name: re.findall(r"'([^']+)'", values)
    for name, values in re.findall(r"CREATE TYPE (\w+\.\w+) AS ENUM \(([^\n]+)\);", SOURCE)
}
FOREIGN_KEYS = {
    (table, field): (target, target_column)
    for table, field, target, target_column in re.findall(
        r"ALTER TABLE (\w+\.\w+) ADD CONSTRAINT \w+ FOREIGN KEY \((\w+)\) REFERENCES (\w+\.\w+) \((\w+)\)",
        SOURCE,
    )
}
HIDDEN_FIELDS = {
    "created_at", "updated_at", "created_by", "updated_by", "deleted_at",
    "default_kit_id", "equipment_kit_id", "access_password_enc", "kill_password_enc", "api_key_hash",
    "settings",
}
EDITABLE_TABLES = {
    "core.organization", "core.supplier", "core.location", "core.location_zone", "core.vehicle",
    "core.equipment_category", "core.equipment_model", "core.equipment",
    "rfid.tag", "rfid.reader", "rfid.antenna", "ops.maintenance_order",
}


def fields_for(table):
    if table not in EDITABLE_TABLES:
        return []
    fields = []
    for name, definition in TABLE_DEFINITIONS[table].items():
        if name in HIDDEN_FIELDS:
            continue
        sql_type = definition.split()[0].split("(")[0]
        target = FOREIGN_KEYS.get((table, name))
        not_null = "NOT NULL" in definition
        has_default = " DEFAULT " in f" {definition} "
        generated = "GENERATED ALWAYS" in definition or name == "public_id"
        field_type = "text"
        if sql_type in {"smallint", "integer", "bigint", "numeric", "core.latitude", "core.longitude", "rfid.power_dbm", "rfid.rssi_dbm"}:
            field_type = "number"
        elif sql_type in {"boolean", "date", "uuid"}:
            field_type = sql_type
        elif sql_type == "jsonb":
            field_type = "json"
        fields.append({
            "name": name,
            "type": field_type,
            "choices": ENUMS.get(sql_type),
            "reference": target[0] if target else None,
            "required": not_null and not has_default and not generated,
            "nullable": not not_null and not generated,
            "readOnly": generated,
            "defaulted": has_default,
            "decimal": sql_type in {"numeric", "core.latitude", "core.longitude", "rfid.power_dbm", "rfid.rssi_dbm"},
        })
    return fields
