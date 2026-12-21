import unicodedata
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, Field

from .database import key, one


class Coordinates(BaseModel):
    latitude: float | None = Field(None, ge=-90, le=90)
    longitude: float | None = Field(None, ge=-180, le=180)


SITES = """
SELECT l.public_id id, l.name, p.name location_name,
       COALESCE(l.latitude,p.latitude)::float8 latitude,
       COALESCE(l.longitude,p.longitude)::float8 longitude,
       l.geofence_radius_m,
       CASE WHEN l.latitude IS NOT NULL THEN 'site'
            WHEN p.latitude IS NOT NULL THEN 'location' END source
FROM core.location l LEFT JOIN core.location p
  ON p.location_id=l.parent_location_id AND p.deleted_at IS NULL
WHERE l.deleted_at IS NULL
"""
PLACEMENT = """
FROM core.equipment e
LEFT JOIN core.vehicle v ON v.vehicle_id=e.current_vehicle_id
LEFT JOIN core.location l ON l.location_id=coalesce(v.current_location_id,v.base_location_id,
    e.current_location_id,e.home_location_id) AND l.deleted_at IS NULL
LEFT JOIN core.location p ON p.location_id=l.parent_location_id AND p.deleted_at IS NULL
"""
POINT = "public_id id, latitude::float8 latitude, longitude::float8 longitude, source, place, read_at"


def search(db, query):
    def normalized(text):
        return ''.join(c for c in unicodedata.normalize('NFD',text.casefold()) if not unicodedata.combining(c))

    term = normalized(query.strip())

    def matches(row):
        return term in normalized(' '.join(row.get(k) or '' for k in
            ('name','asset_tag','site','location_name','place','plate')))

    rows=db.execute(f"""SELECT e.public_id equipment_id,e.asset_tag,e.name,e.status,
        l.public_id site_id,l.name site,p.name location_name,
        v.public_id vehicle_id,v.plate,c.public_id category_id,c.name category,r.* {PLACEMENT}
        JOIN core.equipment_model m ON m.equipment_model_id=e.equipment_model_id
        JOIN core.equipment_category c ON c.equipment_category_id=m.equipment_category_id
        LEFT JOIN LATERAL (SELECT {POINT} FROM ops.position_reading
          WHERE equipment_id=e.equipment_id ORDER BY read_at DESC, position_reading_id DESC LIMIT 1) r ON true
        WHERE e.deleted_at IS NULL ORDER BY e.asset_tag""").fetchall()
    return dict(assets=[r for r in rows if matches(r)],
                sites=[r for r in db.execute(SITES+' ORDER BY l.name') if matches(r)])


def history(db, uid: UUID):
    return db.execute(f"""SELECT {POINT} FROM ops.position_reading
        WHERE equipment_id=%s ORDER BY read_at DESC""",(key(db,'equipment',uid),)).fetchall()


def record(db, uid, data, actor):
    lat, lon = data.latitude, data.longitude
    if (lat is None) != (lon is None):
        raise HTTPException(422,'Informe latitude e longitude juntas.')
    location=one(db, """SELECT e.equipment_id,l.name site,p.name parent,
        coalesce(l.latitude,p.latitude) latitude,coalesce(l.longitude,p.longitude) longitude,
        l.latitude IS NOT NULL own """+PLACEMENT+
        " WHERE e.public_id=%s AND e.deleted_at IS NULL FOR UPDATE OF e",uid)
    if not location:
        raise HTTPException(404,'Equipamento indisponível.')
    if lat is None:
        lat,lon=location['latitude'],location['longitude']
        if lat is None:
            raise HTTPException(422,'Cadastre coordenadas na sede ou localização superior, ou use o GPS.')
        source='site' if location['own'] else 'location'
        place=location['site'] if location['own'] else location['parent']
    else:
        source='gps'
        place='GPS do dispositivo'
    return one(db,f"""INSERT INTO ops.position_reading
        (equipment_id,latitude,longitude,source,place,created_by)
        VALUES (%s,%s,%s,%s,%s,%s) RETURNING {POINT}""",
        location['equipment_id'],lat,lon,source,place,actor)
