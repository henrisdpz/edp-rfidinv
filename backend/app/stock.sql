CREATE VIEW inventory_app.stock_units AS
SELECT e.inventory_api_id AS asset_id, e.asset_tag, e.name, e.status::text AS status,
       e.organization_id::text || ':' || CASE
           WHEN l.inventory_kind <> 'unassigned' THEN 'site:' || l.inventory_api_id::text
           ELSE 'text:' || lower(trim(coalesce(e.inventory_location, ''))) END AS place_key,
       coalesce(nullif(o.trade_name, ''), o.legal_name) AS organization,
       coalesce(CASE WHEN l.inventory_kind <> 'unassigned' THEN l.name END,
                nullif(trim(e.inventory_location), ''), 'Sem localização') AS place,
       c.equipment_category_id::text AS category_key,
       CASE WHEN c.code = 'INV-UNCLASSIFIED' THEN 'Sem categoria' ELSE c.name END AS category,
       v.inventory_api_id AS vehicle
FROM core.equipment e
JOIN core.organization o ON o.organization_id = e.organization_id
JOIN core.equipment_model m ON m.equipment_model_id = e.equipment_model_id
JOIN core.equipment_category c ON c.equipment_category_id = m.equipment_category_id
LEFT JOIN core.vehicle v ON v.vehicle_id = e.current_vehicle_id AND v.deleted_at IS NULL
LEFT JOIN core.location l ON l.location_id = coalesce(v.current_location_id, v.base_location_id,
    e.current_location_id, e.home_location_id) AND l.deleted_at IS NULL
WHERE e.deleted_at IS NULL;

