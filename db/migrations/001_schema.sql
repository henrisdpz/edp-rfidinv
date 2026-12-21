CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA core;
CREATE SCHEMA rfid;
CREATE SCHEMA ops;
CREATE SCHEMA audit;
CREATE TYPE core.location_type AS ENUM ('HEADQUARTERS', 'BRANCH', 'WAREHOUSE', 'DISTRIBUTION_CENTER', 'GARAGE', 'YARD', 'WORKSHOP', 'CUSTOMER_SITE', 'OTHER');
CREATE TYPE core.zone_type AS ENUM ('DOCK', 'STORAGE', 'PARKING', 'GATE', 'WORKSHOP', 'OFFICE', 'OTHER');
CREATE TYPE core.vehicle_category AS ENUM ('CAR', 'MOTORCYCLE', 'VAN', 'PICKUP', 'TRUCK', 'HEAVY_TRUCK', 'BUS', 'TRAILER', 'AMBULANCE', 'SPECIAL', 'OTHER');
CREATE TYPE core.vehicle_status AS ENUM ('ACTIVE', 'INACTIVE', 'IN_MAINTENANCE', 'RESERVED', 'SOLD', 'SCRAPPED', 'STOLEN');
CREATE TYPE core.fuel_type AS ENUM ('GASOLINE', 'ETHANOL', 'FLEX', 'DIESEL', 'CNG', 'ELECTRIC', 'HYBRID', 'OTHER');
CREATE TYPE core.ownership_type AS ENUM ('OWNED', 'LEASED', 'RENTED', 'THIRD_PARTY');
CREATE TYPE core.compartment_type AS ENUM ('CABIN', 'TRUNK', 'CARGO_BOX', 'TOOLBOX', 'ROOF_RACK', 'SIDE_BAY', 'OTHER');
CREATE TYPE core.equipment_status AS ENUM ('IN_STOCK', 'ASSIGNED', 'IN_TRANSIT', 'IN_MAINTENANCE', 'LOANED', 'QUARANTINE', 'LOST', 'DISCARDED');
CREATE TYPE core.equipment_condition AS ENUM ('NEW', 'GOOD', 'FAIR', 'POOR', 'DAMAGED');
CREATE TYPE core.person_type AS ENUM ('EMPLOYEE', 'DRIVER', 'TECHNICIAN', 'CONTRACTOR', 'OTHER');
CREATE TYPE core.user_role AS ENUM ('ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR', 'VIEWER', 'SERVICE');
CREATE TYPE rfid.tag_type AS ENUM ('UHF_EPC_GEN2', 'UHF_EPC_GEN2V2', 'HF_ISO15693', 'HF_NFC', 'LF_125KHZ', 'ACTIVE_BLE', 'ACTIVE_2_4GHZ');
CREATE TYPE rfid.tag_form_factor AS ENUM ('ADHESIVE_LABEL', 'HARD_TAG', 'ON_METAL', 'WINDSHIELD', 'CABLE_TIE', 'EMBEDDED', 'KEY_FOB', 'CARD');
CREATE TYPE rfid.tag_status AS ENUM ('NEW', 'ENCODED', 'ACTIVE', 'DAMAGED', 'LOST', 'RETIRED');
CREATE TYPE rfid.binding_entity AS ENUM ('EQUIPMENT', 'VEHICLE', 'PERSON', 'LOCATION');
CREATE TYPE rfid.reader_type AS ENUM ('FIXED_PORTAL', 'FIXED_SINGLE_ANTENNA', 'HANDHELD', 'VEHICLE_MOUNTED', 'DESKTOP_ENCODER', 'GATEWAY_BLE');
CREATE TYPE rfid.reader_status AS ENUM ('ONLINE', 'OFFLINE', 'DEGRADED', 'MAINTENANCE', 'DECOMMISSIONED');
CREATE TYPE rfid.reader_protocol AS ENUM ('LLRP', 'MQTT', 'HTTP_REST', 'WEBSOCKET', 'SERIAL', 'TCP_RAW', 'VENDOR_SDK');
CREATE TYPE rfid.rf_region AS ENUM ('ANATEL_BR', 'FCC_US', 'ETSI_EU', 'OTHER');
CREATE TYPE rfid.antenna_polarization AS ENUM ('LINEAR', 'CIRCULAR_RIGHT', 'CIRCULAR_LEFT');
CREATE TYPE rfid.read_direction AS ENUM ('IN', 'OUT', 'UNKNOWN');
CREATE TYPE rfid.read_source AS ENUM ('FIXED_READER', 'HANDHELD', 'MOBILE_APP', 'IMPORT', 'SIMULATOR');
CREATE TYPE rfid.session_type AS ENUM ('VEHICLE_CHECK_OUT', 'VEHICLE_CHECK_IN', 'VEHICLE_AUDIT', 'LOCATION_INVENTORY', 'SPOT_CHECK', 'PORTAL_PASS');
CREATE TYPE rfid.session_status AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'COMPLETED_WITH_DIVERGENCE', 'CANCELLED', 'EXPIRED');
CREATE TYPE rfid.result_status AS ENUM ('OK', 'MISSING', 'EXTRA', 'UNKNOWN_TAG', 'WRONG_VEHICLE', 'INACTIVE_TAG', 'DAMAGED');
CREATE TYPE rfid.resolution_status AS ENUM ('PENDING', 'ACKNOWLEDGED', 'RESOLVED', 'IGNORED', 'ESCALATED');
CREATE TYPE ops.movement_type AS ENUM ('LOAD', 'UNLOAD', 'CHECK_IN', 'CHECK_OUT', 'TRANSFER_VEHICLE', 'TRANSFER_LOCATION', 'LOSS', 'FOUND', 'MAINTENANCE_OUT', 'MAINTENANCE_IN', 'DISPOSAL', 'ADJUSTMENT');
CREATE TYPE ops.detection_method AS ENUM ('RFID_PORTAL', 'RFID_HANDHELD', 'MANUAL', 'BARCODE', 'SYSTEM');
CREATE TYPE ops.assignment_type AS ENUM ('BASE', 'TEMPORARY', 'TRANSFER');
CREATE TYPE ops.alert_type AS ENUM ('EQUIPMENT_MISSING', 'UNAUTHORIZED_EXIT', 'UNKNOWN_TAG_DETECTED', 'WRONG_VEHICLE', 'KIT_INCOMPLETE', 'READER_OFFLINE', 'LOW_READ_RATE', 'TAG_DUPLICATED', 'CALIBRATION_DUE', 'MAINTENANCE_DUE', 'WARRANTY_EXPIRING', 'GEOFENCE_VIOLATION');
CREATE TYPE ops.alert_severity AS ENUM ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE ops.alert_status AS ENUM ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED');
CREATE TYPE ops.maintenance_type AS ENUM ('PREVENTIVE', 'CORRECTIVE', 'CALIBRATION', 'INSPECTION', 'UPGRADE');
CREATE TYPE ops.maintenance_status AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'OVERDUE');
CREATE TYPE audit.action_type AS ENUM ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE');
CREATE DOMAIN core.country_code AS char(2) CHECK (VALUE ~ '^[A-Z]{2}$');
CREATE DOMAIN core.latitude AS numeric(9,6) CHECK (VALUE BETWEEN -90 AND 90);
CREATE DOMAIN core.longitude AS numeric(9,6) CHECK (VALUE BETWEEN -180 AND 180);
CREATE DOMAIN core.email AS text CHECK (VALUE ~* '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$');
CREATE DOMAIN core.phone AS text CHECK (VALUE ~ '^[+]?[0-9 ()-]{7,20}$');
CREATE DOMAIN core.postal_code AS text CHECK (VALUE ~ '^[0-9A-Za-z -]{3,12}$');
CREATE DOMAIN core.plate AS text CHECK (VALUE ~ '^[A-Z0-9]{5,8}$');
CREATE DOMAIN rfid.epc_hex AS text CHECK (VALUE ~ '^[0-9A-F]{8,64}$');
CREATE DOMAIN rfid.tid_hex AS text CHECK (VALUE ~ '^[0-9A-F]{16,48}$');
CREATE DOMAIN rfid.rssi_dbm AS numeric(5,1) CHECK (VALUE BETWEEN -120 AND 0);
CREATE DOMAIN rfid.power_dbm AS numeric(4,1) CHECK (VALUE BETWEEN 0 AND 36);
CREATE TABLE core.organization (
    organization_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (organization_id)
);
CREATE TABLE core.app_user (
    app_user_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    organization_id bigint NOT NULL,
    person_id bigint,
    username text NOT NULL,
    email core.email NOT NULL,
    password_hash text,
    auth_provider text DEFAULT 'LOCAL' NOT NULL,
    external_subject text,
    role core.user_role DEFAULT 'VIEWER' NOT NULL,
    mfa_enabled boolean DEFAULT false NOT NULL,
    failed_login_count integer DEFAULT 0 NOT NULL,
    locked_until timestamptz,
    last_login_at timestamptz,
    preferred_language text DEFAULT 'pt-BR' NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    PRIMARY KEY (app_user_id)
);
CREATE TABLE core.person (
    person_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    public_id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id bigint NOT NULL,
    person_type core.person_type DEFAULT 'EMPLOYEE' NOT NULL,
    full_name text NOT NULL,
    document_id text,
    employee_code text,
    email core.email,
    phone core.phone,
    job_title text,
    home_location_id bigint,
    license_number text,
    license_category text,
    license_expires_on date,
    hired_on date,
    terminated_on date,
    is_active boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    PRIMARY KEY (person_id)
);
CREATE TABLE core.supplier (
    supplier_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (supplier_id)
);
CREATE TABLE core.location (
    location_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (location_id)
);
CREATE TABLE core.location_zone (
    location_zone_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (location_zone_id)
);
CREATE TABLE core.vehicle (
    vehicle_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    category core.vehicle_category DEFAULT 'VAN' NOT NULL,
    fuel_type core.fuel_type,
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
    PRIMARY KEY (vehicle_id)
);
CREATE TABLE core.vehicle_compartment (
    vehicle_compartment_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    vehicle_id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    compartment_type core.compartment_type DEFAULT 'OTHER' NOT NULL,
    is_rfid_monitored boolean DEFAULT false NOT NULL,
    max_weight_kg numeric(8,2),
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    PRIMARY KEY (vehicle_compartment_id)
);
CREATE TABLE core.equipment_category (
    equipment_category_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    organization_id bigint NOT NULL,
    parent_category_id bigint,
    code text NOT NULL,
    name text NOT NULL,
    description text,
    is_critical boolean DEFAULT false NOT NULL,
    requires_calibration boolean DEFAULT false NOT NULL,
    calibration_interval_days integer,
    maintenance_interval_days integer,
    default_tag_type rfid.tag_type,
    default_tag_form_factor rfid.tag_form_factor,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    PRIMARY KEY (equipment_category_id)
);
CREATE TABLE core.equipment_model (
    equipment_model_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (equipment_model_id)
);
CREATE TABLE core.equipment (
    equipment_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (equipment_id)
);
CREATE TABLE rfid.tag (
    tag_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    organization_id bigint NOT NULL,
    epc rfid.epc_hex NOT NULL,
    tid rfid.tid_hex,
    tag_type rfid.tag_type DEFAULT 'UHF_EPC_GEN2' NOT NULL,
    form_factor rfid.tag_form_factor DEFAULT 'ADHESIVE_LABEL' NOT NULL,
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
    PRIMARY KEY (tag_id)
);
CREATE TABLE rfid.tag_binding (
    tag_binding_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    is_current boolean GENERATED ALWAYS AS (unbound_at IS NULL) STORED NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    PRIMARY KEY (tag_binding_id)
);
CREATE TABLE rfid.reader (
    reader_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    port integer CHECK (port BETWEEN 1 AND 65535),
    protocol rfid.reader_protocol DEFAULT 'LLRP' NOT NULL,
    firmware_version text,
    rf_region rfid.rf_region DEFAULT 'ANATEL_BR' NOT NULL,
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
    PRIMARY KEY (reader_id)
);
CREATE TABLE rfid.antenna (
    antenna_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    reader_id bigint NOT NULL,
    port_number smallint NOT NULL,
    name text,
    zone_id bigint,
    gain_dbi numeric(4,1),
    polarization rfid.antenna_polarization,
    tx_power_dbm rfid.power_dbm,
    rx_sensitivity_dbm numeric(5,1),
    beam_angle_deg smallint,
    mounting_position text,
    mounting_height_cm integer,
    azimuth_deg smallint CHECK (azimuth_deg BETWEEN 0 AND 359),
    tilt_deg smallint,
    cable_loss_db numeric(4,1),
    is_enabled boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    deleted_at timestamptz,
    PRIMARY KEY (antenna_id)
);
CREATE TABLE rfid.scan_session (
    session_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (session_id)
);
CREATE TABLE rfid.scan_result (
    scan_result_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (scan_result_id)
);
CREATE TABLE rfid.read_event (
    read_event_id bigserial NOT NULL,
    read_at timestamptz NOT NULL,
    received_at timestamptz DEFAULT now() NOT NULL,
    reader_id bigint NOT NULL,
    antenna_id bigint,
    session_id bigint,
    tag_id bigint,
    epc rfid.epc_hex NOT NULL,
    tid rfid.tid_hex,
    rssi_dbm rfid.rssi_dbm,
    phase_angle_deg numeric(5,2),
    doppler_hz numeric(8,2),
    channel_index smallint,
    frequency_mhz numeric(7,3),
    read_count smallint DEFAULT 1 NOT NULL,
    direction rfid.read_direction DEFAULT 'UNKNOWN' NOT NULL,
    source rfid.read_source DEFAULT 'FIXED_READER' NOT NULL,
    location_id bigint,
    vehicle_id bigint,
    latitude core.latitude,
    longitude core.longitude,
    is_processed boolean DEFAULT false NOT NULL,
    processed_at timestamptz,
    raw_payload jsonb,
    PRIMARY KEY (read_event_id, read_at)
) PARTITION BY RANGE (read_at);
CREATE TABLE rfid.reader_heartbeat (
    heartbeat_id bigserial NOT NULL,
    received_at timestamptz DEFAULT now() NOT NULL,
    reader_id bigint NOT NULL,
    status rfid.reader_status DEFAULT 'ONLINE' NOT NULL,
    cpu_pct numeric(5,2),
    memory_pct numeric(5,2),
    temperature_c numeric(5,2),
    uptime_seconds bigint,
    firmware_version text,
    ip_address inet,
    antennas_connected smallint,
    reads_last_minute integer,
    error_code text,
    error_message text,
    raw_payload jsonb,
    PRIMARY KEY (heartbeat_id, received_at)
) PARTITION BY RANGE (received_at);
CREATE TABLE ops.equipment_kit (
    equipment_kit_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (equipment_kit_id)
);
CREATE TABLE ops.equipment_kit_item (
    equipment_kit_item_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    equipment_kit_id bigint NOT NULL,
    equipment_category_id bigint NOT NULL,
    equipment_model_id bigint,
    quantity_required smallint DEFAULT 1 NOT NULL CHECK (quantity_required > 0),
    is_mandatory boolean DEFAULT true NOT NULL,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    PRIMARY KEY (equipment_kit_item_id)
);
CREATE TABLE ops.vehicle_location_assignment (
    vehicle_location_assignment_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (vehicle_location_assignment_id)
);
CREATE TABLE ops.equipment_assignment (
    equipment_assignment_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    equipment_id bigint NOT NULL,
    vehicle_id bigint NOT NULL,
    compartment_id bigint,
    assigned_at timestamptz DEFAULT now() NOT NULL,
    unassigned_at timestamptz,
    assigned_by_person_id bigint,
    reason text,
    source_session_id bigint,
    is_current boolean GENERATED ALWAYS AS (unassigned_at IS NULL) STORED NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    created_by bigint,
    updated_by bigint,
    PRIMARY KEY (equipment_assignment_id)
);
CREATE TABLE ops.movement (
    movement_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    organization_id bigint NOT NULL,
    equipment_id bigint NOT NULL,
    movement_type ops.movement_type NOT NULL,
    occurred_at timestamptz NOT NULL,
    recorded_at timestamptz DEFAULT now() NOT NULL,
    from_vehicle_id bigint,
    to_vehicle_id bigint,
    from_location_id bigint,
    to_location_id bigint,
    detection_method ops.detection_method DEFAULT 'MANUAL' NOT NULL,
    reader_id bigint,
    read_event_id bigint,
    session_id bigint,
    performed_by_person_id bigint,
    latitude core.latitude,
    longitude core.longitude,
    notes text,
    created_at timestamptz DEFAULT now() NOT NULL,
    PRIMARY KEY (movement_id)
);
CREATE TABLE ops.alert (
    alert_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (alert_id)
);
CREATE TABLE ops.maintenance_order (
    maintenance_order_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (maintenance_order_id)
);
CREATE TABLE audit.audit_log (
    audit_id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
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
    PRIMARY KEY (audit_id)
);
ALTER TABLE core.app_user ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE core.app_user ADD FOREIGN KEY (person_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE core.person ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE core.person ADD FOREIGN KEY (home_location_id) REFERENCES core.location (location_id) ON DELETE SET NULL;
ALTER TABLE core.supplier ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE core.location ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE core.location ADD FOREIGN KEY (parent_location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE core.location ADD FOREIGN KEY (manager_person_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE core.location_zone ADD FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE core.vehicle ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE core.vehicle ADD FOREIGN KEY (base_location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE core.vehicle ADD FOREIGN KEY (current_location_id) REFERENCES core.location (location_id) ON DELETE SET NULL;
ALTER TABLE core.vehicle ADD FOREIGN KEY (current_zone_id) REFERENCES core.location_zone (location_zone_id) ON DELETE SET NULL;
ALTER TABLE core.vehicle ADD FOREIGN KEY (default_kit_id) REFERENCES ops.equipment_kit (equipment_kit_id) ON DELETE SET NULL;
ALTER TABLE core.vehicle ADD FOREIGN KEY (default_driver_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE core.vehicle_compartment ADD FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE core.equipment_category ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE core.equipment_category ADD FOREIGN KEY (parent_category_id) REFERENCES core.equipment_category (equipment_category_id) ON DELETE RESTRICT;
ALTER TABLE core.equipment_model ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE core.equipment_model ADD FOREIGN KEY (equipment_category_id) REFERENCES core.equipment_category (equipment_category_id) ON DELETE RESTRICT;
ALTER TABLE core.equipment ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE core.equipment ADD FOREIGN KEY (equipment_model_id) REFERENCES core.equipment_model (equipment_model_id) ON DELETE RESTRICT;
ALTER TABLE core.equipment ADD FOREIGN KEY (home_location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE core.equipment ADD FOREIGN KEY (current_location_id) REFERENCES core.location (location_id) ON DELETE SET NULL;
ALTER TABLE core.equipment ADD FOREIGN KEY (current_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE SET NULL;
ALTER TABLE core.equipment ADD FOREIGN KEY (current_compartment_id) REFERENCES core.vehicle_compartment (vehicle_compartment_id) ON DELETE SET NULL;
ALTER TABLE core.equipment ADD FOREIGN KEY (custodian_person_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE core.equipment ADD FOREIGN KEY (current_tag_id) REFERENCES rfid.tag (tag_id) ON DELETE SET NULL;
ALTER TABLE core.equipment ADD FOREIGN KEY (supplier_id) REFERENCES core.supplier (supplier_id) ON DELETE SET NULL;
ALTER TABLE core.equipment ADD FOREIGN KEY (last_seen_reader_id) REFERENCES rfid.reader (reader_id) ON DELETE SET NULL;
ALTER TABLE core.equipment ADD FOREIGN KEY (last_seen_location_id) REFERENCES core.location (location_id) ON DELETE SET NULL;
ALTER TABLE core.equipment ADD FOREIGN KEY (last_seen_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE SET NULL;
ALTER TABLE rfid.tag ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE rfid.tag ADD FOREIGN KEY (last_seen_reader_id) REFERENCES rfid.reader (reader_id) ON DELETE SET NULL;
ALTER TABLE rfid.tag_binding ADD FOREIGN KEY (tag_id) REFERENCES rfid.tag (tag_id) ON DELETE RESTRICT;
ALTER TABLE rfid.tag_binding ADD FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
ALTER TABLE rfid.tag_binding ADD FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE rfid.tag_binding ADD FOREIGN KEY (person_id) REFERENCES core.person (person_id) ON DELETE RESTRICT;
ALTER TABLE rfid.tag_binding ADD FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE rfid.reader ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE rfid.reader ADD FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE rfid.reader ADD FOREIGN KEY (zone_id) REFERENCES core.location_zone (location_zone_id) ON DELETE SET NULL;
ALTER TABLE rfid.reader ADD FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE SET NULL;
ALTER TABLE rfid.reader ADD FOREIGN KEY (supplier_id) REFERENCES core.supplier (supplier_id) ON DELETE SET NULL;
ALTER TABLE rfid.antenna ADD FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE CASCADE;
ALTER TABLE rfid.antenna ADD FOREIGN KEY (zone_id) REFERENCES core.location_zone (location_zone_id) ON DELETE SET NULL;
ALTER TABLE rfid.scan_session ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE rfid.scan_session ADD FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE rfid.scan_session ADD FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE rfid.scan_session ADD FOREIGN KEY (zone_id) REFERENCES core.location_zone (location_zone_id) ON DELETE SET NULL;
ALTER TABLE rfid.scan_session ADD FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE SET NULL;
ALTER TABLE rfid.scan_session ADD FOREIGN KEY (operator_person_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE rfid.scan_session ADD FOREIGN KEY (driver_person_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE rfid.scan_session ADD FOREIGN KEY (equipment_kit_id) REFERENCES ops.equipment_kit (equipment_kit_id) ON DELETE SET NULL;
ALTER TABLE rfid.scan_session ADD FOREIGN KEY (signed_by_person_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE rfid.scan_result ADD FOREIGN KEY (session_id) REFERENCES rfid.scan_session (session_id) ON DELETE CASCADE;
ALTER TABLE rfid.scan_result ADD FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
ALTER TABLE rfid.scan_result ADD FOREIGN KEY (tag_id) REFERENCES rfid.tag (tag_id) ON DELETE RESTRICT;
ALTER TABLE rfid.scan_result ADD FOREIGN KEY (expected_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE rfid.scan_result ADD FOREIGN KEY (found_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE rfid.scan_result ADD FOREIGN KEY (antenna_id) REFERENCES rfid.antenna (antenna_id) ON DELETE SET NULL;
ALTER TABLE rfid.scan_result ADD FOREIGN KEY (resolved_by) REFERENCES core.app_user (app_user_id) ON DELETE SET NULL;
ALTER TABLE rfid.scan_result ADD FOREIGN KEY (alert_id) REFERENCES ops.alert (alert_id) ON DELETE SET NULL;
ALTER TABLE rfid.read_event ADD FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE RESTRICT;
ALTER TABLE rfid.read_event ADD FOREIGN KEY (antenna_id) REFERENCES rfid.antenna (antenna_id) ON DELETE RESTRICT;
ALTER TABLE rfid.read_event ADD FOREIGN KEY (session_id) REFERENCES rfid.scan_session (session_id) ON DELETE RESTRICT;
ALTER TABLE rfid.read_event ADD FOREIGN KEY (tag_id) REFERENCES rfid.tag (tag_id) ON DELETE RESTRICT;
ALTER TABLE rfid.read_event ADD FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE rfid.read_event ADD FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE rfid.reader_heartbeat ADD FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE RESTRICT;
ALTER TABLE ops.equipment_kit ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE ops.equipment_kit_item ADD FOREIGN KEY (equipment_kit_id) REFERENCES ops.equipment_kit (equipment_kit_id) ON DELETE CASCADE;
ALTER TABLE ops.equipment_kit_item ADD FOREIGN KEY (equipment_category_id) REFERENCES core.equipment_category (equipment_category_id) ON DELETE RESTRICT;
ALTER TABLE ops.equipment_kit_item ADD FOREIGN KEY (equipment_model_id) REFERENCES core.equipment_model (equipment_model_id) ON DELETE RESTRICT;
ALTER TABLE ops.vehicle_location_assignment ADD FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE ops.vehicle_location_assignment ADD FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE ops.equipment_assignment ADD FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
ALTER TABLE ops.equipment_assignment ADD FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE ops.equipment_assignment ADD FOREIGN KEY (compartment_id) REFERENCES core.vehicle_compartment (vehicle_compartment_id) ON DELETE SET NULL;
ALTER TABLE ops.equipment_assignment ADD FOREIGN KEY (assigned_by_person_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE ops.equipment_assignment ADD FOREIGN KEY (source_session_id) REFERENCES rfid.scan_session (session_id) ON DELETE SET NULL;
ALTER TABLE ops.movement ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE ops.movement ADD FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
ALTER TABLE ops.movement ADD FOREIGN KEY (from_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE ops.movement ADD FOREIGN KEY (to_vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE ops.movement ADD FOREIGN KEY (from_location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE ops.movement ADD FOREIGN KEY (to_location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE ops.movement ADD FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE SET NULL;
ALTER TABLE ops.movement ADD FOREIGN KEY (session_id) REFERENCES rfid.scan_session (session_id) ON DELETE SET NULL;
ALTER TABLE ops.movement ADD FOREIGN KEY (performed_by_person_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE ops.alert ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE ops.alert ADD FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
ALTER TABLE ops.alert ADD FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE ops.alert ADD FOREIGN KEY (location_id) REFERENCES core.location (location_id) ON DELETE RESTRICT;
ALTER TABLE ops.alert ADD FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE RESTRICT;
ALTER TABLE ops.alert ADD FOREIGN KEY (tag_id) REFERENCES rfid.tag (tag_id) ON DELETE RESTRICT;
ALTER TABLE ops.alert ADD FOREIGN KEY (session_id) REFERENCES rfid.scan_session (session_id) ON DELETE RESTRICT;
ALTER TABLE ops.alert ADD FOREIGN KEY (acknowledged_by) REFERENCES core.app_user (app_user_id) ON DELETE SET NULL;
ALTER TABLE ops.alert ADD FOREIGN KEY (resolved_by) REFERENCES core.app_user (app_user_id) ON DELETE SET NULL;
ALTER TABLE ops.maintenance_order ADD FOREIGN KEY (organization_id) REFERENCES core.organization (organization_id) ON DELETE RESTRICT;
ALTER TABLE ops.maintenance_order ADD FOREIGN KEY (equipment_id) REFERENCES core.equipment (equipment_id) ON DELETE RESTRICT;
ALTER TABLE ops.maintenance_order ADD FOREIGN KEY (vehicle_id) REFERENCES core.vehicle (vehicle_id) ON DELETE RESTRICT;
ALTER TABLE ops.maintenance_order ADD FOREIGN KEY (reader_id) REFERENCES rfid.reader (reader_id) ON DELETE RESTRICT;
ALTER TABLE ops.maintenance_order ADD FOREIGN KEY (supplier_id) REFERENCES core.supplier (supplier_id) ON DELETE SET NULL;
ALTER TABLE ops.maintenance_order ADD FOREIGN KEY (technician_person_id) REFERENCES core.person (person_id) ON DELETE SET NULL;
ALTER TABLE audit.audit_log ADD FOREIGN KEY (changed_by) REFERENCES core.app_user (app_user_id) ON DELETE SET NULL;
ALTER TABLE core.app_user ADD CONSTRAINT uq_app_user_org_username UNIQUE (organization_id, username);
CREATE UNIQUE INDEX uq_app_user_org_email ON core.app_user (organization_id, lower(email));
CREATE UNIQUE INDEX uq_person_org_document ON core.person (organization_id, document_id) WHERE document_id IS NOT NULL;
ALTER TABLE core.person ADD CONSTRAINT uq_person_org_employee_code UNIQUE (organization_id, employee_code);
ALTER TABLE core.person ADD CONSTRAINT ck_person_dates CHECK (terminated_on IS NULL OR hired_on IS NULL OR terminated_on >= hired_on);
ALTER TABLE core.supplier ADD CONSTRAINT uq_supplier_org_tax_id UNIQUE (organization_id, tax_id);
ALTER TABLE core.location ADD CONSTRAINT uq_location_org_code UNIQUE (organization_id, code);
ALTER TABLE core.location ADD CONSTRAINT ck_location_lat_lon_pair CHECK ((latitude IS NULL) = (longitude IS NULL));
ALTER TABLE core.location ADD CONSTRAINT ck_location_not_own_parent CHECK (parent_location_id IS NULL OR parent_location_id <> location_id);
CREATE INDEX ix_location_geo ON core.location (country, state_province, city);
ALTER TABLE core.location_zone ADD CONSTRAINT uq_location_zone_code UNIQUE (location_id, code);
ALTER TABLE core.vehicle ADD CONSTRAINT uq_vehicle_org_plate UNIQUE (organization_id, plate);
ALTER TABLE core.vehicle ADD CONSTRAINT uq_vehicle_org_fleet_code UNIQUE (organization_id, fleet_code);
CREATE UNIQUE INDEX uq_vehicle_chassis ON core.vehicle (chassis_vin) WHERE chassis_vin IS NOT NULL;
ALTER TABLE core.vehicle ADD CONSTRAINT ck_vehicle_chassis_len CHECK (chassis_vin IS NULL OR length(chassis_vin) = 17);
ALTER TABLE core.vehicle ADD CONSTRAINT ck_vehicle_years CHECK (year_model IS NULL OR year_manufacture IS NULL OR year_model >= year_manufacture);
CREATE INDEX ix_vehicle_base_status ON core.vehicle (base_location_id, status);
ALTER TABLE core.vehicle_compartment ADD CONSTRAINT uq_vehicle_compartment_code UNIQUE (vehicle_id, code);
ALTER TABLE core.equipment_category ADD CONSTRAINT uq_equipment_category_code UNIQUE (organization_id, code);
ALTER TABLE core.equipment_model ADD CONSTRAINT uq_equipment_model UNIQUE (organization_id, manufacturer, model_name);
ALTER TABLE core.equipment ADD CONSTRAINT uq_equipment_org_asset_tag UNIQUE (organization_id, asset_tag);
CREATE UNIQUE INDEX uq_equipment_model_serial ON core.equipment (equipment_model_id, serial_number) WHERE serial_number IS NOT NULL;
ALTER TABLE core.equipment ADD CONSTRAINT ck_equipment_compartment_needs_vehicle CHECK (current_compartment_id IS NULL OR current_vehicle_id IS NOT NULL);
ALTER TABLE core.equipment ADD CONSTRAINT ck_equipment_assigned_needs_vehicle CHECK (status <> 'ASSIGNED' OR current_vehicle_id IS NOT NULL);
CREATE INDEX ix_equipment_vehicle ON core.equipment (current_vehicle_id) WHERE current_vehicle_id IS NOT NULL;
CREATE INDEX ix_equipment_home_status ON core.equipment (home_location_id, status);
CREATE INDEX ix_equipment_calibration_due ON core.equipment (next_calibration_due_on) WHERE next_calibration_due_on IS NOT NULL;
CREATE INDEX ix_equipment_last_seen ON core.equipment (last_seen_at);
ALTER TABLE rfid.tag ADD CONSTRAINT uq_tag_org_epc UNIQUE (organization_id, epc);
CREATE UNIQUE INDEX uq_tag_tid ON rfid.tag (tid) WHERE tid IS NOT NULL;
ALTER TABLE rfid.tag ADD CONSTRAINT ck_tag_battery CHECK (battery_pct IS NULL OR battery_pct BETWEEN 0 AND 100);
CREATE INDEX ix_tag_status ON rfid.tag (organization_id, status);
ALTER TABLE rfid.tag_binding ADD CONSTRAINT ck_tag_binding_one_entity CHECK (num_nonnulls(equipment_id, vehicle_id, person_id, location_id) = 1);
ALTER TABLE rfid.tag_binding ADD CONSTRAINT ck_tag_binding_entity_match CHECK ((entity_type = 'EQUIPMENT' AND equipment_id IS NOT NULL) OR (entity_type = 'VEHICLE' AND vehicle_id IS NOT NULL) OR (entity_type = 'PERSON' AND person_id IS NOT NULL) OR (entity_type = 'LOCATION' AND location_id IS NOT NULL));
ALTER TABLE rfid.tag_binding ADD CONSTRAINT ck_tag_binding_dates CHECK (unbound_at IS NULL OR unbound_at >= bound_at);
CREATE UNIQUE INDEX uq_tag_binding_tag_current ON rfid.tag_binding (tag_id) WHERE unbound_at IS NULL;
CREATE UNIQUE INDEX uq_tag_binding_equipment_primary ON rfid.tag_binding (equipment_id) WHERE unbound_at IS NULL AND is_primary AND equipment_id IS NOT NULL;
CREATE UNIQUE INDEX uq_tag_binding_vehicle_primary ON rfid.tag_binding (vehicle_id) WHERE unbound_at IS NULL AND is_primary AND vehicle_id IS NOT NULL;
ALTER TABLE rfid.reader ADD CONSTRAINT uq_reader_org_code UNIQUE (organization_id, code);
CREATE UNIQUE INDEX uq_reader_serial ON rfid.reader (manufacturer, serial_number) WHERE serial_number IS NOT NULL;
ALTER TABLE rfid.reader ADD CONSTRAINT ck_reader_vehicle_mounted CHECK (reader_type <> 'VEHICLE_MOUNTED' OR vehicle_id IS NOT NULL);
CREATE INDEX ix_reader_location_status ON rfid.reader (location_id, status);
CREATE INDEX ix_reader_heartbeat ON rfid.reader (last_heartbeat_at) WHERE is_active;
ALTER TABLE rfid.antenna ADD CONSTRAINT uq_antenna_reader_port UNIQUE (reader_id, port_number);
ALTER TABLE rfid.scan_session ADD CONSTRAINT ck_scan_session_dates CHECK (ended_at IS NULL OR ended_at >= started_at);
ALTER TABLE rfid.scan_session ADD CONSTRAINT ck_scan_session_vehicle CHECK (session_type NOT IN ('VEHICLE_CHECK_OUT','VEHICLE_CHECK_IN','VEHICLE_AUDIT') OR vehicle_id IS NOT NULL);
CREATE INDEX ix_scan_session_vehicle_time ON rfid.scan_session (vehicle_id, started_at DESC);
CREATE INDEX ix_scan_session_location_time ON rfid.scan_session (location_id, started_at DESC);
CREATE INDEX ix_scan_session_open ON rfid.scan_session (status) WHERE status IN ('OPEN','IN_PROGRESS');
CREATE UNIQUE INDEX uq_scan_result_session_equipment ON rfid.scan_result (session_id, equipment_id) WHERE equipment_id IS NOT NULL;
ALTER TABLE rfid.scan_result ADD CONSTRAINT ck_scan_result_unknown_epc CHECK (result_status <> 'UNKNOWN_TAG' OR epc IS NOT NULL);
CREATE INDEX ix_scan_result_session_status ON rfid.scan_result (session_id, result_status);
CREATE INDEX ix_scan_result_pending ON rfid.scan_result (resolution_status) WHERE resolution_status = 'PENDING';
CREATE INDEX ix_read_event_tag_time ON rfid.read_event (tag_id, read_at DESC);
CREATE INDEX ix_read_event_reader_time ON rfid.read_event (reader_id, read_at DESC);
CREATE INDEX ix_read_event_epc_time ON rfid.read_event (epc, read_at DESC);
CREATE INDEX ix_read_event_pending ON rfid.read_event (read_at) WHERE NOT is_processed;
CREATE INDEX brin_read_event_read_at ON rfid.read_event USING brin (read_at);
CREATE INDEX ix_reader_heartbeat_reader_time ON rfid.reader_heartbeat (reader_id, received_at DESC);
ALTER TABLE ops.equipment_kit ADD CONSTRAINT uq_equipment_kit_code_version UNIQUE (organization_id, code, version);
CREATE UNIQUE INDEX uq_equipment_kit_item ON ops.equipment_kit_item (equipment_kit_id, equipment_category_id, COALESCE(equipment_model_id, 0));
ALTER TABLE ops.vehicle_location_assignment ADD CONSTRAINT ck_vla_dates CHECK (valid_to IS NULL OR valid_to > valid_from);
ALTER TABLE ops.vehicle_location_assignment ADD CONSTRAINT ex_vla_no_overlap_base EXCLUDE USING gist (vehicle_id WITH =, tstzrange(valid_from, valid_to) WITH &&) WHERE (assignment_type = 'BASE');
CREATE INDEX ix_vla_location_time ON ops.vehicle_location_assignment (location_id, valid_from DESC);
ALTER TABLE ops.equipment_assignment ADD CONSTRAINT ck_equipment_assignment_dates CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at);
CREATE UNIQUE INDEX uq_equipment_assignment_current ON ops.equipment_assignment (equipment_id) WHERE unassigned_at IS NULL;
CREATE INDEX ix_equipment_assignment_vehicle_current ON ops.equipment_assignment (vehicle_id) WHERE unassigned_at IS NULL;
CREATE INDEX ix_movement_equipment_time ON ops.movement (equipment_id, occurred_at DESC);
CREATE INDEX ix_movement_to_vehicle_time ON ops.movement (to_vehicle_id, occurred_at DESC);
CREATE INDEX ix_movement_org_type_time ON ops.movement (organization_id, movement_type, occurred_at DESC);
CREATE UNIQUE INDEX uq_alert_open_dedup ON ops.alert (organization_id, dedup_key) WHERE dedup_key IS NOT NULL AND status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS');
CREATE INDEX ix_alert_org_status ON ops.alert (organization_id, status, severity);
CREATE INDEX ix_alert_raised_at ON ops.alert (raised_at DESC);
ALTER TABLE ops.maintenance_order ADD CONSTRAINT uq_maintenance_order_number UNIQUE (organization_id, order_number);
ALTER TABLE ops.maintenance_order ADD CONSTRAINT ck_maintenance_one_target CHECK (num_nonnulls(equipment_id, vehicle_id, reader_id) = 1);
CREATE INDEX ix_maintenance_due ON ops.maintenance_order (scheduled_for) WHERE status IN ('SCHEDULED','OVERDUE');
CREATE INDEX ix_audit_record ON audit.audit_log (table_schema, table_name, record_pk, changed_at DESC);
CREATE INDEX ix_audit_user_time ON audit.audit_log (changed_by, changed_at DESC);
CREATE INDEX brin_audit_changed_at ON audit.audit_log USING brin (changed_at);
ALTER TABLE core.organization ADD CONSTRAINT uq_organization_public_id UNIQUE (public_id);
ALTER TABLE core.organization ADD CONSTRAINT uq_organization_tax_id UNIQUE (tax_id);
ALTER TABLE core.person ADD CONSTRAINT uq_person_public_id UNIQUE (public_id);
ALTER TABLE core.location ADD CONSTRAINT uq_location_public_id UNIQUE (public_id);
ALTER TABLE core.vehicle ADD CONSTRAINT uq_vehicle_public_id UNIQUE (public_id);
ALTER TABLE core.equipment ADD CONSTRAINT uq_equipment_public_id UNIQUE (public_id);
ALTER TABLE rfid.scan_session ADD CONSTRAINT uq_scan_session_public_id UNIQUE (public_id);
ALTER TABLE rfid.scan_session ADD CONSTRAINT uq_scan_session_client_session_uuid UNIQUE (client_session_uuid);
CREATE INDEX ix_organization_created_by ON core.organization (created_by);
CREATE INDEX ix_organization_updated_by ON core.organization (updated_by);
CREATE INDEX ix_app_user_person_id ON core.app_user (person_id);
CREATE INDEX ix_app_user_created_by ON core.app_user (created_by);
CREATE INDEX ix_app_user_updated_by ON core.app_user (updated_by);
CREATE INDEX ix_person_home_location_id ON core.person (home_location_id);
CREATE INDEX ix_person_created_by ON core.person (created_by);
CREATE INDEX ix_person_updated_by ON core.person (updated_by);
CREATE INDEX ix_supplier_created_by ON core.supplier (created_by);
CREATE INDEX ix_supplier_updated_by ON core.supplier (updated_by);
CREATE INDEX ix_location_parent_location_id ON core.location (parent_location_id);
CREATE INDEX ix_location_manager_person_id ON core.location (manager_person_id);
CREATE INDEX ix_location_created_by ON core.location (created_by);
CREATE INDEX ix_location_updated_by ON core.location (updated_by);
CREATE INDEX ix_location_zone_created_by ON core.location_zone (created_by);
CREATE INDEX ix_location_zone_updated_by ON core.location_zone (updated_by);
CREATE INDEX ix_vehicle_current_location_id ON core.vehicle (current_location_id);
CREATE INDEX ix_vehicle_current_zone_id ON core.vehicle (current_zone_id);
CREATE INDEX ix_vehicle_default_kit_id ON core.vehicle (default_kit_id);
CREATE INDEX ix_vehicle_default_driver_id ON core.vehicle (default_driver_id);
CREATE INDEX ix_vehicle_created_by ON core.vehicle (created_by);
CREATE INDEX ix_vehicle_updated_by ON core.vehicle (updated_by);
CREATE INDEX ix_vehicle_compartment_created_by ON core.vehicle_compartment (created_by);
CREATE INDEX ix_vehicle_compartment_updated_by ON core.vehicle_compartment (updated_by);
CREATE INDEX ix_equipment_category_parent_category_id ON core.equipment_category (parent_category_id);
CREATE INDEX ix_equipment_category_created_by ON core.equipment_category (created_by);
CREATE INDEX ix_equipment_category_updated_by ON core.equipment_category (updated_by);
CREATE INDEX ix_equipment_model_equipment_category_id ON core.equipment_model (equipment_category_id);
CREATE INDEX ix_equipment_model_created_by ON core.equipment_model (created_by);
CREATE INDEX ix_equipment_model_updated_by ON core.equipment_model (updated_by);
CREATE INDEX ix_equipment_current_location_id ON core.equipment (current_location_id);
CREATE INDEX ix_equipment_current_compartment_id ON core.equipment (current_compartment_id);
CREATE INDEX ix_equipment_custodian_person_id ON core.equipment (custodian_person_id);
CREATE INDEX ix_equipment_current_tag_id ON core.equipment (current_tag_id);
CREATE INDEX ix_equipment_supplier_id ON core.equipment (supplier_id);
CREATE INDEX ix_equipment_last_seen_reader_id ON core.equipment (last_seen_reader_id);
CREATE INDEX ix_equipment_last_seen_location_id ON core.equipment (last_seen_location_id);
CREATE INDEX ix_equipment_last_seen_vehicle_id ON core.equipment (last_seen_vehicle_id);
CREATE INDEX ix_equipment_created_by ON core.equipment (created_by);
CREATE INDEX ix_equipment_updated_by ON core.equipment (updated_by);
CREATE INDEX ix_tag_last_seen_reader_id ON rfid.tag (last_seen_reader_id);
CREATE INDEX ix_tag_created_by ON rfid.tag (created_by);
CREATE INDEX ix_tag_updated_by ON rfid.tag (updated_by);
CREATE INDEX ix_tag_binding_person_id ON rfid.tag_binding (person_id);
CREATE INDEX ix_tag_binding_location_id ON rfid.tag_binding (location_id);
CREATE INDEX ix_tag_binding_created_by ON rfid.tag_binding (created_by);
CREATE INDEX ix_tag_binding_updated_by ON rfid.tag_binding (updated_by);
CREATE INDEX ix_reader_zone_id ON rfid.reader (zone_id);
CREATE INDEX ix_reader_vehicle_id ON rfid.reader (vehicle_id);
CREATE INDEX ix_reader_supplier_id ON rfid.reader (supplier_id);
CREATE INDEX ix_reader_created_by ON rfid.reader (created_by);
CREATE INDEX ix_reader_updated_by ON rfid.reader (updated_by);
CREATE INDEX ix_antenna_zone_id ON rfid.antenna (zone_id);
CREATE INDEX ix_antenna_created_by ON rfid.antenna (created_by);
CREATE INDEX ix_antenna_updated_by ON rfid.antenna (updated_by);
CREATE INDEX ix_scan_session_organization_id ON rfid.scan_session (organization_id);
CREATE INDEX ix_scan_session_zone_id ON rfid.scan_session (zone_id);
CREATE INDEX ix_scan_session_reader_id ON rfid.scan_session (reader_id);
CREATE INDEX ix_scan_session_operator_person_id ON rfid.scan_session (operator_person_id);
CREATE INDEX ix_scan_session_driver_person_id ON rfid.scan_session (driver_person_id);
CREATE INDEX ix_scan_session_equipment_kit_id ON rfid.scan_session (equipment_kit_id);
CREATE INDEX ix_scan_session_signed_by_person_id ON rfid.scan_session (signed_by_person_id);
CREATE INDEX ix_scan_session_created_by ON rfid.scan_session (created_by);
CREATE INDEX ix_scan_session_updated_by ON rfid.scan_session (updated_by);
CREATE INDEX ix_scan_result_equipment_id ON rfid.scan_result (equipment_id);
CREATE INDEX ix_scan_result_tag_id ON rfid.scan_result (tag_id);
CREATE INDEX ix_scan_result_expected_vehicle_id ON rfid.scan_result (expected_vehicle_id);
CREATE INDEX ix_scan_result_found_vehicle_id ON rfid.scan_result (found_vehicle_id);
CREATE INDEX ix_scan_result_antenna_id ON rfid.scan_result (antenna_id);
CREATE INDEX ix_scan_result_resolved_by ON rfid.scan_result (resolved_by);
CREATE INDEX ix_scan_result_alert_id ON rfid.scan_result (alert_id);
CREATE INDEX ix_read_event_antenna_id ON rfid.read_event (antenna_id);
CREATE INDEX ix_read_event_session_id ON rfid.read_event (session_id);
CREATE INDEX ix_read_event_location_id ON rfid.read_event (location_id);
CREATE INDEX ix_read_event_vehicle_id ON rfid.read_event (vehicle_id);
CREATE INDEX ix_equipment_kit_created_by ON ops.equipment_kit (created_by);
CREATE INDEX ix_equipment_kit_updated_by ON ops.equipment_kit (updated_by);
CREATE INDEX ix_equipment_kit_item_equipment_category_id ON ops.equipment_kit_item (equipment_category_id);
CREATE INDEX ix_equipment_kit_item_equipment_model_id ON ops.equipment_kit_item (equipment_model_id);
CREATE INDEX ix_vehicle_location_assignment_vehicle_id ON ops.vehicle_location_assignment (vehicle_id);
CREATE INDEX ix_vehicle_location_assignment_created_by ON ops.vehicle_location_assignment (created_by);
CREATE INDEX ix_vehicle_location_assignment_updated_by ON ops.vehicle_location_assignment (updated_by);
CREATE INDEX ix_equipment_assignment_compartment_id ON ops.equipment_assignment (compartment_id);
CREATE INDEX ix_equipment_assignment_assigned_by_person_id ON ops.equipment_assignment (assigned_by_person_id);
CREATE INDEX ix_equipment_assignment_source_session_id ON ops.equipment_assignment (source_session_id);
CREATE INDEX ix_equipment_assignment_created_by ON ops.equipment_assignment (created_by);
CREATE INDEX ix_equipment_assignment_updated_by ON ops.equipment_assignment (updated_by);
CREATE INDEX ix_movement_from_vehicle_id ON ops.movement (from_vehicle_id);
CREATE INDEX ix_movement_from_location_id ON ops.movement (from_location_id);
CREATE INDEX ix_movement_to_location_id ON ops.movement (to_location_id);
CREATE INDEX ix_movement_reader_id ON ops.movement (reader_id);
CREATE INDEX ix_movement_session_id ON ops.movement (session_id);
CREATE INDEX ix_movement_performed_by_person_id ON ops.movement (performed_by_person_id);
CREATE INDEX ix_alert_equipment_id ON ops.alert (equipment_id);
CREATE INDEX ix_alert_vehicle_id ON ops.alert (vehicle_id);
CREATE INDEX ix_alert_location_id ON ops.alert (location_id);
CREATE INDEX ix_alert_reader_id ON ops.alert (reader_id);
CREATE INDEX ix_alert_tag_id ON ops.alert (tag_id);
CREATE INDEX ix_alert_session_id ON ops.alert (session_id);
CREATE INDEX ix_alert_acknowledged_by ON ops.alert (acknowledged_by);
CREATE INDEX ix_alert_resolved_by ON ops.alert (resolved_by);
CREATE INDEX ix_alert_created_by ON ops.alert (created_by);
CREATE INDEX ix_alert_updated_by ON ops.alert (updated_by);
CREATE INDEX ix_maintenance_order_equipment_id ON ops.maintenance_order (equipment_id);
CREATE INDEX ix_maintenance_order_vehicle_id ON ops.maintenance_order (vehicle_id);
CREATE INDEX ix_maintenance_order_reader_id ON ops.maintenance_order (reader_id);
CREATE INDEX ix_maintenance_order_supplier_id ON ops.maintenance_order (supplier_id);
CREATE INDEX ix_maintenance_order_technician_person_id ON ops.maintenance_order (technician_person_id);
CREATE INDEX ix_maintenance_order_created_by ON ops.maintenance_order (created_by);
CREATE INDEX ix_maintenance_order_updated_by ON ops.maintenance_order (updated_by);
