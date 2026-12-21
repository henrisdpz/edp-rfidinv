import re
from zoneinfo import available_timezones
from ipaddress import ip_address, ip_network
from typing import Literal, Annotated

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .database import one, tables

Days = Annotated[int, Field(ge=1, le=3650)]
ROLES = ["ADMIN", "MANAGER", "OPERATOR", "AUDITOR", "VIEWER"]


LOCAL_CATALOG = {"equipment","vehicle","inventory_schedule","reader","maintenance_order","person","vehicle_compartment"}


class Preferences(BaseModel):
    model_config = ConfigDict(extra="forbid", str_max_length=160)
    name: str = ""
    phone: str = ""
    job: str = ""
    employee: str = ""
    site: str = ""
    home: Literal["home","equipment","vehicle","alert","scan_session"] = "home"
    language: Literal["pt-BR","en-US","es-ES"] = "pt-BR"
    zone: str = "America/Sao_Paulo"
    limit: Literal["25","50","100","250"] = "25"
    large: bool = False
    contrast: bool = False
    shortcuts: bool = True
    dense: bool = False
    remember: bool = True
    order: list[str] = Field(default_factory=list,max_length=20)
    hidden: list[str] = Field(default_factory=list,max_length=20)

    @field_validator("zone")
    @classmethod
    def valid_zone(cls, value):
        if value not in available_timezones():
            raise ValueError()
        return value


class Policy(BaseModel):
    model_config = ConfigDict(extra="forbid")
    missing_sessions: Days = 3
    missing_days: Days = 30
    frequencies: dict[str, Days] = {}
    signature: bool = False
    justification: bool = True
    epc: Literal[0, 24, 32] = 0
    power: int = Field(25, ge=0, le=33)
    rssi: int = Field(-120, ge=-120, le=0)
    replacement: bool = False
    channels: dict[str, list[str]] = {}
    recipients: dict[str, str] = {}
    leads: list[Literal[7, 15, 30]] = [30, 15, 7]
    dedup: int = Field(24, ge=0, le=8760)
    minimum: int = Field(8, ge=8, le=128)
    password_requirements: list[Literal["upper","lower","digit","special"]] = []
    hours: int = Field(8, ge=1, le=72)
    attempts: int = Field(5, ge=2, le=20)
    mfa: list[str] = ["ADMIN"]
    networks: str = ""
    sso: Literal["", "OIDC"] = ""
    issuer: str = ""
    lists: dict[str, str] = {}
    retention: int = Field(12, ge=1, le=120)
    profiles: dict[str, dict[str, list[str]]] = {}

    def password_hint(self):
        labels = {"upper":"letra maiúscula", "lower":"letra minúscula",
                  "digit":"número", "special":"caractere especial"}
        required = [labels[key] for key in self.password_requirements]
        hint = f"Use de {self.minimum} a 256 caracteres."
        if required:
            hint += " Inclua ao menos um de cada tipo (" + ", ".join(required) + ")."
        return hint

    def validate_password(self, password):
        checks = {"upper":str.isupper, "lower":str.islower, "digit":str.isdecimal,
                  "special":lambda c: c.isprintable() and not c.isspace() and not c.isalnum()}
        if (not isinstance(password,str) or not self.minimum <= len(password) <= 256
                or any(not any(map(checks[k],password)) for k in self.password_requirements)):
            raise HTTPException(422,self.password_hint())

    @field_validator("networks")
    @classmethod
    def networks_valid(cls, value):
        for cidr in value.split():
            ip_network(cidr)
        return value

    def check_ip(self, request):
        if not self.networks:
            return
        try:
            address = ip_address(request.client.host)
        except ValueError:
            raise HTTPException(403, "Endereço IP indisponível.")
        if not any(address in ip_network(c) for c in self.networks.split()):
            raise HTTPException(403, "IP fora das redes autorizadas.")


def policy(db):
    settings = one(db, "SELECT settings FROM core.organization")["settings"]
    return Policy(**{k: v for k, v in settings.items() if k in Policy.model_fields})


