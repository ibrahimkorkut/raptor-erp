# RAPTOR ERP 2.0 — Technical Audit & Readiness Assessment

> **Audit Date**: 2026-12-27  
> **Repository**: `c:\Users\ibrahim\Desktop\RAPTOR_ERP` (`https://github.com/ibrahimkorkut/raptor-erp`)  
> **Audited Commit Baseline**: `13878fc` (`main`)  
> **Brand**: **RAPTOR ERP** — *Engineered in Bursa. Built for Business.*

---

## 1. Executive Summary

RAPTOR ERP is a strong, runnable multi-tenant ERP foundation built on **Rust (Axum 0.8 + SQLx 0.8 + Tokio)**, **PostgreSQL with `FORCE ROW LEVEL SECURITY`**, **Next.js 15 App Router**, and an **Expo React Native** mobile companion. Unlike typical prototype ERP repos, it already has real double-entry journal validation, GİB UBL-TR 1.2 XML generation, live TCMB FX parsing, Argon2id password hashing, TOTP secret generation, 71 database tables across 6 migrations, 27 web routes, and passing unit/typecheck/E2E tests.

However, this code-level audit identified **critical security gaps**, **missing backend RBAC checks on 8 newer modules and 3 HR sub-modules**, **severe database indexing gaps**, **zero background event consumers**, **dual-engine drift** (`demoEngine.ts` vs Rust API), and **shallow implementations** in areas positioned for RAPTOR ERP 2.0 (Studio, Manufacturing MES/OEE, Integrations/Webhooks, Industry Packs, and Mobile).

### Overall Readiness Scorecard

| Dimension | Score | Verdict |
|---|---:|---|
| Core ERP Data Model & Transactions | 7.5 / 10 | Solid core tables, balanced journals, stock moves; lacks indexes & consolidation |
| Multi-Tenant Isolation (Supabase Cloud) | 8.5 / 10 | Verified `FORCE RLS` + `raptor_app` (`NOBYPASSRLS`) + `SET LOCAL` |
| Multi-Tenant Isolation (Docker Compose) | **3.0 / 10** | **CRITICAL**: connects as superuser `postgres` (`BYPASSRLS`) with `DB_USE_SET_LOCAL_ROLE=false` |
| Authentication & Authorization (RBAC) | **4.5 / 10** | **CRITICAL**: TOTP 2FA not enforced at login; 8 modules + 3 HR sub-modules lack backend RBAC |
| Audit, Security Monitoring & Session Mgmt | 4.0 / 10 | No before/after diff, no immutability trigger, no login history/device UI, `localStorage` JWT |
| Workflow Automation & Background Jobs | 2.0 / 10 | RabbitMQ publishes only; zero consumers, zero retries/DLQ, no workflow engine |
| AI / Analytics / BI | 3.5 / 10 | Basic Recharts + client-only spreadsheet; no Copilot, custom dashboards, or scheduled reports |
| Industrial Intelligence (MES / OEE / Traceability) | 2.5 / 10 | Basic BOMs & work orders only; no MES, OEE, predictive maintenance, Gantt, or lot genealogy |
| Extensibility (Studio / Connect / Industry Packs) | 3.0 / 10 | Flat `x_*` fields & TCMB/API keys only; no webhooks, OAuth, custom models, or pack templates |
| Frontend UX & Test Baseline | 8.0 / 10 | Responsive (`26×4` viewports, 0 overflow), Product Tour, Playwright `6/6`, TestSprite `32/32` |

---

## 2. Repository & Monorepo Inventory

