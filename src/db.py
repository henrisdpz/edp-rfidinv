import atexit
import os
from pathlib import Path
from typing import LiteralString, cast

import psycopg
from psycopg import sql

from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name(".env"))

required_settings = ("PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD")
missing_settings = [name for name in required_settings if not os.getenv(name)]
if missing_settings:
    raise RuntimeError(
        f"Missing database settings in src/.env: {', '.join(missing_settings)}"
    )


_connection: psycopg.Connection | None = None


def get_connection() -> psycopg.Connection:
    global _connection

    conn = _connection
    if conn is None or conn.closed:
        try:
            conn = psycopg.connect(
                host=os.environ["PGHOST"],
                port=os.getenv("PGPORT") or "5432",
                dbname=os.environ["PGDATABASE"],
                user=os.environ["PGUSER"],
                password=os.environ["PGPASSWORD"],
            )
        except psycopg.OperationalError as e:
            raise RuntimeError(f"Failed to connect to the database: {e}") from e
        _connection = conn

    return conn


def close_connection() -> None:
    global _connection
    conn = _connection
    _connection = None
    if conn is not None and not conn.closed:
        conn.close()


atexit.register(close_connection)


def init_db():
    conn = get_connection()
    with conn.transaction():
        with conn.cursor() as cur:
            init_sql_path = Path(__file__).with_name("init.sql")
            with open(init_sql_path, "r", encoding="utf-8") as f:
                cur.execute(sql.SQL(cast(LiteralString, f.read())))


def execute_query(query: str, params: tuple = ()):
    conn = get_connection()
    with conn.transaction():
        with conn.cursor() as cur:
            cur.execute(sql.SQL(cast(LiteralString, query)), params)
            if cur.description is not None:
                return cur.fetchall()
            return None
