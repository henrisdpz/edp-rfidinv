CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS rfid;
CREATE SCHEMA IF NOT EXISTS ops;
CREATE SCHEMA IF NOT EXISTS audit;

--DOMAINs
DO $$ BEGIN
    CREATE DOMAIN core.country_code AS char(2) CHECK (VALUE ~ '^[A-Z]{2}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN core.latitude AS numeric(9,6) CHECK (VALUE BETWEEN -90 AND 90);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN core.longitude AS numeric(9,6) CHECK (VALUE BETWEEN -180 AND 180);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN core.email AS text CHECK (VALUE ~* '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN core.phone AS text CHECK (VALUE ~ '^[+]?[0-9 ()-]{7,20}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN core.postal_code AS text CHECK (VALUE ~ '^[0-9A-Za-z -]{3,12}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN core.plate AS text CHECK (VALUE ~ '^[A-Z0-9]{5,8}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN rfid.epc_hex AS text CHECK (VALUE ~ '^[0-9A-F]{8,64}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN rfid.tid_hex AS text CHECK (VALUE ~ '^[0-9A-F]{16,48}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN rfid.rssi_dbm AS numeric(5,1) CHECK (VALUE BETWEEN -120 AND 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE DOMAIN rfid.power_dbm AS numeric(4,1) CHECK (VALUE BETWEEN 0 AND 36);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

--ENUMs
DO $$ BEGIN
    CREATE TYPE core.location_type AS ENUM ('HEADQUARTERS', 'BRANCH', 'WAREHOUSE', 'DISTRIBUTION_CENTER', 'GARAGE', 'YARD', 'WORKSHOP', 'CUSTOMER_SITE', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE core.zone_type AS ENUM ('DOCK', 'STORAGE', 'PARKING', 'GATE', 'WORKSHOP', 'OFFICE','LABORATORY', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE core.vehicle_category AS ENUM ('LIGHT_DUTY_VEHICLE','MEDIUM_DUTY_VEHICLE','HEAVY_DUTY_VEHICLE', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE core.vehicle_status AS ENUM ('ACTIVE', 'INACTIVE', 'IN_MAINTENANCE', 'RESERVED', 'SOLD', 'SCRAPPED', 'STOLEN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE core.ownership_type AS ENUM ('OWNED', 'LEASED', 'RENTED', 'THIRD_PARTY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE core.compartment_type AS ENUM ('CABIN', 'TRUNK', 'CARGO_BOX', 'TOOLBOX', 'ROOF_RACK', 'SIDE_BAY', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE core.equipment_status AS ENUM ('IN_STOCK', 'ASSIGNED', 'IN_TRANSIT', 'IN_MAINTENANCE', 'LOANED', 'QUARANTINE', 'LOST', 'DISCARDED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE core.equipment_condition AS ENUM ('NEW', 'GOOD', 'FAIR', 'POOR', 'DAMAGED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE core.user_role AS ENUM ('ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR', 'VIEWER', 'SERVICE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.tag_status AS ENUM ('NEW', 'ENCODED', 'ACTIVE', 'DAMAGED', 'LOST', 'RETIRED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.binding_entity AS ENUM ('EQUIPMENT', 'VEHICLE', 'PERSON', 'LOCATION');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.reader_type AS ENUM ('FIXED_PORTAL', 'FIXED_SINGLE_ANTENNA', 'HANDHELD', 'VEHICLE_MOUNTED', 'DESKTOP_ENCODER', 'GATEWAY_BLE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.reader_status AS ENUM ('ONLINE', 'OFFLINE', 'DEGRADED', 'MAINTENANCE', 'DECOMMISSIONED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.read_direction AS ENUM ('IN', 'OUT', 'UNKNOWN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.read_source AS ENUM ('FIXED_READER', 'HANDHELD', 'MOBILE_APP', 'IMPORT', 'SIMULATOR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.session_type AS ENUM ('VEHICLE_CHECK_OUT', 'VEHICLE_CHECK_IN', 'VEHICLE_AUDIT', 'LOCATION_INVENTORY', 'SPOT_CHECK', 'PORTAL_PASS');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.session_status AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'COMPLETED_WITH_DIVERGENCE', 'CANCELLED', 'EXPIRED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.result_status AS ENUM ('OK', 'MISSING', 'EXTRA', 'UNKNOWN_TAG', 'WRONG_VEHICLE', 'INACTIVE_TAG', 'DAMAGED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE rfid.resolution_status AS ENUM ('PENDING', 'ACKNOWLEDGED', 'RESOLVED', 'IGNORED', 'ESCALATED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE ops.movement_type AS ENUM ('LOAD', 'UNLOAD', 'CHECK_IN', 'CHECK_OUT', 'TRANSFER_VEHICLE', 'TRANSFER_LOCATION', 'LOSS', 'FOUND', 'MAINTENANCE_OUT', 'MAINTENANCE_IN', 'DISPOSAL', 'ADJUSTMENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE ops.detection_method AS ENUM ('RFID_PORTAL', 'RFID_HANDHELD', 'MANUAL', 'BARCODE', 'SYSTEM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE ops.assignment_type AS ENUM ('BASE', 'TEMPORARY', 'TRANSFER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE ops.alert_type AS ENUM ('EQUIPMENT_MISSING', 'UNAUTHORIZED_EXIT', 'UNKNOWN_TAG_DETECTED', 'WRONG_VEHICLE', 'KIT_INCOMPLETE', 'READER_OFFLINE', 'LOW_READ_RATE', 'TAG_DUPLICATED', 'CALIBRATION_DUE', 'MAINTENANCE_DUE', 'WARRANTY_EXPIRING', 'GEOFENCE_VIOLATION');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE ops.alert_severity AS ENUM ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE ops.alert_status AS ENUM ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE ops.maintenance_type AS ENUM ('PREVENTIVE', 'CORRECTIVE', 'CALIBRATION', 'INSPECTION', 'UPGRADE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE ops.maintenance_status AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'OVERDUE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    CREATE TYPE audit.action_type AS ENUM ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

--CORE TABLES
CREATE TABLE IF NOT EXISTS core.organization (
    organization_id bigint GENERATED ALWAYS AS IDENTITY,
    public_id uuid DEFAULT gen_random_uuid() NOT NULL,
    legal_name text NOT NULL,
    trade_name text,
    tax_id text,
    country core.country_code DEFAULT 'BR' NOT NULL,
    timezone text DEFAULT 'America/Sao_Paulo' NOT NULL,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_organization PRIMARY KEY (organization_id)
);

CREATE TABLE IF NOT EXISTS core.supplier (
    supplier_id bigint GENERATED ALWAYS AS IDENTITY,
    organization_id bigint NOT NULL,
    name text NOT NULL,
    tax_id text,
    contact_name text,
    email core.email,
    phone core.phone,
    website text,
    is_active boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_supplier PRIMARY KEY (supplier_id)
);

CREATE TABLE IF NOT EXISTS core.location (
    location_id bigint GENERATED ALWAYS AS IDENTITY,
    public_id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id bigint NOT NULL,
    parent_location_id bigint,
    code text NOT NULL,
    name text NOT NULL,
    type core.location_type DEFAULT 'BRANCH' NOT NULL,
    address_line text NOT NULL,
    number text,
    complement text,
    district text,
    postal_code core.postal_code,
    city text NOT NULL,
    state_province text,
    country core.country_code DEFAULT 'BR' NOT NULL,
    latitude core.latitude,
    longitude core.longitude,
    geofence_radius_m integer,
    timezone text DEFAULT 'America/Sao_Paulo' NOT NULL,
    phone core.phone,
    email core.email,
    manager_person_id bigint,
    cost_center text,
    operating_hours jsonb,
    opened_on date,
    closed_on date,
    is_active boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_location PRIMARY KEY (location_id)
);

CREATE TABLE IF NOT EXISTS core.location_zone (
    location_zone_id bigint GENERATED ALWAYS AS IDENTITY,
    location_id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    zone_type core.zone_type DEFAULT 'OTHER' NOT NULL,
    has_rfid_coverage boolean DEFAULT false NOT NULL,
    capacity_vehicles integer,
    is_active boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_location_zone PRIMARY KEY (location_zone_id)
);

CREATE TABLE IF NOT EXISTS core.vehicle (
    vehicle_id bigint GENERATED ALWAYS AS IDENTITY,
    public_id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id bigint NOT NULL,
    fleet_code text NOT NULL,
    plate core.plate NOT NULL,
    renavam text,
    chassis_vin text,
    brand text NOT NULL,
    model text NOT NULL,
    year_manufacture smallint,
    year_model smallint,
    color text,
    category core.vehicle_category DEFAULT 'MEDIUM_DUTY_VEHICLE' NOT NULL,
    ownership_type core.ownership_type DEFAULT 'OWNED' NOT NULL,
    status core.vehicle_status DEFAULT 'ACTIVE' NOT NULL,
    base_location_id bigint NOT NULL,
    current_location_id bigint,
    current_zone_id bigint,
    default_kit_id bigint,
    default_driver_id bigint,
    capacity_kg numeric(10,2),
    capacity_m3 numeric(8,2),
    seats smallint,
    odometer_km numeric(10,1),
    odometer_updated_at timestamptz,
    last_latitude core.latitude,
    last_longitude core.longitude,
    last_position_at timestamptz,
    telematics_device_id text,
    insurance_policy_number text,
    insurance_expires_on date,
    licensing_expires_on date,
    acquired_on date,
    acquisition_cost numeric(14,2),
    currency char(3) DEFAULT 'BRL' NOT NULL,
    sold_on date,
    is_active boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_vehicle PRIMARY KEY (vehicle_id)
);

CREATE TABLE IF NOT EXISTS core.equipment_category (
    equipment_category_id bigint GENERATED ALWAYS AS IDENTITY,
    organization_id bigint NOT NULL,
    parent_category_id bigint,
    code text NOT NULL,
    name text NOT NULL,
    description text,
    is_critical boolean DEFAULT false NOT NULL,
    requires_calibration boolean DEFAULT false NOT NULL,
    calibration_interval_days integer,
    maintenance_interval_days integer,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_equipment_category PRIMARY KEY (equipment_category_id)
);

CREATE TABLE IF NOT EXISTS core.equipment_model (
    equipment_model_id bigint GENERATED ALWAYS AS IDENTITY,
    organization_id bigint NOT NULL,
    equipment_category_id bigint NOT NULL,
    manufacturer text NOT NULL,
    model_name text NOT NULL,
    part_number text,
    description text,
    specs jsonb DEFAULT '{}'::jsonb NOT NULL,
    weight_kg numeric(8,3),
    length_mm integer,
    width_mm integer,
    height_mm integer,
    unit_cost numeric(14,2),
    currency char(3) DEFAULT 'BRL' NOT NULL,
    datasheet_url text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_equipment_model PRIMARY KEY (equipment_model_id)
);

CREATE TABLE IF NOT EXISTS core.equipment (
    equipment_id bigint GENERATED ALWAYS AS IDENTITY,
    public_id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id bigint NOT NULL,
    equipment_model_id bigint NOT NULL,
    asset_tag text NOT NULL,
    serial_number text,
    name text NOT NULL,
    description text,
    status core.equipment_status DEFAULT 'IN_STOCK' NOT NULL,
    condition core.equipment_condition DEFAULT 'NEW' NOT NULL,
    is_critical boolean DEFAULT false NOT NULL,
    home_location_id bigint NOT NULL,
    current_location_id bigint,
    current_vehicle_id bigint,
    current_compartment_id bigint,
    custodian_person_id bigint,
    current_tag_id bigint,
    supplier_id bigint,
    acquired_on date,
    acquisition_cost numeric(14,2),
    currency char(3) DEFAULT 'BRL' NOT NULL,
    invoice_number text,
    warranty_expires_on date,
    last_inspection_at timestamptz,
    next_calibration_due_on date,
    next_maintenance_due_on date,
    last_seen_at timestamptz,
    last_seen_reader_id bigint,
    last_seen_location_id bigint,
    last_seen_vehicle_id bigint,
    disposed_on date,
    disposal_reason text,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_equipment PRIMARY KEY (equipment_id)
);

CREATE TABLE IF NOT EXISTS rfid.tag (
    tag_id bigint GENERATED ALWAYS AS IDENTITY,
    organization_id bigint NOT NULL,
    epc rfid.epc_hex NOT NULL,
    tid rfid.tid_hex,
    manufacturer text,
    chip_model text,
    memory_user_bits integer,
    printed_code text,
    lot_number text,
    status rfid.tag_status DEFAULT 'NEW' NOT NULL,
    is_locked boolean DEFAULT false NOT NULL,
    access_password_enc bytea,
    kill_password_enc bytea,
    encoded_at timestamptz,
    activated_at timestamptz,
    retired_at timestamptz,
    retired_reason text,
    battery_pct smallint,
    last_seen_at timestamptz,
    last_seen_reader_id bigint,
    last_rssi_dbm rfid.rssi_dbm,
    read_count_total bigint DEFAULT 0 NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_tag PRIMARY KEY (tag_id)
);

CREATE TABLE IF NOT EXISTS rfid.tag_binding (
    tag_binding_id bigint GENERATED ALWAYS AS IDENTITY,
    tag_id bigint NOT NULL,
    entity_type rfid.binding_entity DEFAULT 'EQUIPMENT' NOT NULL,
    equipment_id bigint,
    vehicle_id bigint,
    person_id bigint,
    location_id bigint,
    is_primary boolean DEFAULT true NOT NULL,
    bound_at timestamptz DEFAULT now() NOT NULL,
    unbound_at timestamptz,
    unbind_reason text,
    is_current boolean GENERATED ALWAYS AS (unbound_at IS NULL) STORED,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    CONSTRAINT pk_tag_binding PRIMARY KEY (tag_binding_id)
);

CREATE TABLE IF NOT EXISTS rfid.reader (
    reader_id bigint GENERATED ALWAYS AS IDENTITY,
    organization_id bigint NOT NULL,
    location_id bigint NOT NULL,
    zone_id bigint,
    vehicle_id bigint,
    supplier_id bigint,
    code text NOT NULL,
    name text NOT NULL,
    reader_type rfid.reader_type DEFAULT 'FIXED_PORTAL' NOT NULL,
    manufacturer text,
    model text,
    serial_number text,
    mac_address macaddr,
    ip_address inet,
    hostname text,
    port integer CONSTRAINT ck_reader_port CHECK (port BETWEEN 1 AND 65535),
    firmware_version text,
    antenna_count smallint DEFAULT 1 NOT NULL,
    max_tx_power_dbm rfid.power_dbm,
    default_direction rfid.read_direction DEFAULT 'UNKNOWN' NOT NULL,
    status rfid.reader_status DEFAULT 'OFFLINE' NOT NULL,
    last_heartbeat_at timestamptz,
    last_ip inet,
    api_key_hash text,
    config jsonb DEFAULT '{}'::jsonb NOT NULL,
    installed_on date,
    warranty_expires_on date,
    is_active boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_reader PRIMARY KEY (reader_id)
);

CREATE TABLE IF NOT EXISTS rfid.antenna (
    antenna_id bigint GENERATED ALWAYS AS IDENTITY,
    reader_id bigint NOT NULL,
    port_number smallint NOT NULL,
    name text,
    zone_id bigint,
    gain_dbi numeric(4,1),
    tx_power_dbm rfid.power_dbm,
    rx_sensitivity_dbm numeric(5,1),
    beam_angle_deg smallint,
    mounting_position text,
    mounting_height_cm integer,
    azimuth_deg smallint CONSTRAINT ck_antenna_azimuth_deg CHECK (azimuth_deg BETWEEN 0 AND 359),
    tilt_deg smallint,
    cable_loss_db numeric(4,1),
    is_enabled boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_antenna PRIMARY KEY (antenna_id)
);

CREATE TABLE IF NOT EXISTS rfid.scan_session (
    session_id bigint GENERATED ALWAYS AS IDENTITY,
    public_id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id bigint NOT NULL,
    session_type rfid.session_type NOT NULL,
    status rfid.session_status DEFAULT 'OPEN' NOT NULL,
    vehicle_id bigint,
    location_id bigint NOT NULL,
    zone_id bigint,
    reader_id bigint,
    operator_person_id bigint,
    driver_person_id bigint,
    equipment_kit_id bigint,
    started_at timestamptz DEFAULT now() NOT NULL,
    ended_at timestamptz,
    expected_count integer DEFAULT 0 NOT NULL,
    found_count integer DEFAULT 0 NOT NULL,
    missing_count integer DEFAULT 0 NOT NULL,
    extra_count integer DEFAULT 0 NOT NULL,
    unknown_count integer DEFAULT 0 NOT NULL,
    is_compliant boolean,
    odometer_km numeric(10,1),
    latitude core.latitude,
    longitude core.longitude,
    device_id text,
    app_version text,
    client_session_uuid uuid,
    signed_by_person_id bigint,
    signed_at timestamptz,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    CONSTRAINT pk_scan_session PRIMARY KEY (session_id)
);

CREATE TABLE IF NOT EXISTS rfid.scan_result (
    scan_result_id bigint GENERATED ALWAYS AS IDENTITY,
    session_id bigint NOT NULL,
    result_status rfid.result_status NOT NULL,
    equipment_id bigint,
    tag_id bigint,
    epc rfid.epc_hex,
    expected_vehicle_id bigint,
    found_vehicle_id bigint,
    antenna_id bigint,
    first_read_at timestamptz,
    last_read_at timestamptz,
    read_count integer DEFAULT 0 NOT NULL,
    max_rssi_dbm rfid.rssi_dbm,
    avg_rssi_dbm numeric(5,1),
    resolution_status rfid.resolution_status DEFAULT 'PENDING' NOT NULL,
    resolved_by bigint,
    resolved_at timestamptz,
    resolution_note text,
    alert_id bigint,
    created_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT pk_scan_result PRIMARY KEY (scan_result_id)
);

CREATE TABLE IF NOT EXISTS ops.equipment_kit (
    equipment_kit_id bigint GENERATED ALWAYS AS IDENTITY,
    organization_id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text,
    vehicle_category core.vehicle_category,
    version integer DEFAULT 1 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_equipment_kit PRIMARY KEY (equipment_kit_id)
);

CREATE TABLE IF NOT EXISTS ops.equipment_kit_item (
    equipment_kit_item_id bigint GENERATED ALWAYS AS IDENTITY,
    equipment_kit_id bigint NOT NULL,
    equipment_category_id bigint NOT NULL,
    equipment_model_id bigint,
    quantity_required smallint DEFAULT 1 NOT NULL CONSTRAINT ck_equipment_kit_item_quantity_required CHECK (quantity_required > 0),
    is_mandatory boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT pk_equipment_kit_item PRIMARY KEY (equipment_kit_item_id)
);

CREATE TABLE IF NOT EXISTS ops.vehicle_location_assignment (
    vehicle_location_assignment_id bigint GENERATED ALWAYS AS IDENTITY,
    vehicle_id bigint NOT NULL,
    location_id bigint NOT NULL,
    assignment_type ops.assignment_type DEFAULT 'BASE' NOT NULL,
    valid_from timestamptz DEFAULT now() NOT NULL,
    valid_to timestamptz,
    reason text,
    document_number text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    CONSTRAINT pk_vehicle_location_assignment PRIMARY KEY (vehicle_location_assignment_id)
);

CREATE TABLE IF NOT EXISTS ops.equipment_assignment (
    equipment_assignment_id bigint GENERATED ALWAYS AS IDENTITY,
    equipment_id bigint NOT NULL,
    vehicle_id bigint NOT NULL,
    compartment_id bigint,
    assigned_at timestamptz DEFAULT now() NOT NULL,
    unassigned_at timestamptz,
    assigned_by_person_id bigint,
    reason text,
    source_session_id bigint,
    is_current boolean GENERATED ALWAYS AS (unassigned_at IS NULL) STORED,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    CONSTRAINT pk_equipment_assignment PRIMARY KEY (equipment_assignment_id)
);

CREATE TABLE IF NOT EXISTS ops.alert (
    alert_id bigint GENERATED ALWAYS AS IDENTITY,
    organization_id bigint NOT NULL,
    alert_type ops.alert_type NOT NULL,
    severity ops.alert_severity DEFAULT 'MEDIUM' NOT NULL,
    status ops.alert_status DEFAULT 'OPEN' NOT NULL,
    title text NOT NULL,
    message text,
    equipment_id bigint,
    vehicle_id bigint,
    location_id bigint,
    reader_id bigint,
    tag_id bigint,
    session_id bigint,
    dedup_key text,
    occurrence_count integer DEFAULT 1 NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    raised_at timestamptz DEFAULT now() NOT NULL,
    due_at timestamptz,
    notified_at timestamptz,
    acknowledged_by bigint,
    acknowledged_at timestamptz,
    resolved_by bigint,
    resolved_at timestamptz,
    resolution_note text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    CONSTRAINT pk_alert PRIMARY KEY (alert_id)
);

CREATE TABLE IF NOT EXISTS ops.maintenance_order (
    maintenance_order_id bigint GENERATED ALWAYS AS IDENTITY,
    organization_id bigint NOT NULL,
    order_number text NOT NULL,
    maintenance_type ops.maintenance_type NOT NULL,
    status ops.maintenance_status DEFAULT 'SCHEDULED' NOT NULL,
    equipment_id bigint,
    vehicle_id bigint,
    reader_id bigint,
    supplier_id bigint,
    technician_person_id bigint,
    opened_at timestamptz DEFAULT now() NOT NULL,
    scheduled_for date,
    started_at timestamptz,
    completed_at timestamptz,
    description text,
    findings text,
    cost_parts numeric(14,2),
    cost_labor numeric(14,2),
    currency char(3) DEFAULT 'BRL' NOT NULL,
    certificate_number text,
    next_due_on date,
    odometer_km numeric(10,1),
    attachments jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    CONSTRAINT pk_maintenance_order PRIMARY KEY (maintenance_order_id)
);

CREATE TABLE IF NOT EXISTS audit.audit_log (
    audit_id bigint GENERATED ALWAYS AS IDENTITY,
    changed_at timestamptz DEFAULT now() NOT NULL,
    table_schema text NOT NULL,
    table_name text NOT NULL,
    record_pk text NOT NULL,
    action audit.action_type NOT NULL,
    old_data jsonb,
    new_data jsonb,
    changed_columns text[],
    changed_by bigint,
    request_id uuid,
    client_ip inet,
    application_name text,
    CONSTRAINT pk_audit_log PRIMARY KEY (audit_id)
);

DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.supplier'::regclass AND conname = 'fk_supplier_organization_id'
    ) THEN
        ALTER TABLE core.supplier ADD CONSTRAINT fk_supplier_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.location'::regclass AND conname = 'fk_location_organization_id'
    ) THEN
        ALTER TABLE core.location ADD CONSTRAINT fk_location_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.location'::regclass AND conname = 'fk_location_parent_location_id'
    ) THEN
        ALTER TABLE core.location ADD CONSTRAINT fk_location_parent_location_id FOREIGN KEY (parent_location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.location_zone'::regclass AND conname = 'fk_location_zone_location_id'
    ) THEN
        ALTER TABLE core.location_zone ADD CONSTRAINT fk_location_zone_location_id FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'fk_vehicle_organization_id'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT fk_vehicle_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'fk_vehicle_base_location_id'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT fk_vehicle_base_location_id FOREIGN KEY (base_location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'fk_vehicle_current_location_id'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT fk_vehicle_current_location_id FOREIGN KEY (current_location_id) REFERENCES core.location (location_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'fk_vehicle_current_zone_id'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT fk_vehicle_current_zone_id FOREIGN KEY (current_zone_id) REFERENCES core.location_zone (location_zone_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'fk_vehicle_default_kit_id'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT fk_vehicle_default_kit_id FOREIGN KEY (default_kit_id) REFERENCES ops.equipment_kit (equipment_kit_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment_category'::regclass AND conname = 'fk_equipment_category_organization_id'
    ) THEN
        ALTER TABLE core.equipment_category ADD CONSTRAINT fk_equipment_category_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment_category'::regclass AND conname = 'fk_equipment_category_parent_category_id'
    ) THEN
        ALTER TABLE core.equipment_category ADD CONSTRAINT fk_equipment_category_parent_category_id FOREIGN KEY (parent_category_id) REFERENCES core.equipment_category (equipment_category_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment_model'::regclass AND conname = 'fk_equipment_model_organization_id'
    ) THEN
        ALTER TABLE core.equipment_model ADD CONSTRAINT fk_equipment_model_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment_model'::regclass AND conname = 'fk_equipment_model_equipment_category_id'
    ) THEN
        ALTER TABLE core.equipment_model ADD CONSTRAINT fk_equipment_model_equipment_category_id FOREIGN KEY (equipment_category_id) REFERENCES core.equipment_category (equipment_category_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_organization_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_equipment_model_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_equipment_model_id FOREIGN KEY (equipment_model_id) REFERENCES core.equipment_model (equipment_model_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_home_location_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_home_location_id FOREIGN KEY (home_location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_current_location_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_current_location_id FOREIGN KEY (current_location_id) REFERENCES core.location (location_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_current_vehicle_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_current_vehicle_id FOREIGN KEY (current_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_current_tag_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_current_tag_id FOREIGN KEY (current_tag_id) REFERENCES rfid.tag (tag_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_supplier_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_supplier_id FOREIGN KEY (supplier_id) REFERENCES core.supplier (supplier_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_last_seen_reader_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_last_seen_reader_id FOREIGN KEY (last_seen_reader_id) REFERENCES rfid.reader (reader_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_last_seen_location_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_last_seen_location_id FOREIGN KEY (last_seen_location_id) REFERENCES core.location (location_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'fk_equipment_last_seen_vehicle_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT fk_equipment_last_seen_vehicle_id FOREIGN KEY (last_seen_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag'::regclass AND conname = 'fk_tag_organization_id'
    ) THEN
        ALTER TABLE rfid.tag ADD CONSTRAINT fk_tag_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag'::regclass AND conname = 'fk_tag_last_seen_reader_id'
    ) THEN
        ALTER TABLE rfid.tag ADD CONSTRAINT fk_tag_last_seen_reader_id FOREIGN KEY (last_seen_reader_id) REFERENCES rfid.reader (reader_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag_binding'::regclass AND conname = 'fk_tag_binding_tag_id'
    ) THEN
        ALTER TABLE rfid.tag_binding ADD CONSTRAINT fk_tag_binding_tag_id FOREIGN KEY (tag_id) REFERENCES rfid.tag (tag_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag_binding'::regclass AND conname = 'fk_tag_binding_equipment_id'
    ) THEN
        ALTER TABLE rfid.tag_binding ADD CONSTRAINT fk_tag_binding_equipment_id FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag_binding'::regclass AND conname = 'fk_tag_binding_vehicle_id'
    ) THEN
        ALTER TABLE rfid.tag_binding ADD CONSTRAINT fk_tag_binding_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag_binding'::regclass AND conname = 'fk_tag_binding_location_id'
    ) THEN
        ALTER TABLE rfid.tag_binding ADD CONSTRAINT fk_tag_binding_location_id FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.reader'::regclass AND conname = 'fk_reader_organization_id'
    ) THEN
        ALTER TABLE rfid.reader ADD CONSTRAINT fk_reader_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.reader'::regclass AND conname = 'fk_reader_location_id'
    ) THEN
        ALTER TABLE rfid.reader ADD CONSTRAINT fk_reader_location_id FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.reader'::regclass AND conname = 'fk_reader_zone_id'
    ) THEN
        ALTER TABLE rfid.reader ADD CONSTRAINT fk_reader_zone_id FOREIGN KEY (zone_id) REFERENCES core.location_zone (location_zone_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.reader'::regclass AND conname = 'fk_reader_vehicle_id'
    ) THEN
        ALTER TABLE rfid.reader ADD CONSTRAINT fk_reader_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.reader'::regclass AND conname = 'fk_reader_supplier_id'
    ) THEN
        ALTER TABLE rfid.reader ADD CONSTRAINT fk_reader_supplier_id FOREIGN KEY (supplier_id) REFERENCES core.supplier (supplier_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.antenna'::regclass AND conname = 'fk_antenna_reader_id'
    ) THEN
        ALTER TABLE rfid.antenna ADD CONSTRAINT fk_antenna_reader_id FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE CASCADE;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.antenna'::regclass AND conname = 'fk_antenna_zone_id'
    ) THEN
        ALTER TABLE rfid.antenna ADD CONSTRAINT fk_antenna_zone_id FOREIGN KEY (zone_id) REFERENCES core.location_zone (location_zone_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'fk_scan_session_organization_id'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT fk_scan_session_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'fk_scan_session_vehicle_id'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT fk_scan_session_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'fk_scan_session_location_id'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT fk_scan_session_location_id FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'fk_scan_session_zone_id'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT fk_scan_session_zone_id FOREIGN KEY (zone_id) REFERENCES core.location_zone (location_zone_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'fk_scan_session_reader_id'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT fk_scan_session_reader_id FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'fk_scan_session_equipment_kit_id'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT fk_scan_session_equipment_kit_id FOREIGN KEY (equipment_kit_id) REFERENCES ops.equipment_kit (equipment_kit_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_result'::regclass AND conname = 'fk_scan_result_session_id'
    ) THEN
        ALTER TABLE rfid.scan_result ADD CONSTRAINT fk_scan_result_session_id FOREIGN KEY (session_id) REFERENCES rfid.scan_session (session_id) ON DELETE CASCADE;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_result'::regclass AND conname = 'fk_scan_result_equipment_id'
    ) THEN
        ALTER TABLE rfid.scan_result ADD CONSTRAINT fk_scan_result_equipment_id FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_result'::regclass AND conname = 'fk_scan_result_tag_id'
    ) THEN
        ALTER TABLE rfid.scan_result ADD CONSTRAINT fk_scan_result_tag_id FOREIGN KEY (tag_id) REFERENCES rfid.tag (tag_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_result'::regclass AND conname = 'fk_scan_result_expected_vehicle_id'
    ) THEN
        ALTER TABLE rfid.scan_result ADD CONSTRAINT fk_scan_result_expected_vehicle_id FOREIGN KEY (expected_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_result'::regclass AND conname = 'fk_scan_result_found_vehicle_id'
    ) THEN
        ALTER TABLE rfid.scan_result ADD CONSTRAINT fk_scan_result_found_vehicle_id FOREIGN KEY (found_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_result'::regclass AND conname = 'fk_scan_result_antenna_id'
    ) THEN
        ALTER TABLE rfid.scan_result ADD CONSTRAINT fk_scan_result_antenna_id FOREIGN KEY (antenna_id) REFERENCES rfid.antenna (antenna_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_result'::regclass AND conname = 'fk_scan_result_alert_id'
    ) THEN
        ALTER TABLE rfid.scan_result ADD CONSTRAINT fk_scan_result_alert_id FOREIGN KEY (alert_id) REFERENCES ops.alert (alert_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.equipment_kit'::regclass AND conname = 'fk_equipment_kit_organization_id'
    ) THEN
        ALTER TABLE ops.equipment_kit ADD CONSTRAINT fk_equipment_kit_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.equipment_kit_item'::regclass AND conname = 'fk_equipment_kit_item_equipment_kit_id'
    ) THEN
        ALTER TABLE ops.equipment_kit_item ADD CONSTRAINT fk_equipment_kit_item_equipment_kit_id FOREIGN KEY (equipment_kit_id) REFERENCES ops.equipment_kit (equipment_kit_id) ON DELETE CASCADE;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.equipment_kit_item'::regclass AND conname = 'fk_equipment_kit_item_equipment_category_id'
    ) THEN
        ALTER TABLE ops.equipment_kit_item ADD CONSTRAINT fk_equipment_kit_item_equipment_category_id FOREIGN KEY (equipment_category_id) REFERENCES core.equipment_category (equipment_category_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.equipment_kit_item'::regclass AND conname = 'fk_equipment_kit_item_equipment_model_id'
    ) THEN
        ALTER TABLE ops.equipment_kit_item ADD CONSTRAINT fk_equipment_kit_item_equipment_model_id FOREIGN KEY (equipment_model_id) REFERENCES core.equipment_model (equipment_model_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.vehicle_location_assignment'::regclass AND conname = 'fk_vehicle_location_assignment_vehicle_id'
    ) THEN
        ALTER TABLE ops.vehicle_location_assignment ADD CONSTRAINT fk_vehicle_location_assignment_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.vehicle_location_assignment'::regclass AND conname = 'fk_vehicle_location_assignment_location_id'
    ) THEN
        ALTER TABLE ops.vehicle_location_assignment ADD CONSTRAINT fk_vehicle_location_assignment_location_id FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.equipment_assignment'::regclass AND conname = 'fk_equipment_assignment_equipment_id'
    ) THEN
        ALTER TABLE ops.equipment_assignment ADD CONSTRAINT fk_equipment_assignment_equipment_id FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.equipment_assignment'::regclass AND conname = 'fk_equipment_assignment_vehicle_id'
    ) THEN
        ALTER TABLE ops.equipment_assignment ADD CONSTRAINT fk_equipment_assignment_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.equipment_assignment'::regclass AND conname = 'fk_equipment_assignment_source_session_id'
    ) THEN
        ALTER TABLE ops.equipment_assignment ADD CONSTRAINT fk_equipment_assignment_source_session_id FOREIGN KEY (source_session_id) REFERENCES rfid.scan_session (session_id) ON DELETE SET NULL;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.alert'::regclass AND conname = 'fk_alert_organization_id'
    ) THEN
        ALTER TABLE ops.alert ADD CONSTRAINT fk_alert_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.alert'::regclass AND conname = 'fk_alert_equipment_id'
    ) THEN
        ALTER TABLE ops.alert ADD CONSTRAINT fk_alert_equipment_id FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.alert'::regclass AND conname = 'fk_alert_vehicle_id'
    ) THEN
        ALTER TABLE ops.alert ADD CONSTRAINT fk_alert_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.alert'::regclass AND conname = 'fk_alert_location_id'
    ) THEN
        ALTER TABLE ops.alert ADD CONSTRAINT fk_alert_location_id FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.alert'::regclass AND conname = 'fk_alert_reader_id'
    ) THEN
        ALTER TABLE ops.alert ADD CONSTRAINT fk_alert_reader_id FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.alert'::regclass AND conname = 'fk_alert_tag_id'
    ) THEN
        ALTER TABLE ops.alert ADD CONSTRAINT fk_alert_tag_id FOREIGN KEY (tag_id) REFERENCES rfid.tag (tag_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.alert'::regclass AND conname = 'fk_alert_session_id'
    ) THEN
        ALTER TABLE ops.alert ADD CONSTRAINT fk_alert_session_id FOREIGN KEY (session_id) REFERENCES rfid.scan_session (session_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.maintenance_order'::regclass AND conname = 'fk_maintenance_order_organization_id'
    ) THEN
        ALTER TABLE ops.maintenance_order ADD CONSTRAINT fk_maintenance_order_organization_id FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.maintenance_order'::regclass AND conname = 'fk_maintenance_order_equipment_id'
    ) THEN
        ALTER TABLE ops.maintenance_order ADD CONSTRAINT fk_maintenance_order_equipment_id FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.maintenance_order'::regclass AND conname = 'fk_maintenance_order_vehicle_id'
    ) THEN
        ALTER TABLE ops.maintenance_order ADD CONSTRAINT fk_maintenance_order_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.maintenance_order'::regclass AND conname = 'fk_maintenance_order_reader_id'
    ) THEN
        ALTER TABLE ops.maintenance_order ADD CONSTRAINT fk_maintenance_order_reader_id FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE RESTRICT;
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.maintenance_order'::regclass AND conname = 'fk_maintenance_order_supplier_id'
    ) THEN
        ALTER TABLE ops.maintenance_order ADD CONSTRAINT fk_maintenance_order_supplier_id FOREIGN KEY (supplier_id) REFERENCES core.supplier (supplier_id) ON DELETE SET NULL;
    END IF;
