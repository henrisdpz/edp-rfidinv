"""Additional fictional catalog and audit history for the SmartTrack presentation."""
from datetime import timedelta
from uuid import uuid4
from zoneinfo import ZoneInfo

from apps.api.catalog import save
from apps.api.database import digest, one
from apps.api.rules import Session
from apps.api.service import assign, bind, now, process

SITES = [
    ("SP", "Base Paulista", "São Paulo", "SP", -23.5505, -46.6333),
    ("ES", "Base Vitória", "Vitória", "ES", -20.3155, -40.3128),
    ("GRU", "Base Guarulhos", "Guarulhos", "SP", -23.4543, -46.5337),
    ("SJC", "Base Vale do Paraíba", "São José dos Campos", "SP", -23.1896, -45.8841),
    ("VVL", "Base Vila Velha", "Vila Velha", "ES", -20.3478, -40.2949),
]
MODELS = [
    ("MT", "Medição", "Alicate amperímetro", "VoltLab", "AC-600", 780),
    ("SEG", "Segurança elétrica", "Detector de tensão", "VoltLab", "DT-15", 1280),
    ("FER", "Ferramentas", "Maleta de ferramentas", "Oficina Sul", "MK-24", 920),
    ("FER", "Ferramentas", "Chave de torque", "Oficina Sul", "CT-80", 470),
    ("EPI", "Proteção individual", "Capacete dielétrico", "Protege", "CL-B", 160),
    ("COM", "Comunicação", "Rádio portátil", "RedeSul", "RP-50", 690),
    ("EPC", "Proteção coletiva", "Conjunto de aterramento", "Protege", "AT-25", 2350),
    ("MT", "Medição", "Megômetro digital", "VoltLab", "MG-5", 4200),
    ("ALT", "Trabalho em altura", "Cinturão paraquedista", "Protege", "CP-4", 520),
    ("INS", "Inspeção", "Câmera termográfica", "VoltLab", "IR-320", 6300),
    ("FER", "Ferramentas", "Prensa hidráulica", "Oficina Sul", "PH-12", 1480),
    ("EPC", "Proteção coletiva", "Vara de manobra", "Protege", "VM-6", 1150),
]
FLEET = [
    ("Fiat", "Ducato", "VAN"), ("Toyota", "Hilux", "PICKUP"),
    ("Ford", "Ranger", "PICKUP"), ("Iveco", "Daily", "TRUCK"),
]


