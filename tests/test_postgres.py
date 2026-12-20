"""Optional integration tests run in disposable databases on the configured Neon endpoint."""

from contextlib import contextmanager
import os
import secrets
import unittest
from unittest.mock import patch

import psycopg
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from backend.app import main, postgres


@contextmanager
def isolated_database():
    direct = postgres.migration_url()
    name = "smarttrack_test_" + secrets.token_hex(10)
    target = make_conninfo(direct, dbname=name)
    with psycopg.connect(direct, autocommit=True, connect_timeout=15) as admin:
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
        try:
            with psycopg.connect(target, connect_timeout=15) as db:
                if db.execute("SELECT current_database()").fetchone()[0] != name:
                    raise RuntimeError("O banco de testes não está isolado.")
            yield target
        finally:
            admin.execute(sql.SQL("DROP DATABASE {}").format(sql.Identifier(name)))


class MigrationTests(unittest.TestCase):
    def test_require_neon(self):
        for url in ("", "postgresql://localhost/pilot"):
            with patch.dict(os.environ, DATABASE_URL=url), self.assertRaises(RuntimeError):
                postgres.neon_url()

    def test_migration_requires_matching_database(self):
        pooled = "postgresql://ep-test-pooler.example.neon.tech/test"
        direct = "postgresql://ep-test.example.neon.tech/test"
        with patch.dict(os.environ, DATABASE_URL=pooled, DATABASE_DIRECT_URL="", NEON_DIRECT_URL=direct):
            self.assertEqual(postgres.migration_url(), direct)
            for other in (direct + "2", pooled, direct.replace("ep-test", "ep-other")):
                with patch.dict(os.environ, DATABASE_DIRECT_URL=other), self.assertRaises(RuntimeError):
                    postgres.migration_url()

    @unittest.skipUnless(os.getenv("TEST_NEON") == "1", "Defina TEST_NEON=1 para executar no Neon.")
    def test_fresh_database(self):
        with isolated_database() as url:
            with patch.dict(os.environ, DATABASE_URL=url, DATABASE_DIRECT_URL="", NEON_DIRECT_URL=""):
                postgres.migrate(postgres.migration_url(), None)
                postgres.migrate(postgres.migration_url(), None)
                with TestClient(main.app) as client:
                    for role in ("admin", "operator"):
                        user = main.Credentials(username=role, password="test-only-1234")
                        main.create_user(user, role)
                        self.assertEqual(client.post("/api/auth/login", json=user.model_dump()).status_code, 200)
                    row = dict(asset_tag="PG-01", name="Medidor", location="Porto", category="Medição")
                    asset = client.post("/api/equipment", json=row).json()["id"]
                    group = client.get("/api/stock?dashboard=true").json()["groups"][0]
                    self.assertEqual(group["available"], 1)
                    request = dict(action="LOSS", reason="Teste local", asset_ids=[asset])
                    self.assertEqual(client.post("/api/stock/requests", json=request).json()["state"], "PENDING")
                    client.post("/api/auth/login", json={"username": "admin", "password": "test-only-1234"})
                    pending = client.get("/api/stock/requests").json()["rows"][0]
                    decision = client.post(f"/api/stock/requests/{pending['id']}/decision", json={"approve": True})
                    self.assertEqual(decision.json()["state"], "APPROVED")
                    policy = dict(place_key=group["place_key"], category_key=group["category_key"],
                                  reorder_point=1, safety_stock=1, lead_days=10)
                    self.assertEqual(client.put("/api/stock/policy", json=policy).status_code, 200)
                    for action in ("RESTORE", "WRITE_OFF"):
                        result = client.post("/api/stock/requests", json=dict(request, action=action))
                        self.assertEqual(result.json()["state"], "APPROVED")
                    self.assertEqual(client.get("/api/equipment").json(), [])
                    self.assertTrue(client.get("/api/stock").json()["groups"][0]["low"])
                    self.assertEqual(len(client.get("/api/stock/events").json()["rows"]), 4)

    @unittest.skipUnless(os.getenv("TEST_NEON") == "1", "Defina TEST_NEON=1 para executar no Neon.")
    def test_core_id_conversion(self):
        with isolated_database() as url, patch.dict(os.environ, DATABASE_URL=url):
            with psycopg.connect(url) as db:
                db.execute("CREATE SCHEMA inventory_app; CREATE TABLE inventory_app.schema_migration(name text PRIMARY KEY)")
                for name in ("init.sql", "postgres.sql", "core_inventory.sql", "maintenance_status.sql",
                             "equipment_zone.sql", "stock.sql", "stock_tables.sql", "stock_last.sql"):
                    db.execute((postgres.APP_DIR / name).read_text(encoding="utf-8"), prepare=False)
                    db.execute("INSERT INTO inventory_app.schema_migration(name) VALUES (%s)", (name,))
                db.execute("""
                    INSERT INTO asset_catalog(id,kind,name,plate) VALUES (10,'location','Norte','');
                    INSERT INTO asset_catalog(id,kind,name,parent_id,plate)
                        VALUES (12,'site','Base',10,''), (13,'vehicle','Van',12,'ABC1234');
                    INSERT INTO equipment(id,asset_tag,name,location,status,parent_id,category,manufacturer,site_id,vehicle_id)
                        VALUES (41,'T1','Kit','','IN_STOCK',NULL,'','',12,13),
                               (45,'T2','Chave','','IN_STOCK',41,'','',12,NULL);
                    INSERT INTO equipment_position(equipment_id,latitude,longitude,read_at,place,source)
                        VALUES (45,1,2,now(),'Base','gps');
                    INSERT INTO stock_event(asset_id,asset_tag,name,kind,actor,status,place_key,organization,
                                            place,category_key,category,vehicle,previous_key)
                        SELECT asset_id,asset_tag,name,'OPENING','Teste',status,place_key,organization,
                               place,category_key,category,vehicle,place_key FROM stock_units;
                    INSERT INTO stock_policy SELECT DISTINCT place_key,category_key,organization,place,category,2,1,7
                        FROM stock_units;
                    INSERT INTO stock_request(asset_id,asset_tag,name,place,previous_status,version_id,action,
                                              reason,requester,requested_at)
                        SELECT asset_id,asset_tag,name,place,status,id,'LOSS','Teste','Operador',1 FROM stock_last;
                """)
            postgres.migrate(url, None)
            with psycopg.connect(url) as db:
                db.execute("SET LOCAL search_path TO inventory_app,pg_catalog")
                self.assertEqual(db.execute("SELECT id,parent_id,site_id,vehicle_id FROM equipment ORDER BY id").fetchall(),
                                 [(1, None, 2, 1), (2, 1, 2, None)])
                self.assertEqual(db.execute("SELECT equipment_id FROM equipment_position").fetchone(), (2,))
                self.assertEqual(db.execute("""
                    SELECT count(*) FROM stock_request r
                    JOIN stock_last e ON e.asset_id=r.asset_id AND e.id=r.version_id
                    JOIN stock_units u ON u.asset_id=e.asset_id AND u.vehicle IS NOT DISTINCT FROM e.vehicle
                    JOIN stock_policy p ON p.place_key=u.place_key AND p.place_key=e.place_key
                    WHERE e.previous_key=u.place_key AND r.state='PENDING'
                """).fetchone(), (2,))
            with TestClient(main.app) as client:
                user = main.Credentials(username="admin", password="test-only-1234")
                main.create_user(user, "admin")
                client.post("/api/auth/login", json=user.model_dump())
                self.assertEqual(client.get("/api/equipment/page?q=ABC1234").json()["total"], 1)
                self.assertEqual(len(client.get("/api/geolocation/search").json()["assets"]), 2)
                self.assertEqual(len(client.get("/api/equipment/hierarchy").json()), 2)
                vehicle = client.post("/api/catalog/vehicle", json=dict(name="Van 2", plate="ABC1235", parent_id=2))
                self.assertEqual(vehicle.json()["id"], 2)
                self.assertEqual(vehicle.json()["kind"], "vehicle")
                new = client.post("/api/equipment", json=dict(asset_tag="T3", name="Medidor", location="Base",
                                                              site_id=2, vehicle_id=2, parent_id=1))
                self.assertEqual(new.json()["id"], 3)
                self.assertEqual(client.get("/api/equipment/page?q=ABC1235").json()["total"], 1)
