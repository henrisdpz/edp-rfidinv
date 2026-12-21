import os
import secrets
import unittest
from unittest.mock import patch
from datetime import datetime, timezone
from uuid import uuid4

import pyotp
from fastapi.testclient import TestClient

from db.seed import seed

from apps.api.database import connect, migrate, one
from apps.api.jobs import run
from apps.api.main import app
from apps.api.report_queries import REPORTS


@unittest.skipUnless(os.getenv("RFID_TEST_DATABASE_URL"), "Defina RFID_TEST_DATABASE_URL com um banco de testes vazio")
class Integration(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, RFID_DATABASE_URL=os.environ["RFID_TEST_DATABASE_URL"]))
        with connect() as db:
            self.assertIsNone(one(db, "SELECT to_regclass('core.app_user') AS existing")["existing"],
                              "Use um banco descartável vazio antes de aplicar as migrações.")

    def test_flow(self):
        migrate()
        secret = pyotp.random_base32()
        token = secrets.token_urlsafe()
        password = secrets.token_urlsafe()
        with connect() as db:
            self.assertFalse(
                one(db, "SELECT 1 FROM core.app_user"), "Use um banco de teste vazio."
            )
            seed(db, password, secret, token, demo=False)
            seed(db, password, secret, token, compact=True)
            # Upgrade the four-item sample, then restore the small fixture for the API flow.
            with db.transaction(force_rollback=True):
                seed(db, password, secret, token)
                seed(db, password, secret, token)
                for table, count in {
                    "core.equipment": 150, "core.vehicle": 20, "core.location": 5,
                    "rfid.tag": 150, "rfid.scan_session": 100, "ops.inventory_schedule": 10,
                    "ops.maintenance_order": 15, "rfid.reader": 5,
                }.items():
                    self.assertEqual(one(db, f"SELECT count(*) n FROM {table}")["n"], count, table)
                for site in db.execute("""SELECT l.code,count(DISTINCT e.equipment_id) assets,
                        count(DISTINCT v.vehicle_id) fleet FROM core.location l
                        JOIN core.equipment e ON e.home_location_id=l.location_id
                        JOIN core.vehicle v ON v.base_location_id=l.location_id GROUP BY l.code"""):
                    self.assertEqual((site["assets"],site["fleet"]), (30,4))
                self.assertTrue(one(db, "SELECT 1 FROM rfid.scan_result WHERE result_status='MISSING'"))
                self.assertTrue(one(db, "SELECT 1 FROM ops.position_reading"))
                self.assertTrue(one(db, "SELECT 1 FROM rfid.scan_session WHERE is_compliant"))
        c = TestClient(app)

        def call(path, data=None, status=200):
            url = "/api/v1/" + path
            r = c.get(url) if data is None else c.post(url, json=data)
            self.assertEqual(r.status_code, status, (path, r.text[:500]))
            return r.json()

        call(
            "auth/login",
            dict(username="admin", password=password, otp=pyotp.TOTP(secret).now()),
        )
        for name in call("schema")["entities"]:
            call("records/" + name)
        reader = call("records/reader")["items"][0]
        loc = reader["location_id"]
        imported_reader = {"location_id": loc, "code": "CSV-01", "name": "Leitor CSV"}
        duplicate = {**imported_reader, "code": reader["code"]}
        failure = call("readers/import", [imported_reader, duplicate], 409)
        self.assertIn("Linha 3", failure["detail"])
        self.assertEqual(call("records/reader?q=CSV-01")["items"], [])
        [created_reader] = call("readers/import", [imported_reader])
        self.assertTrue(created_reader["device_token"])
        [listed_reader] = call("records/reader?q=CSV-01")["items"]
        self.assertEqual(listed_reader["id"], created_reader["id"])
        self.assertNotIn("device_token", listed_reader)
        c.headers["X-Device-Token"] = token
        ref = call(f"sync/reference?location_id={loc}&reader_id={reader['id']}")
        v = next(x["id"] for x in ref["vehicles"] if x["plate"] == "ABC1D21")
        stamp = datetime.now(timezone.utc).isoformat()
        s = dict(
            client_session_uuid=str(uuid4()),
            reader_id=reader["id"],
            location_id=loc,
            vehicle_id=v,
            session_type="VEHICLE_CHECK_OUT",
            reads=[
                dict(epc=f"e280{i:020d}", read_at=stamp, rssi=-50)
                for i in (1, 1, 3, 4, 5)
            ],
        )
        uid = call("sessions", s)["id"]
        result = call(f"sessions/{uid}/close", s)
        self.assertEqual(result, call("sync/sessions", s))
        self.assertEqual(result["results"][0]["read_count"], 2)
        self.assertTrue(result["kit_incomplete"])
        self.assertEqual(result["missing_count"], 1)
        with connect() as db:
            self.assertEqual(one(db, "SELECT count(*) n FROM rfid.read_event")["n"], 5)
            self.assertEqual(one(db, "SELECT count(*) n FROM ops.alert")["n"], 4)
            run(db)
            run(db)
        for name in REPORTS:
            call("reports/" + name)
        extra = next(r for r in result["results"] if r["result_status"] == "EXTRA")
        call(
            "divergences/" + extra["id"],
            dict(status="RESOLVED", note="Conferido", correct_assignment=True),
        )
        # A replacement preserves the old owner history and cannot be bound twice.
        tag = call("records/tag", {"epc": "aabb1234"})
        target = ref["equipment"][0]["id"]
        owner = dict(owner_id=target, reason="Troca", entity="equipment")
        call("tags/" + tag["id"] + "/bind", owner)
        call("tags/" + tag["id"] + "/bind", owner, 409)
        bindings = [
            x
            for x in call("records/tag_binding")["items"]
            if x["equipment_id"] == target
        ]
        self.assertEqual(len(bindings), 2)
        self.assertEqual(sum(x["is_current"] for x in bindings), 1)
        person = ref["drivers"][0]["id"]
        call(
            "records/inventory_schedule",
            dict(
                location_id=loc,
                responsible_person_id=person,
                frequency_days=7,
                next_due_on="2020-01-01",
            ),
        )
        with connect() as db:
            run(db)
            run(db)
            self.assertEqual(
                one(
                    db,
                    "SELECT count(*) n FROM ops.alert WHERE alert_type='INVENTORY_OVERDUE'",
                )["n"],
                1,
            )
        offline = dict(
            s,
            session_type="LOCATION_INVENTORY",
            vehicle_id=None,
            client_session_uuid=str(uuid4()),
            assignments={extra["equipment_id"]: None},
            reads=[],
        )
        reconciled = call("sync/sessions", offline)
        self.assertIn(extra["equipment_id"], reconciled["conflicts"])
        self.assertFalse(call("reports/schedule")[0]["overdue"])
        call(
            "records/app_user",
            dict(
                username="test",
                role="VIEWER",
                password=password,
                email="viewer@example.org",
            ),
        )
        viewer = TestClient(app)
        self.assertEqual(
            viewer.post(
                "/api/v1/auth/login", json=dict(username="test", password=password)
            ).status_code,
            200,
        )
        self.assertEqual(
            viewer.post("/api/v1/records/tag", json={"epc": "abcd9876"}).status_code,
            403,
        )
        self.assertNotIn(
            "email", viewer.get("/api/v1/records/person").json()["items"][0]
        )
        self.assertEqual(viewer.get("/api/v1/records/app_user").status_code, 403)
        self.assertEqual(
            c.get("/api/v1/reports/compliance?download=true").status_code, 200
        )
        self.check_hierarchy_and_positions(c,viewer,call,v)
        call("readers/" + reader["id"] + "/revoke", {})
        call("sync/sessions", s, 403)
        self.check_administration(c, call, viewer, password)
        self.check_account_preferences(c, viewer, password, secret)

    def check_administration(self, client, call, viewer, password):
        root = "/api/v1/"
        self.assertEqual(viewer.get(root+"admin/settings").status_code,403)
        settings = call("admin/settings")["policy"]
        self.assertEqual(settings["minimum"], 8)
        settings["password_requirements"] = ["upper", "lower", "digit", "special"]
        self.assertEqual(client.put(root+"admin/settings",json=settings).status_code,200)
        account = dict(username="imported", email="imported@example.org", role="VIEWER")
        for invalid in ["abcdef1!", "ABCDEF1!", "Abcdefg!", "Abcdef12", "Abcde1!"]:
            call("records/app_user", dict(account,password=invalid),422)
        call("admin/users/import", [dict(account,password="Abcdef12")],422)
        self.assertEqual(viewer.put(root+"auth/password",json={
            "current_password":password,"new_password":"Abcdef12"}).status_code,422)
        call("admin/users/import",[dict(account,password="Abcdef1!")])
        settings["password_requirements"] = []
        imported = dict(code="CSV-A", name="Importada", city="São Paulo", address_line="Rua A")
        failure = call("records/location/import",[imported,imported],409)
        self.assertIn("Linha 3",failure["detail"])
        self.assertEqual(call("records/location?q=CSV-A")["items"],[])
        self.assertEqual(viewer.post(root+"records/location/import",json=[imported]).status_code,403)
        call("records/app_user/import",[account],403)
        call("records/location/import",[imported])
        settings.update(epc=24, profiles={"Leitura local":{"base":["MANAGER"],"reports":["export"]}})
        self.assertEqual(client.put(root+"admin/settings",json=settings).status_code,200)
        call("records/tag",{"epc":"01234567"},422)
        sites = call("records/location")["items"]
        site = next(s["id"] for s in sites if s["code"]=="SP")
        users = call("admin/users/import",[dict(username="local",email="local@example.org",
            role="MANAGER",custom_role="Leitura local",scope_site=site,password=password)])
        local = TestClient(app)
        self.assertEqual(local.post(root+"auth/login",json=dict(username="local",password=password)).status_code,200)
        self.assertEqual([s["id"] for s in local.get(root+"records/location").json()["items"]],[site])
        for name in local.get(root+"schema").json()["entities"]:
            self.assertEqual(local.get(root+"records/"+name).status_code,200,name)
        for name in ["compliance","divergences","due","unseen","schedule","kits"]:
            self.assertEqual(local.get(root+"reports/"+name).status_code,200,name)
        self.assertEqual(local.get(root+"reports/compliance?download=true").status_code,403)
        self.assertEqual(local.get(root+"notifications").status_code,200)
        other = next(s["id"] for s in sites if s["code"]=="ES")
        bad = local.post(root+"records/reader",json={"location_id":other,"name":"Fora","code":"OUT"})
        self.assertEqual(bad.status_code,403)
        reader = local.post(root+"records/reader",json={"location_id":site,"name":"Local","code":"LOCAL"})
        self.assertEqual(reader.status_code,200)
        local.headers["X-Device-Token"] = reader.json()["device_token"]
        rid = reader.json()["id"]
        ref = local.get(root+f"sync/reference?location_id={site}&reader_id={rid}")
        self.assertEqual(ref.status_code,200)
        self.assertEqual(local.get(root+f"sync/reference?location_id={other}&reader_id={rid}").status_code,403)
        self.assertEqual(local.patch(root+"records/reader/"+rid,json={"location_id":other}).status_code,403)
        zone = call("records/location_zone")["items"][0]["id"]
        self.assertEqual(client.patch(root+"records/app_user/"+users[0]["id"],json={"scope_zone":zone}).status_code,200)
        self.assertEqual(local.post(root+"auth/login",json=dict(username="local",password=password)).status_code,200)
        self.assertEqual(local.get(root+"records/reader?q=LOCAL").json()["items"],[])
        self.assertEqual(local.get(root+f"sync/reference?location_id={site}&reader_id={rid}").status_code,403)
        self.assertEqual(local.get(root+"geolocation/search").status_code,403)
        self.assertEqual(local.post(root+"records/location",json={}).status_code,403)
        self.assertEqual(local.patch(root+"auth/profile",json={"preferences":{"home":"vehicle"}}).status_code,200)
        activity = local.get(root+"auth/activity").json()
        self.assertEqual(activity["profile"]["preferences"]["home"],"vehicle")
        self.assertNotIn("password_hash",activity["profile"])
        self.assertEqual(len(activity["logins"]),2)
        call("admin/users/bulk",dict(ids=[users[0]["id"]]))
        self.assertEqual(local.get(root+"auth/me").status_code,401)
        secret=viewer.post(root+"auth/mfa",json={"password":password}).json()["secret"]
        result=viewer.post(root+"auth/mfa",json={"password":password,"otp":pyotp.TOTP(secret).now()})
        self.assertEqual(result.status_code,200)
        self.assertEqual(viewer.post(root+"auth/login",json=dict(username="test",password=password)).status_code,401)
        self.assertEqual(viewer.post(root+"auth/login",json=dict(username="test",password=password,
            otp=pyotp.TOTP(secret).now())).status_code,200)


    def check_account_preferences(self, client, viewer, password, secret):
        url = "/api/v1/auth/"
        avatar = (
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC"
            "AAAAC0lEQVR42mP8/x8AAwMCAO+jAHoAAAAASUVORK5CYII="
        )
        self.assertEqual(client.patch(url + "profile", json={"avatar": "data:image/svg+xml;base64,PHN2Zz4="}).status_code, 422)
        updated = client.patch(url + "profile", json={"theme": "dark", "avatar": avatar})
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(client.get(url + "me").json(), updated.json())
        self.assertEqual(viewer.get(url + "me").json()["theme"], "light")
        self.assertIsNone(viewer.get(url + "me").json()["avatar"])
        self.assertIsNone(client.patch(url + "profile", json={"avatar": None}).json()["avatar"])

        credentials = {"username": "admin", "password": password, "otp": pyotp.TOTP(secret).now()}
        other = TestClient(app)
        self.assertEqual(other.post(url + "login", json=credentials).status_code, 200)
        replacement = secrets.token_urlsafe()
        wrong = {"current_password": "senha-incorreta", "new_password": replacement}
        self.assertEqual(client.put(url + "password", json=wrong).status_code, 403)
        current_session = client.cookies["rfid_session"]
        valid = {"current_password": password, "new_password": replacement}
        self.assertEqual(client.put(url + "password", json=valid).status_code, 200)
        self.assertNotEqual(client.cookies["rfid_session"], current_session)
        self.assertEqual(client.get(url + "me").json()["theme"], "dark")
        self.assertEqual(other.get(url + "me").status_code, 401)
        self.assertEqual(other.post(url + "login", json=credentials).status_code, 401)
        credentials.update(password=replacement, otp=pyotp.TOTP(secret).now())
        self.assertEqual(other.post(url + "login", json=credentials).status_code, 200)

    def check_hierarchy_and_positions(self, c, viewer, call, vehicle):
        parent_site = call("records/location", dict(
            code="HQ", name="São Luís", city="São Luís", address_line="Rua A",
            latitude=-2.53, longitude=-44.3))["id"]
        site = call("records/location", dict(
            code="HQ2", name="Anexo", city="São Luís", address_line="Rua B",
            parent_location_id=parent_site))["id"]
        model = call("records/equipment_model")["items"][0]["id"]

        def asset(tag, **links):
            return call("records/equipment", dict(
                name=tag, asset_tag=tag, equipment_model_id=model, home_location_id=site,
                **links))["id"]

        root=asset("Pai")
        child=asset("Filho",parent_id=root)
        leaf=asset("Neto",parent_id=child,initial_vehicle_id=vehicle)
        url="/api/v1/records/equipment/"+root
        for bad in (root,leaf):
            self.assertEqual(c.patch(url,json=dict(parent_id=bad)).status_code,422)
        path="geolocation/assets/"+child
        self.assertEqual(call(path+"/readings",{},201)["source"],"location")
        call(path+"/readings",dict(latitude=90.1,longitude=1),422)
        call(path+"/readings",dict(latitude=0),422)
        call(path+"/readings",dict(latitude=0,longitude=0),201)
        self.assertEqual(viewer.post("/api/v1/"+path+"/readings",json={}).status_code,403)
        readings=call(path+"/history")
        self.assertEqual([r["source"] for r in readings],["gps","location"])
        self.assertEqual(readings[1]["place"],"São Luís")
        self.assertEqual(len(call("geolocation/search?q=sao%20luis")["sites"]),2)
        asset_position = call("geolocation/search?q=filho")["assets"][0]
        self.assertEqual(asset_position["latitude"], 0)
        self.assertEqual(asset_position["site_id"], site)
        self.assertEqual(asset_position["status"], "IN_STOCK")
        self.assertTrue(asset_position["category_id"])
        response = c.patch(
            f"/api/v1/records/location/{site}",
            json=dict(latitude=-23.55, longitude=-46.63, geofence_radius_m=250),
        )
        self.assertEqual(response.status_code, 200, response.text)
        site_position = next(s for s in call("geolocation/search")["sites"] if s["id"] == site)
        self.assertEqual(site_position["geofence_radius_m"], 250)
        self.assertEqual(site_position["source"], "site")
        self.assertEqual(c.delete(url).status_code,200)
        assets={r["id"]:r for r in call("records/equipment")["items"]}
        self.assertIsNone(assets[child]["parent_id"])
        self.assertEqual(assets[leaf]["parent_id"],child)
        self.assertEqual(assets[leaf]["current_vehicle_id"],vehicle)