def expand_demo(db, add, token):
    def index(table, column):
        return {r[column]: r["public_id"] for r in db.execute(f"SELECT {column}, public_id FROM {table}")}

    if one(db, "SELECT 1 FROM rfid.scan_session") or one(db, "SELECT 1 FROM core.equipment OFFSET 4"):
        return
    sites = index("core.location", "code")
    fleet = index("core.vehicle", "fleet_code")
    assets = index("core.equipment", "asset_tag")
    if (set(sites) != {"SP", "ES"} or set(fleet) != {"V1", "V3"}
            or set(assets) != {"PAT-1", "PAT-2", "PAT-3", "PAT-4"}):
        return
    reader = one(db, "SELECT public_id,api_key_hash FROM rfid.reader WHERE code='COL01' AND is_active")
    if not reader or not token or reader["api_key_hash"] != digest(token):
        return
    admin = one(db, "SELECT app_user_id,person_id,role FROM core.app_user WHERE username='admin'")
    if not admin or admin["role"] != "ADMIN":
        return

    today = now().astimezone(ZoneInfo("America/Sao_Paulo")).date()
    categories = index("core.equipment_category", "code")
    suppliers, models = {}, []
    for code, category, label, brand, model, cost in MODELS:
        if code not in categories:
            categories[code] = add("equipment_category", code=code, name=category)
        if brand not in suppliers:
            suppliers[brand] = add("supplier", name=brand + " Equipamentos")
        model_id = add("equipment_model", equipment_category_id=categories[code],
                       manufacturer=brand, model_name=model, description=label, unit_cost=cost)
        models.append(model_id)

    kit = add("equipment_kit", code="K02", name="Atendimento de rede")
    for code in ("MT", "SEG", "FER", "EPI"):
        add("equipment_kit_item", equipment_kit_id=kit, equipment_category_id=categories[code],
            quantity_required=1)

    for i, (code, name, city, state, lat, lon) in enumerate(SITES):
        if code not in sites:
            sites[code] = add("location", code=code, name=name, city=city,
                              address_line="Avenida das Oficinas", state_province=state,
                              latitude=lat, longitude=lon, geofence_radius_m=250)
        site = sites[code]
        db.execute("""UPDATE core.location SET latitude=%s, longitude=%s, geofence_radius_m=250,
                   state_province=%s WHERE public_id=%s AND latitude IS NULL AND longitude IS NULL""",
                   (lat, lon, state, site))
        garage = (one(db, "SELECT public_id FROM core.location_zone WHERE code='G'")["public_id"]
                  if i == 0 else add("location_zone", code="G", location_id=site, name="Garagem",
                                     zone_type="PARKING", has_rfid_coverage=True))
        storage = add("location_zone", code="ALM", location_id=site, name="Almoxarifado",
                      zone_type="STORAGE", has_rfid_coverage=True)
        surname = ["Costa", "Pereira", "Lima", "Alves", "Rocha"][i]
        tech = add("person", full_name=["Ana", "Pedro", "Lívia", "Paulo", "Alice"][i]+" "+surname,
                   home_location_id=site, person_type="TECHNICIAN", job_title="Técnico de campo")
        for zone, days, offset in [(storage, 15, i*3-2), (garage, 7, 4-i*2)]:
            add("inventory_schedule", location_id=site, zone_id=zone, frequency_days=days,
                responsible_person_id=tech, next_due_on=today+timedelta(days=offset))

        if i == 0:
            reader_id, reader_token = reader["public_id"], token
        else:
            device = save(db, "reader", admin, dict(code=f"COL{i+1:02}", name="Coletor "+code,
                          location_id=site, manufacturer="Leitura", model="UHF-900"))
            reader_id, reader_token = device["id"], device["device_token"]

        serial = i*30 + (4 if i == 0 else 0)

        def equipment(kind, parent=None, zone=None):
            nonlocal serial
            serial += 1
            _, _, label, brand, _, cost = MODELS[kind]
            uid = add("equipment", asset_tag=f"PAT-{serial}", name=f"{label} {serial:03}",
                      equipment_model_id=models[kind], supplier_id=suppliers[brand],
                      serial_number=f"SN-{code}-{serial:05}", acquisition_cost=cost,
                      acquired_on=today-timedelta(days=120+serial*3), is_critical=kind in (1, 6, 8),
                      home_location_id=site, current_zone_id=zone, parent_id=parent,
                      condition="FAIR" if serial % 13 == 0 else "GOOD",
                      next_calibration_due_on=today+timedelta(days=serial%60-3) if kind in (0, 7, 9) else None,
                      warranty_expires_on=today+timedelta(days=serial%80+5) if serial%7 == 0 else None)
            tag = add("tag", epc=f"E280{serial:020d}")
            bind(db, tag, "equipment", uid, "")
            return uid

        vehicles = []
        for j, (brand, model, category) in enumerate(FLEET):
            n = i*4+j+1
            key = f"V{n}"
            driver = add("person", full_name=["Daniel", "Marina", "Bruno", "Carla"][j]+" "+surname,
                         home_location_id=site, person_type="DRIVER", job_title="Motorista")
            if key not in fleet:
                fleet[key] = add("vehicle", fleet_code=key, plate=f"RFD{i+1}A{n:02}",
                                 category=category, brand=brand, model=model, color="Branco",
                                 year_manufacture=2020+n%5, base_location_id=site, current_location_id=site,
                                 current_zone_id=garage, default_driver_id=driver, default_kit_id=kit)
            vehicle = fleet[key]
            vehicles.append((vehicle, driver))
            box = add("vehicle_compartment", vehicle_id=vehicle, code="CX", name="Caixa de ferramentas",
                      compartment_type="TOOLBOX", is_rfid_monitored=True)
            # Keep the original vehicle with exactly two tags for the guided offline demo.
            if n == 1:
                continue
            case = None
            for kind in ([0, 1, 2, 3, 4] if n == 3 else [0, 1, 2, 3, 4, 5+j]):
                uid = equipment(kind, parent=case if kind == 3 else None)
                if kind == 2:
                    case = uid
                assign(db, uid, vehicle, compartment=box, reason="Distribuição de frota · demonstração")

        stock = []
        while serial < (i+1)*30:
            stock.append(equipment((9+len(stock)) % len(models), zone=storage))
        for j, kind in enumerate(["CALIBRATION", "PREVENTIVE", "INSPECTION"]):
            due = today+timedelta(days=4*i+7*j-5)
            if kind == "PREVENTIVE":
                db.execute("UPDATE core.equipment SET next_maintenance_due_on=%s WHERE public_id=%s",
                           (due,stock[j]))
            add("maintenance_order", order_number=f"OS-{code}-{j+1:02}", equipment_id=stock[j],
                technician_person_id=tech, maintenance_type=kind, scheduled_for=due,
                description=["Calibração do sensor térmico", "Revisão do sistema hidráulico",
                             "Inspeção do isolamento"][j], status="OVERDUE" if due < today else "SCHEDULED")
        operator = dict(admin, person_id=one(db, "SELECT person_id FROM core.person WHERE public_id=%s", tech)["person_id"])
        audits(db, operator, i, site, reader_id, reader_token, vehicles)
        db.execute("""INSERT INTO ops.position_reading
                (equipment_id,latitude,longitude,source,place,read_at,created_by)
            SELECT e.equipment_id,l.latitude,l.longitude,'site',l.name,e.last_seen_at,%s
            FROM core.equipment e JOIN core.location l ON l.location_id=e.last_seen_location_id
            WHERE l.public_id=%s AND e.last_seen_at IS NOT NULL AND l.latitude IS NOT NULL
            AND l.longitude IS NOT NULL AND NOT EXISTS
                (SELECT 1 FROM ops.position_reading p WHERE p.equipment_id=e.equipment_id)""",
            (admin["app_user_id"],site))
    print("Demonstração carregada: 150 equipamentos, 20 veículos, 5 sedes e 100 conferências.")


