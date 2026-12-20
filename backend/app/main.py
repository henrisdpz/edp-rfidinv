import asyncio
import base64
import binascii
import hashlib
import hmac
import os
import secrets
import sqlite3
import time
from contextlib import asynccontextmanager, closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path

import psycopg
from fastapi import APIRouter, Body, Cookie, Depends, FastAPI, HTTPException, Request, Response

from .models import (
    AvatarChange, CatalogEntry, CatalogInput, CatalogKind, Coordinates, Credentials,
    Equipment, EquipmentCreate, EquipmentInput, ManagedUser, NewUser, PasswordChange,
    Role, User, UserRole,
)
from .postgres import (
    INTEGRITY_ERRORS, MAINTENANCE_STATUS_CONSTRAINT, MAINTENANCE_STATUS_MESSAGE,
    Connection, PostgresConnection, begin_write, create_pool,
)
from .queries import normalize_search
from .reads import build_read_router
from .schema_records import build_router
from .sqlite_schema import initialize_schema
from .stock import build_stock_router, capture, check_status
from .structure_archive import archive_record

DATABASE = Path(__file__).with_name("inventory.sqlite3")
SESSION_COOKIE = "inventory_session"
SESSION_SECONDS = 8 * 60 * 60
PRIMARY_ADMIN = "e714313"


def connect() -> Connection:
    if os.getenv("DATABASE_URL"):
        return PostgresConnection(app.state.pool)
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    connection.create_function("search_key", 1, normalize_search, deterministic=True)
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.stock_change = asyncio.Event()
    if url := os.getenv("DATABASE_URL"):
        with create_pool(url) as pool:
            app.state.pool = pool
            with closing(connect()) as connection, connection:
                if not connection.execute("SELECT 1 FROM schema_migration WHERE name = 'stock_last.sql'").fetchone():
                    raise RuntimeError("Execute python -m backend.app.postgres antes de iniciar o FastAPI.")
            yield
        return
    with closing(connect()) as connection, connection:
        begin_write(connection)
        initialize_schema(connection, PRIMARY_ADMIN)
    yield


app = FastAPI(title="Inventário de equipamentos", lifespan=lifespan)


@app.middleware("http")
async def server_timing(request: Request, call_next):
    started = time.perf_counter()
    response = await call_next(request)
    if (request.method in {"POST", "PUT", "DELETE", "PATCH"} and response.status_code < 300
            and request.url.path.startswith(("/api/equipment", "/api/stock", "/api/schema", "/api/catalog"))):
        # Publish only after the route has committed its transaction.
        app.state.stock_change.set()
        app.state.stock_change = asyncio.Event()
    response.headers["Server-Timing"] = f"app;dur={(time.perf_counter() - started) * 1000:.1f}"
    return response


def password_hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=65536, r=8, p=2, maxmem=128 * 1024 * 1024)


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


@contextmanager
def authenticated_read(session: str | None, *, profile=False):
    if not session:
        raise HTTPException(401, "Entre para acessar o inventário.")
    with closing(connect()) as connection:
        fields = "users.id, username, role, avatar" if profile else "users.id"
        row = connection.execute(
            f"SELECT {fields} FROM sessions JOIN users ON users.id = sessions.user_id "
            "WHERE token_hash = ? AND expires_at > ?",
            (token_hash(session), int(time.time())),
        ).fetchone()
        if not row:
            raise HTTPException(401, "Entre para acessar o inventário.")
        yield connection, row


def current_user(inventory_session: str | None = Cookie(default=None)) -> ManagedUser:
    with authenticated_read(inventory_session, profile=True) as (_, row):
        return ManagedUser(**dict(row), protected=row["username"].lower() == PRIMARY_ADMIN)


app.include_router(build_read_router(authenticated_read))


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
    try:
        with closing(connect()) as connection:
            connection.execute("SELECT 1").fetchone()
    except (psycopg.Error, sqlite3.Error) as error:
        raise HTTPException(503, "Banco de dados indisponível.") from error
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
        begin_write(connection, accounts=True)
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
        begin_write(connection, accounts=True)
        username = manageable_user(connection, user_id, administrator)
        connection.execute("UPDATE users SET role = ? WHERE id = ?", (data.role, user_id))
        return ManagedUser(id=user_id, username=username, role=data.role)


@admin.delete("/{user_id}", status_code=204)
def remove_user(user_id: int, administrator: ManagedUser = Depends(require_admin)):
    with closing(connect()) as connection, connection:
        begin_write(connection, accounts=True)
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


def import_rows(rows, write, batch=None, *, actor=None):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        if batch:
            connection.execute("SAVEPOINT csv_batch")
            try:
                batch(connection, rows)
            except INTEGRITY_ERRORS:
                # Replay only failed batches to preserve line-specific validation errors.
                connection.execute("ROLLBACK TO SAVEPOINT csv_batch")
            else:
                connection.execute("RELEASE SAVEPOINT csv_batch")
                if actor:
                    capture(connection, actor)
                return {"count": len(rows)}
        for line, row in enumerate(rows, start=2):
            try:
                write(connection, row)
            except HTTPException as error:
                raise HTTPException(error.status_code, f"Linha {line}: {error.detail}") from error
        if actor:
            capture(connection, actor)
    return {"count": len(rows)}


