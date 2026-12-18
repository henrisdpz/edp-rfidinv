import sqlite3
from contextlib import asynccontextmanager, closing
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field

DATABASE = Path(__file__).with_name("inventory.sqlite3")


class EquipmentInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    asset_tag: str = Field(min_length=1, max_length=60)
    name: str = Field(min_length=1, max_length=120)
    location: str = Field(default="", max_length=120)
    status: Literal["IN_STOCK", "ASSIGNED", "IN_MAINTENANCE", "LOST"] = "IN_STOCK"


class Equipment(EquipmentInput):
    id: int


def connect():
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    return connection


@asynccontextmanager
async def lifespan(app: FastAPI):
    with closing(connect()) as connection, connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS equipment (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                asset_tag TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                location TEXT NOT NULL,
                status TEXT NOT NULL
            )
        """)
    yield


app = FastAPI(title="Inventário de equipamentos", lifespan=lifespan)


@app.get("/api/equipment", response_model=list[Equipment])
def list_equipment():
    with closing(connect()) as connection:
        rows = connection.execute(
            "SELECT id, asset_tag, name, location, status FROM equipment ORDER BY id DESC"
        )
        return [dict(row) for row in rows]


@app.post("/api/equipment", response_model=Equipment, status_code=201)
def create_equipment(equipment: EquipmentInput):
    with closing(connect()) as connection, connection:
        try:
            cursor = connection.execute(
                "INSERT INTO equipment (asset_tag, name, location, status) VALUES (?, ?, ?, ?)",
                (equipment.asset_tag, equipment.name, equipment.location, equipment.status),
            )
        except sqlite3.IntegrityError as error:
            raise HTTPException(409, "Código patrimonial já cadastrado.") from error
        return Equipment(id=cursor.lastrowid, **equipment.model_dump())


@app.put("/api/equipment/{equipment_id}", response_model=Equipment)
def update_equipment(equipment_id: int, equipment: EquipmentInput):
    with closing(connect()) as connection, connection:
        try:
            cursor = connection.execute(
                "UPDATE equipment SET asset_tag = ?, name = ?, location = ?, status = ? WHERE id = ?",
                (equipment.asset_tag, equipment.name, equipment.location, equipment.status, equipment_id),
            )
        except sqlite3.IntegrityError as error:
            raise HTTPException(409, "Código patrimonial já cadastrado.") from error
        if not cursor.rowcount:
            raise HTTPException(404, "Equipamento não encontrado.")
        return Equipment(id=equipment_id, **equipment.model_dump())


@app.delete("/api/equipment/{equipment_id}", status_code=204)
def delete_equipment(equipment_id: int):
    with closing(connect()) as connection, connection:
        cursor = connection.execute("DELETE FROM equipment WHERE id = ?", (equipment_id,))
        if not cursor.rowcount:
            raise HTTPException(404, "Equipamento não encontrado.")
    return Response(status_code=204)