END
$do$;

-- ---------------------------------------------------------------- UNIQUE / CHECK / ÍNDICES
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.supplier'::regclass AND conname = 'uq_supplier_org_tax_id'
    ) THEN
        ALTER TABLE core.supplier ADD CONSTRAINT uq_supplier_org_tax_id UNIQUE (organization_id, tax_id);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.location'::regclass AND conname = 'uq_location_org_code'
    ) THEN
        ALTER TABLE core.location ADD CONSTRAINT uq_location_org_code UNIQUE (organization_id, code);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.location'::regclass AND conname = 'ck_location_lat_lon_pair'
    ) THEN
        ALTER TABLE core.location ADD CONSTRAINT ck_location_lat_lon_pair CHECK ((latitude IS NULL) = (longitude IS NULL));
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.location'::regclass AND conname = 'ck_location_not_own_parent'
    ) THEN
        ALTER TABLE core.location ADD CONSTRAINT ck_location_not_own_parent CHECK (parent_location_id IS NULL OR parent_location_id <> location_id);
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_location_geo ON core.location (country, state_province, city);
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.location_zone'::regclass AND conname = 'uq_location_zone_code'
    ) THEN
        ALTER TABLE core.location_zone ADD CONSTRAINT uq_location_zone_code UNIQUE (location_id, code);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'uq_vehicle_org_plate'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT uq_vehicle_org_plate UNIQUE (organization_id, plate);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'uq_vehicle_org_fleet_code'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT uq_vehicle_org_fleet_code UNIQUE (organization_id, fleet_code);
    END IF;