| Workspace / Area | Verified Count | Key Technologies |
|---|---:|---|
| `apps/api` (Rust Backend) | **31 modules**, ~7,000+ LOC | Axum 0.8, SQLx 0.8, Tokio, Argon2id, jsonwebtoken, utoipa, lapin, redis, quick-xml |
| `apps/api/migrations` | **6 SQL files**, **71 tables** | PostgreSQL 16 (`FORCE ROW LEVEL SECURITY` + `SECURITY DEFINER` pre-auth helpers) |
| `apps/web` (Next.js Frontend) | **27 page routes** (24 ERP + auth/root) | Next.js 15 App Router, React 18.3.1 (monorepo override), Tailwind, TanStack Query, Recharts |
| `apps/mobile` (Expo Companion) | **1 screen file** (`App.tsx`, 214 lines) | Expo / React Native (Login, KPI overview, Leave approve/reject, Barcode lookup) |
| `packages/shared` | **6 TS modules** | Design tokens, 26 SAP T-Codes, 5 Bursa OSB profiles, TR/EN i18n dictionary, DTO types |
| `infra/` | Docker Compose + Nginx | `postgres:16-alpine`, `redis:7-alpine`, `rabbitmq:3-management-alpine`, `api`, `web`, `nginx:1.27-alpine` |
| CI/CD & QA | 2 GitHub Workflows + Playwright + TestSprite | `.github/workflows/ci.yml`, `pages.yml`, `apps/web/e2e/raptor-erp.spec.ts`, `testsprite.config.json` |

---

## 3. Live Test Execution Baseline

Executed directly during this audit against commit `13878fc`:

| Suite | Command | Result |
|---|---|---|
| Rust Unit Tests | `cargo test --manifest-path apps/api/Cargo.toml --test unit_and_rls` | **8 passed, 0 failed, 1 ignored** (`1.76s`) |
| Live Supabase RLS Test | `supabase_rls_enforces_strict_multi_tenant_isolation` | **Ignored** in offline audit run (requires live `DATABASE_URL`) |
| Web TypeScript Check | `npm.cmd --workspace @raptor/web run typecheck` (`tsc --noEmit`) | **0 errors** |
| Previously Verified (from `docs/TEST_REPORT.md`) | Playwright E2E vs GitHub Pages / TestSprite AI QA | `6/6` Playwright, `32/32` TestSprite (`100%`), `24/24` API E2E (note: static demo tests do **not** exercise Rust RBAC/2FA/Docker RLS) |

---

## 4. Module-by-Module Actual Completion Matrix

Verified directly against `apps/api/src/modules/*.rs` (not README claims):

