from collections import defaultdict
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)


class Read(BaseModel):
    epc: str = Field(pattern="^[A-F0-9]{8,64}$")
    tid: str | None = Field(None, pattern="^[A-F0-9]{16,48}$")
    rssi: float | None = Field(None, ge=-120, le=0)
    read_at: AwareDatetime
    source: Literal["HANDHELD", "IMPORT", "SIMULATOR", "MOBILE_APP"] = "HANDHELD"

    @field_validator("epc", "tid", mode="before")
    @classmethod
    def normalize(cls, v):
        return v.strip().upper() if isinstance(v, str) else v


class Session(BaseModel):
    model_config = ConfigDict(extra="forbid")
    client_session_uuid: UUID
    session_type: Literal[
        "VEHICLE_CHECK_OUT",
        "VEHICLE_CHECK_IN",
        "VEHICLE_AUDIT",
        "LOCATION_INVENTORY",
        "SPOT_CHECK",
    ]
    location_id: UUID
    reader_id: UUID
    zone_id: UUID | None = None
    vehicle_id: UUID | None = None
    driver_person_id: UUID | None = None
    include_vehicles: bool = False
    started_at: AwareDatetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )
    queue_depth: int | None = Field(None,ge=0,le=1000000)
    app_version: str = Field("1", max_length=40)
    signature: str | None = Field(None, max_length=100000)
    reads: list[Read] = Field(default_factory=list, max_length=50000)
    assignments: dict[UUID, UUID | None] = Field(default_factory=dict)

    @model_validator(mode="after")
    def scope(self):
        if self.session_type.startswith("VEHICLE") != bool(self.vehicle_id):
            raise ValueError("Veículo incompatível com a sessão.")
        if self.signature and not self.driver_person_id:
            raise ValueError("Informe o motorista.")
        return self


def classify(ref, session):
    vehicle = session.get("vehicle_id")
    location = session["location_id"]
    zone = session.get("zone_id")
    tags = {t["epc"]: t for t in ref["tags"]}
    assets = {e["id"]: e for e in ref["equipment"]}
    parked = {
        v["id"]
        for v in ref["vehicles"]
        if v["location"] == location and (not zone or v["zone"] == zone)
    }

    def expected(e):
        if vehicle:
            return e["vehicle"] == vehicle
        if e["vehicle"]:
            return session.get("include_vehicles") and e["vehicle"] in parked
        return (
            e["status"] == "IN_STOCK"
            and e["location"] == location
            and (not zone or zone == e["zone"])
        )

    wanted = {k for k, e in assets.items() if expected(e)}
    groups = defaultdict(list)
    for r in session["reads"]:
        groups[r["epc"]].append(r)
    rows = []
    seen = set()
    identities = []
    for epc, reads in groups.items():
        tag = tags.get(epc)
        asset = None
        if not tag:
            status = "UNKNOWN_TAG"
        elif tag["status"] in ("DAMAGED", "LOST", "RETIRED"):
            status = "INACTIVE_TAG"
        elif tag.get("vehicle") or tag.get("person"):
            identities.append(
                dict(epc=epc, vehicle=tag.get("vehicle"), person=tag.get("person"))
            )
            continue
        elif tag.get("equipment") not in assets:
            status = "EXTRA"
        else:
            asset = tag["equipment"]
            e = assets[asset]
            if asset in wanted:
                status = "DAMAGED" if e["condition"] == "DAMAGED" else "OK"
            else:
                status = "WRONG_VEHICLE" if e["vehicle"] else "EXTRA"
            seen.add(asset)
        times = [
            datetime.fromisoformat(r["read_at"].replace("Z", "+00:00")) for r in reads
        ]
        powers = [r["rssi"] for r in reads if r.get("rssi") is not None]
        rows.append(
            dict(
                epc=epc,
                equipment_id=asset,
                result_status=status,
                read_count=len(reads),
                first_read_at=min(times).isoformat(),
                last_read_at=max(times).isoformat(),
                max_rssi_dbm=max(powers, default=None),
            )
        )
    for asset in sorted(wanted - seen):
        rows.append(dict(equipment_id=asset, result_status="MISSING", read_count=0))
    kits = []
    for item in ref["kits"]:
        if not vehicle or item["vehicle"] != vehicle:
            continue
        matches = {
            k
            for k in wanted
            if assets[k]["category"] == item["category"]
            and (not item["model"] or assets[k]["model"] == item["model"])
        }
        kits.append({**item, "assigned": len(matches), "found": len(matches & seen)})
    incomplete = any(i["mandatory"] and i["found"] < i["quantity"] for i in kits)
    conflicts = [
        k
        for k, v in session.get("assignments", {}).items()
        if k in assets and assets[k]["vehicle"] != v
    ]
    return dict(
        results=rows,
        kit=kits,
        kit_incomplete=incomplete,
        conflicts=conflicts,
        identities=identities,
        expected_count=len(wanted),
        found_count=len(wanted & seen),
        missing_count=len(wanted - seen),
        extra_count=sum(r["result_status"] in ("EXTRA", "WRONG_VEHICLE") for r in rows),
        unknown_count=sum(r["result_status"] == "UNKNOWN_TAG" for r in rows),
        is_compliant=not incomplete
        and not conflicts
        and all(r["result_status"] == "OK" for r in rows),
    )