def check_access(request, user, rules):
    # Nested FastAPI routers can expose the route template without the API prefix.
    path = request.scope["route"].path.removeprefix("/api/v1/").lstrip("/")
    if path.startswith("auth/"):
        return
    scoped = user["scope_site"]
    group = path.split("/")[0]
    if scoped:
        read = group in ("schema","records","reports","notifications") and request.method=="GET"
        write = group=="records" and request.path_params.get("name") in LOCAL_CATALOG and request.method in ("POST","PATCH")
        if not (read or write or group in ("sessions","sync")):
            raise HTTPException(403, "Operação indisponível neste escopo.")
    role = user["custom_role"] or user["role"]
    denied = rules.profiles.get(role, {})
    if user["custom_role"] and role not in rules.profiles:
        raise HTTPException(403, "Perfil indisponível.")
    user["denied"] = denied
    if user["role"] == "ADMIN" and not scoped:
        return
    action = {"POST": "create", "PATCH": "edit", "DELETE": "delete"}.get(request.method, "view")
    resource = {
        "records": request.path_params.get("name"), "sessions": "scan_session",
        "sync": "scan_session", "geolocation": "equipment", "readers": "reader",
        "tags": "tag", "alerts": "alert", "divergences": "scan_result",
    }.get(group, group)
    if group in ("sync","geolocation","sessions") and any(
        "view" in denied.get(k,[]) for k in ("equipment","vehicle","location","reader","tag","person")
    ):
        raise HTTPException(403,"Consulta bloqueada pelo perfil.")
    if group=="geolocation" and request.method=="POST":
        action = "edit"
    if group=="notifications":
        resource="alert"
    if group in ("alerts", "equipment") or path.endswith(("/bind", "/retire", "/revoke")):
        action="edit"
    if path.endswith("/confirm-loss"):
        action = "loss"
    elif group == "divergences":
        action = "decide"
    elif path.endswith("/sign"):
        action = "approve"
    blocked = denied.get(resource, [])
    if "view" in blocked or action in blocked:
        raise HTTPException(403, "Ação bloqueada pelo perfil.")


def scoped_table(name, user):
    table = tables[name]["table"]
    site, zone = user.get("scope_site"), user.get("scope_zone")
    if not site:
        return table

    def match(column, area=None):
        if zone and not area:
            return "false"
        return f"{column}={int(site)}" + (f" AND {area}={int(zone)}" if zone else "")

    vehicle = match("coalesce(current_location_id,base_location_id)", "current_zone_id")
    local = match("coalesce(current_location_id,home_location_id)", "current_zone_id")
    equipment = f"((current_vehicle_id IS NULL AND {local}) OR current_vehicle_id IN (SELECT vehicle_id FROM core.vehicle WHERE {vehicle}))"
    session = match("location_id", "zone_id")
    by_equipment = f"equipment_id IN (SELECT equipment_id FROM core.equipment WHERE {equipment})"
    by_vehicle = f"vehicle_id IN (SELECT vehicle_id FROM core.vehicle WHERE {vehicle})"
    by_session = f"session_id IN (SELECT session_id FROM rfid.scan_session WHERE {session})"
    conditions = {
        "location": f"location_id={int(site)}",
        "location_zone": match("location_id", "location_zone_id"),
        "vehicle": vehicle, "equipment": equipment, "reader": session,
        "person": match("home_location_id"), "inventory_schedule": session,
        "scan_session": session, "scan_result": by_session,
        "alert": f"{by_session} OR (session_id IS NULL AND ({by_equipment} OR {by_vehicle} OR {match('location_id')}))",
        "maintenance_order": f"{by_equipment} OR {by_vehicle}",
        "equipment_assignment":f"{by_vehicle} AND {by_equipment}",
        "movement":f"{by_equipment} AND {by_session}",
        "vehicle_compartment": by_vehicle,
        "tag": f"tag_id IN (SELECT current_tag_id FROM core.equipment WHERE {equipment})",
        "equipment_category": "true", "equipment_model": "true",
        "equipment_kit": "true", "equipment_kit_item": "true",
    }
    return f"(SELECT * FROM {table} WHERE {conditions.get(name, 'false')})"


def require_scope(db, user, name, uid):
    if not uid or not user.get("scope_site"):
        return
    source = scoped_table(name, user)
    if not one(db, f"SELECT 1 FROM {source} visible WHERE public_id=%s", uid):
        raise HTTPException(403,"Registro fora da sede ou zona autorizada.")


def scoped_query(sql, user):
    """Replace only table names from fixed report and collector queries in a single pass."""
    if not user or not user.get("scope_site"):
        return sql
    sources = {tables[n]["table"]:n for n in ("scan_session","inventory_schedule","equipment",
               "vehicle","location","location_zone","person","tag","equipment_assignment")}
    return re.sub(r"\b(?:FROM|JOIN) ([\w.]+)",lambda m: m[0].split()[0]+" "+scoped_table(sources[m[1]],user)
                  if m[1] in sources else m[0],sql)