| Backend Module | Lines | Route Calls | RBAC Checks | `begin_tenant_tx` | `write_audit` | Events (`mq`/`redis`) | Frontend Lines | Actual Status & Gaps vs 2.0 |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `health` | 45 | 1 | 0 | 0 | 0 | 2 | — | Complete basic liveness; no Prometheus `/metrics` |
| `auth` | 759 | 7 | 14 | 8 | 5 | 2 (mq/redis) | `login` 191, `register` 137 | **CRITICAL**: `login()` skips TOTP verification even when `totp_enabled = true`; `ip_address` passed as `None` |
| `organization` | 212 | 3 | 4 | 7 | 2 | 0 | in `settings` | Core companies/branches/warehouses CRUD works; no update/delete |
| `rbac` | 184 | 3 | 5 | 6 | 3 | 0 | in `settings` | Basic users/roles/permissions list+create; no role editing, user disable/invite, or permission assignment UI |
| `modules_registry` | 92 | 2 | 2 | 3 | 2 | 0 | in `settings` | Toggle flags work; backend routes do not consistently enforce whether module flag is enabled |
| `audit` | 59 | 1 | 2 | 2 | 0 | 0 | in `settings` | Read-only `LIMIT 200`; no filters/pagination, no `before_values`/`after_values`, no immutability trigger |
| `dashboard` | 224 | 1 | **0** | 2 | 0 | 0 | 379 | Works; missing RBAC check; widgets not persisted per user |
| `inventory` | 393 | 6 | 8 | 8 | 4 | 0 | 210 | Solid catalog, barcode, balances, transfer, adjust, movements; no batch/serial genealogy or QR |
| `sales` | 366 | 5 | 8 | 8 | 6 | 3 (mq) | 193 | Strong order→confirm→deliver→invoice flow; no partial delivery, returns, or approval chains |
| `purchasing` | 287 | 3 | 6 | 6 | 3 | 1 (mq) | 166 | PO create/receive works; no multi-level PO approval workflow or PR→RFQ→PO separation |
| `finance` | 434 | 7 | 11 | 11 | 4 | 1 (mq) | 324 | Solid TDHP, balanced journals, UBL-TR 1.2 XML, trial balance; no bank feed sync, payment approval, or period locking |
| `crm` | 236 | 4 | 8 | 8 | 0 | 0 | 175 | Leads/opportunities/activities work; zero audit logs; no automated lead scoring or email sync |
| `hr` | 499 | 11 | **7 (partial)** | 16 | 3 | 0 | 341 | **HIGH**: `/expenses*`, `/attendance*`, `/applicants*` (incl. `decide_expense`) lack `require_permission`; duplicate `attendance_logs` vs `hr_attendances` |
| `manufacturing` | 248 | 3 | 5 | 5 | 3 | 1 (mq) | 132 | Basic BOMs & Work Orders only; **no MES, OEE, downtime, operator KPIs, Gantt, capacity, or traceability** |
| `reports` | 137 | 2 | 3 | 3 | 0 | 0 | 204 | Summary + CSV export; BI Spreadsheet is **client-side React state only** (not persisted to DB); no scheduled/custom reports |
| `integrations` | 180 | 5 | 6 | 6 | 3 | 2 (mq) | 149 | TCMB sync + API key CRUD + in-memory events; **API keys cannot authenticate**; no webhooks, OAuth 2.0, retries, or provider adapters |
| `saas` | 118 | 2 | 2 | 3 | 0 | 0 | in `settings` | Subscription & Super Admin list; no billing integration or usage telemetry enforcement across all resources |
| `chatter` | 105 | 1 | **0** | 3 | 0 | 0 | component | Missing RBAC check; no `@mention` notifications or file attachments |
| `pos` | 252 | 3 | 6 | 6 | 2 | 1 (mq) | 260 | Solid sessions + orders + stock deduction; no offline queue or fiscal printer adapter |
| `projects` | 253 | 4 | 8 | 8 | 0 | 0 | 193 | Kanban tasks & timesheets work; zero audit logs |
| `helpdesk` | 119 | 2 | 4 | 4 | 0 | 0 | 101 | SLA tickets work; zero audit logs; no SLA breach worker/escalation |
| `maintenance` | 160 | 4 | 6 | 6 | 0 | 0 | 147 | Equipment/requests/fleet registry; **no preventive schedule, maintenance cost ledger, sensors, or predictive risk** |
| `quality` | 169 | 3 | 6 | 6 | 0 | 0 | 106 | CMM check + PASS/FAIL + NCR alerts; not linked into end-to-end lot traceability graph |
| `documents` | 109 | 2 | 4 | 4 | 2 | 0 | 90 | Metadata + sign stamp only; **no binary object upload (S3/MinIO), no versioning, no cryptographic signature** |
| `studio` | 175 | 5 | **6 (partial)** | 8 | 0 | 1 (mq) | in `settings` | `GET /fields` & `GET /automations` lack RBAC; flat `x_*` metadata only; `/test` only increments `run_count`; no custom models/forms/pages |
| `discuss` | 149 | 2 | **0** | 5 | 0 | 0 | 190 | Missing RBAC; polling-only (no WebSocket/SSE) |
| `calendar` | 146 | 3 | **0** | 5 | 0 | 0 | 214 | Missing RBAC; no recurrence or external CalDAV/iCal sync |
| `marketing` | 208 | 4 | **0** | 8 | 0 | 0 | 181 | Missing RBAC; `campaigns/{id}/send` changes status without sending email |
| `repairs` | 202 | 4 | **0** | 7 | 0 | 0 | 172 | Missing RBAC; no automatic RMA stock/invoice linkage |
| `events` | 190 | 4 | **0** | 7 | 0 | 0 | 154 | Missing RBAC; no attendee email/ticket QR |
| `ecommerce` | 193 | 3 | **0** | 4 | 0 | 0 | 190 | Missing RBAC; no payment gateway or cargo webhook integration |

