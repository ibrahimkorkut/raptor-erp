-- ============================================================================
-- RAPTOR ERP — Migration 0006: Odoo Community Expansion Suite
-- Discuss (mail/im_livechat) · Calendar · Marketing/Loyalty/Surveys
-- Repairs (RMA) & Subcontracting · Events & eLearning
-- HR Expansion (Expenses, Attendance, Recruitment/ATS)
-- ============================================================================

-- Discuss Channels & Messages (addons/mail, addons/im_livechat)
CREATE TABLE IF NOT EXISTS discuss_channels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    channel_type TEXT NOT NULL DEFAULT 'CHANNEL' CHECK (channel_type IN ('CHANNEL', 'DIRECT', 'LIVECHAT')),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS discuss_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    channel_id UUID NOT NULL REFERENCES discuss_channels(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_discuss_messages_channel ON discuss_messages (tenant_id, channel_id, created_at ASC);

-- Calendar (addons/calendar)
CREATE TABLE IF NOT EXISTS calendar_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    event_type TEXT NOT NULL DEFAULT 'MEETING' CHECK (event_type IN ('MEETING', 'FACTORY_VISIT', 'AUDIT', 'DEADLINE')),
    event_date DATE NOT NULL DEFAULT CURRENT_DATE,
    start_time TEXT NOT NULL DEFAULT '09:00',
    end_time TEXT NOT NULL DEFAULT '10:00',
    location TEXT,
    attendees TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'DONE', 'CANCELED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Marketing, Loyalty & Surveys (addons/mass_mailing, addons/loyalty, addons/survey)
CREATE TABLE IF NOT EXISTS marketing_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    segment TEXT NOT NULL DEFAULT 'ALL_CUSTOMERS',
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT')),
    recipients_count INT NOT NULL DEFAULT 0,
    open_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
    click_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS loyalty_programs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    discount_pct NUMERIC(5, 2) NOT NULL DEFAULT 10,
    min_order_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    usage_count INT NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS surveys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    target_group TEXT NOT NULL DEFAULT 'CUSTOMERS',
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'CLOSED')),
    responses_count INT NOT NULL DEFAULT 0,
    nps_score INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Repairs / RMA & Subcontracting (addons/repair, addons/mrp_subcontracting)
CREATE TABLE IF NOT EXISTS repair_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    rma_no TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    product_name TEXT NOT NULL,
    issue_desc TEXT NOT NULL,
    warranty BOOLEAN NOT NULL DEFAULT TRUE,
    parts_cost NUMERIC(18, 2) NOT NULL DEFAULT 0,
    labor_cost NUMERIC(18, 2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CONFIRMED', 'UNDER_REPAIR', 'REPAIRED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, rma_no)
);

CREATE TABLE IF NOT EXISTS subcontract_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_no TEXT NOT NULL,
    subcontractor_name TEXT NOT NULL,
    product_name TEXT NOT NULL,
    process_type TEXT NOT NULL,
    qty_sent NUMERIC(18, 2) NOT NULL DEFAULT 0,
    qty_received NUMERIC(18, 2) NOT NULL DEFAULT 0,
    unit_fee NUMERIC(18, 2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'PARTIAL', 'RECEIVED')),
    due_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, order_no)
);

-- Events & eLearning (addons/event, addons/website_slides)
CREATE TABLE IF NOT EXISTS events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    location TEXT NOT NULL,
    event_date DATE NOT NULL DEFAULT CURRENT_DATE,
    capacity INT NOT NULL DEFAULT 100,
    registered_count INT NOT NULL DEFAULT 0,
    category TEXT NOT NULL DEFAULT 'TRADE_FAIR',
    status TEXT NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'LIVE', 'DONE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS elearning_courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'QUALITY',
    instructor TEXT NOT NULL,
    duration_min INT NOT NULL DEFAULT 60,
    enrolled_count INT NOT NULL DEFAULT 0,
    completion_pct INT NOT NULL DEFAULT 0 CHECK (completion_pct BETWEEN 0 AND 100),
    certified_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- HR Expansion (addons/hr_expense, addons/hr_attendance, addons/hr_recruitment)
CREATE TABLE IF NOT EXISTS hr_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    employee_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'TRAVEL',
    description TEXT NOT NULL,
    amount NUMERIC(18, 2) NOT NULL CHECK (amount >= 0),
    currency TEXT NOT NULL DEFAULT 'TRY',
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'APPROVED', 'REJECTED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_attendances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    employee_name TEXT NOT NULL,
    check_in TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    check_out TIMESTAMPTZ,
    worked_hours NUMERIC(8, 2),
    location TEXT NOT NULL DEFAULT 'BOSB Ana Fabrika',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_applicants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    job_title TEXT NOT NULL,
    email TEXT,
    source TEXT NOT NULL DEFAULT 'LINKEDIN',
    expected_salary NUMERIC(18, 2) NOT NULL DEFAULT 0,
    stage TEXT NOT NULL DEFAULT 'NEW' CHECK (stage IN ('NEW', 'INTERVIEW', 'OFFER', 'HIRED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable & FORCE RLS on all new Odoo expansion tables
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'discuss_channels', 'discuss_messages', 'calendar_events',
        'marketing_campaigns', 'loyalty_programs', 'surveys',
        'repair_orders', 'subcontract_orders',
        'events', 'elearning_courses',
        'hr_expenses', 'hr_attendances', 'hr_applicants'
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
            discuss_channels, discuss_messages, calendar_events,
            marketing_campaigns, loyalty_programs, surveys,
            repair_orders, subcontract_orders,
            events, elearning_courses,
            hr_expenses, hr_attendances, hr_applicants
        TO raptor_app;
    END IF;
END $$;

-- Register new Odoo expansion permission keys
INSERT INTO permissions (key, module, description) VALUES
    ('discuss.use', 'discuss', 'Access Discuss channels, DMs, and livechat'),
    ('calendar.read', 'calendar', 'View shared corporate calendar events'),
    ('calendar.write', 'calendar', 'Create, update, and delete calendar events'),
    ('marketing.read', 'marketing', 'View campaigns, loyalty coupons, and surveys'),
    ('marketing.write', 'marketing', 'Create and launch campaigns, coupons, and surveys'),
    ('repairs.read', 'repairs', 'View RMA repair and subcontracting orders'),
    ('repairs.write', 'repairs', 'Manage RMA repairs and subcontracting receipts'),
    ('events.read', 'events', 'View corporate events and eLearning courses'),
    ('events.write', 'events', 'Manage events, registrations, and eLearning courses'),
    ('ecommerce.use', 'ecommerce', 'Browse B2B catalog, checkout, and customer portal')
ON CONFLICT (key) DO NOTHING;
