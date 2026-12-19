from fastapi import HTTPException
from psycopg import sql

from .schema_fields import FOREIGN_KEYS, TABLE_DEFINITIONS


REMOVABLE_TABLES = {
    "core.organization", "core.location", "core.location_zone", "core.vehicle", "core.equipment",
    "core.supplier", "core.equipment_category", "core.equipment_model",
}
DEPENDENT_RECORDS = {
    "core.location": ("localizações", "deleted_at IS NULL AND inventory_kind <> 'unassigned'"),
    "core.location_zone": ("zonas", "deleted_at IS NULL"),
    "core.vehicle": ("veículos", "deleted_at IS NULL"),
    "core.equipment": ("equipamentos", "deleted_at IS NULL"),
    "core.supplier": ("fornecedores", "deleted_at IS NULL"),
    "core.equipment_category": ("categorias", "deleted_at IS NULL"),
    "core.equipment_model": ("modelos de equipamentos", "deleted_at IS NULL"),
    "rfid.tag": ("tags RFID", "deleted_at IS NULL"),
    "rfid.reader": ("leitores RFID", "deleted_at IS NULL"),
    "rfid.antenna": ("antenas RFID", "deleted_at IS NULL"),
    "rfid.tag_binding": ("vínculos RFID vigentes", "is_current"),
    "rfid.scan_session": ("sessões RFID abertas", "status IN ('OPEN', 'IN_PROGRESS')"),
    "ops.maintenance_order": ("ordens de manutenção abertas", "deleted_at IS NULL AND status IN ('SCHEDULED', 'IN_PROGRESS', 'OVERDUE')"),
    "ops.vehicle_location_assignment": ("vínculos de frota vigentes", "(valid_to IS NULL OR valid_to > now())"),
    "ops.equipment_assignment": ("alocações vigentes", "is_current"),
}


def active_record_filter(table):
    if table == "core.location":
        return sql.SQL(" AND deleted_at IS NULL AND inventory_kind <> 'unassigned'")
    return sql.SQL(" AND deleted_at IS NULL") if table in REMOVABLE_TABLES else sql.SQL("")


def audit_record(db, table, record_id, action, user_id):
    namespace, name = table.split(".")
    db.execute(
        "INSERT INTO audit.audit_log(table_schema, table_name, record_pk, action, changed_by, application_name) "
        "VALUES (%s, %s, %s, %s, %s, 'inventario')",
        (namespace, name, str(record_id), action, user_id),
    )


def archive_record(db, table, record_id, user_id):
    if table not in REMOVABLE_TABLES:
        raise HTTPException(405, "A remoção não está disponível para este cadastro.")
    key = next(iter(TABLE_DEFINITIONS[table]))
    relation = sql.Identifier(*table.split("."))
    identity = sql.Identifier(key)
    extra = sql.SQL(", inventory_api_id") if table == "core.equipment" else sql.SQL("")
    record = db.execute(sql.SQL("SELECT {}{} FROM {} WHERE {} = %s{} FOR UPDATE").format(
        identity, extra, relation, identity, active_record_filter(table),
    ), (record_id,)).fetchone()
    if record is None:
        raise HTTPException(404, "Registro não encontrado.")

    if table != "core.equipment":
        linked = []
        for source, (label, active) in DEPENDENT_RECORDS.items():
            fields = [field for (source_table, field), target in FOREIGN_KEYS.items()
                      if source_table == source and target == (table, key) and not field.startswith("last_seen_")]
            if source == "core.equipment" and table == "core.location_zone":
                fields.append("inventory_zone_id")
            if not fields:
                continue
            conditions = sql.SQL(" OR ").join(sql.SQL("{} = %s").format(sql.Identifier(field)) for field in fields)
            query = sql.SQL("SELECT 1 FROM {} WHERE ({}) AND {} LIMIT 1").format(
                sql.Identifier(*source.split(".")), conditions, sql.SQL(active),
            )
            if db.execute(query, (record_id,) * len(fields)).fetchone():
                linked.append(label)
        if linked:
            raise HTTPException(409, "Remova ou transfira os vínculos antes de continuar: " + ", ".join(linked) + ".")

    if table == "core.organization" and db.execute(
        "SELECT 1 FROM inventory_app.core_settings WHERE organization_id = %s", (record_id,),
    ).fetchone():
        alternative = db.execute(
            "SELECT organization_id FROM core.organization WHERE organization_id <> %s "
            "AND deleted_at IS NULL AND is_active ORDER BY organization_id LIMIT 1", (record_id,),
        ).fetchone()
        if not alternative:
            raise HTTPException(409, "Cadastre outra organização ativa antes de remover a organização padrão.")
        db.execute("UPDATE inventory_app.core_settings SET organization_id = %s WHERE organization_id = %s",
                   (alternative["organization_id"], record_id))

    db.execute(sql.SQL("UPDATE {} SET deleted_at = now(), updated_by = %s WHERE {} = %s").format(
        relation, identity,
    ), (user_id, record_id))
    if table == "core.equipment":
        db.execute("UPDATE core.equipment SET inventory_parent_api_id = NULL WHERE inventory_parent_api_id = %s",
                   (record["inventory_api_id"],))
    audit_record(db, table, record_id, "DELETE", user_id)
