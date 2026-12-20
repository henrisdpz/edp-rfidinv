"""Optional integration test. Creates and stops an isolated PostgreSQL cluster on loopback."""

import os
import secrets
import socket
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.app import main, postgres


class MigrationTests(unittest.TestCase):
    def test_local_target_does_not_use_legacy_neon_url(self):
        url = "postgresql://localhost/pilot"
        with patch.dict(os.environ, DATABASE_URL=url, DATABASE_DIRECT_URL="", NEON_DIRECT_URL="postgresql://example.neon.tech/old"):
            self.assertEqual(postgres.migration_url(), url)

    @unittest.skipUnless(os.getenv("TEST_PG_BIN"), "Defina TEST_PG_BIN para criar um PostgreSQL temporário.")
    def test_fresh_cluster(self):
        binaries = Path(os.environ["TEST_PG_BIN"])
        with tempfile.TemporaryDirectory(prefix="edp-pilot-") as directory:
            root = Path(directory)
            data = root / "db"
            password = secrets.token_hex(24)
            password_file = root / "password"
            password_file.write_text(password + "\n", encoding="ascii")
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            url = f"postgresql://edptest:{password}@127.0.0.1:{port}/postgres"
            subprocess.run([binaries / "initdb", "-D", data, "-U", "edptest", "--encoding=UTF8",
                            "--locale=C", "-A", "scram-sha-256", "--pwfile", password_file],
                           check=True, stdout=subprocess.DEVNULL)
            ctl = [binaries / "pg_ctl", "-D", data, "-w"]
            subprocess.run([*ctl, "-l", root / "pg.log", "-o", f"-h 127.0.0.1 -p {port}", "start"], check=True)
            try:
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
            finally:
                subprocess.run([*ctl, "-m", "fast", "stop"], check=True)
