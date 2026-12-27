-- ============================================================================
-- RAPTOR ERP 2.0 — Migration 0009: RAPTOR Studio 2.0, RAPTOR Connect,
-- Document Versioning & Configurable Bursa OSB Industry Packs
-- ============================================================================

-- 1. RAPTOR Studio 2.0 (Custom Models, Relations, Forms, Conditional Rules & Pages)
CREATE TABLE IF NOT EXISTS studio_models (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    model_key TEXT NOT NULL,
    display_name TEXT NOT NULL,
    description TEXT,
    fields_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
    relations JSONB NOT NULL DEFAULT '[]'::jsonb,
    form_layout JSONB NOT NULL DEFAULT '{}'::jsonb,
    conditional_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_template BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, model_key)
);

CREATE TABLE IF NOT EXISTS studio_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    model_id UUID NOT NULL REFERENCES studio_models(id) ON DELETE CASCADE,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS studio_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    title TEXT NOT NULL,
    widgets JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, slug)
);

-- 2. RAPTOR Connect (Integrations, Webhooks & Delivery Logs)
CREATE TABLE IF NOT EXISTS connect_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    provider_code TEXT NOT NULL,
    display_name TEXT NOT NULL,
    auth_type TEXT NOT NULL DEFAULT 'API_KEY',
    base_url TEXT,
    config_public JSONB NOT NULL DEFAULT '{}'::jsonb,
    secret_encrypted TEXT,
    secret_last4 TEXT,
    status TEXT NOT NULL DEFAULT 'CONFIGURED',
    health_status TEXT NOT NULL DEFAULT 'HEALTHY',
    last_checked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, provider_code)
);

CREATE TABLE IF NOT EXISTS connect_webhooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    target_url TEXT NOT NULL,
    events TEXT[] NOT NULL DEFAULT ARRAY['*']::text[],
    signing_secret_encrypted TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS connect_delivery_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    webhook_id UUID NOT NULL REFERENCES connect_webhooks(id) ON DELETE CASCADE,
    event_name TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    status_code INT NOT NULL DEFAULT 200,
    status TEXT NOT NULL DEFAULT 'DELIVERED',
    attempts INT NOT NULL DEFAULT 1,
    response_excerpt TEXT,
    delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Document Versioning (ObjectStorage / S3 / MinIO Metadata)
CREATE TABLE IF NOT EXISTS document_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES enterprise_documents(id) ON DELETE CASCADE,
    version_no INT NOT NULL,
    storage_backend TEXT NOT NULL DEFAULT 'OBJECT_STORAGE',
    storage_key TEXT NOT NULL,
    sha256_checksum TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'application/pdf',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    notes TEXT,
    uploaded_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (document_id, version_no)
);

-- 4. Configurable Industry Packs
CREATE TABLE IF NOT EXISTS tenant_industry_packs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    pack_code TEXT NOT NULL,
    version TEXT NOT NULL DEFAULT '2.0',
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    applied_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (tenant_id, pack_code)
);

-- 5. Indexes
CREATE INDEX IF NOT EXISTS idx_studio_records_model ON studio_records (tenant_id, model_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_connect_deliveries_tenant ON connect_delivery_logs (tenant_id, delivered_at DESC);
CREATE INDEX IF NOT EXISTS idx_doc_versions_doc ON document_versions (tenant_id, document_id, version_no DESC);

-- 6. Permissions
INSERT INTO permissions (key, module, description) VALUES
    ('connect.read', 'connect', 'View integrations, webhooks, and delivery logs'),
    ('connect.write', 'connect', 'Configure integrations, webhooks, and retries'),
    ('packs.read', 'packs', 'View industry pack catalogs and install status'),
    ('packs.install', 'packs', 'Install configurable industry packs')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_id)
SELECT r.tenant_id, r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('ADMIN', 'OWNER')
  AND p.module IN ('connect', 'packs')
ON CONFLICT DO NOTHING;

-- 7. FORCE RLS
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'studio_models', 'studio_records', 'studio_pages',
        'connect_integrations', 'connect_webhooks', 'connect_delivery_logs',
        'document_versions', 'tenant_industry_packs'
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
    v_mid UUID;
BEGIN
    SELECT id INTO v_tid FROM tenants WHERE slug = 'uludag-otomotiv' LIMIT 1;
    IF v_tid IS NULL THEN RETURN; END IF;
    PERFORM set_config('app.current_tenant_id', v_tid::text, true);

    IF NOT EXISTS (SELECT 1 FROM studio_models WHERE tenant_id = v_tid AND model_key = 'x_kalip_bakim_karti') THEN
        INSERT INTO studio_models (tenant_id, model_key, display_name, description, fields_schema, relations, conditional_rules, is_template)
        VALUES (
            v_tid, 'x_kalip_bakim_karti', 'Kalıp Bakım Kartı', 'Bursa OSB pres kalıpları için kod yazmadan oluşturulmuş özel veri modeli.',
            '[{"key":"x_kalip_kodu","label":"Kalıp Kodu","type":"TEXT","required":true},{"key":"x_vurus_sayisi","label":"Vuruş Sayısı","type":"NUMBER","required":true},{"key":"x_kritik","label":"Kritik Bakım","type":"BOOLEAN","required":false}]'::jsonb,
            '[{"field":"x_equipment_id","target_model":"equipment","type":"MANY_TO_ONE"}]'::jsonb,
            '[{"if_field":"x_vurus_sayisi","op":"gt","value":100000,"require_field":"x_kritik"}]'::jsonb,
            TRUE
        ) RETURNING id INTO v_mid;

        INSERT INTO studio_records (tenant_id, model_id, data) VALUES
            (v_tid, v_mid, '{"x_kalip_kodu":"KLP-P900-A","x_vurus_sayisi":84200,"x_kritik":false}'::jsonb),
            (v_tid, v_mid, '{"x_kalip_kodu":"KLP-P900-B","x_vurus_sayisi":112500,"x_kritik":true}'::jsonb);
    END IF;

    INSERT INTO connect_integrations (tenant_id, category, provider_code, display_name, auth_type, base_url, secret_last4, status, health_status, last_checked_at)
    VALUES
        (v_tid, 'E_INVOICE', 'GIB_EFATURA', 'GİB e-Fatura / e-Arşiv Özel Entegratör', 'OAUTH2', 'https://api.efatura-provider.example', '8812', 'CONFIGURED', 'HEALTHY', NOW()),
        (v_tid, 'BANKING', 'GARANTI_OPENBANK', 'Açık Bankacılık (MT940 / Ekstre)', 'OAUTH2', 'https://api.bank-gateway.example', '4421', 'CONFIGURED', 'HEALTHY', NOW()),
        (v_tid, 'WHATSAPP', 'WHATSAPP_BUSINESS', 'WhatsApp Business Bildirim Hattı', 'API_KEY', 'https://graph.facebook.com/v20.0', '9003', 'CONFIGURED', 'HEALTHY', NOW())
    ON CONFLICT (tenant_id, provider_code) DO NOTHING;

    IF NOT EXISTS (SELECT 1 FROM connect_webhooks WHERE tenant_id = v_tid) THEN
        INSERT INTO connect_webhooks (tenant_id, name, target_url, events, signing_secret_encrypted, enabled)
        VALUES (v_tid, 'OEM Sipariş Bildirim Webhook', 'https://hooks.example.com/raptor-erp', ARRAY['sales.order.confirmed','invoice.issued'], 'v1:demo:0000', TRUE);
    END IF;
END $$;
