"""Inventory reads shared by PostgreSQL and SQLite."""

import unicodedata

from .postgres import PostgresConnection


def normalize_search(value: str | None) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", (value or "").lower()) if not unicodedata.combining(c))


def normalized(connection, expression):
    # Expressions come from fixed SQL fragments only. Values are bound separately.
    if isinstance(connection, PostgresConnection):
        return f"lower(regexp_replace(normalize({expression}, NFD), '[\u0300-\u036f]', '', 'g'))"
    return f"search_key({expression})"


def contains(connection, expression):
    key = normalized(connection, expression)
    return f"strpos({key}, ?) > 0" if isinstance(connection, PostgresConnection) else f"instr({key}, ?) > 0"


def summary(connection):
    rows = connection.execute("""
        WITH assets AS (
            SELECT id, name, asset_tag, status, category, manufacturer, parent_id, site_id, location, vehicle_id
            FROM equipment
        )
        SELECT 'status' AS kind, CAST(status AS TEXT) AS label, CAST(NULL AS BIGINT) AS ref, count(*) AS n
        FROM assets GROUP BY status
        UNION ALL SELECT 'category', category, NULL, count(*) FROM assets GROUP BY category
        UNION ALL SELECT 'manufacturer', manufacturer, NULL, count(*) FROM assets GROUP BY manufacturer
        UNION ALL SELECT 'vehicle', '', vehicle_id, count(*) FROM assets WHERE vehicle_id IS NOT NULL GROUP BY vehicle_id
        UNION ALL SELECT 'location', CASE WHEN site_id IS NULL THEN location ELSE '' END, site_id, count(*)
            FROM assets GROUP BY site_id, CASE WHEN site_id IS NULL THEN location ELSE '' END
        UNION ALL SELECT 'parent', p.name || ' · ' || p.asset_tag, p.id, count(*)
            FROM assets a JOIN assets p ON a.parent_id = p.id GROUP BY p.id, p.name, p.asset_tag
    """)
    groups = {kind: [] for kind in ("status", "category", "manufacturer", "vehicle", "location", "parent")}
    for row in rows:
        groups[row["kind"]].append(dict(row))
    groups["recent"] = [dict(row) for row in connection.execute("SELECT * FROM equipment ORDER BY id DESC LIMIT 5")]
    return groups


def equipment_page(connection, *, q, status, category, manufacturer, parent, location, vehicle, limit, offset):
    conditions, params = [], []
    joins = ""
    if q.strip():
        joins = """
            LEFT JOIN asset_catalog site ON site.id = e.site_id AND site.kind <> 'vehicle'
            LEFT JOIN asset_catalog area ON area.id = site.parent_id AND area.kind <> 'vehicle'
            LEFT JOIN asset_catalog vehicle ON vehicle.id = e.vehicle_id AND vehicle.kind = 'vehicle'
        """
        fields = ("e.name", "e.asset_tag", "e.location", "site.name", "area.name", "vehicle.name", "vehicle.plate")
        conditions.append("(" + " OR ".join(contains(connection, field) for field in fields) + ")")
        params.extend([normalize_search(q.strip())] * len(fields))
    if status:
        conditions.append("CAST(e.status AS TEXT) = ?")
        params.append(status)
    for field, value in (("category", category), ("manufacturer", manufacturer)):
        if value:
            conditions.append(normalized(connection, f"trim(e.{field})") + " = ?")
            params.append(normalize_search(value.strip()))
    for field, value in (("parent_id", parent), ("vehicle_id", vehicle), ("site_id", location)):
        if not value:
            continue
        if value == "none":
            conditions.append(f"e.{field} IS NULL")
            if field == "site_id":
                conditions.append("e.location = ''")
        elif field == "site_id" and value.startswith("text:"):
            conditions.append("e.site_id IS NULL AND " + normalized(connection, "trim(e.location)") + " = ?")
            params.append(normalize_search(value[5:]))
        else:
            conditions.append(f"CAST(e.{field} AS TEXT) = ?")
            params.append(value)
    where = " AND ".join(conditions) or "TRUE"
    rows = connection.execute(f"""
        WITH page AS (
            SELECT e.*, count(*) OVER () AS matching FROM equipment e {joins}
            WHERE {where} ORDER BY e.id DESC LIMIT ? OFFSET ?
        )
        SELECT page.*, p.name AS parent_name FROM page
        LEFT JOIN equipment p ON p.id = page.parent_id ORDER BY page.id DESC
    """, (*params, limit, offset))
    items = [dict(row) for row in rows]
    total = items[0]["matching"] if items else 0
    if offset and not items:
        total = connection.execute(f"SELECT count(*) AS n FROM equipment e {joins} WHERE {where}", tuple(params)).fetchone()["n"]
    for item in items:
        del item["matching"]
    return {"rows": items, "total": total}
