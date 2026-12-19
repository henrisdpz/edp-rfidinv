import argparse
import os
import sqlite3
from contextlib import closing
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row

APP_DIR = Path(__file__).resolve().parent
load_dotenv(APP_DIR.parents[1] / ".env")
WRITE_LOCK = 51970463


class PostgresConnection:
    def __init__(self, url: str):
        self.connection = psycopg.connect(url, row_factory=dict_row, connect_timeout=10)
        try:
            self.connection.execute("SET LOCAL search_path TO inventory_app, pg_catalog")
        except Exception:
            self.connection.close()
            raise

    def execute(self, query, params=None):
        if params is None:
            return self.connection.execute(query)
        return self.connection.execute(query.replace("?", "%s"), params)

    def __enter__(self):
        self.connection.__enter__()
        return self

    def __exit__(self, *args):
        return self.connection.__exit__(*args)

    def close(self):
        self.connection.close()


Connection = sqlite3.Connection | PostgresConnection
INTEGRITY_ERRORS = (sqlite3.IntegrityError, psycopg.IntegrityError)
MAINTENANCE_STATUS_CONSTRAINT = "ck_equipment_status_managed_by_maintenance"
MAINTENANCE_STATUS_MESSAGE = "Conclua ou cancele as ordens em execução antes de alterar a situação do equipamento."


def begin_write(connection: Connection):
    if isinstance(connection, PostgresConnection):
        connection.execute("SELECT pg_advisory_xact_lock(?)", (WRITE_LOCK,))
    else:
        connection.execute("BEGIN IMMEDIATE")


COPY_COLUMNS = {
    "asset_catalog": ("id", "kind", "name", "parent_id", "plate", "latitude", "longitude"),
    "equipment": ("id", "asset_tag", "name", "location", "status", "parent_id", "category", "manufacturer", "site_id", "vehicle_id"),
    "users": ("id", "username", "salt", "password_hash", "role", "avatar"),
    "equipment_position": ("id", "equipment_id", "latitude", "longitude", "read_at", "place", "source"),
}


def import_sqlite(connection: psycopg.Connection, source: Path):
    if connection.execute("SELECT 1 FROM schema_migration WHERE name = 'sqlite-import-v1'").fetchone():
        print("A importação SQLite já foi concluída.")
        return
    for table in COPY_COLUMNS:
        if connection.execute(sql.SQL("SELECT 1 FROM {} LIMIT 1").format(sql.Identifier(table))).fetchone():
            raise RuntimeError("O destino já contém registros. A importação não sobrescreve dados.")
    connection.execute("SET CONSTRAINTS ALL DEFERRED")
    with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as local:
        local.row_factory = sqlite3.Row
        local.execute("BEGIN")
        for table, columns in COPY_COLUMNS.items():
            existing = {row["name"] for row in local.execute(f"PRAGMA table_info({table})")}
            if set(columns) - existing:
                raise RuntimeError(f"Atualize o SQLite local antes de importar a tabela {table}.")
            rows = local.execute(f"SELECT {', '.join(columns)} FROM {table} ORDER BY id")
            statement = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(
                sql.Identifier(table), sql.SQL(", ").join(map(sql.Identifier, columns)),
                sql.SQL(", ").join([sql.Placeholder()] * len(columns)),
            )
            count = 0
            for row in rows:
                connection.execute(statement, tuple(row))
                count += 1
            connection.execute(
                sql.SQL("SELECT setval(pg_get_serial_sequence(%s, 'id'), COALESCE(MAX(id), 1), COUNT(*) > 0) FROM {}")
                .format(sql.Identifier(table)), (table,),
            )
            print(f"{table}: {count} registro(s)")
    connection.execute("INSERT INTO schema_migration(name) VALUES ('sqlite-import-v1')")


def migrate(url: str, source: Path | None):
    host = conninfo_to_dict(url).get("host", "")
    if "-pooler" in host:
        raise ValueError("Use o endpoint direto em NEON_DIRECT_URL para as migrações.")
    with psycopg.connect(url, connect_timeout=20) as connection:
        connection.execute("SELECT pg_advisory_xact_lock(%s)", (WRITE_LOCK,))
        connection.execute("CREATE SCHEMA IF NOT EXISTS inventory_app")
        connection.execute("""
            CREATE TABLE IF NOT EXISTS inventory_app.schema_migration (
                name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        for filename in ("init.sql", "postgres.sql"):
            if not connection.execute(
                "SELECT 1 FROM inventory_app.schema_migration WHERE name = %s", (filename,)
            ).fetchone():
                connection.execute((APP_DIR / filename).read_text(encoding="utf-8"), prepare=False)
                connection.execute("INSERT INTO inventory_app.schema_migration(name) VALUES (%s)", (filename,))
        connection.execute("SET LOCAL search_path TO inventory_app, pg_catalog")
        if source is not None:
            if connection.execute(
                "SELECT 1 FROM schema_migration WHERE name = 'core_inventory.sql'"
            ).fetchone() and not connection.execute(
                "SELECT 1 FROM schema_migration WHERE name = 'sqlite-import-v1'"
            ).fetchone():
                raise RuntimeError("A importação inicial do SQLite deve ocorrer junto com a primeira migração para core.")
            import_sqlite(connection, source)
        for filename in ("core_inventory.sql", "maintenance_status.sql", "equipment_zone.sql"):
            if not connection.execute(
                "SELECT 1 FROM schema_migration WHERE name = %s", (filename,)
            ).fetchone():
                connection.execute((APP_DIR / filename).read_text(encoding="utf-8"), prepare=False)
                connection.execute("INSERT INTO schema_migration(name) VALUES (%s)", (filename,))
        connection.execute("UPDATE users SET role = 'admin' WHERE lower(username) = 'e714313'")
    print("Esquema PostgreSQL atualizado.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Aplica o esquema do inventário no PostgreSQL.")
    parser.add_argument("--import-sqlite", type=Path, metavar="ARQUIVO")
    args = parser.parse_args()
    direct_url = os.getenv("NEON_DIRECT_URL")
    if not direct_url:
        parser.error("Configure NEON_DIRECT_URL no .env da raiz.")
    migrate(direct_url, args.import_sqlite)
