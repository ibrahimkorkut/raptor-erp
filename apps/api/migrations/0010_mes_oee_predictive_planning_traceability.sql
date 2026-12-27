-- ============================================================================
-- RAPTOR ERP 2.0 — Migration 0010: Industrial Intelligence
-- MES, OEE, Predictive Maintenance, Gantt Planning & End-to-End Traceability
-- ============================================================================

-- 1. MES & OEE
CREATE TABLE IF NOT EXISTS mes_work_centers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    capacity_per_hour NUMERIC(12, 2) NOT NULL DEFAULT 60,
    ideal_cycle_sec NUMERIC(10, 2) NOT NULL DEFAULT 60,
    status TEXT NOT NULL DEFAULT 'RUNNING',
    current_operator TEXT,
    target_qty NUMERIC(12, 2) NOT NULL DEFAULT 400,
    produced_qty NUMERIC(12, 2) NOT NULL DEFAULT 0,
    scrap_qty NUMERIC(12, 2) NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS mes_production_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    work_center_id UUID NOT NULL REFERENCES mes_work_centers(id) ON DELETE CASCADE,
    work_order_no TEXT,
    operator_name TEXT,
    event_type TEXT NOT NULL DEFAULT 'PRODUCED',
    good_qty NUMERIC(12, 2) NOT NULL DEFAULT 0,
    scrap_qty NUMERIC(12, 2) NOT NULL DEFAULT 0,
    scrap_reason TEXT,
    cycle_sec NUMERIC(10, 2),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mes_downtime_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    work_center_id UUID NOT NULL REFERENCES mes_work_centers(id) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'UNPLANNED',
    reason TEXT NOT NULL,
    duration_min INT NOT NULL DEFAULT 15,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

-- 2. Predictive Maintenance
CREATE TABLE IF NOT EXISTS maintenance_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    equipment_name TEXT NOT NULL,
    interval_days INT NOT NULL DEFAULT 30,
    last_done_at TIMESTAMPTZ,
    next_due_at TIMESTAMPTZ NOT NULL,
    estimated_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'SCHEDULED',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS maintenance_cost_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    equipment_name TEXT NOT NULL,
    cost_type TEXT NOT NULL DEFAULT 'PARTS',
    amount NUMERIC(14, 2) NOT NULL,
    notes TEXT,
    incurred_at DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS iot_sensor_readings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    equipment_name TEXT NOT NULL,
    metric_name TEXT NOT NULL,
    metric_value NUMERIC(14, 4) NOT NULL,
    threshold_high NUMERIC(14, 4) NOT NULL,
    risk_score INT NOT NULL DEFAULT 0,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Gantt Production Planning
CREATE TABLE IF NOT EXISTS production_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    work_center_id UUID NOT NULL REFERENCES mes_work_centers(id) ON DELETE CASCADE,
    work_order_no TEXT NOT NULL,
    product_name TEXT NOT NULL,
    planned_qty NUMERIC(12, 2) NOT NULL,
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    load_pct INT NOT NULL DEFAULT 80,
    status TEXT NOT NULL DEFAULT 'SCHEDULED',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. End-to-End Traceability Genealogy Graph
CREATE TABLE IF NOT EXISTS traceability_lots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    lot_code TEXT NOT NULL,
    lot_type TEXT NOT NULL,
    entity_name TEXT NOT NULL,
    supplier_name TEXT,
    work_center TEXT,
    operator_name TEXT,
    qc_status TEXT NOT NULL DEFAULT 'PASS',
    warehouse_code TEXT,
    customer_name TEXT,
    qr_payload TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, lot_code)
);

CREATE TABLE IF NOT EXISTS traceability_edges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    parent_lot_id UUID NOT NULL REFERENCES traceability_lots(id) ON DELETE CASCADE,
    child_lot_id UUID NOT NULL REFERENCES traceability_lots(id) ON DELETE CASCADE,
    relation_type TEXT NOT NULL DEFAULT 'CONSUMED_IN',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (parent_lot_id, child_lot_id)
);