### Mobile Companion (`apps/mobile/App.tsx`)
- Actual scope: 214-line single-file prototype supporting Login, KPI cards, Leave approve/reject, and Barcode lookup.
- Gaps: Hardcodes demo password `'Raptor2026!'` in component state; stores JWT only in React memory (no `expo-secure-store`, no refresh rotation); no Purchase/Expense/Payment approvals; no camera barcode scanning; no push notifications.

---

## 5. Database Schema Audit (`0001`–`0006`, 71 Tables)

| Migration File | Tables Created | Explicit `ENABLE/FORCE RLS` | Secondary Indexes | Notes |
|---|---:|---:|---:|---|
| `0001_foundation_and_saas.sql` | 16 | Applied in `0004` | 1 | Contains unused `notifications` table |
| `0002_core_erp_inventory_sales_purchasing.sql` | 10 | Applied in `0004` | 2 | Contains unexposed `product_categories` table |
| `0003_finance_crm_hr_manufacturing.sql` | 17 | Applied in `0004` | **0** | Contains `attendance_logs` (duplicated in `0006`) & unused `job_positions` |
| `0004_rls_policies.sql` | 0 | 40 tenant tables + `tenants` | 0 | `exchange_rates` & `permissions` are intentionally global |
| `0005_odoo_enterprise_suite.sql` | 15 | Loop applies `FORCE RLS` | 1 | `automation_rules` lacks DAG/step tables & `last_tested_at` in SQL schema |
| `0006_odoo_community_expansion.sql` | 13 | Loop applies `FORCE RLS` | 1 | Introduces `hr_attendances` duplicating `0003.attendance_logs` |

### Key Database Findings
1. **Severe Missing Indexes**: Only **5 explicit secondary indexes** exist across **71 tables**. Multi-tenant queries on `audit_logs`, `stock_movements`, `invoices`, `journal_lines`, `sales_orders`, `purchase_orders`, `work_orders`, `crm_opportunities`, and `discuss_messages` lack composite `(tenant_id, created_at DESC)` and FK indexes, risking sequential scans under load.
2. **Duplicated Table**: `attendance_logs` (`0003`) vs `hr_attendances` (`0006`). Must consolidate into one canonical table with backward-compatible view/migration.
3. **Unused / Unwired Tables**: `notifications` (`0001`), `job_positions` (`0003`), `product_categories` (`0002` — no API CRUD).
4. **Audit Table Schema Gap**: `audit_logs` has `metadata JSONB` only — lacks structured `before_values JSONB`, `after_values JSONB`, `request_id`, `user_agent`, and a PostgreSQL trigger blocking `UPDATE`/`DELETE`.
5. **Global Table Design Note**: `exchange_rates` and `permissions` are global reference tables (no `tenant_id`). Documented and intentional, though per-tenant custom exchange rate overrides may be desired in Phase 4.

---

## 6. Security Audit Findings (Verified in Source)

