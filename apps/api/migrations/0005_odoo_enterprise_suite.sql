-- ============================================================================
-- RAPTOR ERP — Migration 0005: Odoo 18 Enterprise Suite
-- Chatter · POS · Projects & Timesheets · Helpdesk (SLA) · Maintenance & Fleet
-- Quality Control (IATF 16949) · Documents & E-Sign · Studio (Fields & Rules)
-- ============================================================================

-- Universal Odoo Chatter (comments, internal notes, activities, system logs)
CREATE TABLE IF NOT EXISTS chatter_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    author_name TEXT NOT NULL,
    message_type TEXT NOT NULL DEFAULT 'COMMENT' CHECK (message_type IN ('COMMENT', 'INTERNAL_NOTE', 'ACTIVITY', 'SYSTEM')),
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chatter_entity ON chatter_messages (tenant_id, entity_type, entity_id, created_at DESC);

-- Point of Sale (POS)
CREATE TABLE IF NOT EXISTS pos_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    opened_by UUID REFERENCES users(id) ON DELETE SET NULL,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    opening_cash NUMERIC(18, 2) NOT NULL DEFAULT 0,
    closing_cash NUMERIC(18, 2),
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED'))
);

CREATE TABLE IF NOT EXISTS pos_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    session_id UUID REFERENCES pos_sessions(id) ON DELETE SET NULL,
    order_no TEXT NOT NULL,
    customer_name TEXT NOT NULL DEFAULT 'Perakende Müşteri',
    payment_method TEXT NOT NULL DEFAULT 'CARD' CHECK (payment_method IN ('CASH', 'CARD', 'MIXED')),
    subtotal NUMERIC(18, 2) NOT NULL DEFAULT 0,
    tax_total NUMERIC(18, 2) NOT NULL DEFAULT 0,
    grand_total NUMERIC(18, 2) NOT NULL DEFAULT 0,
    cash_received NUMERIC(18, 2) NOT NULL DEFAULT 0,
    change_due NUMERIC(18, 2) NOT NULL DEFAULT 0,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, order_no)
);

-- Projects & Timesheets
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    customer_name TEXT,
    manager_name TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ON_HOLD', 'DONE')),
    budget NUMERIC(18, 2) NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'TRY',
    deadline DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS project_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    assignee_name TEXT,
    stage TEXT NOT NULL DEFAULT 'BACKLOG' CHECK (stage IN ('BACKLOG', 'IN_PROGRESS', 'REVIEW', 'DONE')),
    priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
    planned_hours NUMERIC(8, 2) NOT NULL DEFAULT 8,
    logged_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    due_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS timesheets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    task_id UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
    employee_name TEXT NOT NULL,
    work_date DATE NOT NULL DEFAULT CURRENT_DATE,
    hours NUMERIC(6, 2) NOT NULL CHECK (hours > 0),
    description TEXT NOT NULL,
    billable BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helpdesk (SLA)
CREATE TABLE IF NOT EXISTS helpdesk_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    ticket_no TEXT NOT NULL,
    subject TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'TECHNICAL',
    priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
    stage TEXT NOT NULL DEFAULT 'NEW' CHECK (stage IN ('NEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'SOLVED')),
    sla_deadline TIMESTAMPTZ,
    assignee_name TEXT,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, ticket_no)
);

-- Maintenance & Fleet (Bursa OSB Factory)
CREATE TABLE IF NOT EXISTS equipment (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'PRESS',
    serial_no TEXT,
    work_center TEXT,
    health_score INT NOT NULL DEFAULT 95 CHECK (health_score BETWEEN 0 AND 100),
    next_service_date DATE,
    status TEXT NOT NULL DEFAULT 'OPERATIONAL' CHECK (status IN ('OPERATIONAL', 'MAINTENANCE', 'DOWN')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS maintenance_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    req_no TEXT NOT NULL,
    equipment_id UUID REFERENCES equipment(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    maintenance_type TEXT NOT NULL DEFAULT 'PREVENTIVE' CHECK (maintenance_type IN ('PREVENTIVE', 'CORRECTIVE')),
    priority TEXT NOT NULL DEFAULT 'MEDIUM',
    stage TEXT NOT NULL DEFAULT 'NEW' CHECK (stage IN ('NEW', 'IN_PROGRESS', 'REPAIRED', 'SCRAP')),
    technician_name TEXT,
    scheduled_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, req_no)
);

CREATE TABLE IF NOT EXISTS fleet_vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    plate_no TEXT NOT NULL,
    model TEXT NOT NULL,
    driver_name TEXT,
    vehicle_type TEXT NOT NULL DEFAULT 'LOGISTICS_TRUCK',
    odometer_km INT NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'IN_SERVICE', 'IDLE')),
    next_inspection_date DATE,
    UNIQUE (tenant_id, plate_no)
);

