from pathlib import Path
from sqlite3 import Connection


def initialize_schema(connection: Connection, primary_admin: str) -> None:
    connection.execute("""
        CREATE TABLE IF NOT EXISTS asset_catalog (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kind TEXT NOT NULL CHECK (kind IN ('location', 'site', 'vehicle')),
            name TEXT NOT NULL,
            parent_id INTEGER REFERENCES asset_catalog(id),
            plate TEXT NOT NULL DEFAULT ''
        )
    """)
    connection.execute("CREATE UNIQUE INDEX IF NOT EXISTS catalog_plate_idx ON asset_catalog(plate) WHERE kind = 'vehicle'")
    catalog_columns = {column["name"] for column in connection.execute("PRAGMA table_info(asset_catalog)")}
    if "latitude" not in catalog_columns:
        connection.execute("ALTER TABLE asset_catalog ADD COLUMN latitude REAL CHECK (latitude BETWEEN -90 AND 90)")
    if "longitude" not in catalog_columns:
        connection.execute("ALTER TABLE asset_catalog ADD COLUMN longitude REAL CHECK (longitude BETWEEN -180 AND 180)")
    connection.execute("""
        CREATE TABLE IF NOT EXISTS equipment (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            asset_tag TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            location TEXT NOT NULL,
            status TEXT NOT NULL,
            parent_id INTEGER REFERENCES equipment(id) ON DELETE SET NULL,
            category TEXT NOT NULL DEFAULT '',
            manufacturer TEXT NOT NULL DEFAULT '',
            site_id INTEGER REFERENCES asset_catalog(id),
            vehicle_id INTEGER REFERENCES asset_catalog(id)
        )
    """)
    columns = {column["name"] for column in connection.execute("PRAGMA table_info(equipment)")}
    if "parent_id" not in columns:
        connection.execute(
            "ALTER TABLE equipment ADD COLUMN parent_id INTEGER REFERENCES equipment(id) ON DELETE SET NULL"
        )
    if "category" not in columns:
        connection.execute("ALTER TABLE equipment ADD COLUMN category TEXT NOT NULL DEFAULT ''")
    if "manufacturer" not in columns:
        connection.execute("ALTER TABLE equipment ADD COLUMN manufacturer TEXT NOT NULL DEFAULT ''")
    if "site_id" not in columns:
        connection.execute("ALTER TABLE equipment ADD COLUMN site_id INTEGER REFERENCES asset_catalog(id)")
    if "vehicle_id" not in columns:
        connection.execute("ALTER TABLE equipment ADD COLUMN vehicle_id INTEGER REFERENCES asset_catalog(id)")
    connection.execute("CREATE INDEX IF NOT EXISTS equipment_parent_idx ON equipment(parent_id)")
    connection.execute("""
        CREATE TABLE IF NOT EXISTS equipment_position (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
            latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
            longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
            read_at TEXT NOT NULL,
            place TEXT NOT NULL,
            source TEXT NOT NULL CHECK (source IN ('gps', 'site', 'location'))
        )
    """)
    connection.execute("""
        CREATE INDEX IF NOT EXISTS equipment_position_latest_idx
        ON equipment_position(equipment_id, read_at DESC, id DESC)
    """)
    connection.execute("""
        CREATE VIEW IF NOT EXISTS equipment_latest_position AS
        SELECT asset.id AS equipment_id, asset.asset_tag, asset.name, asset.site_id,
               position.latitude, position.longitude, position.read_at, position.place, position.source
        FROM equipment AS asset
        LEFT JOIN equipment_position AS position ON position.id = (
            SELECT id FROM equipment_position
            WHERE equipment_id = asset.id
            ORDER BY read_at DESC, id DESC LIMIT 1
        )
    """)
    connection.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            salt BLOB NOT NULL,
            password_hash BLOB NOT NULL
        )
    """)
    user_columns = {column["name"] for column in connection.execute("PRAGMA table_info(users)")}
    if "role" not in user_columns:
        connection.execute("""
            ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'operator'
            CHECK (role IN ('admin', 'operator', 'viewer'))
        """)
    if "avatar" not in user_columns:
        connection.execute("ALTER TABLE users ADD COLUMN avatar TEXT")
    connection.execute("UPDATE users SET role = 'admin' WHERE lower(username) = ?", (primary_admin,))
    connection.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash BLOB PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            expires_at INTEGER NOT NULL
        )
    """)

    if not connection.execute("SELECT 1 FROM sqlite_master WHERE name = 'stock_event'").fetchone():
        for script in ("stock_sqlite.sql", "stock_tables.sql"):
            ddl = Path(__file__).with_name(script).read_text(encoding="utf-8")
            ddl = ddl.replace("inventory_app.", "").replace("bigint GENERATED ALWAYS AS IDENTITY", "INTEGER")
            for statement in ddl.split(";"):
                if statement.strip():
                    connection.execute(statement)
