from .jobs import DUE, TODAY

UNSEEN = """WITH events AS (
 SELECT r.equipment_id,r.result_status,s.started_at,
 count(*) FILTER (WHERE r.result_status<>'MISSING') OVER (PARTITION BY r.equipment_id ORDER BY s.started_at DESC,s.session_id DESC) seen
 FROM rfid.scan_result r JOIN rfid.scan_session s USING(session_id) WHERE s.ended_at IS NOT NULL
), gaps AS (
 SELECT equipment_id,count(*) streak,min(started_at) since FROM events WHERE seen=0 GROUP BY equipment_id
)
SELECT e.public_id id,e.asset_tag,e.name,e.last_seen_at,g.streak,g.since,
 (g.streak>=coalesce((o.settings->>'missing_sessions')::int,3) OR
 g.since<now()-make_interval(days=>coalesce((o.settings->>'missing_days')::int,30))) suspect
 FROM gaps g JOIN core.equipment e USING(equipment_id) JOIN core.organization o USING(organization_id)
 WHERE e.deleted_at IS NULL AND e.status<>'LOST'"""


REPORTS = {
    "unseen": UNSEEN,
    "compliance": """SELECT s.public_id id,l.public_id site_id,l.name,v.plate,s.session_type,s.ended_at,s.expected_count,s.found_count,
        s.missing_count,s.extra_count,s.unknown_count,s.signed_at,s.is_compliant FROM rfid.scan_session s JOIN core.location l USING(location_id)
        LEFT JOIN core.vehicle v USING(vehicle_id) WHERE ended_at IS NOT NULL ORDER BY ended_at DESC""",
    "divergences": """SELECT r.public_id id,s.public_id session_id,l.public_id site_id,e.asset_tag,r.epc,r.result_status,r.resolution_status,s.ended_at
        FROM rfid.scan_result r JOIN rfid.scan_session s USING(session_id) JOIN core.location l USING(location_id) LEFT JOIN core.equipment e USING(equipment_id)
        WHERE result_status<>'OK' ORDER BY s.ended_at DESC""",
    "due": " UNION ALL ".join(
        f"SELECT public_id id,asset_tag,name,'{kind}' alert_type,{col} due_on FROM core.equipment WHERE deleted_at IS NULL AND {col}<={TODAY}+30"
        for col, kind in DUE.items()
    ),
    "schedule": f"""SELECT i.public_id id,l.public_id site_id,l.name,z.name zone,i.next_due_on,i.next_due_on<{TODAY} overdue
        FROM ops.inventory_schedule i JOIN core.location l USING(location_id)
        LEFT JOIN core.location_zone z ON z.location_zone_id=i.zone_id WHERE i.deleted_at IS NULL ORDER BY i.next_due_on""",
    "kits": """SELECT v.plate,coalesce(m.model_name,c.name) name,i.quantity_required,
        (SELECT count(*) FROM ops.equipment_assignment a JOIN core.equipment e USING(equipment_id)
        JOIN core.equipment_model em USING(equipment_model_id) WHERE a.is_current AND a.vehicle_id=v.vehicle_id
        AND em.equipment_category_id=i.equipment_category_id AND (i.equipment_model_id IS NULL OR em.equipment_model_id=i.equipment_model_id)) assigned
        FROM core.vehicle v JOIN ops.equipment_kit_item i ON i.equipment_kit_id=v.default_kit_id
        JOIN core.equipment_category c ON c.equipment_category_id=i.equipment_category_id
        LEFT JOIN core.equipment_model m ON m.equipment_model_id=i.equipment_model_id
        WHERE v.deleted_at IS NULL AND i.deleted_at IS NULL""",
}
