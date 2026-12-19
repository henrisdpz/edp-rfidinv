import base64
import binascii
import hashlib
import hmac
import os
import secrets
import sqlite3
import time
import unicodedata
from contextlib import asynccontextmanager, closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Body, Cookie, Depends, FastAPI, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .postgres import (
    INTEGRITY_ERRORS, MAINTENANCE_STATUS_CONSTRAINT, MAINTENANCE_STATUS_MESSAGE,
    Connection, PostgresConnection, begin_write,
)
from .schema_records import build_router
from .structure_archive import archive_record

DATABASE = Path(__file__).with_name("inventory.sqlite3")
SESSION_COOKIE = "inventory_session"
SESSION_SECONDS = 8 * 60 * 60
PRIMARY_ADMIN = "e714313"
Role = Literal["admin", "operator", "viewer"]


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=128)


class User(BaseModel):
    username: str
    role: Role
    avatar: str | None = None


class ManagedUser(User):
    id: int
    protected: bool = False


class UserRole(BaseModel):
    role: Role


class NewUser(Credentials, UserRole):
    pass


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class AvatarChange(BaseModel):
    avatar: str | None = Field(max_length=350_000)


class EquipmentInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    asset_tag: str = Field(min_length=1, max_length=60)
    name: str = Field(min_length=1, max_length=120)
    location: str = Field(default="", max_length=120)
    category: str = Field(default="", max_length=120)
    manufacturer: str = Field(default="", max_length=120)
    status: Literal["IN_STOCK", "ASSIGNED", "IN_TRANSIT", "IN_MAINTENANCE", "LOANED", "QUARANTINE", "LOST", "DISCARDED"] = "IN_STOCK"
    parent_id: int | None = Field(default=None, gt=0)
    site_id: int | None = Field(default=None, gt=0)
    vehicle_id: int | None = Field(default=None, gt=0)


class Equipment(EquipmentInput):
    id: int


class EquipmentCreate(EquipmentInput):
    organization_id: int | None = Field(default=None, gt=0)
    zone_id: int | None = Field(default=None, gt=0)


CatalogKind = Literal["location", "site", "vehicle"]


class Coordinates(BaseModel):
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Informe latitude e longitude juntas.")
        return self


class CatalogInput(Coordinates):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=120)
    parent_id: int | None = Field(default=None, gt=0)
    plate: str = Field(default="", max_length=16)


class CatalogEntry(CatalogInput):
    id: int
    kind: CatalogKind


def connect() -> Connection:
    if url := os.getenv("DATABASE_URL"):
        return PostgresConnection(url)
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


