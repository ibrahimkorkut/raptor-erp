-- ============================================================================
-- RAPTOR ERP 2.0 — Migration 0007: Security Hardening, Audit 2.0,
-- Approvals Center, Login History, Outbox Events, FTS/Trigram Indexes & RBAC
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Audit 2.0 columns + strict immutability trigger
ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS before_values JSONB,
    ADD COLUMN IF NOT EXISTS after_values JSONB,
    ADD COLUMN IF NOT EXISTS request_id TEXT,
    ADD COLUMN IF NOT EXISTS user_agent TEXT;

CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is immutable: % operation is forbidden', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_audit_mutation();

-- 2. Session metadata + schema drift fix on automation_rules
ALTER TABLE refresh_sessions
    ADD COLUMN IF NOT EXISTS device_label TEXT,
    ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE automation_rules
    ADD COLUMN IF NOT EXISTS last_tested_at TIMESTAMPTZ;

COMMENT ON TABLE attendance_logs IS 'DEPRECATED in v2.0: consolidated into hr_attendances. Retained for backward compatibility.';

-- 3. Login History (Security Monitoring)
CREATE TABLE IF NOT EXISTS login_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    email TEXT NOT NULL,
    success BOOLEAN NOT NULL,
    failure_reason TEXT,
    ip_address TEXT,
    user_agent TEXT,
    suspicious BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Centralized Approval & Task Center
