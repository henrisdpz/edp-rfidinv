CREATE VIEW stock_units AS
SELECT e.id AS asset_id, e.asset_tag, e.name, e.status,
       CASE WHEN site.id IS NOT NULL THEN 'site:' || site.id
            ELSE 'text:' || lower(trim(e.location)) END AS place_key,
       '' AS organization, coalesce(site.name, nullif(trim(e.location), ''), 'Sem localização') AS place,
       lower(trim(e.category)) AS category_key, coalesce(nullif(trim(e.category), ''), 'Sem categoria') AS category,
       e.vehicle_id AS vehicle
FROM equipment e
LEFT JOIN asset_catalog v ON v.id = e.vehicle_id
LEFT JOIN asset_catalog site ON site.id = coalesce(v.parent_id, e.site_id);

CREATE VIEW stock_last AS
SELECT * FROM stock_event e WHERE e.id = (SELECT max(id) FROM stock_event WHERE asset_id = e.asset_id);
