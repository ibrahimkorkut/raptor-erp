-- ============================================================================
-- RAPTOR ERP — Migration 0004: Double-Lock PostgreSQL Row-Level Security (RLS)
-- ============================================================================

-- Helper for scoped pre-auth login lookup (SECURITY DEFINER avoids global RLS bypass)
CREATE OR REPLACE FUNCTION public.lookup_user_for_login(p_tenant_slug TEXT, p_email TEXT)
RETURNS TABLE (
    user_id UUID,
    tenant_id UUID,
    tenant_slug TEXT,
    tenant_name TEXT,
    industry_profile TEXT,
    is_demo BOOLEAN,
    email TEXT,
    password_hash TEXT,
    full_name TEXT,
    locale TEXT,
    is_active BOOLEAN,
    is_super_admin BOOLEAN,
    totp_enabled BOOLEAN
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        u.id,
        t.id,
        t.slug,
        t.name,
        t.industry_profile,
        t.is_demo,
        u.email,
        u.password_hash,
        u.full_name,
        u.locale,
        u.is_active,
        u.is_super_admin,
        u.totp_enabled
    FROM users u
    JOIN tenants t ON t.id = u.tenant_id
    WHERE lower(t.slug) = lower(p_tenant_slug)
      AND lower(u.email) = lower(p_email)
    LIMIT 1;
$$;

-- Helper for checking refresh session hash during rotation before tenant context is set
CREATE OR REPLACE FUNCTION public.lookup_refresh_session(p_token_hash TEXT)
RETURNS TABLE (
    session_id UUID,
    tenant_id UUID,
    user_id UUID,
    jti TEXT,
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id, tenant_id, user_id, jti, expires_at, revoked_at
    FROM refresh_sessions
    WHERE token_hash = p_token_hash
    LIMIT 1;
$$;

-- Super admin helper to list tenants safely
CREATE OR REPLACE FUNCTION public.admin_list_tenants()
RETURNS TABLE (
    id UUID,
    slug TEXT,
    name TEXT,
    industry_profile TEXT,
    default_currency TEXT,
    is_demo BOOLEAN,
    plan_code TEXT,
    status TEXT,
    user_count BIGINT,
    company_count BIGINT,
    created_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        t.id,
        t.slug,
        t.name,
        t.industry_profile,
        t.default_currency,
        t.is_demo,
        COALESCE(s.plan_code, 'TRIAL'),
        COALESCE(s.status, 'TRIAL'),
        (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.id),
        (SELECT COUNT(*) FROM companies c WHERE c.tenant_id = t.id),
        t.created_at
    FROM tenants t
    LEFT JOIN subscriptions s ON s.tenant_id = t.id
    ORDER BY t.created_at DESC;
$$;

-- Enable & FORCE RLS on tenants table (match id = current_tenant_id)
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_tenants ON tenants;
CREATE POLICY tenant_isolation_tenants ON tenants
    USING (id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Enable & FORCE RLS on every tenant_id-scoped table
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'subscriptions', 'companies', 'branches', 'warehouses', 'users',
        'roles', 'role_permissions', 'user_roles', 'refresh_sessions',
        'tenant_modules', 'audit_logs', 'notifications', 'api_keys',
        'product_categories', 'products', 'stock_balances', 'stock_movements',
        'customers', 'sales_orders', 'sales_order_lines',
        'suppliers', 'purchase_orders', 'purchase_order_lines',
        'tax_rates', 'accounts', 'bank_cash_accounts', 'invoices',
        'journal_entries', 'journal_lines',
        'crm_leads', 'crm_opportunities', 'crm_activities',
        'departments', 'job_positions', 'employees', 'attendance_logs', 'leave_requests',
        'boms', 'bom_lines', 'work_orders'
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

-- Grant permissions to least-privilege app role if it exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'raptor_app') THEN
        GRANT USAGE ON SCHEMA public TO raptor_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO raptor_app;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO raptor_app;
        GRANT EXECUTE ON FUNCTION public.lookup_user_for_login(TEXT, TEXT) TO raptor_app;
        GRANT EXECUTE ON FUNCTION public.lookup_refresh_session(TEXT) TO raptor_app;
        GRANT EXECUTE ON FUNCTION public.admin_list_tenants() TO raptor_app;
    END IF;
END $$;
