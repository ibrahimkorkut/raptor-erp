# RAPTOR ERP 2.0 — Security Architecture & Remediation Plan

> *"Engineered in Bursa. Built for Business."*  
> Tracks verified security findings from [RAPTOR_ERP_AUDIT.md](RAPTOR_ERP_AUDIT.md) and defines the defense-in-depth controls required for RAPTOR ERP 2.0.

---

## 1. Security Model & Defense-in-Depth Layers

1. **Transport & Edge**: TLS termination, HSTS, strict CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, no `x-powered-by` stack fingerprint.
2. **Authentication**: Argon2id password hashing, JWT access/refresh rotation with JTI revocation via Redis, RFC 6238 TOTP 2FA (**mandatory enforcement fix in Phase 2**), scoped `X-API-Key` machine authentication (SHA-256 hashed at rest).
3. **Authorization (RBAC + Module Gate)**: Every backend handler validates `require_permission(...)` (fail-closed) and checks tenant module activation (`tenant_modules.enabled`).
4. **Multi-Tenant Data Isolation (Double-Lock RLS)**:
   - Layer 1: `tenant_id` extracted **strictly** from verified JWT or API key lookup — never trusted from request body/query/headers.
   - Layer 2: Every query executes inside `begin_tenant_tx(...)` with `SET LOCAL ROLE raptor_app` (`NOSUPERUSER NOBYPASSRLS`) and `set_config('app.current_tenant_id', $1, true)` against PostgreSQL `FORCE ROW LEVEL SECURITY`.
5. **Auditability & Non-Repudiation**: Immutable append-only `audit_logs` protected by PostgreSQL trigger, structured `before_values`/`after_values` diffs, `login_history`, active device/session revocation, and suspicious activity flagging.
6. **AI Safety (`RAPTOR Copilot`)**: Zero model-generated SQL, typed RBAC-scoped tools only, explicit confirmation tokens for mutations, envelope-encrypted provider keys, full `ai_action_logs` audit trail.

---

## 2. Verified Findings & Remediation Matrix (From Audit)

| ID | Severity | Finding | Exact Location | Phase 2 Remediation | Status |
|---|---|---|---|---|---|
| **SEC-01** | **CRITICAL** | TOTP 2FA is never verified during `login()` even when `totp_enabled = true`. | `apps/api/src/modules/auth.rs` | Require `totp_code` (or 2-step MFA challenge token) on login when `totp_enabled = true`; rate-limit attempts; add hashed backup recovery codes. | **Resolved (Phase 2 — Verified Live)** |
| **SEC-02** | **CRITICAL** | Docker Compose connects as superuser `postgres` (`BYPASSRLS`) with `DB_USE_SET_LOCAL_ROLE=false`. | `infra/docker/docker-compose.yml`, `apps/api/src/config.rs` | Provision `raptor_app` (`NOSUPERUSER NOBYPASSRLS`) in init SQL, enable `DB_USE_SET_LOCAL_ROLE=true` in Docker/prod, add startup check failing if `rolbypassrls = true`. | **Resolved (Phase 2)** |
| **SEC-03** | **HIGH** | Missing backend `require_permission` on 8 modules (`calendar`, `chatter`, `dashboard`, `discuss`, `ecommerce`, `events`, `marketing`, `repairs`), 3 HR sub-modules (`/expenses*`, `/attendance*`, `/applicants*`), and `studio` GET / `integrations` FX GET. | `apps/api/src/modules/*.rs` | Seed explicit permission keys in `0007`, enforce `require_permission` on every route, add negative `403` integration tests for every module. | **Resolved (Phase 2 — Verified Live)** |
| **SEC-04** | **HIGH** | Production falls back silently to committed dev JWT secrets. | `apps/api/src/config.rs`, `infra/docker/docker-compose.yml` | Fail fast at startup when `ENVIRONMENT=production` and JWT secrets are missing, `<32` bytes, or match dev defaults. | **Resolved (Phase 2 — Unit Tested)** |
| **SEC-05** | **HIGH** | Generated `rpt_live_*` API keys cannot authenticate and scopes are never enforced. | `apps/api/src/middleware/auth.rs`, `apps/api/src/modules/integrations.rs` | Add `X-API-Key` extraction in `AuthContext` using SHA-256 lookup via narrow `SECURITY DEFINER` function, enforce `scopes`, update `last_used_at`, audit usage. | **Resolved (Phase 2 — Verified Live)** |
| **SEC-06** | **MEDIUM** | `x-powered-by: RAPTOR-ERP-Rust` header leaks stack; `rate_limit_mw` trusts spoofable `X-Forwarded-For`; missing HSTS/CSP. | `apps/api/src/middleware/security.rs`, `infra/nginx/nginx.conf` | Strip `x-powered-by`; trust proxy headers only from configured proxy CIDRs; add HSTS & CSP in Nginx. | **Resolved (Phase 2 — Verified Live)** |
| **SEC-07** | **MEDIUM** | Web frontend stores access & refresh JWTs in `localStorage` (XSS risk). | `apps/web/src/lib/api.ts` | Move web session tokens to `HttpOnly; Secure; SameSite=Strict` cookies with CSRF double-submit token; preserve Bearer JWT for mobile/API. | Planned (Phase 6 Hardening) |
| **SEC-08** | **MEDIUM** | `audit_logs` allows `UPDATE`/`DELETE`, lacks `before_values`/`after_values`, 15+ modules omit audit writes, `login` logs `ip_address = None`, no session/device revocation UI. | `0001_foundation_and_saas.sql`, `apps/api/src/modules/*.rs` | Add DB trigger forbidding `UPDATE`/`DELETE`, add diff columns & `write_audit_diff`, `login_history`, real client IP, session/device API & UI. | **Resolved (Phase 2 — Verified Live)** |
| **SEC-09** | **LOW** | Mobile app hardcodes demo password `'Raptor2026!'` and holds tokens only in memory. | `apps/mobile/App.tsx` | Remove hardcoded password in non-dev builds; store tokens via `expo-secure-store`; implement refresh rotation. | **Partially Resolved (Phase 2 — `__DEV__` gate)** |
| **SEC-10** | **LOW** | CORS falls back to `AllowOrigin::any()` on parse error and uses `allow_headers(Any)`. | `apps/api/src/lib.rs` | Fail fast on invalid `CORS_ORIGIN` in production; explicitly whitelist allowed headers. | **Resolved (Phase 2)** |