END
$do$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_vehicle_chassis ON core.vehicle (chassis_vin) WHERE chassis_vin IS NOT NULL;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'ck_vehicle_chassis_len'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT ck_vehicle_chassis_len CHECK (chassis_vin IS NULL OR length(chassis_vin) = 17);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'ck_vehicle_years'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT ck_vehicle_years CHECK (year_model IS NULL OR year_manufacture IS NULL OR year_model >= year_manufacture);
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_vehicle_base_status ON core.vehicle (base_location_id, status);
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment_category'::regclass AND conname = 'uq_equipment_category_code'
    ) THEN
        ALTER TABLE core.equipment_category ADD CONSTRAINT uq_equipment_category_code UNIQUE (organization_id, code);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment_model'::regclass AND conname = 'uq_equipment_model'
    ) THEN
        ALTER TABLE core.equipment_model ADD CONSTRAINT uq_equipment_model UNIQUE (organization_id, manufacturer, model_name);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'uq_equipment_org_asset_tag'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT uq_equipment_org_asset_tag UNIQUE (organization_id, asset_tag);
    END IF;
END
$do$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_equipment_model_serial ON core.equipment (equipment_model_id, serial_number) WHERE serial_number IS NOT NULL;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'ck_equipment_compartment_needs_vehicle'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT ck_equipment_compartment_needs_vehicle CHECK (current_compartment_id IS NULL OR current_vehicle_id IS NOT NULL);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'ck_equipment_assigned_needs_vehicle'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT ck_equipment_assigned_needs_vehicle CHECK (status <> 'ASSIGNED' OR current_vehicle_id IS NOT NULL);
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_equipment_vehicle ON core.equipment (current_vehicle_id) WHERE current_vehicle_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_equipment_home_status ON core.equipment (home_location_id, status);
CREATE INDEX IF NOT EXISTS ix_equipment_calibration_due ON core.equipment (next_calibration_due_on) WHERE next_calibration_due_on IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_equipment_last_seen ON core.equipment (last_seen_at);
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag'::regclass AND conname = 'uq_tag_org_epc'
    ) THEN
        ALTER TABLE rfid.tag ADD CONSTRAINT uq_tag_org_epc UNIQUE (organization_id, epc);
    END IF;
