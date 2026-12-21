import unittest

from pydantic import ValidationError

from apps.api.rules import Read, classify


class Rules(unittest.TestCase):
    def setUp(self):
        self.ref = dict(
            vehicles=[dict(id="v", location="l", zone="z")],
            kits=[],
            tags=[],
            equipment=[],
        )
        self.s = dict(vehicle_id="v", location_id="l", reads=[])
        for i, (vehicle, condition) in enumerate(
            [
                ("v", "GOOD"),
                ("v", "DAMAGED"),
                ("other", "GOOD"),
                (None, "GOOD"),
                ("v", "GOOD"),
            ]
        ):
            self.ref["equipment"].append(
                dict(
                    id=str(i),
                    vehicle=vehicle,
                    condition=condition,
                    location="l",
                    zone="z",
                    status="ASSIGNED" if vehicle else "IN_STOCK",
                    model="m",
                    category="c",
                )
            )
            self.ref["tags"].append(dict(epc=str(i), equipment=str(i), status="ACTIVE"))

    def read(self, *epcs):
        self.s["reads"] = [
            dict(epc=str(e), read_at="2026-01-01T00:00:00Z", rssi=-45) for e in epcs
        ]
        return classify(self.ref, self.s)

    def test_vehicle(self):
        self.ref["tags"] += [
            dict(epc="p", person="driver", status="ACTIVE"),
            dict(epc="v", vehicle="v", status="ACTIVE"),
        ]
        for inactive in ("LOST", "RETIRED", "DAMAGED"):
            self.ref["tags"][4]["status"] = inactive
            result = self.read(0, 1, 2, 3, 4, 5, "v", "p", 0)
            self.assertEqual(
                [r["result_status"] for r in result["results"]],
                [
                    "OK",
                    "DAMAGED",
                    "WRONG_VEHICLE",
                    "EXTRA",
                    "INACTIVE_TAG",
                    "UNKNOWN_TAG",
                    "MISSING",
                ],
            )
            self.assertEqual(len(result["identities"]), 2)
            self.assertEqual(result["results"][0]["read_count"], 2)
            self.assertEqual(result["found_count"], 2)

    def test_zone(self):
        self.s.update(vehicle_id=None, zone_id="z")
        self.assertEqual(self.read(3)["expected_count"], 1)
        self.s.update(include_vehicles=True)
        self.assertEqual(self.read(0, 1, 3, 4)["expected_count"], 4)
        self.s.update(zone_id="other")
        self.assertEqual(self.read()["expected_count"], 0)

    def test_kit_conflict(self):
        self.ref["kits"] = [
            dict(vehicle="v", quantity=4, category="c", model="m", mandatory=True)
        ]
        self.s["assignments"] = {"0": "other"}
        result = self.read(0, 1, 4)
        self.assertEqual(result["conflicts"], ["0"])
        self.assertTrue(result["kit_incomplete"])
        self.assertEqual(result["missing_count"], 0)
        self.assertEqual(len(result["results"]), 3)

    def test_domains(self):
        self.assertEqual(
            Read(epc=" abcd1234 ", read_at="2026-01-01T00:00Z").epc, "ABCD1234"
        )
        for bad in [dict(epc="AB"), dict(tid="GH"), dict(rssi=-121)]:
            with self.assertRaises(ValidationError):
                Read(**{"epc": "12345678", "read_at": "2026-01-01T00:00Z", **bad})
