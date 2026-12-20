"""Authenticated reads use a single connection for the session and the data."""

import time

from fastapi import APIRouter, Cookie, HTTPException, Query

from .models import CatalogEntry, Equipment
from .postgres import PostgresConnection
from .queries import contains, equipment_page, normalize_search, summary


def build_read_router(authenticated_read):
    router = APIRouter(prefix="/api")

    @router.get("/catalog", response_model=list[CatalogEntry])
    def list_catalog(inventory_session: str | None = Cookie(default=None)):
        with authenticated_read(inventory_session) as (connection, _):
            return [dict(row) for row in connection.execute("SELECT * FROM asset_catalog ORDER BY lower(name), id")]

    @router.get("/equipment", response_model=list[Equipment])
    def list_equipment(inventory_session: str | None = Cookie(default=None)):
        with authenticated_read(inventory_session) as (connection, _):
            rows = connection.execute(
                "SELECT id, asset_tag, name, location, status, parent_id, category, manufacturer, site_id, vehicle_id "
                "FROM equipment ORDER BY id DESC"
            )
            return [dict(row) for row in rows]

    @router.get("/equipment/summary")
    def inventory_summary(inventory_session: str | None = Cookie(default=None)):
        with authenticated_read(inventory_session) as (connection, _):
            return summary(connection)

    @router.get("/equipment/page")
    def inventory_page(q: str = Query("", max_length=240), status: str = "", category: str = "",
                       manufacturer: str = "", parent: str = "", location: str = "", vehicle: str = "",
                       limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0),
                       inventory_session: str | None = Cookie(default=None)):
        with authenticated_read(inventory_session) as (connection, _):
            return equipment_page(connection, q=q, status=status, category=category, manufacturer=manufacturer,
                                  parent=parent, location=location, vehicle=vehicle, limit=limit, offset=offset)

    @router.get("/equipment/hierarchy")
    def equipment_hierarchy(inventory_session: str | None = Cookie(default=None)):
        with authenticated_read(inventory_session) as (connection, _):
            if not isinstance(connection, PostgresConnection):
                return []
            return [dict(row) for row in connection.execute("""
                SELECT asset.inventory_api_id AS equipment_id, organization.organization_id,
                       coalesce(organization.trade_name, organization.legal_name) AS organization_name,
                       location.location_id, location.inventory_api_id AS location_api_id,
                       CASE WHEN location.inventory_kind <> 'unassigned' THEN location.name END AS location_name,
                       zone.location_zone_id AS zone_id, zone.name AS zone_name,
                       vehicle.vehicle_id, vehicle.inventory_api_id AS vehicle_api_id,
                       CASE WHEN vehicle.vehicle_id IS NOT NULL
                            THEN coalesce(nullif(vehicle.inventory_name, ''), concat_ws(' ', vehicle.brand, vehicle.model))
                       END AS vehicle_name
                FROM core.equipment AS asset
                JOIN core.organization AS organization ON organization.organization_id = asset.organization_id
                LEFT JOIN core.vehicle AS vehicle ON vehicle.vehicle_id = asset.current_vehicle_id AND vehicle.deleted_at IS NULL
                LEFT JOIN core.location AS location ON location.location_id = coalesce(
                    vehicle.current_location_id, vehicle.base_location_id, asset.current_location_id, asset.home_location_id
                ) AND location.deleted_at IS NULL
                LEFT JOIN core.location_zone AS zone ON zone.location_zone_id = CASE WHEN vehicle.vehicle_id IS NULL
                    THEN asset.inventory_zone_id ELSE vehicle.current_zone_id END
                    AND zone.location_id = location.location_id AND zone.deleted_at IS NULL
                WHERE asset.deleted_at IS NULL
            """)]

    @router.get("/equipment/form-options")
    def equipment_form_options(inventory_session: str | None = Cookie(default=None)):
        with authenticated_read(inventory_session) as (connection, _):
            if not isinstance(connection, PostgresConnection):
                return {"categories": [], "manufacturers": []}
            return {
                "categories": [row["name"] for row in connection.execute("""
                    SELECT DISTINCT name FROM core.equipment_category
                    WHERE deleted_at IS NULL AND is_active AND code <> 'INV-UNCLASSIFIED'
                """)],
                "manufacturers": [row["manufacturer"] for row in connection.execute("""
                    SELECT DISTINCT manufacturer FROM core.equipment_model
                    WHERE deleted_at IS NULL AND is_active AND manufacturer <> ''
                """)],
            }

    @router.get("/equipment/{equipment_id}/details")
    def equipment_details(equipment_id: int, include_family: bool = False, inventory_session: str | None = Cookie(default=None)):
        with authenticated_read(inventory_session) as (connection, _):
            family = {}
            if include_family:
                last = connection.execute("""
                    SELECT at_time FROM stock_last WHERE asset_id = ? AND status = 'IN_STOCK'
                """, (equipment_id,)).fetchone()
                family["stock_days"] = (max(0, (int(time.time()) - last["at_time"]) // 86400)
                                        if last and last["at_time"] is not None else None)
                relatives = connection.execute("""
                    SELECT * FROM equipment WHERE parent_id = ?
                    OR id = (SELECT parent_id FROM equipment WHERE id = ?) ORDER BY id DESC
                """, (equipment_id, equipment_id))
                family["children"] = []
                family["parent"] = None
                for relative in relatives:
                    if relative["parent_id"] == equipment_id:
                        family["children"].append(dict(relative))
                    else:
                        family["parent"] = dict(relative)
            if not isinstance(connection, PostgresConnection):
                if not connection.execute("SELECT 1 FROM equipment WHERE id = ?", (equipment_id,)).fetchone():
                    raise HTTPException(404, "Equipamento não encontrado.")
                return family

            row = connection.execute("""
                SELECT coalesce(nullif(organization.trade_name, ''), organization.legal_name) AS organization,
                       model.model_name, model.part_number, coalesce(tag.epc, binding.epc) AS epc,
                       asset.serial_number, asset.description, asset.condition, asset.is_critical, asset.notes,
                       supplier.name AS supplier
                FROM core.equipment AS asset
                JOIN core.organization AS organization ON organization.organization_id = asset.organization_id
                JOIN core.equipment_model AS model ON model.equipment_model_id = asset.equipment_model_id
                LEFT JOIN core.supplier AS supplier ON supplier.supplier_id = asset.supplier_id
                    AND supplier.organization_id = asset.organization_id AND supplier.deleted_at IS NULL
                LEFT JOIN rfid.tag AS tag ON tag.tag_id = asset.current_tag_id
                    AND tag.organization_id = asset.organization_id AND tag.deleted_at IS NULL
                LEFT JOIN LATERAL (
                    SELECT linked.epc
                    FROM rfid.tag_binding AS relation
                    JOIN rfid.tag AS linked ON linked.tag_id = relation.tag_id
                    WHERE relation.equipment_id = asset.equipment_id AND relation.is_current
                        AND linked.organization_id = asset.organization_id AND linked.deleted_at IS NULL
                    ORDER BY relation.is_primary DESC, relation.bound_at DESC, relation.tag_binding_id DESC
                    LIMIT 1
                ) AS binding ON tag.tag_id IS NULL
                WHERE asset.inventory_api_id = ? AND asset.deleted_at IS NULL
            """, (equipment_id,)).fetchone()
            if row is None:
                raise HTTPException(404, "Equipamento não encontrado.")
            return {**dict(row), **family}

    @router.get("/geolocation/search")
    def search_positions(q: str = Query(default="", max_length=120), inventory_session: str | None = Cookie(default=None)):
        term = normalize_search(q.strip())
        with authenticated_read(inventory_session) as (connection, _):
            args = (term,) if term else ()
            asset_text = (
                "latest.asset_tag || ' ' || latest.name || ' ' || coalesce(latest.place, '') || ' ' || "
                "coalesce(site.name, '') || ' ' || coalesce(area.name, '')"
            )
            site_text = "site.name || ' ' || coalesce(area.name, '')"
            assets = connection.execute(f"""
                SELECT latest.*, site.name AS site_name, area.name AS location_name
                FROM equipment_latest_position AS latest
                LEFT JOIN asset_catalog AS site ON site.id = latest.site_id
                LEFT JOIN asset_catalog AS area ON area.id = site.parent_id
                {"WHERE " + contains(connection, asset_text) if term else ""}
                ORDER BY lower(latest.name), latest.equipment_id
            """, args)
            sites = connection.execute(f"""
                SELECT site.id, site.name, coalesce(area.name, '') AS location_name,
                       COALESCE(site.latitude, area.latitude) AS latitude,
                       COALESCE(site.longitude, area.longitude) AS longitude,
                       CASE WHEN site.latitude IS NOT NULL THEN 'site'
                            WHEN area.latitude IS NOT NULL THEN 'location' END AS source
                FROM asset_catalog AS site
                LEFT JOIN asset_catalog AS area ON area.id = site.parent_id
                WHERE site.kind = 'site' {"AND " + contains(connection, site_text) if term else ""}
                ORDER BY lower(site.name), site.id
            """, args)
            return {"assets": [dict(row) for row in assets], "sites": [dict(row) for row in sites]}

    @router.get("/geolocation/assets/{equipment_id}/history")
    def position_history(equipment_id: int, inventory_session: str | None = Cookie(default=None)):
        with authenticated_read(inventory_session) as (connection, _):
            if not connection.execute("SELECT 1 FROM equipment WHERE id = ?", (equipment_id,)).fetchone():
                raise HTTPException(404, "Ativo não encontrado.")
            return [dict(row) for row in connection.execute("""
                SELECT * FROM equipment_position WHERE equipment_id = ? ORDER BY read_at DESC, id DESC
            """, (equipment_id,))]

    return router
