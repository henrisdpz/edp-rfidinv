import os
import sys

from apps.api.catalog import save
from apps.api.database import connect, one
from apps.api.service import assign, bind, lock


def seed(db, password, otp, device_token, demo=True, *, compact=False):
    lock(db)

    def add(name, /, **data):
        return save(db, name, {"role": "ADMIN"}, data)["id"]

    if not one(db, "SELECT 1 FROM core.app_user"):
        admin = add(
            "app_user",
            username="admin",
            email="admin@example.invalid",
            role="ADMIN",
            password=password,
        )
        db.execute(
            "UPDATE core.app_user SET otp_secret=%s WHERE public_id=%s", (otp, admin)
        )
    if not demo:
        return

    # Expand only a blank catalog or the original four-item demo, never a working inventory.
    if not one(db, "SELECT 1 FROM core.location"):
        seed_sample(db, add, device_token)
    if not compact:
        from .demo import expand_demo

        expand_demo(db, add, device_token)


def seed_sample(db, add, device_token):
    from apps.api.database import digest

    loc = add(
        "location",
        code="SP",
        name="Base Paulista",
        city="São Paulo",
        address_line="Rua A",
    )
    add(
        "location", code="ES", name="Base Vitória", city="Vitória", address_line="Rua B"
    )
    add("location_zone", location_id=loc, name="Garagem", code="G")
    add("person", full_name="Alex Silva", home_location_id=loc)
    reader = add("reader", code="COL01", name="Coletor de teste", location_id=loc)
    db.execute(
        "UPDATE rfid.reader SET api_key_hash=%s WHERE public_id=%s",
        (digest(device_token), reader),
    )
    cat = add("equipment_category", code="MT", name="Medição")
    model = add(
        "equipment_model",
        equipment_category_id=cat,
        manufacturer="Demo",
        model_name="M100",
    )
    kit = add("equipment_kit", code="K01", name="Medição de campo")
    add(
        "equipment_kit_item",
        equipment_kit_id=kit,
        equipment_category_id=cat,
        quantity_required=2,
    )
    for i in range(1, 5):
        if i in (1, 3):
            vehicle = add(
                "vehicle",
                fleet_code=f"V{i}",
                plate=f"ABC1D2{i}",
                brand="Demo",
                model="Van",
                base_location_id=loc,
                current_location_id=loc,
                default_kit_id=kit,
            )
        item = add(
            "equipment",
            equipment_model_id=model,
            asset_tag=f"PAT-{i}",
            name=f"Multímetro {i}",
            home_location_id=loc,
        )
        tag = add("tag", epc=f"E280{i:020d}")
        bind(db, tag, "equipment", item, "")
        if i != 4:
            assign(db, item, vehicle)


if __name__ == "__main__":
    with connect() as db:
        seed(
            db,
            os.environ["RFID_ADMIN_PASSWORD"],
            os.environ["RFID_OTP_SECRET"],
            os.getenv("RFID_DEMO_TOKEN"),
            os.getenv("RFID_DEMO") == "1" or "--demo" in sys.argv,
        )