def audits(db, admin, site_index, site, reader_id, token, vehicles):
    # Five rounds per vehicle. The last site includes a recurring missing item.
    for j, (vehicle, driver) in enumerate(vehicles):
        tags = db.execute("""SELECT t.epc FROM core.equipment e JOIN rfid.tag t ON t.tag_id=e.current_tag_id
            JOIN core.vehicle v ON v.vehicle_id=e.current_vehicle_id WHERE v.public_id=%s ORDER BY e.asset_tag""",
            (vehicle,)).fetchall()
        for round_index in range(5):
            end = now() - timedelta(days=4*(4-round_index), minutes=15+site_index*120+j*23)
            # Vary the last five checks per site as well as the full 20-check history.
            missing = ((round_index == 4 and j < (0, 1, 2, 1, 2)[site_index])
                       or (round_index == 3-j and j <= site_index)
                       or (site_index == 4 and j == 0 and round_index >= 2))
            observed = tags[:-1] if missing else tags
            reads = [dict(epc=t["epc"], source="SIMULATOR", read_at=end-timedelta(seconds=35-k), rssi=-43-k*3)
                     for k, t in enumerate(observed)]
            session = Session(client_session_uuid=uuid4(), reader_id=reader_id,
                              session_type="VEHICLE_AUDIT", vehicle_id=vehicle, location_id=site,
                              driver_person_id=driver, started_at=end-timedelta(minutes=3),
                              reads=reads, queue_depth=0, app_version="1.0")
            result = process(db, admin, session, token)
            db.execute("UPDATE rfid.scan_session SET ended_at=%s WHERE public_id=%s", (end, result["id"]))