END
$do$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tag_tid ON rfid.tag (tid) WHERE tid IS NOT NULL;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag'::regclass AND conname = 'ck_tag_battery'
    ) THEN
        ALTER TABLE rfid.tag ADD CONSTRAINT ck_tag_battery CHECK (battery_pct IS NULL OR battery_pct BETWEEN 0 AND 100);
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_tag_status ON rfid.tag (organization_id, status);
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag_binding'::regclass AND conname = 'ck_tag_binding_one_entity'
    ) THEN
        ALTER TABLE rfid.tag_binding ADD CONSTRAINT ck_tag_binding_one_entity CHECK (num_nonnulls(equipment_id, vehicle_id, person_id, location_id) = 1);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag_binding'::regclass AND conname = 'ck_tag_binding_entity_match'
    ) THEN
        ALTER TABLE rfid.tag_binding ADD CONSTRAINT ck_tag_binding_entity_match CHECK ((entity_type = 'EQUIPMENT' AND equipment_id IS NOT NULL) OR (entity_type = 'VEHICLE' AND vehicle_id IS NOT NULL) OR (entity_type = 'PERSON' AND person_id IS NOT NULL) OR (entity_type = 'LOCATION' AND location_id IS NOT NULL));
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.tag_binding'::regclass AND conname = 'ck_tag_binding_dates'
    ) THEN
        ALTER TABLE rfid.tag_binding ADD CONSTRAINT ck_tag_binding_dates CHECK (unbound_at IS NULL OR unbound_at >= bound_at);
    END IF;
END
$do$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tag_binding_tag_current ON rfid.tag_binding (tag_id) WHERE unbound_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tag_binding_equipment_primary ON rfid.tag_binding (equipment_id) WHERE unbound_at IS NULL AND is_primary AND equipment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tag_binding_vehicle_primary ON rfid.tag_binding (vehicle_id) WHERE unbound_at IS NULL AND is_primary AND vehicle_id IS NOT NULL;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.reader'::regclass AND conname = 'uq_reader_org_code'
    ) THEN
        ALTER TABLE rfid.reader ADD CONSTRAINT uq_reader_org_code UNIQUE (organization_id, code);
    END IF;
END
$do$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_reader_serial ON rfid.reader (manufacturer, serial_number) WHERE serial_number IS NOT NULL;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.reader'::regclass AND conname = 'ck_reader_vehicle_mounted'
    ) THEN
        ALTER TABLE rfid.reader ADD CONSTRAINT ck_reader_vehicle_mounted CHECK (reader_type <> 'VEHICLE_MOUNTED' OR vehicle_id IS NOT NULL);
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_reader_location_status ON rfid.reader (location_id, status);
CREATE INDEX IF NOT EXISTS ix_reader_heartbeat ON rfid.reader (last_heartbeat_at) WHERE is_active;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.antenna'::regclass AND conname = 'uq_antenna_reader_port'
    ) THEN
        ALTER TABLE rfid.antenna ADD CONSTRAINT uq_antenna_reader_port UNIQUE (reader_id, port_number);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'ck_scan_session_dates'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT ck_scan_session_dates CHECK (ended_at IS NULL OR ended_at >= started_at);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'ck_scan_session_vehicle'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT ck_scan_session_vehicle CHECK (session_type NOT IN ('VEHICLE_CHECK_OUT','VEHICLE_CHECK_IN','VEHICLE_AUDIT') OR vehicle_id IS NOT NULL);
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_scan_session_vehicle_time ON rfid.scan_session (vehicle_id, started_at DESC);
CREATE INDEX IF NOT EXISTS ix_scan_session_location_time ON rfid.scan_session (location_id, started_at DESC);
CREATE INDEX IF NOT EXISTS ix_scan_session_open ON rfid.scan_session (status) WHERE status IN ('OPEN','IN_PROGRESS');
CREATE UNIQUE INDEX IF NOT EXISTS uq_scan_result_session_equipment ON rfid.scan_result (session_id, equipment_id) WHERE equipment_id IS NOT NULL;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_result'::regclass AND conname = 'ck_scan_result_unknown_epc'
    ) THEN
        ALTER TABLE rfid.scan_result ADD CONSTRAINT ck_scan_result_unknown_epc CHECK (result_status <> 'UNKNOWN_TAG' OR epc IS NOT NULL);
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_scan_result_session_status ON rfid.scan_result (session_id, result_status);
CREATE INDEX IF NOT EXISTS ix_scan_result_pending ON rfid.scan_result (resolution_status) WHERE resolution_status = 'PENDING';
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.equipment_kit'::regclass AND conname = 'uq_equipment_kit_code_version'
    ) THEN
        ALTER TABLE ops.equipment_kit ADD CONSTRAINT uq_equipment_kit_code_version UNIQUE (organization_id, code, version);
    END IF;
END
$do$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_equipment_kit_item ON ops.equipment_kit_item (equipment_kit_id, equipment_category_id, COALESCE(equipment_model_id, 0));
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.vehicle_location_assignment'::regclass AND conname = 'ck_vla_dates'
    ) THEN
        ALTER TABLE ops.vehicle_location_assignment ADD CONSTRAINT ck_vla_dates CHECK (valid_to IS NULL OR valid_to > valid_from);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.vehicle_location_assignment'::regclass AND conname = 'ex_vla_no_overlap_base'
    ) THEN
        ALTER TABLE ops.vehicle_location_assignment ADD CONSTRAINT ex_vla_no_overlap_base EXCLUDE USING gist (vehicle_id WITH =, tstzrange(valid_from, valid_to) WITH &&) WHERE (assignment_type = 'BASE');
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_vla_location_time ON ops.vehicle_location_assignment (location_id, valid_from DESC);
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.equipment_assignment'::regclass AND conname = 'ck_equipment_assignment_dates'
    ) THEN
        ALTER TABLE ops.equipment_assignment ADD CONSTRAINT ck_equipment_assignment_dates CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at);
    END IF;
END
$do$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_equipment_assignment_current ON ops.equipment_assignment (equipment_id) WHERE unassigned_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_equipment_assignment_vehicle_current ON ops.equipment_assignment (vehicle_id) WHERE unassigned_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_alert_open_dedup ON ops.alert (organization_id, dedup_key) WHERE dedup_key IS NOT NULL AND status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS');
CREATE INDEX IF NOT EXISTS ix_alert_org_status ON ops.alert (organization_id, status, severity);
CREATE INDEX IF NOT EXISTS ix_alert_raised_at ON ops.alert (raised_at DESC);
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.maintenance_order'::regclass AND conname = 'uq_maintenance_order_number'
    ) THEN
        ALTER TABLE ops.maintenance_order ADD CONSTRAINT uq_maintenance_order_number UNIQUE (organization_id, order_number);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'ops.maintenance_order'::regclass AND conname = 'ck_maintenance_one_target'
    ) THEN
        ALTER TABLE ops.maintenance_order ADD CONSTRAINT ck_maintenance_one_target CHECK (num_nonnulls(equipment_id, vehicle_id, reader_id) = 1);
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_maintenance_due ON ops.maintenance_order (scheduled_for) WHERE status IN ('SCHEDULED','OVERDUE');
CREATE INDEX IF NOT EXISTS ix_audit_record ON audit.audit_log (table_schema, table_name, record_pk, changed_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_user_time ON audit.audit_log (changed_by, changed_at DESC);
CREATE INDEX IF NOT EXISTS brin_audit_changed_at ON audit.audit_log USING brin (changed_at);
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.organization'::regclass AND conname = 'uq_organization_public_id'
    ) THEN
        ALTER TABLE core.organization ADD CONSTRAINT uq_organization_public_id UNIQUE (public_id);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.organization'::regclass AND conname = 'uq_organization_tax_id'
    ) THEN
        ALTER TABLE core.organization ADD CONSTRAINT uq_organization_tax_id UNIQUE (tax_id);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.location'::regclass AND conname = 'uq_location_public_id'
    ) THEN
        ALTER TABLE core.location ADD CONSTRAINT uq_location_public_id UNIQUE (public_id);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.vehicle'::regclass AND conname = 'uq_vehicle_public_id'
    ) THEN
        ALTER TABLE core.vehicle ADD CONSTRAINT uq_vehicle_public_id UNIQUE (public_id);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'core.equipment'::regclass AND conname = 'uq_equipment_public_id'
    ) THEN
        ALTER TABLE core.equipment ADD CONSTRAINT uq_equipment_public_id UNIQUE (public_id);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'uq_scan_session_public_id'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT uq_scan_session_public_id UNIQUE (public_id);
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'rfid.scan_session'::regclass AND conname = 'uq_scan_session_client_session_uuid'
    ) THEN
        ALTER TABLE rfid.scan_session ADD CONSTRAINT uq_scan_session_client_session_uuid UNIQUE (client_session_uuid);
    END IF;