CREATE TABLE IF NOT EXISTS approval_chains (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    min_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'TRY',
    steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approval_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    chain_id UUID REFERENCES approval_chains(id) ON DELETE SET NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    entity_ref TEXT NOT NULL,
    title TEXT NOT NULL,
    amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'TRY',
    requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
    requester_name TEXT NOT NULL DEFAULT '',
    current_level INT NOT NULL DEFAULT 1,
    total_levels INT NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'PENDING',
    due_at TIMESTAMPTZ,
    decided_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approval_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    request_id UUID NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
    level INT NOT NULL,
    approver_role TEXT NOT NULL,
    approver_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    approver_name TEXT,
    decision TEXT NOT NULL DEFAULT 'PENDING',
    comment TEXT,
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Transactional Outbox (Reliable RabbitMQ Relay)
CREATE TABLE IF NOT EXISTS outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    routing_key TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    idempotency_key TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING',
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 5,
    next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_error TEXT,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Narrow SECURITY DEFINER Helpers
CREATE OR REPLACE FUNCTION public.lookup_user_totp_for_login(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT totp_secret
    FROM users
    WHERE id = p_user_id
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.lookup_api_key_for_auth(p_key_hash TEXT)
RETURNS TABLE (
    id UUID,
    tenant_id UUID,
    tenant_slug TEXT,
    name TEXT,
    scopes TEXT[],
    revoked_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT k.id, k.tenant_id, t.slug, k.name, k.scopes, k.revoked_at
    FROM api_keys k
    JOIN tenants t ON t.id = k.tenant_id
    WHERE k.key_hash = p_key_hash
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.record_failed_login(
    p_tenant_slug TEXT,
    p_email TEXT,
    p_reason TEXT,
    p_ip TEXT,
    p_ua TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_tenant_id UUID;
    v_user_id UUID;
    v_recent_failures INT := 0;
    v_suspicious BOOLEAN := FALSE;
BEGIN
    SELECT id INTO v_tenant_id FROM tenants WHERE lower(slug) = lower(p_tenant_slug) LIMIT 1;
    IF v_tenant_id IS NULL THEN
        RETURN FALSE;
    END IF;
    SELECT id INTO v_user_id FROM users WHERE tenant_id = v_tenant_id AND lower(email) = lower(p_email) LIMIT 1;

    SELECT COUNT(*) INTO v_recent_failures
    FROM login_history
    WHERE tenant_id = v_tenant_id
      AND lower(email) = lower(p_email)
      AND success = FALSE
      AND created_at >= NOW() - INTERVAL '10 minutes';

    v_suspicious := (v_recent_failures + 1) >= 5;

    INSERT INTO login_history (tenant_id, user_id, email, success, failure_reason, ip_address, user_agent, suspicious)
    VALUES (v_tenant_id, v_user_id, lower(p_email), FALSE, p_reason, p_ip, p_ua, v_suspicious);

    RETURN v_suspicious;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_outbox_batch(p_limit INT DEFAULT 25)
RETURNS TABLE (
    id UUID,
    tenant_id UUID,
    routing_key TEXT,
    payload JSONB,
    attempts INT,
    max_attempts INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    WITH picked AS (
        SELECT o.id
        FROM outbox_events o
        WHERE o.status = 'PENDING'
          AND o.next_retry_at <= NOW()
        ORDER BY o.created_at ASC
        LIMIT GREATEST(1, LEAST(p_limit, 100))
        FOR UPDATE SKIP LOCKED
    )
    UPDATE outbox_events o
    SET status = 'PROCESSING'
    FROM picked
    WHERE o.id = picked.id
    RETURNING o.id, o.tenant_id, o.routing_key, o.payload, o.attempts, o.max_attempts;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_outbox_result(
    p_id UUID,
    p_success BOOLEAN,
    p_error TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_success THEN
        UPDATE outbox_events
        SET status = 'PUBLISHED',
            published_at = NOW(),
            last_error = NULL
        WHERE id = p_id;
    ELSE
        UPDATE outbox_events
        SET attempts = attempts + 1,
            last_error = p_error,
            status = CASE WHEN attempts + 1 >= max_attempts THEN 'DEAD_LETTER' ELSE 'PENDING' END,
            next_retry_at = NOW() + (INTERVAL '1 second' * POWER(2, LEAST(attempts + 1, 8))::int)
        WHERE id = p_id;
    END IF;
END;
$$;

-- 7. Composite & Trigram Performance Indexes
CREATE INDEX IF NOT EXISTS idx_stock_movements_tenant_created ON stock_movements (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_tenant_date_status ON invoices (tenant_id, issue_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_journal_entries_tenant_date ON journal_entries (tenant_id, entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_journal_lines_tenant_entry ON journal_lines (tenant_id, journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_tenant_created_status ON sales_orders (tenant_id, created_at DESC, status);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_tenant_created_status ON purchase_orders (tenant_id, created_at DESC, status);
CREATE INDEX IF NOT EXISTS idx_work_orders_tenant_status_due ON work_orders (tenant_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_crm_opportunities_tenant_stage ON crm_opportunities (tenant_id, stage);
CREATE INDEX IF NOT EXISTS idx_discuss_messages_tenant_channel ON discuss_messages (tenant_id, channel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_tenant_user_read ON notifications (tenant_id, user_id, read_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hr_attendances_tenant_checkin ON hr_attendances (tenant_id, check_in DESC);
CREATE INDEX IF NOT EXISTS idx_login_history_tenant_created ON login_history (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_approval_requests_tenant_status_due ON approval_requests (tenant_id, status, due_at);
CREATE INDEX IF NOT EXISTS idx_approval_steps_tenant_request ON approval_steps (tenant_id, request_id, level);
CREATE INDEX IF NOT EXISTS idx_outbox_events_status_retry ON outbox_events (status, next_retry_at);

CREATE INDEX IF NOT EXISTS idx_products_name_trgm ON products USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_products_sku_trgm ON products USING gin (sku gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_customers_name_trgm ON customers USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_suppliers_name_trgm ON suppliers USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_invoices_no_trgm ON invoices USING gin (invoice_no gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_employees_name_trgm ON employees USING gin (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_work_orders_no_trgm ON work_orders USING gin (wo_no gin_trgm_ops);

-- 8. Complete RBAC Permissions Catalog (SEC-03)
INSERT INTO permissions (key, module, description) VALUES
    ('calendar.read', 'calendar', 'View corporate calendar events'),
    ('calendar.write', 'calendar', 'Create, update, and delete calendar events'),
    ('discuss.read', 'discuss', 'View team channels and messages'),
    ('discuss.write', 'discuss', 'Create channels and post messages'),
    ('marketing.read', 'marketing', 'View campaigns, loyalty programs, and surveys'),
    ('marketing.write', 'marketing', 'Create and send campaigns, manage loyalty and surveys'),
    ('repairs.read', 'repairs', 'View RMA repair and subcontract orders'),
    ('repairs.write', 'repairs', 'Create and update repair and subcontract orders'),
    ('events.read', 'events', 'View corporate events and eLearning courses'),
    ('events.write', 'events', 'Manage events, registrations, and eLearning courses'),
    ('ecommerce.read', 'ecommerce', 'View B2B catalog and customer portal'),
    ('ecommerce.write', 'ecommerce', 'Submit B2B e-commerce orders'),
    ('chatter.read', 'chatter', 'View record chatter messages'),
    ('chatter.write', 'chatter', 'Post notes to record chatter'),
    ('pos.read', 'pos', 'View POS sessions and orders'),
    ('pos.write', 'pos', 'Open/close POS sessions and process sales'),
    ('projects.read', 'projects', 'View projects, tasks, and timesheets'),
    ('projects.write', 'projects', 'Manage projects, tasks, and timesheets'),
    ('helpdesk.read', 'helpdesk', 'View helpdesk SLA tickets'),
    ('helpdesk.write', 'helpdesk', 'Create and update helpdesk tickets'),
    ('maintenance.read', 'maintenance', 'View equipment, maintenance requests, and fleet'),
    ('maintenance.write', 'maintenance', 'Create and update maintenance requests'),
    ('quality.read', 'quality', 'View quality checks and alerts'),
    ('quality.write', 'quality', 'Create and record quality checks and NCR alerts'),
    ('documents.read', 'documents', 'View enterprise documents'),
    ('documents.write', 'documents', 'Upload and sign enterprise documents'),
    ('studio.read', 'studio', 'View Studio custom fields and automations'),
    ('studio.write', 'studio', 'Create and modify Studio fields and automations'),
    ('hr.expenses.read', 'hr', 'View employee expenses'),
    ('hr.expenses.write', 'hr', 'Submit employee expenses'),
    ('hr.expenses.approve', 'hr', 'Approve or reject employee expenses'),
    ('hr.attendance.read', 'hr', 'View employee attendance records'),
    ('hr.attendance.write', 'hr', 'Record employee check-in and check-out'),
    ('hr.recruitment.read', 'hr', 'View recruitment applicants'),
    ('hr.recruitment.write', 'hr', 'Create and move recruitment applicants'),
    ('approvals.read', 'approvals', 'View approval chains and requests'),
    ('approvals.decide', 'approvals', 'Approve or reject pending approval requests'),
    ('approvals.configure', 'approvals', 'Create and configure approval chains'),
    ('notifications.read', 'notifications', 'View user notifications'),
    ('notifications.write', 'notifications', 'Create tenant notifications'),
    ('search.read', 'search', 'Use global enterprise search'),
    ('sessions.manage', 'auth', 'View and revoke active sessions'),
    ('audit.export', 'audit', 'Export audit logs to CSV')
ON CONFLICT (key) DO NOTHING;

-- Backfill all new permissions onto existing ADMIN / OWNER roles
INSERT INTO role_permissions (tenant_id, role_id, permission_id)
SELECT r.tenant_id, r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('ADMIN', 'OWNER')
ON CONFLICT DO NOTHING;

-- 9. Enable & FORCE RLS on new tenant tables
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'login_history',
        'approval_chains',
        'approval_requests',
        'approval_steps',
        'outbox_events'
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
        GRANT EXECUTE ON FUNCTION public.lookup_user_totp_for_login(UUID) TO raptor_app;
        GRANT EXECUTE ON FUNCTION public.lookup_api_key_for_auth(TEXT) TO raptor_app;
        GRANT EXECUTE ON FUNCTION public.record_failed_login(TEXT, TEXT, TEXT, TEXT, TEXT) TO raptor_app;
        GRANT EXECUTE ON FUNCTION public.claim_outbox_batch(INT) TO raptor_app;
        GRANT EXECUTE ON FUNCTION public.mark_outbox_result(UUID, BOOLEAN, TEXT) TO raptor_app;
    END IF;
END $$;

-- 10. Idempotent Demo Seed for uludag-otomotiv Approvals & Notifications
DO $$
DECLARE
    v_tid UUID;
    v_uid UUID;
    v_chain_po UUID;
    v_chain_exp UUID;
    v_req1 UUID;
    v_req2 UUID;
    v_req3 UUID;
BEGIN
    SELECT id INTO v_tid FROM tenants WHERE slug = 'uludag-otomotiv' LIMIT 1;
    IF v_tid IS NULL THEN
        RETURN;
    END IF;

    PERFORM set_config('app.current_tenant_id', v_tid::text, true);

    IF EXISTS (SELECT 1 FROM approval_chains WHERE tenant_id = v_tid) THEN
        RETURN;
    END IF;

    SELECT id INTO v_uid FROM users WHERE tenant_id = v_tid ORDER BY created_at ASC LIMIT 1;

    INSERT INTO approval_chains (tenant_id, name, entity_type, min_amount, currency, steps)
    VALUES (
        v_tid,
        'Satınalma Yüksek Tutar (2 Kademe)',
        'PURCHASE_ORDER',
        50000,
        'TRY',
        '[{"level":1,"role":"MANAGER","label":"Bölüm Müdürü Onayı"},{"level":2,"role":"FINANCE","label":"Finans Direktörü Onayı"}]'::jsonb
    )
    RETURNING id INTO v_chain_po;

    INSERT INTO approval_chains (tenant_id, name, entity_type, min_amount, currency, steps)
    VALUES (
        v_tid,
        'Masraf & Seyahat Onayı',
        'EXPENSE',
        0,
        'TRY',
        '[{"level":1,"role":"MANAGER","label":"Yönetici Onayı"}]'::jsonb
    )
    RETURNING id INTO v_chain_exp;

    INSERT INTO approval_requests (tenant_id, chain_id, entity_type, entity_id, entity_ref, title, amount, currency, requested_by, requester_name, current_level, total_levels, status, due_at)
    VALUES (
        v_tid, v_chain_po, 'PURCHASE_ORDER', 'po-demo-2026-014', 'PO-2026-014',
        'ST37 Soğuk Haddelenmiş Sac Alımı (BOSB)', 185000, 'TRY', v_uid, 'Emre Kaya (Satınalma)',
        1, 2, 'PENDING', NOW() + INTERVAL '2 days'
    )
    RETURNING id INTO v_req1;

    INSERT INTO approval_steps (tenant_id, request_id, level, approver_role, decision)
    VALUES (v_tid, v_req1, 1, 'MANAGER', 'PENDING');

    INSERT INTO approval_requests (tenant_id, chain_id, entity_type, entity_id, entity_ref, title, amount, currency, requested_by, requester_name, current_level, total_levels, status, due_at)
    VALUES (
        v_tid, v_chain_exp, 'EXPENSE', 'exp-demo-2026-009', 'EXP-2026-009',
        'Münih OEM Müşteri Ziyareti Uçuş & Konaklama', 34800, 'TRY', v_uid, 'Selin Demir (Satış)',
        1, 1, 'PENDING', NOW() + INTERVAL '1 day'
    )
    RETURNING id INTO v_req2;

    INSERT INTO approval_steps (tenant_id, request_id, level, approver_role, decision)
    VALUES (v_tid, v_req2, 1, 'MANAGER', 'PENDING');

    INSERT INTO approval_requests (tenant_id, chain_id, entity_type, entity_id, entity_ref, title, amount, currency, requested_by, requester_name, current_level, total_levels, status, due_at)
    VALUES (
        v_tid, NULL, 'PAYMENT', 'pay-demo-2026-022', 'PAY-2026-022',
        'Karabük Yassı Çelik Vadeli Havale', 420000, 'TRY', v_uid, 'Zeynep Çelik (Finans)',
        1, 1, 'PENDING', NOW() + INTERVAL '3 days'
    )
    RETURNING id INTO v_req3;

    INSERT INTO approval_steps (tenant_id, request_id, level, approver_role, decision)
    VALUES (v_tid, v_req3, 1, 'FINANCE', 'PENDING');

    IF NOT EXISTS (SELECT 1 FROM notifications WHERE tenant_id = v_tid) THEN
        INSERT INTO notifications (tenant_id, user_id, title, body, severity) VALUES
            (v_tid, NULL, 'Onay Bekleyen Satınalma', 'PO-2026-014 (₺185.000) Bölüm Müdürü onayınızı bekliyor.', 'WARNING'),
            (v_tid, NULL, 'Kritik Stok Uyarısı', 'AKS-115 Süspansiyon Salıncak Kolu minimum seviyenin altında.', 'WARNING'),
            (v_tid, NULL, 'RAPTOR ERP 2.0 Güvenlik', 'Audit 2.0 değişmezlik kilidi ve çok kademeli onay merkezi etkinleştirildi.', 'INFO');
    END IF;
END $$;