@asynccontextmanager
async def lifespan(app: FastAPI):
    if os.getenv("DATABASE_URL"):
        with closing(connect()) as connection, connection:
            if not connection.execute("SELECT 1 FROM schema_migration WHERE name = 'core_inventory.sql'").fetchone():
                raise RuntimeError("Execute python -m backend.app.postgres antes de iniciar o FastAPI.")
        yield
        return
    with closing(connect()) as connection, connection:
        begin_write(connection)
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
        connection.execute("UPDATE users SET role = 'admin' WHERE lower(username) = ?", (PRIMARY_ADMIN,))
        connection.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash BLOB PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id),
                expires_at INTEGER NOT NULL
            )
        """)
    yield


app = FastAPI(title="Inventário de equipamentos", lifespan=lifespan)


def password_hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=65536, r=8, p=2, maxmem=128 * 1024 * 1024)


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def current_user(inventory_session: str | None = Cookie(default=None)) -> ManagedUser:
    if inventory_session:
        with closing(connect()) as connection:
            row = connection.execute(
                "SELECT users.id, username, role, avatar FROM sessions JOIN users ON users.id = sessions.user_id "
                "WHERE token_hash = ? AND expires_at > ?",
                (token_hash(inventory_session), int(time.time())),
            ).fetchone()
        if row:
            return ManagedUser(**dict(row), protected=row["username"].lower() == PRIMARY_ADMIN)
    raise HTTPException(401, "Entre para acessar o inventário.")


def require_admin(user: ManagedUser = Depends(current_user)) -> ManagedUser:
    if user.role != "admin":
        raise HTTPException(403, "Acesso exclusivo de administradores.")
    return user


def require_editor(user: ManagedUser = Depends(current_user)) -> ManagedUser:
    if user.role == "viewer":
        raise HTTPException(403, "Sua conta tem permissão apenas para consulta.")
    return user


def create_user(credentials: Credentials, role: Role, *, allow_primary: bool = False) -> ManagedUser:
    username = credentials.username.lower()
    if username == PRIMARY_ADMIN and not allow_primary:
        raise HTTPException(409, "Esse usuário está reservado para a conta administrativa.")
    salt = secrets.token_bytes(16)
    digest = password_hash(credentials.password, salt)
    with closing(connect()) as connection, connection:
        try:
            cursor = connection.execute(
                "INSERT INTO users (username, salt, password_hash, role) VALUES (?, ?, ?, ?) RETURNING id",
                (username, salt, digest, role),
            )
        except INTEGRITY_ERRORS as error:
            raise HTTPException(409, "Nome de usuário já cadastrado.") from error
        return ManagedUser(id=cursor.fetchone()["id"], username=username, role=role)


@app.get("/api/health")
def health():
    return {"status": "ok", "database": "postgres" if os.getenv("DATABASE_URL") else "sqlite"}


@app.post("/api/auth/login", response_model=User)
def login(
    credentials: Credentials,
    response: Response,
    inventory_session: str | None = Cookie(default=None),
):
    username = credentials.username.lower()
    with closing(connect()) as connection, connection:
        row = connection.execute(
            "SELECT id, salt, password_hash, role, avatar FROM users WHERE username = ?", (username,)
        ).fetchone()
        digest = password_hash(credentials.password, row["salt"] if row else bytes(16))
        if row is None or not hmac.compare_digest(digest, row["password_hash"]):
            raise HTTPException(401, "Usuário ou senha inválidos.")
        begin_write(connection)
        row = connection.execute(
            "SELECT id, role, avatar FROM users WHERE id = ? AND password_hash = ?",
            (row["id"], digest),
        ).fetchone()
        if row is None:
            raise HTTPException(401, "Usuário ou senha inválidos.")
        now = int(time.time())
        token = secrets.token_urlsafe(32)
        connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
        if inventory_session:
            connection.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(inventory_session),))
        connection.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (token_hash(token), row["id"], now + SESSION_SECONDS),
        )
    response.set_cookie(SESSION_COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="strict")
    return User(username=username, role=row["role"], avatar=row["avatar"])


@app.get("/api/auth/me", response_model=User)
def me(user: User = Depends(current_user)):
    return user


@app.put("/api/auth/avatar", response_model=User)
def change_avatar(data: AvatarChange, user: ManagedUser = Depends(current_user)):
    if data.avatar is not None:
        allowed = {
            "data:image/png;base64": b"\x89PNG\r\n\x1a\n",
            "data:image/jpeg;base64": b"\xff\xd8\xff",
            "data:image/webp;base64": b"RIFF",
        }
        prefix, _, encoded = data.avatar.partition(",")
        try:
            decoded = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error) as error:
            raise HTTPException(422, "Imagem inválida.") from error
        if (prefix not in allowed or not decoded.startswith(allowed[prefix]) or len(decoded) > 256 * 1024
                or (prefix == "data:image/webp;base64" and decoded[8:12] != b"WEBP")):
            raise HTTPException(422, "Envie uma imagem PNG, JPEG ou WebP de até 256 KB.")
    with closing(connect()) as connection, connection:
        result = connection.execute("UPDATE users SET avatar = ? WHERE id = ?", (data.avatar, user.id))
        if not result.rowcount:
            raise HTTPException(401, "Sua sessão foi encerrada.")
    return User(username=user.username, role=user.role, avatar=data.avatar)


@app.put("/api/auth/password", status_code=204)
def change_password(
    data: PasswordChange,
    user: ManagedUser = Depends(current_user),
    inventory_session: str = Cookie(),
):
    with closing(connect()) as connection, connection:
        row = connection.execute("SELECT salt, password_hash FROM users WHERE id = ?", (user.id,)).fetchone()
        if row is None or not hmac.compare_digest(password_hash(data.current_password, row["salt"]), row["password_hash"]):
            raise HTTPException(422, "Senha atual incorreta.")
        salt = secrets.token_bytes(16)
        digest = password_hash(data.new_password, salt)
        result = connection.execute(
            "UPDATE users SET salt = ?, password_hash = ? WHERE id = ? AND password_hash = ?",
            (salt, digest, user.id, row["password_hash"]),
        )
        if not result.rowcount:
            raise HTTPException(409, "A senha foi alterada em outra sessão.")
        connection.execute(
            "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
            (user.id, token_hash(inventory_session)),
        )
    return Response(status_code=204)


admin = APIRouter(prefix="/api/admin/users", dependencies=[Depends(require_admin)])


@admin.get("", response_model=list[ManagedUser])
def list_users():
    with closing(connect()) as connection:
        rows = connection.execute("SELECT id, username, role FROM users ORDER BY username")
        return [ManagedUser(**dict(row), protected=row["username"].lower() == PRIMARY_ADMIN) for row in rows]


@admin.post("", response_model=ManagedUser, status_code=201)
def add_user(data: NewUser):
    return create_user(data, data.role)


def manageable_user(connection: Connection, user_id: int, administrator: ManagedUser):
    target = connection.execute("SELECT username FROM users WHERE id = ?", (user_id,)).fetchone()
    if target is None:
        raise HTTPException(404, "Usuário não encontrado.")
    if user_id == administrator.id or target["username"].lower() == PRIMARY_ADMIN:
        raise HTTPException(403, "Esta conta não pode ser removida ou ter suas permissões alteradas.")
    return target["username"]


@admin.put("/{user_id}/role", response_model=ManagedUser)
def update_role(user_id: int, data: UserRole, administrator: ManagedUser = Depends(require_admin)):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        username = manageable_user(connection, user_id, administrator)
        connection.execute("UPDATE users SET role = ? WHERE id = ?", (data.role, user_id))
        return ManagedUser(id=user_id, username=username, role=data.role)


@admin.delete("/{user_id}", status_code=204)
def remove_user(user_id: int, administrator: ManagedUser = Depends(require_admin)):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        manageable_user(connection, user_id, administrator)
        connection.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        connection.execute("DELETE FROM users WHERE id = ?", (user_id,))
    return Response(status_code=204)


app.include_router(admin)


@app.post("/api/auth/logout", status_code=204)
def logout(inventory_session: str | None = Cookie(default=None)):
    if inventory_session:
        with closing(connect()) as connection, connection:
            connection.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(inventory_session),))
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE, httponly=True, samesite="strict")
    return response


inventory = APIRouter(prefix="/api/equipment", dependencies=[Depends(current_user)])
catalog = APIRouter(prefix="/api/catalog", dependencies=[Depends(current_user)])


@catalog.get("", response_model=list[CatalogEntry])
def list_catalog():
    with closing(connect()) as connection:
        return [dict(row) for row in connection.execute("SELECT * FROM asset_catalog ORDER BY lower(name), id")]


def write_catalog(connection: Connection, kind: CatalogKind, entry: CatalogInput, entry_id: int | None = None):
    parent_kind = {"location": None, "site": "location", "vehicle": "site"}[kind]
    if parent_kind is None:
        if entry.parent_id is not None:
            raise HTTPException(422, "Uma localização fica no nível principal.")
    elif not connection.execute(
        "SELECT 1 FROM asset_catalog WHERE id = ? AND kind = ?", (entry.parent_id, parent_kind)
    ).fetchone():
        raise HTTPException(422, "Selecione a localização da sede ou a sede do veículo.")
    plate = entry.plate.upper().replace("-", "").replace(" ", "") if kind == "vehicle" else ""
    if kind == "vehicle" and (not 5 <= len(plate) <= 8 or not plate.isascii() or not plate.isalnum()):
        raise HTTPException(422, "Informe uma placa com 5 a 8 letras ou números.")
    if kind == "vehicle" and entry.latitude is not None:
        raise HTTPException(422, "Configure as coordenadas na sede ou na localização.")
    try:
        if entry_id is None:
            cursor = connection.execute(
                "INSERT INTO asset_catalog (kind, name, parent_id, plate, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
                (kind, entry.name, entry.parent_id, plate, entry.latitude, entry.longitude),
            )
            entry_id = cursor.fetchone()["id"]
        else:
            if kind == "vehicle" and connection.execute(
                "SELECT 1 FROM equipment WHERE vehicle_id = ? AND (site_id <> ? OR site_id IS NULL)", (entry_id, entry.parent_id)
            ).fetchone():
                raise HTTPException(409, "Desvincule os ativos antes de mudar a sede deste veículo.")
            coordinates_supplied = bool({"latitude", "longitude"} & entry.model_fields_set)
            cursor = connection.execute(
                "UPDATE asset_catalog SET name = ?, parent_id = ?, plate = ?, "
                "latitude = CASE WHEN ? THEN ? ELSE latitude END, longitude = CASE WHEN ? THEN ? ELSE longitude END "
                "WHERE id = ? AND kind = ?",
                (entry.name, entry.parent_id, plate,
                 coordinates_supplied, entry.latitude, coordinates_supplied, entry.longitude, entry_id, kind),
            )
            if not cursor.rowcount:
                raise HTTPException(404, "Cadastro não encontrado.")
    except INTEGRITY_ERRORS as error:
        raise HTTPException(409, "Confira a placa, a organização e os vínculos deste cadastro.") from error
    return dict(connection.execute("SELECT * FROM asset_catalog WHERE id = ?", (entry_id,)).fetchone())


@catalog.post("/{kind}", response_model=CatalogEntry, status_code=201, dependencies=[Depends(require_editor)])
def create_catalog_entry(kind: CatalogKind, entry: CatalogInput):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        return write_catalog(connection, kind, entry)


def import_rows(rows, write):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        for line, row in enumerate(rows, start=2):
            try:
                write(connection, row)
            except HTTPException as error:
                raise HTTPException(error.status_code, f"Linha {line}: {error.detail}") from error
    return {"count": len(rows)}


@catalog.post("/{kind}/import", status_code=201, dependencies=[Depends(require_editor)])
def import_catalog(kind: CatalogKind, rows: list[CatalogInput] = Body(min_length=1, max_length=1000)):
    return import_rows(rows, lambda connection, row: write_catalog(connection, kind, row))


@catalog.put("/{kind}/{entry_id}", response_model=CatalogEntry, dependencies=[Depends(require_editor)])
def update_catalog_entry(kind: CatalogKind, entry_id: int, entry: CatalogInput):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        return write_catalog(connection, kind, entry, entry_id)


@catalog.delete("/{kind}/{entry_id}", status_code=204)
def delete_catalog_entry(kind: CatalogKind, entry_id: int, editor: ManagedUser = Depends(require_editor)):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        if isinstance(connection, PostgresConnection):
            if kind == "vehicle":
                record = connection.execute("SELECT vehicle_id AS id FROM core.vehicle WHERE inventory_api_id = ?",
                                            (entry_id,)).fetchone()
            else:
                record = connection.execute(
                    "SELECT location_id AS id FROM core.location WHERE inventory_api_id = ? AND inventory_kind = ?",
                    (entry_id, kind),
                ).fetchone()
            if not record:
                raise HTTPException(404, "Cadastro não encontrado.")
            archive_record(connection.connection, "core.vehicle" if kind == "vehicle" else "core.location",
                           record["id"], editor.id)
            return Response(status_code=204)
        try:
            cursor = connection.execute("DELETE FROM asset_catalog WHERE id = ? AND kind = ?", (entry_id, kind))
        except INTEGRITY_ERRORS as error:
            raise HTTPException(409, "Este cadastro ainda tem sedes, veículos ou ativos vinculados.") from error
        if not cursor.rowcount:
            raise HTTPException(404, "Cadastro não encontrado.")
    return Response(status_code=204)


def validate_assignment(connection: Connection, equipment: EquipmentInput, *, unchanged_legacy_assignment=False):
    if equipment.status == "ASSIGNED" and equipment.vehicle_id is None and not unchanged_legacy_assignment:
        raise HTTPException(422, "Selecione um veículo para alocar o equipamento.")
    if equipment.site_id is not None and not connection.execute(
        "SELECT 1 FROM asset_catalog WHERE id = ? AND "
        "(kind = 'site' OR (kind = 'location' AND ?))",
        (equipment.site_id, isinstance(connection, PostgresConnection)),
    ).fetchone():
        raise HTTPException(422, "Sede não encontrada.")
    if equipment.vehicle_id is not None and not connection.execute(
        "SELECT 1 FROM asset_catalog WHERE id = ? AND kind = 'vehicle' AND parent_id = ?",
        (equipment.vehicle_id, equipment.site_id),
    ).fetchone():
        raise HTTPException(422, "Selecione um veículo vinculado à sede do ativo.")


def validate_parent(connection: Connection, parent_id: int | None, equipment_id: int | None = None):
    if parent_id is None:
        return
    if not connection.execute("SELECT 1 FROM equipment WHERE id = ?", (parent_id,)).fetchone():
        raise HTTPException(422, "Ativo pai não encontrado.")
    if equipment_id is not None and connection.execute("""
        WITH RECURSIVE ancestors(id, parent_id) AS (
            SELECT id, parent_id FROM equipment WHERE id = ?
            UNION
            SELECT equipment.id, equipment.parent_id
            FROM equipment JOIN ancestors ON equipment.id = ancestors.parent_id
        )
        SELECT 1 FROM ancestors WHERE id = ?
    """, (parent_id, equipment_id)).fetchone():
        raise HTTPException(422, "O ativo pai não pode ser o próprio ativo nem um de seus descendentes.")


@inventory.get("", response_model=list[Equipment])
def list_equipment():
    with closing(connect()) as connection:
        rows = connection.execute(
            "SELECT id, asset_tag, name, location, status, parent_id, category, manufacturer, site_id, vehicle_id "
            "FROM equipment ORDER BY id DESC"
        )
        return [dict(row) for row in rows]


@inventory.get("/hierarchy")
def equipment_hierarchy():
    with closing(connect()) as connection:
        if not isinstance(connection, PostgresConnection):
            return []
        return [dict(row) for row in connection.execute("""
            SELECT asset.inventory_api_id AS equipment_id, organization.organization_id,
                   coalesce(organization.trade_name, organization.legal_name) AS organization_name,
                   location.location_id, location.inventory_api_id AS location_api_id,
                   CASE WHEN location.inventory_kind <> 'unassigned' THEN location.name END AS location_name,
                   zone.location_zone_id AS zone_id, zone.name AS zone_name,
                   vehicle.vehicle_id, vehicle.inventory_api_id AS vehicle_api_id,
                   CASE WHEN vehicle.vehicle_id IS NOT NULL
                        THEN coalesce(nullif(vehicle.inventory_name, ''), concat_ws(' ', vehicle.brand, vehicle.model))
                   END AS vehicle_name
            FROM core.equipment AS asset
            JOIN core.organization AS organization ON organization.organization_id = asset.organization_id
            LEFT JOIN core.vehicle AS vehicle ON vehicle.vehicle_id = asset.current_vehicle_id AND vehicle.deleted_at IS NULL
            LEFT JOIN core.location AS location ON location.location_id = coalesce(
                vehicle.current_location_id, vehicle.base_location_id, asset.current_location_id, asset.home_location_id
            ) AND location.deleted_at IS NULL
            LEFT JOIN core.location_zone AS zone ON zone.location_zone_id = CASE WHEN vehicle.vehicle_id IS NULL
                THEN asset.inventory_zone_id ELSE vehicle.current_zone_id END
                AND zone.location_id = location.location_id AND zone.deleted_at IS NULL
            WHERE asset.deleted_at IS NULL
        """)]


@inventory.get("/form-options")
def equipment_form_options():
    with closing(connect()) as connection:
        if not isinstance(connection, PostgresConnection):
            return {"categories": [], "manufacturers": []}
        return {
            "categories": [row["name"] for row in connection.execute("""
                SELECT DISTINCT name FROM core.equipment_category
                WHERE deleted_at IS NULL AND is_active AND code <> 'INV-UNCLASSIFIED'
            """)],
            "manufacturers": [row["manufacturer"] for row in connection.execute("""
                SELECT DISTINCT manufacturer FROM core.equipment_model
                WHERE deleted_at IS NULL AND is_active AND manufacturer <> ''
            """)],
        }


@inventory.get("/{equipment_id}/details")
def equipment_details(equipment_id: int):
    with closing(connect()) as connection:
        if not isinstance(connection, PostgresConnection):
            if not connection.execute("SELECT 1 FROM equipment WHERE id = ?", (equipment_id,)).fetchone():
                raise HTTPException(404, "Equipamento não encontrado.")
            return {}

        row = connection.execute("""
            SELECT coalesce(nullif(organization.trade_name, ''), organization.legal_name) AS organization,
                   model.model_name, model.part_number, coalesce(tag.epc, binding.epc) AS epc,
                   asset.serial_number, asset.description, asset.condition, asset.is_critical, asset.notes,
                   supplier.name AS supplier
            FROM core.equipment AS asset
            JOIN core.organization AS organization ON organization.organization_id = asset.organization_id
            JOIN core.equipment_model AS model ON model.equipment_model_id = asset.equipment_model_id
            LEFT JOIN core.supplier AS supplier ON supplier.supplier_id = asset.supplier_id
                AND supplier.organization_id = asset.organization_id AND supplier.deleted_at IS NULL
            LEFT JOIN rfid.tag AS tag ON tag.tag_id = asset.current_tag_id
                AND tag.organization_id = asset.organization_id AND tag.deleted_at IS NULL
            LEFT JOIN LATERAL (
                SELECT linked.epc
                FROM rfid.tag_binding AS relation
                JOIN rfid.tag AS linked ON linked.tag_id = relation.tag_id
                WHERE relation.equipment_id = asset.equipment_id AND relation.is_current
                    AND linked.organization_id = asset.organization_id AND linked.deleted_at IS NULL
                ORDER BY relation.is_primary DESC, relation.bound_at DESC, relation.tag_binding_id DESC
                LIMIT 1
            ) AS binding ON tag.tag_id IS NULL
            WHERE asset.inventory_api_id = ? AND asset.deleted_at IS NULL
        """, (equipment_id,)).fetchone()
        if row is None:
            raise HTTPException(404, "Equipamento não encontrado.")
        return dict(row)


@inventory.post("", response_model=Equipment, status_code=201, dependencies=[Depends(require_editor)])
def create_equipment(equipment: EquipmentCreate):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        return insert_equipment(connection, equipment)


def insert_equipment(connection: Connection, equipment: EquipmentCreate):
    validate_parent(connection, equipment.parent_id)
    validate_assignment(connection, equipment)
    site_id = equipment.site_id
    if isinstance(connection, PostgresConnection):
        if equipment.organization_id is not None:
            if not connection.execute(
                "SELECT 1 FROM core.organization WHERE organization_id = ? AND deleted_at IS NULL",
                (equipment.organization_id,),
            ).fetchone():
                raise HTTPException(422, "Selecione uma organização disponível.")
            if site_id is None:
                site = connection.execute("""
                    SELECT inventory_api_id FROM core.location
                    WHERE organization_id = ? AND inventory_kind = 'unassigned' AND deleted_at IS NULL
                    ORDER BY location_id LIMIT 1
                """, (equipment.organization_id,)).fetchone()
                if site is None:
                    site = connection.execute("""
                        INSERT INTO core.location (organization_id, code, name, type, address_line, city, inventory_kind)
                        VALUES (?, 'INV-UNASSIGNED', 'Sem localização', 'OTHER', '', '', 'unassigned')
                        RETURNING inventory_api_id
                    """, (equipment.organization_id,)).fetchone()
                site_id = site["inventory_api_id"]
            elif not connection.execute(
                "SELECT 1 FROM core.location WHERE inventory_api_id = ? AND organization_id = ?",
                (site_id, equipment.organization_id),
            ).fetchone():
                raise HTTPException(422, "A localização deve pertencer à organização selecionada.")
        if equipment.zone_id is not None and not connection.execute("""
            SELECT 1 FROM core.location_zone AS zone JOIN core.location AS location USING (location_id)
            WHERE zone.location_zone_id = ? AND location.inventory_api_id = ? AND zone.deleted_at IS NULL
        """, (equipment.zone_id, site_id)).fetchone():
            raise HTTPException(422, "A zona deve pertencer à localização selecionada.")
    elif equipment.organization_id is not None or equipment.zone_id is not None:
        raise HTTPException(422, "Os vínculos com organização e zona exigem PostgreSQL.")
    try:
        cursor = connection.execute(
            "INSERT INTO equipment (asset_tag, name, location, status, parent_id, category, manufacturer, site_id, vehicle_id) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
            (equipment.asset_tag, equipment.name, equipment.location, equipment.status,
             equipment.parent_id, equipment.category, equipment.manufacturer, site_id, equipment.vehicle_id),
        )
    except INTEGRITY_ERRORS as error:
        raise HTTPException(409, "Código patrimonial já cadastrado.") from error
    asset_id = cursor.fetchone()["id"]
    if equipment.zone_id is not None:
        connection.execute("UPDATE core.equipment SET inventory_zone_id = ? WHERE inventory_api_id = ?",
                           (equipment.zone_id, asset_id))
    return Equipment(id=asset_id, **equipment.model_dump(exclude={"organization_id", "zone_id"}))


@inventory.post("/import", status_code=201, dependencies=[Depends(require_editor)])
def import_equipment(rows: list[EquipmentCreate] = Body(min_length=1, max_length=1000)):
    return import_rows(rows, insert_equipment)


@inventory.put("/{equipment_id}", response_model=Equipment, dependencies=[Depends(require_editor)])
def update_equipment(equipment_id: int, equipment: EquipmentInput):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        current = connection.execute(
            "SELECT parent_id, category, manufacturer, status, site_id, vehicle_id FROM equipment WHERE id = ?", (equipment_id,)
        ).fetchone()
        if current is None:
            raise HTTPException(404, "Equipamento não encontrado.")
        updated = Equipment(id=equipment_id, **{
            **dict(current),
            **equipment.model_dump(exclude_unset=True),
        })
        validate_parent(connection, updated.parent_id, equipment_id)
        validate_assignment(connection, updated, unchanged_legacy_assignment=(
            current["status"] == "ASSIGNED" and current["vehicle_id"] is None
        ))
        try:
            connection.execute(
                "UPDATE equipment SET asset_tag = ?, name = ?, location = ?, status = ?, parent_id = ?, "
                "category = ?, manufacturer = ?, site_id = ?, vehicle_id = ? WHERE id = ?",
                (updated.asset_tag, updated.name, updated.location, updated.status, updated.parent_id,
                 updated.category, updated.manufacturer, updated.site_id, updated.vehicle_id, equipment_id),
            )
        except INTEGRITY_ERRORS as error:
            if getattr(getattr(error, "diag", None), "constraint_name", None) == MAINTENANCE_STATUS_CONSTRAINT:
                raise HTTPException(409, MAINTENANCE_STATUS_MESSAGE) from error
            raise HTTPException(409, "Código patrimonial já cadastrado.") from error
        return updated


@inventory.delete("/{equipment_id}", status_code=204)
def delete_equipment(equipment_id: int, editor: ManagedUser = Depends(require_editor)):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        remove_inventory_asset(connection, equipment_id, editor.id)
    return Response(status_code=204)


@inventory.post("/remove", status_code=204)
def remove_equipment_batch(
    equipment_ids: list[Annotated[int, Field(gt=0)]] = Body(min_length=1, max_length=1000),
    editor: ManagedUser = Depends(require_editor),
):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        for equipment_id in sorted(set(equipment_ids)):
            remove_inventory_asset(connection, equipment_id, editor.id)
    return Response(status_code=204)


def remove_inventory_asset(connection: Connection, equipment_id: int, user_id: int):
    if isinstance(connection, PostgresConnection):
        record = connection.execute("SELECT equipment_id FROM core.equipment WHERE inventory_api_id = ?",
                                    (equipment_id,)).fetchone()
        if not record:
            raise HTTPException(404, "Equipamento não encontrado.")
        archive_record(connection.connection, "core.equipment", record["equipment_id"], user_id)
    elif not connection.execute("DELETE FROM equipment WHERE id = ?", (equipment_id,)).rowcount:
        raise HTTPException(404, "Equipamento não encontrado.")


app.include_router(inventory)
app.include_router(catalog)


geolocation = APIRouter(prefix="/api/geolocation", dependencies=[Depends(current_user)])


def normalize_search(value: str) -> str:
    return "".join(char for char in unicodedata.normalize("NFD", value.casefold()) if not unicodedata.combining(char))


@geolocation.get("/search")
def search_positions(q: str = Query(default="", max_length=120)):
    term = normalize_search(q.strip())
    with closing(connect()) as connection, connection:
        assets = connection.execute("""
            SELECT latest.*, site.name AS site_name, area.name AS location_name
            FROM equipment_latest_position AS latest
            LEFT JOIN asset_catalog AS site ON site.id = latest.site_id
            LEFT JOIN asset_catalog AS area ON area.id = site.parent_id
            ORDER BY lower(latest.name), latest.equipment_id
        """)
        sites = connection.execute("""
            SELECT site.id, site.name, coalesce(area.name, '') AS location_name,
                   COALESCE(site.latitude, area.latitude) AS latitude,
                   COALESCE(site.longitude, area.longitude) AS longitude,
                   CASE WHEN site.latitude IS NOT NULL THEN 'site'
                        WHEN area.latitude IS NOT NULL THEN 'location' END AS source
            FROM asset_catalog AS site
            LEFT JOIN asset_catalog AS area ON area.id = site.parent_id
            WHERE site.kind = 'site'
            ORDER BY lower(site.name), site.id
        """)
        return {
            "assets": [dict(row) for row in assets if term in normalize_search(" ".join(
                row[key] or "" for key in ("asset_tag", "name", "place", "site_name", "location_name")
            ))],
            "sites": [dict(row) for row in sites if term in normalize_search(
                row["name"] + " " + row["location_name"]
            )],
        }


@geolocation.get("/assets/{equipment_id}/history")
def position_history(equipment_id: int):
    with closing(connect()) as connection:
        if not connection.execute("SELECT 1 FROM equipment WHERE id = ?", (equipment_id,)).fetchone():
            raise HTTPException(404, "Ativo não encontrado.")
        return [dict(row) for row in connection.execute("""
            SELECT * FROM equipment_position WHERE equipment_id = ? ORDER BY read_at DESC, id DESC
        """, (equipment_id,))]


@geolocation.post("/assets/{equipment_id}/readings", status_code=201, dependencies=[Depends(require_editor)])
def record_position(equipment_id: int, coordinates: Coordinates):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        asset = connection.execute("""
            SELECT site.name AS site_name, area.name AS location_name,
                   site.latitude AS site_latitude, site.longitude AS site_longitude,
                   area.latitude AS area_latitude, area.longitude AS area_longitude
            FROM equipment
            LEFT JOIN asset_catalog AS site ON equipment.site_id = site.id
            LEFT JOIN asset_catalog AS area ON area.id = site.parent_id
            WHERE equipment.id = ?
        """, (equipment_id,)).fetchone()
        if asset is None:
            raise HTTPException(404, "Ativo não encontrado.")
        if coordinates.latitude is not None:
            latitude, longitude, source = coordinates.latitude, coordinates.longitude, "gps"
            place = f"{latitude:.5f}, {longitude:.5f}"
        elif asset["site_latitude"] is not None:
            latitude, longitude, source = asset["site_latitude"], asset["site_longitude"], "site"
            place = " / ".join(filter(None, (asset["location_name"], asset["site_name"])))
        elif asset["area_latitude"] is not None:
            latitude, longitude, source = asset["area_latitude"], asset["area_longitude"], "location"
            place = asset["location_name"]
        else:
            raise HTTPException(422, "Configure as coordenadas da sede ou use o GPS para registrar esta leitura.")
        read_at = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
        result = connection.execute("""
            INSERT INTO equipment_position (equipment_id, latitude, longitude, read_at, place, source)
            VALUES (?, ?, ?, ?, ?, ?) RETURNING *
        """, (equipment_id, latitude, longitude, read_at, place, source))
        return dict(result.fetchone())


app.include_router(geolocation)

app.include_router(build_router(connect, require_admin))