END
$do$;
CREATE INDEX IF NOT EXISTS ix_organization_created_by ON core.organization (created_by);
CREATE INDEX IF NOT EXISTS ix_organization_updated_by ON core.organization (updated_by);
CREATE INDEX IF NOT EXISTS ix_supplier_created_by ON core.supplier (created_by);
CREATE INDEX IF NOT EXISTS ix_supplier_updated_by ON core.supplier (updated_by);
CREATE INDEX IF NOT EXISTS ix_location_parent_location_id ON core.location (parent_location_id);
CREATE INDEX IF NOT EXISTS ix_location_manager_person_id ON core.location (manager_person_id);
CREATE INDEX IF NOT EXISTS ix_location_created_by ON core.location (created_by);
CREATE INDEX IF NOT EXISTS ix_location_updated_by ON core.location (updated_by);
CREATE INDEX IF NOT EXISTS ix_location_zone_created_by ON core.location_zone (created_by);
CREATE INDEX IF NOT EXISTS ix_location_zone_updated_by ON core.location_zone (updated_by);
CREATE INDEX IF NOT EXISTS ix_vehicle_current_location_id ON core.vehicle (current_location_id);
CREATE INDEX IF NOT EXISTS ix_vehicle_current_zone_id ON core.vehicle (current_zone_id);
CREATE INDEX IF NOT EXISTS ix_vehicle_default_kit_id ON core.vehicle (default_kit_id);
CREATE INDEX IF NOT EXISTS ix_vehicle_default_driver_id ON core.vehicle (default_driver_id);
CREATE INDEX IF NOT EXISTS ix_vehicle_created_by ON core.vehicle (created_by);
CREATE INDEX IF NOT EXISTS ix_vehicle_updated_by ON core.vehicle (updated_by);
CREATE INDEX IF NOT EXISTS ix_equipment_category_parent_category_id ON core.equipment_category (parent_category_id);
CREATE INDEX IF NOT EXISTS ix_equipment_category_created_by ON core.equipment_category (created_by);
CREATE INDEX IF NOT EXISTS ix_equipment_category_updated_by ON core.equipment_category (updated_by);
CREATE INDEX IF NOT EXISTS ix_equipment_model_equipment_category_id ON core.equipment_model (equipment_category_id);
CREATE INDEX IF NOT EXISTS ix_equipment_model_created_by ON core.equipment_model (created_by);
CREATE INDEX IF NOT EXISTS ix_equipment_model_updated_by ON core.equipment_model (updated_by);
CREATE INDEX IF NOT EXISTS ix_equipment_current_location_id ON core.equipment (current_location_id);
CREATE INDEX IF NOT EXISTS ix_equipment_current_compartment_id ON core.equipment (current_compartment_id);
CREATE INDEX IF NOT EXISTS ix_equipment_custodian_person_id ON core.equipment (custodian_person_id);
CREATE INDEX IF NOT EXISTS ix_equipment_current_tag_id ON core.equipment (current_tag_id);
CREATE INDEX IF NOT EXISTS ix_equipment_supplier_id ON core.equipment (supplier_id);
CREATE INDEX IF NOT EXISTS ix_equipment_last_seen_reader_id ON core.equipment (last_seen_reader_id);
CREATE INDEX IF NOT EXISTS ix_equipment_last_seen_location_id ON core.equipment (last_seen_location_id);
CREATE INDEX IF NOT EXISTS ix_equipment_last_seen_vehicle_id ON core.equipment (last_seen_vehicle_id);
CREATE INDEX IF NOT EXISTS ix_equipment_created_by ON core.equipment (created_by);
CREATE INDEX IF NOT EXISTS ix_equipment_updated_by ON core.equipment (updated_by);
CREATE INDEX IF NOT EXISTS ix_tag_last_seen_reader_id ON rfid.tag (last_seen_reader_id);
CREATE INDEX IF NOT EXISTS ix_tag_created_by ON rfid.tag (created_by);
CREATE INDEX IF NOT EXISTS ix_tag_updated_by ON rfid.tag (updated_by);
CREATE INDEX IF NOT EXISTS ix_tag_binding_person_id ON rfid.tag_binding (person_id);
CREATE INDEX IF NOT EXISTS ix_tag_binding_location_id ON rfid.tag_binding (location_id);
CREATE INDEX IF NOT EXISTS ix_tag_binding_created_by ON rfid.tag_binding (created_by);
CREATE INDEX IF NOT EXISTS ix_tag_binding_updated_by ON rfid.tag_binding (updated_by);
CREATE INDEX IF NOT EXISTS ix_reader_zone_id ON rfid.reader (zone_id);
CREATE INDEX IF NOT EXISTS ix_reader_vehicle_id ON rfid.reader (vehicle_id);
CREATE INDEX IF NOT EXISTS ix_reader_supplier_id ON rfid.reader (supplier_id);
CREATE INDEX IF NOT EXISTS ix_reader_created_by ON rfid.reader (created_by);
CREATE INDEX IF NOT EXISTS ix_reader_updated_by ON rfid.reader (updated_by);
CREATE INDEX IF NOT EXISTS ix_antenna_zone_id ON rfid.antenna (zone_id);
CREATE INDEX IF NOT EXISTS ix_antenna_created_by ON rfid.antenna (created_by);
CREATE INDEX IF NOT EXISTS ix_antenna_updated_by ON rfid.antenna (updated_by);
CREATE INDEX IF NOT EXISTS ix_scan_session_organization_id ON rfid.scan_session (organization_id);
CREATE INDEX IF NOT EXISTS ix_scan_session_zone_id ON rfid.scan_session (zone_id);
CREATE INDEX IF NOT EXISTS ix_scan_session_reader_id ON rfid.scan_session (reader_id);
CREATE INDEX IF NOT EXISTS ix_scan_session_operator_person_id ON rfid.scan_session (operator_person_id);
CREATE INDEX IF NOT EXISTS ix_scan_session_driver_person_id ON rfid.scan_session (driver_person_id);
CREATE INDEX IF NOT EXISTS ix_scan_session_equipment_kit_id ON rfid.scan_session (equipment_kit_id);
CREATE INDEX IF NOT EXISTS ix_scan_session_signed_by_person_id ON rfid.scan_session (signed_by_person_id);
CREATE INDEX IF NOT EXISTS ix_scan_session_created_by ON rfid.scan_session (created_by);
CREATE INDEX IF NOT EXISTS ix_scan_session_updated_by ON rfid.scan_session (updated_by);
CREATE INDEX IF NOT EXISTS ix_scan_result_equipment_id ON rfid.scan_result (equipment_id);
CREATE INDEX IF NOT EXISTS ix_scan_result_tag_id ON rfid.scan_result (tag_id);
CREATE INDEX IF NOT EXISTS ix_scan_result_expected_vehicle_id ON rfid.scan_result (expected_vehicle_id);
CREATE INDEX IF NOT EXISTS ix_scan_result_found_vehicle_id ON rfid.scan_result (found_vehicle_id);
CREATE INDEX IF NOT EXISTS ix_scan_result_antenna_id ON rfid.scan_result (antenna_id);
CREATE INDEX IF NOT EXISTS ix_scan_result_resolved_by ON rfid.scan_result (resolved_by);
CREATE INDEX IF NOT EXISTS ix_scan_result_alert_id ON rfid.scan_result (alert_id);
CREATE INDEX IF NOT EXISTS ix_equipment_kit_created_by ON ops.equipment_kit (created_by);
CREATE INDEX IF NOT EXISTS ix_equipment_kit_updated_by ON ops.equipment_kit (updated_by);
CREATE INDEX IF NOT EXISTS ix_equipment_kit_item_equipment_category_id ON ops.equipment_kit_item (equipment_category_id);
CREATE INDEX IF NOT EXISTS ix_equipment_kit_item_equipment_model_id ON ops.equipment_kit_item (equipment_model_id);
CREATE INDEX IF NOT EXISTS ix_vehicle_location_assignment_vehicle_id ON ops.vehicle_location_assignment (vehicle_id);
CREATE INDEX IF NOT EXISTS ix_vehicle_location_assignment_created_by ON ops.vehicle_location_assignment (created_by);
CREATE INDEX IF NOT EXISTS ix_vehicle_location_assignment_updated_by ON ops.vehicle_location_assignment (updated_by);
CREATE INDEX IF NOT EXISTS ix_equipment_assignment_compartment_id ON ops.equipment_assignment (compartment_id);
CREATE INDEX IF NOT EXISTS ix_equipment_assignment_assigned_by_person_id ON ops.equipment_assignment (assigned_by_person_id);
CREATE INDEX IF NOT EXISTS ix_equipment_assignment_source_session_id ON ops.equipment_assignment (source_session_id);
CREATE INDEX IF NOT EXISTS ix_equipment_assignment_created_by ON ops.equipment_assignment (created_by);
CREATE INDEX IF NOT EXISTS ix_equipment_assignment_updated_by ON ops.equipment_assignment (updated_by);
CREATE INDEX IF NOT EXISTS ix_alert_equipment_id ON ops.alert (equipment_id);
CREATE INDEX IF NOT EXISTS ix_alert_vehicle_id ON ops.alert (vehicle_id);
CREATE INDEX IF NOT EXISTS ix_alert_location_id ON ops.alert (location_id);
CREATE INDEX IF NOT EXISTS ix_alert_reader_id ON ops.alert (reader_id);
CREATE INDEX IF NOT EXISTS ix_alert_tag_id ON ops.alert (tag_id);
CREATE INDEX IF NOT EXISTS ix_alert_session_id ON ops.alert (session_id);
CREATE INDEX IF NOT EXISTS ix_alert_acknowledged_by ON ops.alert (acknowledged_by);
CREATE INDEX IF NOT EXISTS ix_alert_resolved_by ON ops.alert (resolved_by);
CREATE INDEX IF NOT EXISTS ix_alert_created_by ON ops.alert (created_by);
CREATE INDEX IF NOT EXISTS ix_alert_updated_by ON ops.alert (updated_by);
CREATE INDEX IF NOT EXISTS ix_maintenance_order_equipment_id ON ops.maintenance_order (equipment_id);
CREATE INDEX IF NOT EXISTS ix_maintenance_order_vehicle_id ON ops.maintenance_order (vehicle_id);
CREATE INDEX IF NOT EXISTS ix_maintenance_order_reader_id ON ops.maintenance_order (reader_id);
CREATE INDEX IF NOT EXISTS ix_maintenance_order_supplier_id ON ops.maintenance_order (supplier_id);
CREATE INDEX IF NOT EXISTS ix_maintenance_order_technician_person_id ON ops.maintenance_order (technician_person_id);
CREATE INDEX IF NOT EXISTS ix_maintenance_order_created_by ON ops.maintenance_order (created_by);
CREATE INDEX IF NOT EXISTS ix_maintenance_order_updated_by ON ops.maintenance_order (updated_by);

CREATE OR REPLACE FUNCTION core.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------- TRIGGERS updated_at
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'core.organization'::regclass AND tgname = 'trg_organization_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_organization_updated_at BEFORE UPDATE ON core.organization FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'core.supplier'::regclass AND tgname = 'trg_supplier_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_supplier_updated_at BEFORE UPDATE ON core.supplier FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'core.location'::regclass AND tgname = 'trg_location_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_location_updated_at BEFORE UPDATE ON core.location FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'core.location_zone'::regclass AND tgname = 'trg_location_zone_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_location_zone_updated_at BEFORE UPDATE ON core.location_zone FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'core.vehicle'::regclass AND tgname = 'trg_vehicle_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_vehicle_updated_at BEFORE UPDATE ON core.vehicle FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'core.equipment_category'::regclass AND tgname = 'trg_equipment_category_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_equipment_category_updated_at BEFORE UPDATE ON core.equipment_category FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'core.equipment_model'::regclass AND tgname = 'trg_equipment_model_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_equipment_model_updated_at BEFORE UPDATE ON core.equipment_model FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'core.equipment'::regclass AND tgname = 'trg_equipment_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_equipment_updated_at BEFORE UPDATE ON core.equipment FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'rfid.tag'::regclass AND tgname = 'trg_tag_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_tag_updated_at BEFORE UPDATE ON rfid.tag FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'rfid.tag_binding'::regclass AND tgname = 'trg_tag_binding_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_tag_binding_updated_at BEFORE UPDATE ON rfid.tag_binding FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'rfid.reader'::regclass AND tgname = 'trg_reader_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_reader_updated_at BEFORE UPDATE ON rfid.reader FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'rfid.antenna'::regclass AND tgname = 'trg_antenna_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_antenna_updated_at BEFORE UPDATE ON rfid.antenna FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'rfid.scan_session'::regclass AND tgname = 'trg_scan_session_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_scan_session_updated_at BEFORE UPDATE ON rfid.scan_session FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'ops.equipment_kit'::regclass AND tgname = 'trg_equipment_kit_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_equipment_kit_updated_at BEFORE UPDATE ON ops.equipment_kit FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'ops.vehicle_location_assignment'::regclass AND tgname = 'trg_vehicle_location_assignment_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_vehicle_location_assignment_updated_at BEFORE UPDATE ON ops.vehicle_location_assignment FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'ops.equipment_assignment'::regclass AND tgname = 'trg_equipment_assignment_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_equipment_assignment_updated_at BEFORE UPDATE ON ops.equipment_assignment FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'ops.alert'::regclass AND tgname = 'trg_alert_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_alert_updated_at BEFORE UPDATE ON ops.alert FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;
DO $do$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'ops.maintenance_order'::regclass AND tgname = 'trg_maintenance_order_updated_at' AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_maintenance_order_updated_at BEFORE UPDATE ON ops.maintenance_order FOR EACH ROW EXECUTE FUNCTION core.set_updated_at();
    END IF;
END
$do$;