-- 5. Indexes
CREATE INDEX IF NOT EXISTS idx_mes_events_wc ON mes_production_events (tenant_id, work_center_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_mes_downtime_wc ON mes_downtime_logs (tenant_id, work_center_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_iot_sensors_tenant ON iot_sensor_readings (tenant_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_prod_sched_tenant ON production_schedules (tenant_id, start_at ASC);
CREATE INDEX IF NOT EXISTS idx_trace_edges_parent ON traceability_edges (tenant_id, parent_lot_id);
CREATE INDEX IF NOT EXISTS idx_trace_edges_child ON traceability_edges (tenant_id, child_lot_id);

-- 6. Permissions
INSERT INTO permissions (key, module, description) VALUES
    ('mes.read', 'industrial', 'View MES work centers and downtime logs'),
    ('mes.write', 'industrial', 'Record production events and downtimes'),
    ('oee.read', 'industrial', 'View OEE dashboards and metrics'),
    ('planning.read', 'industrial', 'View Gantt production schedules and bottlenecks'),
    ('planning.write', 'industrial', 'Create and adjust production schedules'),
    ('traceability.read', 'industrial', 'Query bidirectional lot genealogy and QR payloads'),
    ('traceability.write', 'industrial', 'Register traceability lots and genealogy edges'),
    ('sensors.write', 'industrial', 'Ingest IoT sensor telemetry readings')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_id)
SELECT r.tenant_id, r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('ADMIN', 'OWNER')
  AND p.module = 'industrial'
ON CONFLICT DO NOTHING;

-- 7. FORCE RLS
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'mes_work_centers', 'mes_production_events', 'mes_downtime_logs',
        'maintenance_schedules', 'maintenance_cost_logs', 'iot_sensor_readings',
        'production_schedules', 'traceability_lots', 'traceability_edges'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY tenant_isolation_%I ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);',
            tbl, tbl
        );
    END LOOP;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'raptor_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO raptor_app;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO raptor_app;
    END IF;
END $$;

-- 8. Idempotent Demo Seed (uludag-otomotiv)
DO $$
DECLARE
    v_tid UUID;
    v_wc1 UUID;
    v_wc2 UUID;
    v_wc3 UUID;
    v_raw UUID;
    v_mfg UUID;
    v_wh UUID;
    v_shp UUID;
