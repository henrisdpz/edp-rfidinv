CREATE TABLE inventory_app.stock_policy (
    place_key text NOT NULL,
    category_key text NOT NULL,
    organization text NOT NULL,
    place text NOT NULL,
    category text NOT NULL,
    reorder_point integer NOT NULL CHECK (reorder_point >= safety_stock),
    safety_stock integer NOT NULL CHECK (safety_stock >= 0),
    lead_days integer NOT NULL CHECK (lead_days BETWEEN 1 AND 365),
    PRIMARY KEY(place_key, category_key)
);

CREATE TABLE inventory_app.stock_request (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    asset_id bigint NOT NULL,
    asset_tag text NOT NULL,
    name text NOT NULL,
    place text NOT NULL,
    previous_status text NOT NULL,
    version_id bigint NOT NULL,
    action text NOT NULL CHECK (action IN ('LOSS','RESTORE','WRITE_OFF')),
    reason text NOT NULL,
    requester text NOT NULL,
    requested_at bigint NOT NULL,
    state text DEFAULT 'PENDING' NOT NULL CHECK (state IN ('PENDING','APPROVED','REJECTED','STALE')),
    reviewer text,
    reviewed_at bigint,
    CHECK (reviewer IS NULL OR reviewer <> requester)
);
CREATE UNIQUE INDEX stock_pending_asset ON inventory_app.stock_request(asset_id) WHERE state = 'PENDING';

CREATE TABLE inventory_app.stock_event (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at_time bigint,
    asset_id bigint NOT NULL,
    asset_tag text NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    actor text NOT NULL,
    request_id bigint REFERENCES inventory_app.stock_request(id),
    previous_status text,
    previous_place text,
    previous_key text,
    previous_category text,
    status text NOT NULL,
    place_key text NOT NULL,
    organization text NOT NULL,
    place text NOT NULL,
    category_key text NOT NULL,
    category text NOT NULL,
    vehicle bigint
);
CREATE INDEX stock_event_asset ON inventory_app.stock_event(asset_id, id DESC);
CREATE INDEX stock_event_usage ON inventory_app.stock_event(kind, at_time);
INSERT INTO inventory_app.stock_event(asset_id, asset_tag, name, kind, actor, status,
    place_key, organization, place, category_key, category, vehicle)
SELECT asset_id, asset_tag, name, 'OPENING', 'Sistema', status,
    place_key, organization, place, category_key, category, vehicle FROM inventory_app.stock_units;
