-- ============================================================================
-- RAPTOR ERP 2.0 — Migration 0008: RAPTOR Flow, RAPTOR Copilot & Advanced BI
-- ============================================================================

-- 1. RAPTOR Flow — Durable Visual Workflow Automation Engine
CREATE TABLE IF NOT EXISTS workflow_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    trigger_type TEXT NOT NULL DEFAULT 'EVENT',
    trigger_event TEXT,
    schedule_cron TEXT,
    nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
    edges JSONB NOT NULL DEFAULT '[]'::jsonb,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    version INT NOT NULL DEFAULT 1,
    is_template BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workflow_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    workflow_id UUID NOT NULL REFERENCES workflow_definitions(id) ON DELETE CASCADE,
    trigger_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'RUNNING',
    current_node_id TEXT,
    error_message TEXT,
    attempts INT NOT NULL DEFAULT 1,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS workflow_step_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
    node_id TEXT NOT NULL,
    node_type TEXT NOT NULL,
    node_label TEXT NOT NULL,
    status TEXT NOT NULL,
    input_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workflow_timers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
    next_node_id TEXT NOT NULL,
    wake_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'WAITING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. RAPTOR Copilot — Secure AI Business Assistant
CREATE TABLE IF NOT EXISTS ai_provider_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    model_name TEXT NOT NULL,
    api_base_url TEXT,
    api_key_encrypted TEXT NOT NULL,
    key_last4 TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    monthly_token_limit INT NOT NULL DEFAULT 500000,
    tokens_used INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, provider)
);

CREATE TABLE IF NOT EXISTS ai_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    tool_calls JSONB NOT NULL DEFAULT '[]'::jsonb,
    data_cards JSONB NOT NULL DEFAULT '[]'::jsonb,
    proposal JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_action_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    conversation_id UUID,
    action_type TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    params JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'EXECUTED',
    confirmation_token TEXT UNIQUE,
    confirmed_at TIMESTAMPTZ,
    result JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Advanced BI — Persisted Custom Dashboards & Scheduled Reports