---

## 3. RBAC Permission Taxonomy (Target v2.0 Complete Coverage)

Every module enforces granular `<module>.<action>` permissions (default roles: `OWNER`/`ADMIN`, `MANAGER`, `ACCOUNTANT`, `OPERATOR`, `VIEWER`):

- **Core**: `dashboard.read`, `org.read/write`, `rbac.read/write`, `modules.read/write`, `audit.read/export`, `sessions.manage`, `notifications.read/write`, `search.read`, `approvals.read/decide/configure`
- **Finance & Commercial**: `finance.read/write/post/approve`, `sales.read/write/approve`, `purchasing.read/write/approve`, `inventory.read/write/transfer`, `pos.read/write`, `crm.read/write`, `ecommerce.read/write`
- **Operations & HR**: `manufacturing.read/write`, `mes.read/write`, `oee.read`, `planning.read/write`, `traceability.read/write`, `quality.read/write`, `maintenance.read/write`, `repairs.read/write`, `projects.read/write`, `helpdesk.read/write`, `documents.read/write/sign`, `hr.read/write/approve`, `hr.expenses.read/write/approve`, `hr.attendance.read/write`, `hr.recruitment.read/write`
- **Collaboration & Growth**: `discuss.read/write`, `calendar.read/write`, `marketing.read/write/send`, `events.read/write`, `chatter.read/write`
- **Intelligence & Extensibility**: `reports.read/export`, `bi.read/write/schedule`, `workflows.read/write/run`, `copilot.use/configure`, `studio.read/write`, `integrations.read/write`, `connect.read/write`, `packs.read/install`, `saas.read/write`

---

## 4. Audit 2.0 & Immutability Design

```sql
-- Phase 2 trigger concept (0007_security_audit_approvals_search.sql)
CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is immutable: % not allowed', TG_OP;
END;
$$;
```
- **Before/After Diffs**: Mutations pass sanitized `serde_json::Value` snapshots (explicitly stripping `password_hash`, `totp_secret`, `api_key`, tokens) into `write_audit_diff(...)`.
- **Login History & Suspicious Activity**: Logs every login success/failure, IP, user-agent, and flags anomalies (e.g., ≥5 consecutive failures in 10 min, new IP/user-agent spike, impossible-travel heuristic if GeoIP configured).
- **Session & Device Management**: Lists active `refresh_sessions` per user with revoke-single and revoke-all actions (immediately blacklisting JTIs in Redis).

---

## 5. `RAPTOR Copilot` AI Security Specification

1. **No Arbitrary SQL**: LLM never receives DB credentials, table DDLs, or raw SQL execution tools.
2. **RBAC-Scoped Tool Registry**: Only tools permitted by `auth.permissions` are exposed in the provider tool schema for a given request.
3. **Tenant Isolation Guarantee**: Every tool invokes typed Rust service functions inside `begin_tenant_tx(pool, auth.tenant_id, ...)`. Even a prompt-injection payload cannot read another tenant's rows because PostgreSQL `FORCE RLS` enforces isolation at the storage engine layer.
4. **Two-Phase Confirmation for Sensitive Actions**: Mutating intents (create PO, approve expense, send campaign, modify workflow) return a signed `ActionProposal` requiring explicit user click confirmation before execution.
5. **Encrypted Provider Keys**: AI provider API keys (`ai_provider_configs`) and OAuth tokens (`connect_oauth_connections`) are encrypted at rest with AES-256-GCM envelope encryption (`MASTER_ENCRYPTION_KEY` from environment/KMS) — never returned in API responses after creation.
6. **Full AI Audit Trail**: Every prompt metadata hash, invoked tool name, parameter summary, confirmation status, token count, and result status is logged to `ai_action_logs` and mirrored to `audit_logs` for write actions.
7. **Input/Output Guardrails**: Max prompt size, rate limit per user/tenant, monthly token budget cap, and strict JSON schema validation on tool arguments.

---

## 6. Secret Hygiene & Webhook Security

- **Zero Secrets in Repo/Docs**: Never commit `.env`, raw JWT secrets, DB passwords, API keys, or encryption keys.
- **Outgoing Webhooks (`RAPTOR Connect`)**: Signed with per-endpoint `HMAC-SHA256` (`X-Raptor-Signature` + `X-Raptor-Timestamp`) to prevent spoofing and replay attacks.
- **Incoming Webhooks**: Strict signature verification, idempotency key deduplication, and payload size caps.
- **SSRF Protection**: Outgoing webhook & integration URLs block private/loopback/link-local IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `172.16.0.0/12`, `192.168.0.0/16`) unless explicitly allowlisted for on-premise deployments.