-- ---------------------------------------------------------------- COMENTÁRIOS (dicionário de dados no banco)
COMMENT ON TABLE core.organization IS 'Empresa/cliente dono dos dados (multi-tenant). Toda tabela de negócio aponta para ela.';
COMMENT ON COLUMN core.organization.organization_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN core.organization.public_id IS 'Identificador público (UUID) para APIs, QR codes e links externos';
COMMENT ON COLUMN core.organization.legal_name IS 'Razão social';
COMMENT ON COLUMN core.organization.trade_name IS 'Nome fantasia';
COMMENT ON COLUMN core.organization.tax_id IS 'Documento fiscal (CNPJ/EIN/VAT) sem máscara';
COMMENT ON COLUMN core.organization.country IS 'País de registro';
COMMENT ON COLUMN core.organization.timezone IS 'Fuso horário IANA padrão da organização';
COMMENT ON COLUMN core.organization.settings IS 'Parâmetros (janela de conferência, RSSI mínimo, SLA de alertas)';
COMMENT ON COLUMN core.organization.is_active IS 'Registro ativo? Preferir desativar a apagar';
COMMENT ON COLUMN core.organization.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN core.organization.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN core.organization.created_by IS 'Usuário que criou';
COMMENT ON COLUMN core.organization.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN core.organization.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE core.supplier IS 'Fornecedores de equipamentos, leitores, serviços de manutenção e calibração.';
COMMENT ON COLUMN core.supplier.supplier_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN core.supplier.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN core.supplier.name IS 'Nome do fornecedor';
COMMENT ON COLUMN core.supplier.tax_id IS 'Documento fiscal sem máscara';
COMMENT ON COLUMN core.supplier.contact_name IS 'Contato principal';
COMMENT ON COLUMN core.supplier.email IS 'E-mail de contato';
COMMENT ON COLUMN core.supplier.phone IS 'Telefone';
COMMENT ON COLUMN core.supplier.website IS 'Site';
COMMENT ON COLUMN core.supplier.is_active IS 'Registro ativo? Preferir desativar a apagar';
COMMENT ON COLUMN core.supplier.notes IS 'Observações livres';
COMMENT ON COLUMN core.supplier.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN core.supplier.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN core.supplier.created_by IS 'Usuário que criou';
COMMENT ON COLUMN core.supplier.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN core.supplier.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE core.location IS 'Sedes/locais físicos (matriz, filiais, depósitos, garagens). Suporta hierarquia (pai → filho).';
COMMENT ON COLUMN core.location.location_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN core.location.public_id IS 'Identificador público (UUID) para APIs, QR codes e links externos';
COMMENT ON COLUMN core.location.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN core.location.parent_location_id IS 'Sede-mãe na hierarquia (ex.: filial → matriz)';
COMMENT ON COLUMN core.location.code IS 'Código curto único por organização';
COMMENT ON COLUMN core.location.name IS 'Nome da sede';
COMMENT ON COLUMN core.location.type IS 'Tipo de local';
COMMENT ON COLUMN core.location.address_line IS 'Logradouro (rua/avenida)';
COMMENT ON COLUMN core.location.number IS 'Número (texto: aceita S/N, 123A)';
COMMENT ON COLUMN core.location.complement IS 'Complemento';
COMMENT ON COLUMN core.location.district IS 'Bairro';
COMMENT ON COLUMN core.location.postal_code IS 'CEP / código postal';
COMMENT ON COLUMN core.location.city IS 'Cidade';
COMMENT ON COLUMN core.location.state_province IS 'Estado / província (sigla ou nome)';
COMMENT ON COLUMN core.location.country IS 'País (ISO alpha-2)';
COMMENT ON COLUMN core.location.latitude IS 'Latitude WGS84';
COMMENT ON COLUMN core.location.longitude IS 'Longitude WGS84';
COMMENT ON COLUMN core.location.geofence_radius_m IS 'Raio do geofence em metros (alertas de saída de área)';
COMMENT ON COLUMN core.location.timezone IS 'Fuso horário IANA do local';
COMMENT ON COLUMN core.location.phone IS 'Telefone da sede';
COMMENT ON COLUMN core.location.email IS 'E-mail da sede';
COMMENT ON COLUMN core.location.manager_person_id IS 'Responsável pela sede';
COMMENT ON COLUMN core.location.cost_center IS 'Centro de custo';
COMMENT ON COLUMN core.location.operating_hours IS 'Horário de funcionamento por dia da semana';
COMMENT ON COLUMN core.location.opened_on IS 'Data de abertura';
COMMENT ON COLUMN core.location.closed_on IS 'Data de encerramento';
COMMENT ON COLUMN core.location.is_active IS 'Registro ativo? Preferir desativar a apagar';
COMMENT ON COLUMN core.location.notes IS 'Observações livres';
COMMENT ON COLUMN core.location.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN core.location.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN core.location.created_by IS 'Usuário que criou';
COMMENT ON COLUMN core.location.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN core.location.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE core.location_zone IS 'Áreas dentro de uma sede (docas, portarias, pátio). Útil para posicionar leitores e inventariar por zona.';
COMMENT ON COLUMN core.location_zone.location_zone_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN core.location_zone.location_id IS 'Sede à qual a zona pertence';
COMMENT ON COLUMN core.location_zone.code IS 'Código da zona (único dentro da sede)';
COMMENT ON COLUMN core.location_zone.name IS 'Nome da zona';
COMMENT ON COLUMN core.location_zone.zone_type IS 'Tipo da zona';
COMMENT ON COLUMN core.location_zone.has_rfid_coverage IS 'Possui cobertura RFID?';
COMMENT ON COLUMN core.location_zone.capacity_vehicles IS 'Capacidade de veículos';
COMMENT ON COLUMN core.location_zone.is_active IS 'Registro ativo? Preferir desativar a apagar';
COMMENT ON COLUMN core.location_zone.notes IS 'Observações livres';
COMMENT ON COLUMN core.location_zone.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN core.location_zone.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN core.location_zone.created_by IS 'Usuário que criou';
COMMENT ON COLUMN core.location_zone.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN core.location_zone.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE core.vehicle IS 'Veículos da frota. Sempre ligados a uma sede base; opcionalmente à localização atual e a um kit esperado.';
COMMENT ON COLUMN core.vehicle.vehicle_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN core.vehicle.public_id IS 'Identificador público (UUID) para APIs, QR codes e links externos';
COMMENT ON COLUMN core.vehicle.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN core.vehicle.fleet_code IS 'Código interno da frota';
COMMENT ON COLUMN core.vehicle.plate IS 'Placa';
COMMENT ON COLUMN core.vehicle.renavam IS 'RENAVAM';
COMMENT ON COLUMN core.vehicle.chassis_vin IS 'Chassi / VIN (17 caracteres)';
COMMENT ON COLUMN core.vehicle.brand IS 'Marca';
COMMENT ON COLUMN core.vehicle.model IS 'Modelo';
COMMENT ON COLUMN core.vehicle.year_manufacture IS 'Ano de fabricação';
COMMENT ON COLUMN core.vehicle.year_model IS 'Ano do modelo';
COMMENT ON COLUMN core.vehicle.color IS 'Cor';
COMMENT ON COLUMN core.vehicle.category IS 'Categoria do veículo';
COMMENT ON COLUMN core.vehicle.ownership_type IS 'Tipo de posse';
COMMENT ON COLUMN core.vehicle.status IS 'Situação operacional';
COMMENT ON COLUMN core.vehicle.base_location_id IS 'Sede base (a qual o veículo está atrelado)';
COMMENT ON COLUMN core.vehicle.current_location_id IS 'Local onde o veículo está agora (NULL = em rota)';
COMMENT ON COLUMN core.vehicle.current_zone_id IS 'Zona atual dentro da sede';
COMMENT ON COLUMN core.vehicle.default_kit_id IS 'Kit padrão de equipamentos esperado neste veículo';
COMMENT ON COLUMN core.vehicle.default_driver_id IS 'Motorista habitual';
COMMENT ON COLUMN core.vehicle.capacity_kg IS 'Capacidade de carga (kg)';
COMMENT ON COLUMN core.vehicle.capacity_m3 IS 'Volume de carga (m³)';
COMMENT ON COLUMN core.vehicle.seats IS 'Nº de assentos';
COMMENT ON COLUMN core.vehicle.odometer_km IS 'Hodômetro (km)';
COMMENT ON COLUMN core.vehicle.odometer_updated_at IS 'Quando o hodômetro foi atualizado';
COMMENT ON COLUMN core.vehicle.last_latitude IS 'Última posição GPS (telemetria)';
COMMENT ON COLUMN core.vehicle.last_longitude IS 'Última posição GPS (telemetria)';
COMMENT ON COLUMN core.vehicle.last_position_at IS 'Data/hora da última posição';
COMMENT ON COLUMN core.vehicle.telematics_device_id IS 'ID do rastreador/telemática';
COMMENT ON COLUMN core.vehicle.insurance_policy_number IS 'Apólice de seguro';
COMMENT ON COLUMN core.vehicle.insurance_expires_on IS 'Vencimento do seguro';
COMMENT ON COLUMN core.vehicle.licensing_expires_on IS 'Vencimento do licenciamento';
COMMENT ON COLUMN core.vehicle.acquired_on IS 'Data de aquisição';
COMMENT ON COLUMN core.vehicle.acquisition_cost IS 'Custo de aquisição';
COMMENT ON COLUMN core.vehicle.currency IS 'Moeda (ISO 4217)';
COMMENT ON COLUMN core.vehicle.sold_on IS 'Data de venda/baixa';
COMMENT ON COLUMN core.vehicle.is_active IS 'Registro ativo? Preferir desativar a apagar';
COMMENT ON COLUMN core.vehicle.notes IS 'Observações livres';
COMMENT ON COLUMN core.vehicle.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN core.vehicle.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN core.vehicle.created_by IS 'Usuário que criou';
COMMENT ON COLUMN core.vehicle.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN core.vehicle.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE core.equipment_category IS 'Categorias de equipamento (árvore). Define criticidade e regras de calibração/manutenção.';
COMMENT ON COLUMN core.equipment_category.equipment_category_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN core.equipment_category.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN core.equipment_category.parent_category_id IS 'Categoria-mãe';
COMMENT ON COLUMN core.equipment_category.code IS 'Código da categoria';
COMMENT ON COLUMN core.equipment_category.name IS 'Nome da categoria';
COMMENT ON COLUMN core.equipment_category.description IS 'Descrição';
COMMENT ON COLUMN core.equipment_category.is_critical IS 'Item crítico (gera alerta de alta severidade se ausente)';
COMMENT ON COLUMN core.equipment_category.requires_calibration IS 'Exige calibração periódica?';
COMMENT ON COLUMN core.equipment_category.calibration_interval_days IS 'Intervalo de calibração (dias)';
COMMENT ON COLUMN core.equipment_category.maintenance_interval_days IS 'Intervalo de manutenção preventiva (dias)';
COMMENT ON COLUMN core.equipment_category.is_active IS 'Registro ativo? Preferir desativar a apagar';
COMMENT ON COLUMN core.equipment_category.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN core.equipment_category.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN core.equipment_category.created_by IS 'Usuário que criou';
COMMENT ON COLUMN core.equipment_category.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN core.equipment_category.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE core.equipment_model IS 'Modelo de equipamento (fabricante + modelo + especificações).';
COMMENT ON COLUMN core.equipment_model.equipment_model_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN core.equipment_model.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN core.equipment_model.equipment_category_id IS 'Categoria';
COMMENT ON COLUMN core.equipment_model.manufacturer IS 'Fabricante';
COMMENT ON COLUMN core.equipment_model.model_name IS 'Nome do modelo';
COMMENT ON COLUMN core.equipment_model.part_number IS 'Código do fabricante (P/N)';
COMMENT ON COLUMN core.equipment_model.description IS 'Descrição';
COMMENT ON COLUMN core.equipment_model.specs IS 'Especificações técnicas livres';
COMMENT ON COLUMN core.equipment_model.weight_kg IS 'Peso (kg)';
COMMENT ON COLUMN core.equipment_model.length_mm IS 'Comprimento (mm)';
COMMENT ON COLUMN core.equipment_model.width_mm IS 'Largura (mm)';
COMMENT ON COLUMN core.equipment_model.height_mm IS 'Altura (mm)';
COMMENT ON COLUMN core.equipment_model.unit_cost IS 'Custo unitário de referência';
COMMENT ON COLUMN core.equipment_model.currency IS 'Moeda';
COMMENT ON COLUMN core.equipment_model.datasheet_url IS 'Link do datasheet';
COMMENT ON COLUMN core.equipment_model.is_active IS 'Registro ativo? Preferir desativar a apagar';
COMMENT ON COLUMN core.equipment_model.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN core.equipment_model.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN core.equipment_model.created_by IS 'Usuário que criou';
COMMENT ON COLUMN core.equipment_model.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN core.equipment_model.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE core.equipment IS 'Equipamento individual (ativo). Guarda o ESTADO ATUAL (veículo, local, última leitura); o histórico fica em ops.*.';
COMMENT ON COLUMN core.equipment.equipment_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN core.equipment.public_id IS 'Identificador público (UUID) para APIs, QR codes e links externos';
COMMENT ON COLUMN core.equipment.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN core.equipment.equipment_model_id IS 'Modelo do equipamento';
COMMENT ON COLUMN core.equipment.asset_tag IS 'Nº de patrimônio (único por organização)';
COMMENT ON COLUMN core.equipment.serial_number IS 'Nº de série do fabricante';
COMMENT ON COLUMN core.equipment.name IS 'Nome/apelido do equipamento';
COMMENT ON COLUMN core.equipment.description IS 'Descrição';
COMMENT ON COLUMN core.equipment.status IS 'Situação atual';
COMMENT ON COLUMN core.equipment.condition IS 'Estado físico';
COMMENT ON COLUMN core.equipment.is_critical IS 'Crítico? (sobrepõe a regra da categoria)';
COMMENT ON COLUMN core.equipment.home_location_id IS 'Sede "dona" do equipamento';
COMMENT ON COLUMN core.equipment.current_location_id IS 'Sede onde está agora';
COMMENT ON COLUMN core.equipment.current_vehicle_id IS 'Veículo atual (cache do vínculo aberto em ops.equipment_assignment)';
COMMENT ON COLUMN core.equipment.current_compartment_id IS 'Compartimento atual';
COMMENT ON COLUMN core.equipment.custodian_person_id IS 'Pessoa responsável (termo de responsabilidade)';
COMMENT ON COLUMN core.equipment.current_tag_id IS 'Tag primária ativa (cache de rfid.tag_binding)';
COMMENT ON COLUMN core.equipment.supplier_id IS 'Fornecedor da compra';
COMMENT ON COLUMN core.equipment.acquired_on IS 'Data de aquisição';
COMMENT ON COLUMN core.equipment.acquisition_cost IS 'Custo de aquisição';
COMMENT ON COLUMN core.equipment.currency IS 'Moeda';
COMMENT ON COLUMN core.equipment.invoice_number IS 'Nota fiscal de compra';
COMMENT ON COLUMN core.equipment.warranty_expires_on IS 'Fim da garantia';
COMMENT ON COLUMN core.equipment.last_inspection_at IS 'Última inspeção';
COMMENT ON COLUMN core.equipment.next_calibration_due_on IS 'Próxima calibração';
COMMENT ON COLUMN core.equipment.next_maintenance_due_on IS 'Próxima manutenção preventiva';
COMMENT ON COLUMN core.equipment.last_seen_at IS 'Última leitura RFID do equipamento';
COMMENT ON COLUMN core.equipment.last_seen_reader_id IS 'Leitor da última leitura';
COMMENT ON COLUMN core.equipment.last_seen_location_id IS 'Sede da última leitura';
COMMENT ON COLUMN core.equipment.last_seen_vehicle_id IS 'Veículo da última leitura';
COMMENT ON COLUMN core.equipment.disposed_on IS 'Data de baixa';
COMMENT ON COLUMN core.equipment.disposal_reason IS 'Motivo da baixa';
COMMENT ON COLUMN core.equipment.notes IS 'Observações livres';
COMMENT ON COLUMN core.equipment.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN core.equipment.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN core.equipment.created_by IS 'Usuário que criou';
COMMENT ON COLUMN core.equipment.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN core.equipment.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE rfid.tag IS 'Tag física (chip). Identificada por EPC e TID. O vínculo com equipamento/veículo é feito em rfid.tag_binding.';
COMMENT ON COLUMN rfid.tag.tag_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN rfid.tag.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN rfid.tag.epc IS 'EPC gravado na tag (hex maiúsculo)';
COMMENT ON COLUMN rfid.tag.tid IS 'TID do chip (único, imutável — anticlonagem)';
COMMENT ON COLUMN rfid.tag.manufacturer IS 'Fabricante da tag';
COMMENT ON COLUMN rfid.tag.chip_model IS 'Modelo do chip';
COMMENT ON COLUMN rfid.tag.memory_user_bits IS 'Memória de usuário (bits)';
COMMENT ON COLUMN rfid.tag.printed_code IS 'Código impresso na etiqueta (QR/barras/serial visual)';
COMMENT ON COLUMN rfid.tag.lot_number IS 'Lote de compra da tag';
COMMENT ON COLUMN rfid.tag.status IS 'Ciclo de vida da tag';
COMMENT ON COLUMN rfid.tag.is_locked IS 'Memória travada (lock) contra regravação?';
COMMENT ON COLUMN rfid.tag.access_password_enc IS 'Senha de acesso criptografada (nunca em texto puro)';
COMMENT ON COLUMN rfid.tag.kill_password_enc IS 'Senha de kill criptografada';
COMMENT ON COLUMN rfid.tag.encoded_at IS 'Quando o EPC foi gravado';
COMMENT ON COLUMN rfid.tag.activated_at IS 'Quando entrou em operação';
COMMENT ON COLUMN rfid.tag.retired_at IS 'Quando foi aposentada';
COMMENT ON COLUMN rfid.tag.retired_reason IS 'Motivo da aposentadoria';
COMMENT ON COLUMN rfid.tag.battery_pct IS 'Bateria (%) — só tags ativas';
COMMENT ON COLUMN rfid.tag.last_seen_at IS 'Última leitura da tag';
COMMENT ON COLUMN rfid.tag.last_seen_reader_id IS 'Último leitor';
COMMENT ON COLUMN rfid.tag.last_rssi_dbm IS 'RSSI da última leitura';
COMMENT ON COLUMN rfid.tag.read_count_total IS 'Total de leituras acumulado (contador aproximado)';
COMMENT ON COLUMN rfid.tag.notes IS 'Observações livres';
COMMENT ON COLUMN rfid.tag.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN rfid.tag.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN rfid.tag.created_by IS 'Usuário que criou';
COMMENT ON COLUMN rfid.tag.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN rfid.tag.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE rfid.tag_binding IS 'Vínculo tag ↔ entidade (equipamento, veículo, pessoa, sede) COM histórico. Troca de tag = fechar vínculo e abrir outro.';
COMMENT ON COLUMN rfid.tag_binding.tag_binding_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN rfid.tag_binding.tag_id IS 'Tag';
COMMENT ON COLUMN rfid.tag_binding.entity_type IS 'Tipo da entidade vinculada';
COMMENT ON COLUMN rfid.tag_binding.equipment_id IS 'Equipamento (quando entity_type = EQUIPMENT)';
COMMENT ON COLUMN rfid.tag_binding.vehicle_id IS 'Veículo (quando entity_type = VEHICLE)';
COMMENT ON COLUMN rfid.tag_binding.person_id IS 'Pessoa (quando entity_type = PERSON)';
COMMENT ON COLUMN rfid.tag_binding.location_id IS 'Sede (quando entity_type = LOCATION)';
COMMENT ON COLUMN rfid.tag_binding.is_primary IS 'Tag principal (permite tags redundantes por item)';
COMMENT ON COLUMN rfid.tag_binding.bound_at IS 'Início do vínculo';
COMMENT ON COLUMN rfid.tag_binding.unbound_at IS 'Fim do vínculo (NULL = vigente)';
COMMENT ON COLUMN rfid.tag_binding.unbind_reason IS 'Motivo do desvínculo';
COMMENT ON COLUMN rfid.tag_binding.is_current IS 'Vínculo vigente (coluna gerada)';
COMMENT ON COLUMN rfid.tag_binding.notes IS 'Observações livres';
COMMENT ON COLUMN rfid.tag_binding.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN rfid.tag_binding.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN rfid.tag_binding.created_by IS 'Usuário que criou';
COMMENT ON COLUMN rfid.tag_binding.updated_by IS 'Usuário que alterou por último';
COMMENT ON TABLE rfid.reader IS 'Leitor RFID (portal fixo, coletor portátil, leitor embarcado no veículo).';
COMMENT ON COLUMN rfid.reader.reader_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN rfid.reader.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN rfid.reader.location_id IS 'Sede onde está instalado/lotado';
COMMENT ON COLUMN rfid.reader.zone_id IS 'Zona de instalação';
COMMENT ON COLUMN rfid.reader.vehicle_id IS 'Veículo (se embarcado)';
COMMENT ON COLUMN rfid.reader.supplier_id IS 'Fornecedor';
COMMENT ON COLUMN rfid.reader.code IS 'Código único por organização';
COMMENT ON COLUMN rfid.reader.name IS 'Nome';
COMMENT ON COLUMN rfid.reader.reader_type IS 'Tipo de leitor';
COMMENT ON COLUMN rfid.reader.manufacturer IS 'Fabricante';
COMMENT ON COLUMN rfid.reader.model IS 'Modelo';
COMMENT ON COLUMN rfid.reader.serial_number IS 'Nº de série';
COMMENT ON COLUMN rfid.reader.mac_address IS 'MAC';
COMMENT ON COLUMN rfid.reader.ip_address IS 'IP configurado';
COMMENT ON COLUMN rfid.reader.hostname IS 'Hostname';
COMMENT ON COLUMN rfid.reader.port IS 'Porta de comunicação';
COMMENT ON COLUMN rfid.reader.firmware_version IS 'Versão de firmware';
COMMENT ON COLUMN rfid.reader.antenna_count IS 'Quantidade de portas de antena';
COMMENT ON COLUMN rfid.reader.max_tx_power_dbm IS 'Potência máxima configurada';
COMMENT ON COLUMN rfid.reader.default_direction IS 'Sentido padrão das leituras (portal de entrada/saída)';
COMMENT ON COLUMN rfid.reader.status IS 'Status operacional';
COMMENT ON COLUMN rfid.reader.last_heartbeat_at IS 'Último heartbeat recebido';
COMMENT ON COLUMN rfid.reader.last_ip IS 'Último IP visto';
COMMENT ON COLUMN rfid.reader.api_key_hash IS 'Hash da chave de API do leitor (ingestão)';
COMMENT ON COLUMN rfid.reader.config IS 'Configuração (modo de leitura, sessão, filtros, dwell)';
COMMENT ON COLUMN rfid.reader.installed_on IS 'Data de instalação';
COMMENT ON COLUMN rfid.reader.warranty_expires_on IS 'Fim da garantia';
COMMENT ON COLUMN rfid.reader.is_active IS 'Registro ativo? Preferir desativar a apagar';
COMMENT ON COLUMN rfid.reader.notes IS 'Observações livres';
COMMENT ON COLUMN rfid.reader.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN rfid.reader.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN rfid.reader.created_by IS 'Usuário que criou';
COMMENT ON COLUMN rfid.reader.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN rfid.reader.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE rfid.antenna IS 'Antena ligada a uma porta de um leitor. Guarda posicionamento físico para análise de cobertura.';
COMMENT ON COLUMN rfid.antenna.antenna_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN rfid.antenna.reader_id IS 'Leitor';
COMMENT ON COLUMN rfid.antenna.port_number IS 'Porta no leitor (1..N)';
COMMENT ON COLUMN rfid.antenna.name IS 'Nome';
COMMENT ON COLUMN rfid.antenna.zone_id IS 'Zona coberta';
COMMENT ON COLUMN rfid.antenna.gain_dbi IS 'Ganho (dBi)';
COMMENT ON COLUMN rfid.antenna.tx_power_dbm IS 'Potência específica da antena (sobrepõe a do leitor)';
COMMENT ON COLUMN rfid.antenna.rx_sensitivity_dbm IS 'Sensibilidade de recepção (dBm)';
COMMENT ON COLUMN rfid.antenna.beam_angle_deg IS 'Abertura do feixe (graus)';
COMMENT ON COLUMN rfid.antenna.mounting_position IS 'Descrição da posição';
COMMENT ON COLUMN rfid.antenna.mounting_height_cm IS 'Altura de instalação (cm)';
COMMENT ON COLUMN rfid.antenna.azimuth_deg IS 'Azimute (graus)';
COMMENT ON COLUMN rfid.antenna.tilt_deg IS 'Inclinação (graus)';
COMMENT ON COLUMN rfid.antenna.cable_loss_db IS 'Perda do cabo (dB)';
COMMENT ON COLUMN rfid.antenna.is_enabled IS 'Antena habilitada?';
COMMENT ON COLUMN rfid.antenna.notes IS 'Observações livres';
COMMENT ON COLUMN rfid.antenna.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN rfid.antenna.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN rfid.antenna.created_by IS 'Usuário que criou';
COMMENT ON COLUMN rfid.antenna.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN rfid.antenna.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE rfid.scan_session IS 'Sessão de conferência/inventário (ex.: checklist de saída de um veículo). Agrupa leituras e resultados.';
COMMENT ON COLUMN rfid.scan_session.session_id IS 'Identificador da sessão';
COMMENT ON COLUMN rfid.scan_session.public_id IS 'Identificador público (UUID) para APIs, QR codes e links externos';
COMMENT ON COLUMN rfid.scan_session.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN rfid.scan_session.session_type IS 'Tipo de sessão';
COMMENT ON COLUMN rfid.scan_session.status IS 'Status';
COMMENT ON COLUMN rfid.scan_session.vehicle_id IS 'Veículo conferido';
COMMENT ON COLUMN rfid.scan_session.location_id IS 'Sede onde ocorre';
COMMENT ON COLUMN rfid.scan_session.zone_id IS 'Zona';
COMMENT ON COLUMN rfid.scan_session.reader_id IS 'Leitor/coletor utilizado';
COMMENT ON COLUMN rfid.scan_session.operator_person_id IS 'Quem executou a conferência';
COMMENT ON COLUMN rfid.scan_session.driver_person_id IS 'Motorista que assume/devolve o veículo';
COMMENT ON COLUMN rfid.scan_session.equipment_kit_id IS 'Kit esperado usado na comparação';
COMMENT ON COLUMN rfid.scan_session.started_at IS 'Início';
COMMENT ON COLUMN rfid.scan_session.ended_at IS 'Fim';
COMMENT ON COLUMN rfid.scan_session.expected_count IS 'Qtd. esperada (cache)';
COMMENT ON COLUMN rfid.scan_session.found_count IS 'Qtd. OK (cache)';
COMMENT ON COLUMN rfid.scan_session.missing_count IS 'Qtd. MISSING (cache)';
COMMENT ON COLUMN rfid.scan_session.extra_count IS 'Qtd. EXTRA (cache)';
COMMENT ON COLUMN rfid.scan_session.unknown_count IS 'Qtd. UNKNOWN_TAG (cache)';
COMMENT ON COLUMN rfid.scan_session.is_compliant IS 'Conforme? (todos OK) — preenchido ao concluir';
COMMENT ON COLUMN rfid.scan_session.odometer_km IS 'Hodômetro no momento';
COMMENT ON COLUMN rfid.scan_session.latitude IS 'Latitude WGS84';
COMMENT ON COLUMN rfid.scan_session.longitude IS 'Longitude WGS84';
COMMENT ON COLUMN rfid.scan_session.device_id IS 'ID do coletor/app';
COMMENT ON COLUMN rfid.scan_session.app_version IS 'Versão do app';
COMMENT ON COLUMN rfid.scan_session.client_session_uuid IS 'UUID gerado no cliente (idempotência em sincronização offline)';
COMMENT ON COLUMN rfid.scan_session.signed_by_person_id IS 'Quem assinou/aceitou o resultado';
COMMENT ON COLUMN rfid.scan_session.signed_at IS 'Quando assinou';
COMMENT ON COLUMN rfid.scan_session.notes IS 'Observações livres';
COMMENT ON COLUMN rfid.scan_session.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN rfid.scan_session.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN rfid.scan_session.created_by IS 'Usuário que criou';
COMMENT ON COLUMN rfid.scan_session.updated_by IS 'Usuário que alterou por último';
COMMENT ON TABLE rfid.scan_result IS 'Resultado por item da sessão: usa rfid.result_status (OK, MISSING, EXTRA, UNKNOWN_TAG…).';
COMMENT ON COLUMN rfid.scan_result.scan_result_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN rfid.scan_result.session_id IS 'Sessão';
COMMENT ON COLUMN rfid.scan_result.result_status IS 'Resultado da conferência do item';
COMMENT ON COLUMN rfid.scan_result.equipment_id IS 'Equipamento (NULL se tag desconhecida)';
COMMENT ON COLUMN rfid.scan_result.tag_id IS 'Tag cadastrada (NULL se desconhecida)';
COMMENT ON COLUMN rfid.scan_result.epc IS 'EPC lido (obrigatório para UNKNOWN_TAG)';
COMMENT ON COLUMN rfid.scan_result.expected_vehicle_id IS 'Veículo ao qual o item deveria estar atrelado';
COMMENT ON COLUMN rfid.scan_result.found_vehicle_id IS 'Veículo onde o item foi lido';
COMMENT ON COLUMN rfid.scan_result.antenna_id IS 'Antena com melhor leitura';
COMMENT ON COLUMN rfid.scan_result.first_read_at IS 'Primeira leitura na sessão';
COMMENT ON COLUMN rfid.scan_result.last_read_at IS 'Última leitura na sessão';
COMMENT ON COLUMN rfid.scan_result.read_count IS 'Nº de leituras';
COMMENT ON COLUMN rfid.scan_result.max_rssi_dbm IS 'Maior RSSI';
COMMENT ON COLUMN rfid.scan_result.avg_rssi_dbm IS 'RSSI médio';
COMMENT ON COLUMN rfid.scan_result.resolution_status IS 'Tratativa da divergência';
COMMENT ON COLUMN rfid.scan_result.resolved_by IS 'Quem tratou';
COMMENT ON COLUMN rfid.scan_result.resolved_at IS 'Quando tratou';
COMMENT ON COLUMN rfid.scan_result.resolution_note IS 'Justificativa';
COMMENT ON COLUMN rfid.scan_result.alert_id IS 'Alerta gerado';
COMMENT ON COLUMN rfid.scan_result.created_at IS 'Data/hora de criação do registro';
COMMENT ON TABLE ops.equipment_kit IS 'Kit padrão esperado em veículos (cabeçalho). Versionado: mudar o kit gera nova versão.';
COMMENT ON COLUMN ops.equipment_kit.equipment_kit_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN ops.equipment_kit.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN ops.equipment_kit.code IS 'Código do kit';
COMMENT ON COLUMN ops.equipment_kit.name IS 'Nome';
COMMENT ON COLUMN ops.equipment_kit.description IS 'Descrição';
COMMENT ON COLUMN ops.equipment_kit.vehicle_category IS 'Categoria de veículo a que se aplica';
COMMENT ON COLUMN ops.equipment_kit.version IS 'Versão do kit';
COMMENT ON COLUMN ops.equipment_kit.is_active IS 'Registro ativo? Preferir desativar a apagar';
COMMENT ON COLUMN ops.equipment_kit.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN ops.equipment_kit.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN ops.equipment_kit.created_by IS 'Usuário que criou';
COMMENT ON COLUMN ops.equipment_kit.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN ops.equipment_kit.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE ops.equipment_kit_item IS 'Itens do kit: quais categorias/modelos e quantas unidades são esperadas. Base da comparação esperado × lido.';
COMMENT ON COLUMN ops.equipment_kit_item.equipment_kit_item_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN ops.equipment_kit_item.equipment_kit_id IS 'Kit';
COMMENT ON COLUMN ops.equipment_kit_item.equipment_category_id IS 'Categoria exigida';
COMMENT ON COLUMN ops.equipment_kit_item.equipment_model_id IS 'Modelo específico (NULL = qualquer da categoria)';
COMMENT ON COLUMN ops.equipment_kit_item.quantity_required IS 'Quantidade exigida';
COMMENT ON COLUMN ops.equipment_kit_item.is_mandatory IS 'Obrigatório? (falta gera alerta)';
COMMENT ON COLUMN ops.equipment_kit_item.notes IS 'Observações livres';
COMMENT ON COLUMN ops.equipment_kit_item.created_at IS 'Data/hora de criação do registro';
COMMENT ON TABLE ops.vehicle_location_assignment IS 'Histórico do vínculo veículo ↔ sede (base fixa, alocação temporária, transferência). Impede sobreposição de bases.';
COMMENT ON COLUMN ops.vehicle_location_assignment.vehicle_location_assignment_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN ops.vehicle_location_assignment.vehicle_id IS 'Veículo';
COMMENT ON COLUMN ops.vehicle_location_assignment.location_id IS 'Sede';
COMMENT ON COLUMN ops.vehicle_location_assignment.assignment_type IS 'Tipo de vínculo';
COMMENT ON COLUMN ops.vehicle_location_assignment.valid_from IS 'Início da vigência';
COMMENT ON COLUMN ops.vehicle_location_assignment.valid_to IS 'Fim da vigência (NULL = vigente)';
COMMENT ON COLUMN ops.vehicle_location_assignment.reason IS 'Motivo';
COMMENT ON COLUMN ops.vehicle_location_assignment.document_number IS 'Documento de autorização/transferência';
COMMENT ON COLUMN ops.vehicle_location_assignment.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN ops.vehicle_location_assignment.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN ops.vehicle_location_assignment.created_by IS 'Usuário que criou';
COMMENT ON COLUMN ops.vehicle_location_assignment.updated_by IS 'Usuário que alterou por último';
COMMENT ON TABLE ops.equipment_assignment IS 'Histórico do vínculo equipamento ↔ veículo (e compartimento). Um equipamento só pode estar em UM veículo por vez.';
COMMENT ON COLUMN ops.equipment_assignment.equipment_assignment_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN ops.equipment_assignment.equipment_id IS 'Equipamento';
COMMENT ON COLUMN ops.equipment_assignment.vehicle_id IS 'Veículo';
COMMENT ON COLUMN ops.equipment_assignment.compartment_id IS 'Compartimento';
COMMENT ON COLUMN ops.equipment_assignment.assigned_at IS 'Início do vínculo';
COMMENT ON COLUMN ops.equipment_assignment.unassigned_at IS 'Fim do vínculo (NULL = vigente)';
COMMENT ON COLUMN ops.equipment_assignment.assigned_by_person_id IS 'Quem atribuiu';
COMMENT ON COLUMN ops.equipment_assignment.reason IS 'Motivo da atribuição/remoção';
COMMENT ON COLUMN ops.equipment_assignment.source_session_id IS 'Sessão RFID que originou o vínculo';
COMMENT ON COLUMN ops.equipment_assignment.is_current IS 'Vínculo vigente (coluna gerada)';
COMMENT ON COLUMN ops.equipment_assignment.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN ops.equipment_assignment.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN ops.equipment_assignment.created_by IS 'Usuário que criou';
COMMENT ON COLUMN ops.equipment_assignment.updated_by IS 'Usuário que alterou por último';
COMMENT ON TABLE ops.alert IS 'Alertas operacionais (ausência, saída não autorizada, leitor offline, vencimentos…) com ciclo de tratamento.';
COMMENT ON COLUMN ops.alert.alert_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN ops.alert.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN ops.alert.alert_type IS 'Tipo';
COMMENT ON COLUMN ops.alert.severity IS 'Severidade';
COMMENT ON COLUMN ops.alert.status IS 'Status';
COMMENT ON COLUMN ops.alert.title IS 'Título curto';
COMMENT ON COLUMN ops.alert.message IS 'Descrição detalhada';
COMMENT ON COLUMN ops.alert.equipment_id IS 'Equipamento relacionado';
COMMENT ON COLUMN ops.alert.vehicle_id IS 'Veículo relacionado';
COMMENT ON COLUMN ops.alert.location_id IS 'Sede relacionada';
COMMENT ON COLUMN ops.alert.reader_id IS 'Leitor relacionado';
COMMENT ON COLUMN ops.alert.tag_id IS 'Tag relacionada';
COMMENT ON COLUMN ops.alert.session_id IS 'Sessão relacionada';
COMMENT ON COLUMN ops.alert.dedup_key IS 'Chave de deduplicação (evita alerta repetido enquanto aberto)';
COMMENT ON COLUMN ops.alert.occurrence_count IS 'Quantas vezes o mesmo alerta voltou a ocorrer';
COMMENT ON COLUMN ops.alert.details IS 'Dados estruturados do contexto';
COMMENT ON COLUMN ops.alert.raised_at IS 'Quando foi gerado';
COMMENT ON COLUMN ops.alert.due_at IS 'Prazo (SLA) de tratamento';
COMMENT ON COLUMN ops.alert.notified_at IS 'Quando a notificação foi enviada';
COMMENT ON COLUMN ops.alert.acknowledged_by IS 'Quem reconheceu';
COMMENT ON COLUMN ops.alert.acknowledged_at IS 'Quando reconheceu';
COMMENT ON COLUMN ops.alert.resolved_by IS 'Quem resolveu';
COMMENT ON COLUMN ops.alert.resolved_at IS 'Quando resolveu';
COMMENT ON COLUMN ops.alert.resolution_note IS 'Nota de resolução';
COMMENT ON COLUMN ops.alert.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN ops.alert.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN ops.alert.created_by IS 'Usuário que criou';
COMMENT ON COLUMN ops.alert.updated_by IS 'Usuário que alterou por último';
COMMENT ON TABLE ops.maintenance_order IS 'Ordens de manutenção/calibração/inspeção de equipamentos, veículos ou leitores.';
COMMENT ON COLUMN ops.maintenance_order.maintenance_order_id IS 'Identificador interno (chave substituta)';
COMMENT ON COLUMN ops.maintenance_order.organization_id IS 'Organização (tenant) dona do registro';
COMMENT ON COLUMN ops.maintenance_order.order_number IS 'Nº da ordem (único por organização)';
COMMENT ON COLUMN ops.maintenance_order.maintenance_type IS 'Tipo';
COMMENT ON COLUMN ops.maintenance_order.status IS 'Status';
COMMENT ON COLUMN ops.maintenance_order.equipment_id IS 'Equipamento (um e somente um alvo)';
COMMENT ON COLUMN ops.maintenance_order.vehicle_id IS 'Veículo (um e somente um alvo)';
COMMENT ON COLUMN ops.maintenance_order.reader_id IS 'Leitor (um e somente um alvo)';
COMMENT ON COLUMN ops.maintenance_order.supplier_id IS 'Fornecedor/oficina';
COMMENT ON COLUMN ops.maintenance_order.technician_person_id IS 'Técnico responsável';
COMMENT ON COLUMN ops.maintenance_order.opened_at IS 'Abertura';
COMMENT ON COLUMN ops.maintenance_order.scheduled_for IS 'Data agendada';
COMMENT ON COLUMN ops.maintenance_order.started_at IS 'Início da execução';
COMMENT ON COLUMN ops.maintenance_order.completed_at IS 'Conclusão';
COMMENT ON COLUMN ops.maintenance_order.description IS 'Serviço solicitado';
COMMENT ON COLUMN ops.maintenance_order.findings IS 'Constatações/laudo';
COMMENT ON COLUMN ops.maintenance_order.cost_parts IS 'Custo de peças';
COMMENT ON COLUMN ops.maintenance_order.cost_labor IS 'Custo de mão de obra';
COMMENT ON COLUMN ops.maintenance_order.currency IS 'Moeda';
COMMENT ON COLUMN ops.maintenance_order.certificate_number IS 'Nº do certificado (calibração)';
COMMENT ON COLUMN ops.maintenance_order.next_due_on IS 'Próximo vencimento gerado';
COMMENT ON COLUMN ops.maintenance_order.odometer_km IS 'Hodômetro (se veículo)';
COMMENT ON COLUMN ops.maintenance_order.attachments IS 'Anexos (URLs de laudos/fotos)';
COMMENT ON COLUMN ops.maintenance_order.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN ops.maintenance_order.updated_at IS 'Data/hora da última alteração (trigger)';
COMMENT ON COLUMN ops.maintenance_order.created_by IS 'Usuário que criou';
COMMENT ON COLUMN ops.maintenance_order.updated_by IS 'Usuário que alterou por último';
COMMENT ON COLUMN ops.maintenance_order.deleted_at IS 'Exclusão lógica (soft delete): preenchido = excluído';
COMMENT ON TABLE audit.audit_log IS 'Trilha de auditoria genérica alimentada por trigger (INSERT/UPDATE/DELETE).';
COMMENT ON COLUMN audit.audit_log.audit_id IS 'Identificador';
COMMENT ON COLUMN audit.audit_log.changed_at IS 'Momento da mudança';
COMMENT ON COLUMN audit.audit_log.table_schema IS 'Schema da tabela alterada';
COMMENT ON COLUMN audit.audit_log.table_name IS 'Nome da tabela alterada';
COMMENT ON COLUMN audit.audit_log.record_pk IS 'Chave primária do registro (texto)';
COMMENT ON COLUMN audit.audit_log.action IS 'Ação';
COMMENT ON COLUMN audit.audit_log.old_data IS 'Linha antes da mudança';
COMMENT ON COLUMN audit.audit_log.new_data IS 'Linha depois da mudança';
COMMENT ON COLUMN audit.audit_log.changed_columns IS 'Colunas alteradas (UPDATE)';
COMMENT ON COLUMN audit.audit_log.changed_by IS 'Usuário responsável';
COMMENT ON COLUMN audit.audit_log.request_id IS 'ID da requisição/transação lógica';
COMMENT ON COLUMN audit.audit_log.client_ip IS 'IP do cliente';
COMMENT ON COLUMN audit.audit_log.application_name IS 'Aplicação de origem';
