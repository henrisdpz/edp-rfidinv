import os
import sqlite3
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient

from backend.app import main
from backend.app.postgres import WRITE_LOCK, PostgresConnection, begin_write


class InventoryTests(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for override in (patch.dict(os.environ, DATABASE_URL=""),
                         patch.object(main, "DATABASE", Path(folder.name) / "inventory.sqlite3")):
            override.start()
            self.addCleanup(override.stop)
        client = TestClient(main.app)
        self.client = client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)
        creds = main.Credentials(username="test_user", password="local-test-only")
        main.create_user(creds, "operator")
        self.assertEqual(self.client.post("/api/auth/login", json=creds.model_dump()).status_code, 200)

    def test_page_summary_and_search(self):
        rows = [dict(asset_tag=f"T{i}", name=f"Módulo {i}", category="Elétrica",
                     manufacturer="Fábrica", location="São José") for i in range(53)]
        self.assertEqual(self.client.post("/api/equipment/import", json=rows).json(), {"count": 53})
        summary = self.client.get("/api/equipment/summary").json()
        self.assertEqual(summary["status"][0]["n"], 53)
        self.assertEqual(len(summary["recent"]), 5)
        params = dict(q="modulo", category="eletrica", manufacturer="fabrica", location="text:sao jose",
                      vehicle="none", parent="none", status="IN_STOCK")
        first = self.client.get("/api/equipment/page", params=params).json()
        second = self.client.get("/api/equipment/page", params=dict(params, offset=50)).json()
        self.assertEqual(first["total"], 53)
        self.assertEqual(len(first["rows"]), 50)
        self.assertEqual(len(second["rows"]), 3)
        self.assertEqual(len({item["id"] for item in first["rows"] + second["rows"]}), 53)
        self.assertEqual(self.client.get("/api/equipment/page", params={"q": "%_"}).json()["total"], 0)
        self.assertEqual(len(self.client.get("/api/equipment").json()), 53)
        self.assertEqual(self.client.get("/api/equipment/page?limit=101").status_code, 422)

    def test_import_rollback_and_validation(self):
        row = dict(asset_tag="T", name="Teste")
        for bad, code in [(row, 409), (dict(row, asset_tag="B", status="ASSIGNED"), 422)]:
            response = self.client.post("/api/equipment/import", json=[row, bad])
            self.assertEqual(response.status_code, code)
            self.assertIn("Linha 3", response.json()["detail"])
            self.assertEqual(self.client.get("/api/equipment").json(), [])

    def test_links_and_gps(self):
        parent = self.client.post("/api/equipment", json=dict(asset_tag="A", name="Estação")).json()
        child = self.client.post("/api/equipment", json=dict(asset_tag="B", name="Sensor", parent_id=parent["id"])).json()
        path = "/api/equipment/" + str(parent["id"])
        self.assertEqual(self.client.get(path + "/details").json(), {})
        details = self.client.get(path + "/details?include_family=true").json()
        self.assertEqual(details["children"][0]["id"], child["id"])
        self.assertEqual(self.client.get("/api/equipment/page", params={"parent": parent["id"]}).json()["total"], 1)
        gps = "/api/geolocation/assets/" + str(parent["id"]) + "/readings"
        self.assertEqual(self.client.post(gps, json={"latitude": 10, "longitude": 20}).status_code, 201)
        results = self.client.get("/api/geolocation/search?q=estacao").json()
        self.assertEqual([row["equipment_id"] for row in results["assets"]], [parent["id"]])
        self.assertEqual(self.client.delete(path).status_code, 409)
        self.propose(parent["id"], "WRITE_OFF")
        self.assertEqual(len(self.client.get("/api/equipment").json()), 2)
        self.switch_user("reviewer", "admin")
        self.assertEqual(self.decide().json()["state"], "APPROVED")
        self.assertIsNone(self.client.get("/api/equipment").json()[0]["parent_id"])

    def switch_user(self, username, role):
        credentials = main.Credentials(username=username, password="temporary-pass")
        main.create_user(credentials, role)
        self.assertEqual(self.client.post("/api/auth/login", json=credentials.model_dump()).status_code, 200)

    def propose(self, asset, action):
        response = self.client.post("/api/stock/requests", json={
            "asset_ids": [asset], "action": action, "reason": "Inventário físico",
        })
        self.assertEqual(response.status_code, 201, response.text)

    def decide(self, approve=True):
        key = self.client.get("/api/stock/requests").json()["rows"][0]["id"]
        return self.client.post(f"/api/stock/requests/{key}/decision", json={"approve": approve})

    def test_stock_age(self):
        with patch("backend.app.stock.time", Mock(time=lambda: 1000000000)):
            asset = self.client.post("/api/equipment", json={"asset_tag": "T91", "name": "Alicate"}).json()["id"]
        now = 1000000000 + 91 * 86400
        with patch("backend.app.stock.time", Mock(time=lambda: now)):
            group = self.client.get("/api/stock").json()["groups"][0]
            self.assertEqual((group["age_days"], group["aged"], group["unknown"]), (91, 1, 0))
        with patch("backend.app.reads.time", Mock(time=lambda: now)):
            info = self.client.get(f"/api/equipment/{asset}/details?include_family=true").json()
            self.assertEqual(info["stock_days"], 91)

    def test_usage_and_alerts(self):
        row = dict(asset_tag="U", name="Medidor", status="IN_STOCK", category="Ferramentas", location="Norte")
        asset = self.client.post("/api/equipment", json=row).json()["id"]
        self.assertEqual(self.client.get("/api/stock").json()["groups"][0]["available"], 1)
        response = self.client.put(f"/api/equipment/{asset}", json=dict(row, status="LOANED"))
        self.assertEqual(response.status_code, 200)
        group = self.client.get("/api/stock").json()["groups"][0]
        self.assertEqual((group["available"], group["issued"], group["suggested"]), (0, 1, 1))
        policy = dict(place_key=group["place_key"], category_key=group["category_key"],
                      safety_stock=2, reorder_point=3, lead_days=30)
        self.assertEqual(self.client.put("/api/stock/policy", json=policy).status_code, 403)
        self.switch_user("manager", "admin")
        self.assertEqual(self.client.put("/api/stock/policy", json=policy).status_code, 200)
        group = self.client.get("/api/stock").json()["groups"][0]
        self.assertTrue(group["low"])
        self.assertEqual(group["suggested"], 4)
        self.assertEqual(self.client.put(f"/api/equipment/{asset}", json=row).status_code, 200)
        self.assertEqual(self.client.put(f"/api/equipment/{asset}", json=dict(row, location="Sul")).status_code, 200)
        groups = self.client.get("/api/stock").json()["groups"]
        self.assertEqual({g["place"]: g["available"] for g in groups}, {"Norte": 0, "Sul": 1})
        flows = self.client.get("/api/stock?dashboard=true").json()["flows"]
        self.assertEqual(len(flows), 30)
        self.assertEqual(sum(day["incoming"] for day in flows), 2)
        self.assertEqual(sum(day["outgoing"] for day in flows), 1)
        movements = self.client.get("/api/stock/events?q=Medidor").json()["rows"]
        self.assertEqual([r["kind"] for r in movements], ["TRANSFER", "RETURN", "ISSUE", "RECEIPT"])

    def test_approvals_and_permissions(self):
        row = dict(asset_tag="X", name="Multímetro")
        asset = self.client.post("/api/equipment", json=row).json()["id"]
        self.assertEqual(self.client.put(f"/api/equipment/{asset}", json=dict(row, status="LOST")).status_code, 409)
        self.assertEqual(self.client.post("/api/equipment/import", json=[dict(row, status="DISCARDED")]).status_code, 409)
        self.assertEqual(self.client.post("/api/equipment/remove", json=[asset]).status_code, 409)
        self.propose(asset, "LOSS")
        self.assertEqual(self.decide().status_code, 403)
        self.switch_user("manager", "admin")
        self.assertEqual(self.decide().json()["state"], "APPROVED")
        self.assertEqual(self.decide().status_code, 409)
        self.assertEqual(self.client.get("/api/equipment").json()[0]["status"], "LOST")
        self.propose(asset, "RESTORE")
        auto = self.client.get("/api/stock/requests").json()["rows"][0]
        self.assertEqual((auto["state"], auto["requester"], auto["reviewer"]), ("APPROVED", "manager", None))
        self.assertEqual(self.client.get("/api/equipment").json()[0]["status"], "IN_STOCK")
        self.switch_user("other_operator", "operator")
        self.propose(asset, "WRITE_OFF")
        self.switch_user("third_admin", "admin")
        self.assertEqual(self.decide(False).json()["state"], "REJECTED")
        self.switch_user("last_operator", "operator")
        self.propose(asset, "WRITE_OFF")
        self.client.put(f"/api/equipment/{asset}", json=dict(row, location="A"))
        self.assertEqual(self.client.get("/api/stock/requests").json()["rows"][0]["state"], "STALE")
        self.switch_user("second_admin", "admin")
        self.propose(asset, "WRITE_OFF")
        self.assertEqual(self.client.get("/api/equipment").json(), [])
        self.switch_user("reader", "viewer")
        self.assertEqual(self.client.get("/api/stock").status_code, 200)
        self.assertEqual(self.client.get("/api/stock/requests").status_code, 403)
        self.assertEqual(self.client.post("/api/stock/requests", json={
            "asset_ids": [asset], "action": "LOSS", "reason": "Teste"}).status_code, 403)

    def test_session_and_health(self):
        with patch.object(main, "connect", wraps=main.connect) as connect:
            self.assertEqual(self.client.get("/api/equipment/page").status_code, 200)
            self.assertEqual(connect.call_count, 1)
        self.client.post("/api/auth/logout")
        for path in ("equipment", "catalog", "equipment/page", "equipment/summary", "geolocation/search"):
            self.assertEqual(self.client.get("/api/" + path).status_code, 401)
        response = self.client.get("/api/health")
        self.assertEqual(response.json()["database"], "sqlite")
        self.assertIn("app;dur=", response.headers["Server-Timing"])
        with patch.object(main, "connect", side_effect=sqlite3.OperationalError()):
            self.assertEqual(self.client.get("/api/health").status_code, 503)


class PostgresTests(TestCase):
    def test_write_locks(self):
        connection = Mock(spec=PostgresConnection)
        begin_write(connection)
        begin_write(connection, accounts=True)
        inventory_gate, inventory_lock, account_gate, account_lock = connection.execute.call_args_list
        self.assertEqual(inventory_gate, account_gate)
        self.assertIn("pg_advisory_xact_lock_shared", inventory_gate.args[0])
        self.assertEqual(inventory_gate.args[1], (WRITE_LOCK,))
        self.assertNotEqual(inventory_lock.args[1], account_lock.args[1])

    def test_pool_releases_after_failure(self):
        pool = Mock()
        raw = pool.getconn.return_value
        raw.closed = False
        raw.execute.side_effect = RuntimeError("search path")
        with self.assertRaises(RuntimeError):
            PostgresConnection(pool)
        raw.rollback.assert_called_once()
        pool.putconn.assert_called_once_with(raw)