| ID | Severity | Location | Verified Finding | Required Remediation |
|---|---|---|---|---|
| SEC-01 | **CRITICAL** | `apps/api/src/modules/auth.rs` | `setup_2fa`/`verify_2fa` enable `totp_enabled = true`, and `lookup_user_for_login` returns it, yet `LoginRequest` lacks `totp_code` and `login()` **never checks TOTP** — complete 2FA bypass. | Enforce 2-step login or mandatory `totp_code` verification when `totp_enabled = true`; add recovery codes & rate-limit TOTP attempts. |
| SEC-02 | **CRITICAL** | `infra/docker/docker-compose.yml`, `apps/api/src/config.rs` | Docker Compose connects API as superuser `postgres` (`BYPASSRLS`) without creating `raptor_app` (`NOBYPASSRLS`) and `db_use_set_local_role` defaults to `false`. On-prem deployments silently bypass RLS. | Provision `raptor_app` (`NOSUPERUSER NOBYPASSRLS`) in Docker init script, default `DB_USE_SET_LOCAL_ROLE=true` in production, add startup assertion verifying `rolbypassrls = false`. |
| SEC-03 | **HIGH** | `apps/api/src/modules/{calendar,chatter,dashboard,discuss,ecommerce,events,marketing,repairs,hr,studio,integrations}.rs` | **8 entire modules** (`calendar`, `chatter`, `dashboard`, `discuss`, `ecommerce`, `events`, `marketing`, `repairs`), **3 HR sub-modules** (`/expenses*`, `/attendance*`, `/applicants*` incl. `decide_expense`), and `studio` GET endpoints have **zero `require_permission(...)` checks**. | Add explicit permissions to `0007`, seed default role mappings, enforce `require_permission` on every mutating and sensitive read handler, add negative RBAC integration tests. |
| SEC-04 | **HIGH** | `apps/api/src/config.rs`, `infra/docker/docker-compose.yml` | Silent fallback to committed dev secrets (`dev-only-change-in-production-...`) even when `ENVIRONMENT=production`. | Fail fast at startup (`Err`) when `ENVIRONMENT == "production"` and secrets are missing, shorter than 32 bytes, or match known defaults. |
| SEC-05 | **HIGH** | `apps/api/src/middleware/auth.rs`, `apps/api/src/modules/integrations.rs` | `api_keys` creates hashed `rpt_live_*` keys, but `AuthContext` only accepts Bearer JWTs — API keys cannot authenticate and scopes are never enforced. | Support `X-API-Key` / `Authorization: ApiKey ...` via SHA-256 lookup (`SECURITY DEFINER` scoped lookup), enforce `scopes`, update `last_used_at`, audit usage. |
| SEC-06 | **MEDIUM** | `apps/api/src/middleware/security.rs`, `infra/nginx/nginx.conf` | Emits `x-powered-by: RAPTOR-ERP-Rust` (stack fingerprinting); `rate_limit_mw` blindly trusts raw `X-Forwarded-For` header (spoofable); missing HSTS & CSP headers. | Remove `x-powered-by`, parse proxy headers only from trusted proxy CIDRs, add HSTS/CSP in Nginx & security middleware. |
| SEC-07 | **MEDIUM** | `apps/web/src/lib/api.ts` | Access and refresh JWTs stored in `localStorage` (accessible to any XSS payload). | Migrate web auth to `HttpOnly; Secure; SameSite=Strict` cookies (keeping Bearer JWT for mobile/API clients) with CSRF protection. |
| SEC-08 | **MEDIUM** | `apps/api/migrations/0001_foundation_and_saas.sql`, `apps/api/src/modules/*.rs` | `audit_logs` allows `UPDATE`/`DELETE` at DB level, lacks `before_values`/`after_values`, `15+` modules never write audit entries, and `auth::login` logs `ip_address = None`. No `login_history` or session/device revocation UI. | Add immutability trigger, `before_values`/`after_values` diff helper, `login_history`, device/session list+revoke endpoints, and audit coverage on all mutations. |
| SEC-09 | **LOW** | `apps/mobile/App.tsx` | Hardcodes `'Raptor2026!'` as default password state and lacks `expo-secure-store` + refresh token flow. | Remove hardcoded password in non-dev builds; store tokens in `expo-secure-store`; implement refresh rotation. |
| SEC-10 | **LOW** | `apps/api/src/lib.rs` | CORS configuration falls back to `AllowOrigin::any()` on parse error and uses `allow_headers(Any)`. | Reject invalid `CORS_ORIGIN` at startup in production; explicitly allow required headers (`Authorization`, `Content-Type`, `X-Company-Id`, `X-Branch-Id`, `X-API-Key`). |

---

## 7. Technical Debt & Architecture Gaps