-- Quality Control (IATF 16949)
CREATE TABLE IF NOT EXISTS quality_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    check_no TEXT NOT NULL,
    product_name TEXT NOT NULL,
    lot_number TEXT,
    control_point TEXT NOT NULL,
    measured_value TEXT,
    tolerance TEXT,
    result TEXT NOT NULL DEFAULT 'PENDING' CHECK (result IN ('PENDING', 'PASS', 'FAIL')),
    inspector_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, check_no)
);

CREATE TABLE IF NOT EXISTS quality_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    alert_no TEXT NOT NULL,
    title TEXT NOT NULL,
    product_name TEXT,
    severity TEXT NOT NULL DEFAULT 'MAJOR' CHECK (severity IN ('MINOR', 'MAJOR', 'CRITICAL')),
    stage TEXT NOT NULL DEFAULT 'NEW' CHECK (stage IN ('NEW', 'INVESTIGATION', 'ACTION_TAKEN', 'CLOSED')),
    root_cause TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, alert_no)
);

-- Documents & E-Sign
CREATE TABLE IF NOT EXISTS enterprise_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    folder TEXT NOT NULL DEFAULT 'Sözleşmeler',
    title TEXT NOT NULL,
    doc_type TEXT NOT NULL DEFAULT 'PDF',
    owner_name TEXT NOT NULL,
    tags TEXT[] NOT NULL DEFAULT ARRAY[]::text[],
    sign_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (sign_status IN ('DRAFT', 'SENT', 'SIGNED')),
    signed_by TEXT,
    signed_at TIMESTAMPTZ,
    file_size_kb INT NOT NULL DEFAULT 128,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Odoo Studio (No-Code Custom Fields & Automated Actions)
CREATE TABLE IF NOT EXISTS studio_custom_fields (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    model_name TEXT NOT NULL,
    field_key TEXT NOT NULL,
    label TEXT NOT NULL,
    field_type TEXT NOT NULL DEFAULT 'TEXT' CHECK (field_type IN ('TEXT', 'NUMBER', 'DATE', 'SELECT', 'BOOLEAN')),
    options JSONB NOT NULL DEFAULT '[]'::jsonb,
    required BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, model_name, field_key)
);

CREATE TABLE IF NOT EXISTS automation_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    trigger_event TEXT NOT NULL,
    condition_expr TEXT,
    action_type TEXT NOT NULL,
    action_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    run_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable & FORCE RLS on all new Odoo 18 tables
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'chatter_messages', 'pos_sessions', 'pos_orders',
        'projects', 'project_tasks', 'timesheets',
        'helpdesk_tickets', 'equipment', 'maintenance_requests', 'fleet_vehicles',
        'quality_checks', 'quality_alerts', 'enterprise_documents',
        'studio_custom_fields', 'automation_rules'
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

-- Grant least-privilege permissions to raptor_app
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'raptor_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON
            chatter_messages, pos_sessions, pos_orders,
            projects, project_tasks, timesheets,
            helpdesk_tickets, equipment, maintenance_requests, fleet_vehicles,
            quality_checks, quality_alerts, enterprise_documents,
            studio_custom_fields, automation_rules
        TO raptor_app;
    END IF;
END $$;

-- Register new Odoo permission keys
INSERT INTO permissions (key, module, description) VALUES
    ('pos.use', 'pos', 'Operate Point of Sale sessions and checkout'),
    ('projects.read', 'projects', 'View projects, tasks, and timesheets'),
    ('projects.write', 'projects', 'Create and update projects, tasks, and timesheets'),
    ('helpdesk.read', 'helpdesk', 'View SLA helpdesk tickets'),
    ('helpdesk.write', 'helpdesk', 'Create and transition helpdesk tickets'),
    ('maintenance.read', 'maintenance', 'View equipment, maintenance, and fleet'),
    ('maintenance.write', 'maintenance', 'Manage maintenance requests and fleet'),
    ('quality.read', 'quality', 'View quality checks and alerts'),
    ('quality.write', 'quality', 'Record quality checks and NCR alerts'),
    ('documents.read', 'documents', 'View enterprise documents'),
    ('documents.write', 'documents', 'Upload and e-sign documents'),
    ('studio.write', 'studio', 'Configure custom fields and automation rules')
ON CONFLICT (key) DO NOTHING;