CREATE TABLE IF NOT EXISTS bi_dashboards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    department TEXT NOT NULL DEFAULT 'EXECUTIVE',
    layout JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_shared BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bi_saved_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    domain TEXT NOT NULL,
    metrics JSONB NOT NULL DEFAULT '[]'::jsonb,
    filters JSONB NOT NULL DEFAULT '{}'::jsonb,
    schedule_cron TEXT,
    recipients TEXT,
    last_run_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_wf_runs_tenant_started ON workflow_runs (tenant_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_wf_steps_run ON workflow_step_runs (tenant_id, run_id, executed_at ASC);
CREATE INDEX IF NOT EXISTS idx_wf_timers_wake ON workflow_timers (status, wake_at);
CREATE INDEX IF NOT EXISTS idx_ai_messages_conv ON ai_messages (tenant_id, conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ai_action_logs_tenant ON ai_action_logs (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bi_dashboards_tenant ON bi_dashboards (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bi_reports_tenant ON bi_saved_reports (tenant_id, created_at DESC);

-- 5. Permissions
INSERT INTO permissions (key, module, description) VALUES
    ('workflows.read', 'workflows', 'View workflows and run history'),
    ('workflows.write', 'workflows', 'Create, edit, and toggle workflows'),
    ('workflows.run', 'workflows', 'Execute and retry workflows'),
    ('copilot.use', 'copilot', 'Query RAPTOR Copilot and confirm proposed actions'),
    ('copilot.configure', 'copilot', 'Configure AI providers and API keys'),
    ('bi.read', 'bi', 'View BI dashboards and analytics'),
    ('bi.write', 'bi', 'Create and customize BI dashboards'),
    ('bi.schedule', 'bi', 'Create and schedule saved BI reports')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_id)
SELECT r.tenant_id, r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('ADMIN', 'OWNER')
  AND p.module IN ('workflows', 'copilot', 'bi')
ON CONFLICT DO NOTHING;

-- 6. FORCE RLS on all 10 tables
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'workflow_definitions', 'workflow_runs', 'workflow_step_runs', 'workflow_timers',
        'ai_provider_configs', 'ai_conversations', 'ai_messages', 'ai_action_logs',
        'bi_dashboards', 'bi_saved_reports'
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

-- 7. Idempotent Demo Seed (uludag-otomotiv)
DO $$
DECLARE
    v_tid UUID;
    v_uid UUID;
BEGIN
    SELECT id INTO v_tid FROM tenants WHERE slug = 'uludag-otomotiv' LIMIT 1;
    IF v_tid IS NULL THEN RETURN; END IF;
    PERFORM set_config('app.current_tenant_id', v_tid::text, true);
    SELECT id INTO v_uid FROM users WHERE tenant_id = v_tid ORDER BY created_at ASC LIMIT 1;

    IF NOT EXISTS (SELECT 1 FROM workflow_definitions WHERE tenant_id = v_tid) THEN
        INSERT INTO workflow_definitions (tenant_id, name, description, trigger_type, trigger_event, nodes, edges, enabled, is_template)
        VALUES (
            v_tid,
            'Satınalma Çok Kademeli Onay Akışı',
            'Yeni PO tutarı 50.000 TRY üzerindeyse Müdür + Finans onayı, ödeme görevi ve bildirim oluşturur.',
            'EVENT',
            'purchasing.order.created',
            '[
                {"id":"n1","type":"TRIGGER","label":"Yeni Satınalma Siparişi","x":40,"y":80,"config":{"event":"purchasing.order.created"}},
                {"id":"n2","type":"CONDITION","label":"Tutar > 50.000 TRY?","x":260,"y":80,"config":{"field":"amount","op":"gt","value":50000}},
                {"id":"n3","type":"APPROVAL","label":"Müdür + Finans Onayı","x":500,"y":20,"config":{"entity_type":"PURCHASE_ORDER","levels":2}},
                {"id":"n4","type":"ACTION","label":"Ödeme Görevi & Bildirim","x":740,"y":20,"config":{"action":"NOTIFY","title":"PO Onay Akışı Başlatıldı","body":"Yüksek tutarlı satınalma siparişi için onay ve ödeme görevi oluşturuldu."}},
                {"id":"n5","type":"ACTION","label":"Otomatik Onay Bildirimi","x":500,"y":160,"config":{"action":"NOTIFY","title":"Düşük Tutarlı PO Onaylandı","body":"50.000 TRY altındaki sipariş otomatik onaylandı."}}
            ]'::jsonb,
            '[
                {"from":"n1","to":"n2"},
                {"from":"n2","to":"n3","condition":"true"},
                {"from":"n3","to":"n4"},
                {"from":"n2","to":"n5","condition":"false"}
            ]'::jsonb,
            TRUE,
            TRUE
        );

        INSERT INTO workflow_definitions (tenant_id, name, description, trigger_type, trigger_event, schedule_cron, nodes, edges, enabled, is_template)
        VALUES (
            v_tid,
            'Kritik Stok & Tedarikçi Uyarı Akışı',
            'Kritik stok algılandığında bekleme süresi sonunda satınalma ekibine bildirim gönderir.',
            'SCHEDULE',
            'inventory.stock.low',
            '0 8 * * 1-5',
            '[
                {"id":"s1","type":"TRIGGER","label":"Günlük Stok Taraması","x":40,"y":80,"config":{"event":"inventory.stock.low"}},
                {"id":"s2","type":"DELAY","label":"15 dk Konsolidasyon Bekle","x":280,"y":80,"config":{"delay_minutes":15}},
                {"id":"s3","type":"ACTION","label":"Satınalma Ekibi Uyarısı","x":520,"y":80,"config":{"action":"NOTIFY","title":"Kritik Stok Özeti","body":"Minimum seviyenin altındaki ürünler için PR önerisi hazırlandı."}}
            ]'::jsonb,
            '[
                {"from":"s1","to":"s2"},
                {"from":"s2","to":"s3"}
            ]'::jsonb,
            TRUE,
            TRUE
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM bi_dashboards WHERE tenant_id = v_tid) THEN
        INSERT INTO bi_dashboards (tenant_id, user_id, name, department, layout, is_shared) VALUES
            (v_tid, v_uid, 'Yönetici Kokpiti', 'EXECUTIVE', '[{"id":"w1","type":"KPI_FINANCE","title":"Finansal Özet","order":1},{"id":"w2","type":"KPI_SALES","title":"Satış Hunisi","order":2},{"id":"w3","type":"KPI_INVENTORY","title":"Stok Sağlığı","order":3}]'::jsonb, TRUE),
            (v_tid, v_uid, 'Finans & Üretim Analitiği', 'FINANCE', '[{"id":"w1","type":"KPI_FINANCE","title":"Gelir / Gider Dengesi","order":1},{"id":"w2","type":"KPI_DEPARTMENT","title":"Departman Özeti","order":2}]'::jsonb, TRUE);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM bi_saved_reports WHERE tenant_id = v_tid) THEN
        INSERT INTO bi_saved_reports (tenant_id, name, domain, metrics, schedule_cron, recipients) VALUES
            (v_tid, 'Aylık Finansal Performans', 'FINANCE', '["revenue","expenses","net_profit","unpaid"]'::jsonb, '0 9 1 * *', 'finans@uludagoto.com.tr'),
            (v_tid, 'Haftalık Stok & Kritik Seviye', 'INVENTORY', '["sku_count","stock_value","low_stock"]'::jsonb, '0 8 * * 1', 'depo@uludagoto.com.tr');
    END IF;
END $$;