1. **Dual-Engine Drift (`apps/web/src/lib/demoEngine.ts`)**: The GitHub Pages static demo re-implements all ERP business logic in browser TypeScript backed by `localStorage`. Bug fixes and new features risk diverging between Rust (`apps/api`) and TypeScript (`demoEngine.ts`). **Policy**: Rust API is the single source of truth; static demo only mirrors read/showcase flows for features explicitly flagged for public preview.
2. **OpenAPI Coverage Gap (`apps/api/src/openapi.rs`)**: Only **3** routes (`health`, `login`, `register`) are documented in Swagger/OpenAPI out of ~150+ method+route handlers across 31 modules.
3. **Zero Background Event Consumers**: `RabbitMQAdapter::publish` emits events to `raptor.events` and an in-memory buffer, but no worker consumes messages. Async notifications, workflow execution, webhook delivery, retry queues, and dead-letter handling do not yet exist.
4. **Module Feature-Flag Enforcement Gap**: Toggling a module off in `/settings` hides it in the sidebar, but backend routes do not verify `tenant_modules.enabled = true`.
5. **Industry Pack Duplication Risk (`packages/shared/src/industries.ts`)**: All 4 manufacturing profiles share the exact same `defaultModules` array with zero differentiated fields, workflows, reports, or BOM/QC templates.
6. **Incomplete i18n**: Topbar/shell/overview translate cleanly between TR and EN; many sub-page tables, buttons, and error messages remain hardcoded in Turkish (also flagged earlier by TestSprite AI QA).
7. **Schema Drift Check (`automation_rules.last_tested_at`)**: Frontend `settings/page.tsx` references `last_tested_at?: string | null` on `StudioRule` (implemented in `demoEngine.ts`), whereas Rust `studio.rs` and `0005_odoo_enterprise_suite.sql` do not yet have a `last_tested_at` column or DTO field.

---

## 8. Infrastructure Evaluation (Adopt vs Defer)

| Technology | Decision | Technical Rationale |
|---|---|---|
| **Playwright** | **Already Adopted (Expand)** | Already running `6/6` E2E tests against GitHub Pages; expand CI to also test against live Rust + Postgres container stack. |
| **Prometheus + Grafana** | **Adopt (Phase 6)** | Add `metrics-exporter-prometheus` (`/metrics` internal port) in Rust and an optional `docker-compose.observability.yml` profile for Grafana dashboards. |
| **OpenTelemetry** | **Adopt (Phase 6)** | Wire `tracing-opentelemetry` with structured JSON logs (`trace_id`, `tenant_id`, `request_id`) without altering business logic. |
| **MinIO / S3-compatible Storage** | **Adopt via Abstraction (Phase 4)** | Introduce `ObjectStorage` trait supporting **Supabase Storage** (cloud) and **MinIO** (on-prem Docker profile) for document versions, UBL-TR XML archives, and scheduled reports. |
| **pgBackRest** | **Adopt On-Prem Only (Phase 6)** | Unnecessary on managed Supabase Cloud (native PITR/WAL backups); essential for self-hosted Docker Compose PostgreSQL deployments. |
| **Meilisearch / OpenSearch** | **Defer → Use PostgreSQL `tsvector` + `pg_trgm`** | For SMB/mid-market ERP scale (<1M rows/tenant), PostgreSQL FTS + trigram GIN indexes automatically inherit **FORCE RLS** tenant isolation with zero sync lag or cross-tenant leak risk. Revisit only if corpus grows past multi-million docs/tenant. |
| **Temporal** | **Defer → Build PostgreSQL + RabbitMQ Durable Engine** | Running a Temporal cluster triples operational complexity for a single-binary Rust modular monolith. Build an idempotent Postgres state machine (`workflow_*` tables + `FOR UPDATE SKIP LOCKED` + RabbitMQ workers) behind a `WorkflowExecutor` trait so Temporal can be swapped in later if massive multi-month workflows require it. |

---

## 9. Recommended Immediate Next Step

Do **not** jump straight into AI Copilot or MES before closing **SEC-01 through SEC-05** and establishing durable audit/approval/worker foundations. Proceed to **Phase 2** as defined in [RAPTOR_ERP_ROADMAP.md](RAPTOR_ERP_ROADMAP.md).
