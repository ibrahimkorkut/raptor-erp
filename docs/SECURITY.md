# RAPTOR ERP — Security Architecture

## Defense-in-Depth Controls

1. **Authentication**
   - Passwords hashed with **Argon2id** (unique per-user random salt via `argon2` + `OsRng`).
   - Short-lived JWT Access Tokens (`15 min`) paired with **Rotating Refresh Tokens** (`7 days`) stored as SHA-256 hashes in `refresh_sessions`.
   - Logout and refresh rotation immediately revoke the old `jti` in **Redis** (with in-memory fallback in local dev).
   - **TOTP 2FA** (`totp-rs`) setup and verification endpoints included.
2. **Double-Lock Multi-Tenant Isolation**
   - **Lock 1 (Application)**: `AuthContext` extractor resolves `tenant_id` strictly from the verified JWT signature — never from request body/query headers.
   - **Lock 2 (Database)**: PostgreSQL `FORCE ROW LEVEL SECURITY` scoped by `SET LOCAL app.current_tenant_id` under the `NOBYPASSRLS` role `raptor_app`.
   - Cross-tenant isolation is proven by automated integration tests against live Supabase PostgreSQL.
3. **RBAC (Role-Based Access Control)**
   - Fine-grained permission keys (`<module>.<action>`, e.g. `finance.write`, `inventory.transfer`, `hr.approve`, `admin.tenants`).
   - Enforced server-side on every endpoint via `require_permission`.
4. **Double-Entry Financial Integrity**
   - Journal entry creation strictly validates `SUM(debit) == SUM(credit)` and `SUM(debit) > 0` inside an atomic SQL transaction.
5. **Transport & HTTP Hardening**
   - Strict CORS allowlist, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, HSTS via Nginx.
   - Sliding-window API rate limiting backed by Redis.
   - Zero secrets committed to git; `.env` is ignored and `.env.example` documents required keys.
6. **Immutable Audit Trail**
   - Security-relevant and state-changing actions append structured JSON rows to `audit_logs` (actor, action, entity, metadata, IP, timestamp).
7. **Backup & Recovery Strategy**
   - Managed Supabase PostgreSQL automated daily backups (PITR recommended in production).
   - On-premise Docker deployments should run scheduled `pg_dump` snapshots encrypted at rest with quarterly restore drills.