@catalog.post("/{kind}/import", status_code=201, dependencies=[Depends(require_editor)])
def import_catalog(kind: CatalogKind, rows: list[CatalogInput] = Body(min_length=1, max_length=1000)):
    return import_rows(rows, lambda connection, row: write_catalog(connection, kind, row))


@catalog.put("/{kind}/{entry_id}", response_model=CatalogEntry, dependencies=[Depends(require_editor)])
def update_catalog_entry(kind: CatalogKind, entry_id: int, entry: CatalogInput, editor=Depends(require_editor)):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        result = write_catalog(connection, kind, entry, entry_id)
        capture(connection, editor.username)
        return result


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


@inventory.post("", response_model=Equipment, status_code=201, dependencies=[Depends(require_editor)])
def create_equipment(equipment: EquipmentCreate, editor: ManagedUser = Depends(require_editor)):
    with closing(connect()) as connection, connection:
        begin_write(connection)
        item = insert_equipment(connection, equipment)
        capture(connection, editor.username)
        return item


INSERT_EQUIPMENT = (
    "INSERT INTO equipment (asset_tag, name, location, status, parent_id, category, manufacturer, site_id, vehicle_id) "
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
)


def equipment_values(item, site_id):
    return (item.asset_tag, item.name, item.location, item.status, item.parent_id,
            item.category, item.manufacturer, site_id, item.vehicle_id)


def insert_simple_batch(connection, rows):
    values = [equipment_values(row, None) for row in rows]
    if isinstance(connection, PostgresConnection):
        with connection.connection.cursor() as cursor:
            cursor.executemany(INSERT_EQUIPMENT.replace("?", "%s"), values)
    else:
        connection.executemany(INSERT_EQUIPMENT, values)


def insert_equipment(connection: Connection, equipment: EquipmentCreate):
    check_status(None, equipment.status)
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
        cursor = connection.execute(INSERT_EQUIPMENT + " RETURNING id", equipment_values(equipment, site_id))
    except INTEGRITY_ERRORS as error:
        raise HTTPException(409, "Código patrimonial já cadastrado.") from error
    asset_id = cursor.fetchone()["id"]
    if equipment.zone_id is not None:
        connection.execute("UPDATE core.equipment SET inventory_zone_id = ? WHERE inventory_api_id = ?",
                           (equipment.zone_id, asset_id))
    return Equipment(id=asset_id, **equipment.model_dump(exclude={"organization_id", "zone_id"}))


@inventory.post("/import", status_code=201, dependencies=[Depends(require_editor)])
def import_equipment(rows: list[EquipmentCreate] = Body(min_length=1, max_length=1000),
                     editor: ManagedUser = Depends(require_editor)):
    # Linked rows require ordered validation, including parents created earlier in this file.
    simple = all(row.status not in ("ASSIGNED", "LOST", "DISCARDED") and not any((
        row.parent_id, row.site_id, row.vehicle_id, row.organization_id, row.zone_id,
    )) for row in rows)
    return import_rows(rows, insert_equipment, insert_simple_batch if simple else None, actor=editor.username)


@inventory.put("/{equipment_id}", response_model=Equipment, dependencies=[Depends(require_editor)])
def update_equipment(equipment_id: int, equipment: EquipmentInput, editor: ManagedUser = Depends(require_editor)):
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
        check_status(current["status"], updated.status)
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
        capture(connection, editor.username)
        return updated


@inventory.delete("/{equipment_id}")
def request_single_write_off(equipment_id: int, editor: ManagedUser = Depends(require_editor)):
    return require_write_off(editor)


@inventory.post("/remove")
def require_write_off(editor: ManagedUser = Depends(require_editor)):
    raise HTTPException(409, "Solicite a baixa na tabela de equipamentos.")


def remove_inventory_asset(connection: Connection, equipment_id: int, user_id: int):
    if isinstance(connection, PostgresConnection):
        record = connection.execute("SELECT equipment_id FROM core.equipment WHERE inventory_api_id = ?",
                                    (equipment_id,)).fetchone()
        if not record:
            raise HTTPException(404, "Equipamento não encontrado.")
        archive_record(connection.connection, "core.equipment", record["equipment_id"], user_id)
    elif not connection.execute("DELETE FROM equipment WHERE id = ?", (equipment_id,)).rowcount:
        raise HTTPException(404, "Equipamento não encontrado.")


app.include_router(build_stock_router(connect, current_user, require_editor, require_admin, remove_inventory_asset))
app.include_router(inventory)
app.include_router(catalog)


geolocation = APIRouter(prefix="/api/geolocation", dependencies=[Depends(current_user)])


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