BEGIN
    SELECT id INTO v_tid FROM tenants WHERE slug = 'uludag-otomotiv' LIMIT 1;
    IF v_tid IS NULL THEN RETURN; END IF;
    PERFORM set_config('app.current_tenant_id', v_tid::text, true);

    IF NOT EXISTS (SELECT 1 FROM mes_work_centers WHERE tenant_id = v_tid) THEN
        INSERT INTO mes_work_centers (tenant_id, code, name, capacity_per_hour, ideal_cycle_sec, status, current_operator, target_qty, produced_qty, scrap_qty)
        VALUES (v_tid, 'BOSB-PRES-01', '800T Hidrolik Pres Hattı', 60, 60, 'RUNNING', 'Murat Yılmaz', 450, 412, 8)
        RETURNING id INTO v_wc1;

        INSERT INTO mes_work_centers (tenant_id, code, name, capacity_per_hour, ideal_cycle_sec, status, current_operator, target_qty, produced_qty, scrap_qty)
        VALUES (v_tid, 'BOSB-CNC-02', '5-Eksen CNC İşleme Merkezi', 45, 80, 'RUNNING', 'Kemal Aydın', 340, 318, 4)
        RETURNING id INTO v_wc2;

        INSERT INTO mes_work_centers (tenant_id, code, name, capacity_per_hour, ideal_cycle_sec, status, current_operator, target_qty, produced_qty, scrap_qty)
        VALUES (v_tid, 'BOSB-KAYNAK-03', 'Robotik Kaynak Hücresi', 50, 72, 'IDLE', 'Hasan Demir', 380, 295, 11)
        RETURNING id INTO v_wc3;

        INSERT INTO mes_downtime_logs (tenant_id, work_center_id, category, reason, duration_min) VALUES
            (v_tid, v_wc1, 'PLANNED', 'Kalıp değişimi (SMED)', 24),
            (v_tid, v_wc2, 'UNPLANNED', 'Takım ucu aşınması', 18),
            (v_tid, v_wc3, 'UNPLANNED', 'Tel besleme sensör arızası', 35);

        INSERT INTO maintenance_schedules (tenant_id, equipment_name, interval_days, last_done_at, next_due_at, estimated_cost, status) VALUES
            (v_tid, 'BOSB-PRES-01', 30, NOW() - INTERVAL '25 days', NOW() + INTERVAL '5 days', 18500, 'SCHEDULED'),
            (v_tid, 'BOSB-CNC-02', 60, NOW() - INTERVAL '40 days', NOW() + INTERVAL '20 days', 24000, 'SCHEDULED');

        INSERT INTO maintenance_cost_logs (tenant_id, equipment_name, cost_type, amount, notes) VALUES
            (v_tid, 'BOSB-PRES-01', 'PARTS', 12400, 'Hidrolik keçe takımı değişimi'),
            (v_tid, 'BOSB-CNC-02', 'LABOR', 6800, 'Spindle eksen kalibrasyonu');

        INSERT INTO iot_sensor_readings (tenant_id, equipment_name, metric_name, metric_value, threshold_high, risk_score) VALUES
            (v_tid, 'BOSB-PRES-01', 'vibration_mm_s', 6.40, 8.00, 68),
            (v_tid, 'BOSB-CNC-02', 'spindle_temp_c', 58.20, 75.00, 42),
            (v_tid, 'BOSB-KAYNAK-03', 'voltage_drift_v', 19.80, 22.00, 74);

        INSERT INTO production_schedules (tenant_id, work_center_id, work_order_no, product_name, planned_qty, start_at, end_at, load_pct, status) VALUES
            (v_tid, v_wc1, 'WO-2026-401', 'Şasi Ön Bağlantı Braketi (Tier-1)', 450, NOW(), NOW() + INTERVAL '7 hours', 96, 'IN_PROGRESS'),
            (v_tid, v_wc2, 'WO-2026-402', 'Alüminyum Döküm Motor Gövdesi', 340, NOW() + INTERVAL '1 hour', NOW() + INTERVAL '6 hours', 78, 'SCHEDULED'),
            (v_tid, v_wc3, 'WO-2026-403', 'Süspansiyon Salıncak Kolu Sol', 290, NOW() + INTERVAL '2 hours', NOW() + INTERVAL '8 hours', 65, 'SCHEDULED');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM traceability_lots WHERE tenant_id = v_tid AND lot_code = 'LOT-WO-401') THEN
        INSERT INTO traceability_lots (tenant_id, lot_code, lot_type, entity_name, supplier_name, qc_status, qr_payload)
        VALUES (v_tid, 'RAW-ST37-2026A', 'RAW_MATERIAL', 'ST37 Soğuk Haddelenmiş Sac Rulo', 'Karabük Yassı Çelik San. A.Ş.', 'PASS', 'RAPTOR://LOT/RAW-ST37-2026A')
        RETURNING id INTO v_raw;

        INSERT INTO traceability_lots (tenant_id, lot_code, lot_type, entity_name, work_center, operator_name, qc_status, qr_payload)
        VALUES (v_tid, 'LOT-WO-401', 'PRODUCTION_BATCH', 'Şasi Ön Bağlantı Braketi (Tier-1)', 'BOSB-PRES-01', 'Murat Yılmaz', 'PASS', 'RAPTOR://LOT/LOT-WO-401')
        RETURNING id INTO v_mfg;

        INSERT INTO traceability_lots (tenant_id, lot_code, lot_type, entity_name, warehouse_code, qc_status, qr_payload)
        VALUES (v_tid, 'WH-BOSB-ANA-401', 'WAREHOUSE_STOCK', 'BOSB Ana Mamul Rafı A-12', 'BOSB-ANA', 'PASS', 'RAPTOR://LOT/WH-BOSB-ANA-401')
        RETURNING id INTO v_wh;

        INSERT INTO traceability_lots (tenant_id, lot_code, lot_type, entity_name, customer_name, qc_status, qr_payload)
        VALUES (v_tid, 'SHP-MARMARA-901', 'SHIPMENT', 'Marmara OEM Sevkiyat İrsaliyesi', 'Marmara OEM Araç Montaj A.Ş.', 'PASS', 'RAPTOR://LOT/SHP-MARMARA-901')
        RETURNING id INTO v_shp;

        INSERT INTO traceability_edges (tenant_id, parent_lot_id, child_lot_id, relation_type) VALUES
            (v_tid, v_raw, v_mfg, 'CONSUMED_IN'),
            (v_tid, v_mfg, v_wh, 'STORED_IN'),
            (v_tid, v_wh, v_shp, 'SHIPPED_TO');
    END IF;
END $$;
