# RAPTOR ERP — Database Schema & ERD

All tenant-scoped tables enforce **PostgreSQL Row-Level Security (`ENABLE` + `FORCE`)** via `tenant_id`.

```mermaid
erDiagram
    TENANTS ||--o{ SUBSCRIPTIONS : has
    TENANTS ||--o{ COMPANIES : owns
    TENANTS ||--o{ USERS : has
    TENANTS ||--o{ ROLES : defines
    TENANTS ||--o{ TENANT_MODULES : enables
    TENANTS ||--o{ AUDIT_LOGS : logs

    COMPANIES ||--o{ BRANCHES : has
    BRANCHES ||--o{ WAREHOUSES : manages

    USERS ||--o{ USER_ROLES : assigned
    ROLES ||--o{ USER_ROLES : granted
    ROLES ||--o{ ROLE_PERMISSIONS : contains
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : mapped
    USERS ||--o{ REFRESH_SESSIONS : holds

    PRODUCTS ||--o{ STOCK_BALANCES : stocked_in
    WAREHOUSES ||--o{ STOCK_BALANCES : stores
    PRODUCTS ||--o{ STOCK_MOVEMENTS : moves

    CUSTOMERS ||--o{ SALES_ORDERS : places
    SALES_ORDERS ||--o{ SALES_ORDER_LINES : contains
    SUPPLIERS ||--o{ PURCHASE_ORDERS : receives
    PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_LINES : contains

    ACCOUNTS ||--o{ JOURNAL_LINES : posted_to
    JOURNAL_ENTRIES ||--o{ JOURNAL_LINES : contains
    INVOICES ||--o{ JOURNAL_ENTRIES : generates

    CRM_LEADS ||--o{ CRM_OPPORTUNITIES : converts
    CUSTOMERS ||--o{ CRM_OPPORTUNITIES : buys
    DEPARTMENTS ||--o{ EMPLOYEES : groups
    EMPLOYEES ||--o{ LEAVE_REQUESTS : requests
    EMPLOYEES ||--o{ ATTENDANCE_LOGS : logs

    PRODUCTS ||--o{ BOMS : built_from
    BOMS ||--o{ BOM_LINES : requires
    BOMS ||--o{ WORK_ORDERS : executes
```

## Row-Level Security (RLS) Policy Pattern

Every tenant-scoped table applies:

```sql
ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <table> FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_<table> ON <table>
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

Inside `apps/api/src/infrastructure/db.rs`, `TenantTx::begin(&pool, tenant_id, use_set_local_role)` executes:
1. `SET LOCAL ROLE raptor_app;` (when connected through a privileged pooler role)
2. `SELECT set_config('app.current_tenant_id', $1, true);` (`is_local = true` prevents connection-pool leakage across requests).

`raptor_app` is configured with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`.

## Pre-Auth Login Resolution

Because `users` and `tenants` are RLS-protected, pre-authentication login calls a narrow `SECURITY DEFINER` PostgreSQL function `public.lookup_user_for_login(p_tenant_slug text, p_email text)` that returns only the minimal credential record needed to verify Argon2id before establishing a tenant-scoped JWT.
