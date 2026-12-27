# RAPTOR ERP — Changelog

All notable changes to this project are documented in this file following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [Unreleased] — v2.0.0

### Phase 6 — Observability, Backup & Production Readiness (Completed)
- **`GET /api/v1/metrics`**: Prometheus text exposition (`raptor_info`, `raptor_uptime_seconds`, `raptor_db_up`, `raptor_db_pool_size`, `raptor_db_pool_idle`, `raptor_redis_connected`, `raptor_rabbitmq_connected`). No tenant data or secrets.
- **`infra/observability/`**: optional Prometheus, Grafana (`:3001`) and OpenTelemetry Collector compose profile.
- **`infra/backup/`**: pgBackRest config (encrypted repo, cipher pass via env) and `backup-restore.sh` full/diff/check/PITR runbook.
- **Dynamic production audit** (`phase6_production_audit.rs`): every `public` table with `tenant_id` (100 tables audited, 0 violations) has RLS enabled, FORCED, and at least one policy; also checks `/metrics` and `/api/openapi.json`.
- **Playwright E2E test 07** covers approvals, flows, Copilot drawer, studio, connect, industrial, and industry packs.
- **Verification**: 17 Rust unit tests + 6 live Supabase integration suites, all passing.

### Phase 5 — Industrial Intelligence (MES, OEE, Predictive, Planning & Traceability) (Completed)
- **Migration `0010_mes_oee_predictive_planning_traceability.sql`** (applied live to Supabase): 9 new `FORCE RLS` tables (`mes_work_centers`, `mes_production_events`, `mes_downtime_logs`, `maintenance_schedules`, `maintenance_cost_logs`, `iot_sensor_readings`, `production_schedules`, `traceability_lots`, `traceability_edges`), 8 industrial permissions, indexes, and Bursa OSB demo seeds.
- **`modules/industrial.rs` (`/industrial`, `MES01`)**: Live MES work centers & downtime logs, deterministic OEE engine (`A × P × Q`), Predictive Maintenance sensor ingestion (auto-alerts on `risk_score >= 80`), Gantt capacity & bottleneck detection (`load_pct >= 90`), and cycle-safe bidirectional recursive-CTE lot traceability with QR payloads.
- **Verification**: `17/17` Rust unit tests total + live Supabase `phase5_mes_oee_predictive_planning_traceability_rls_e2e`.

### Phase 4 — RAPTOR Studio 2.0, RAPTOR Connect, Document Versioning & Industry Packs (Completed)
- **Migration `0009_studio_connect_storage_packs.sql`** (applied live to Supabase): 8 new `FORCE RLS` tables (`studio_models`, `studio_records`, `studio_pages`, `connect_integrations`, `connect_webhooks`, `connect_delivery_logs`, `document_versions`, `tenant_industry_packs`), 4 RBAC permissions (`connect.*`, `packs.*`), indexes, and Bursa OSB demo seeds.
- **`RAPTOR Studio 2.0` (`studio.rs`, `/studio`, `STD02`)**: Custom data models, relations, JSONB records with Audit 2.0 diffs, conditional rules, and custom pages.
- **`RAPTOR Connect` (`connect.rs`, `/connect`, `CNT01`)**: 7-category integration catalog (e-Invoice, Banking, Cargo, e-Commerce, Payment, Email, WhatsApp Business), encrypted secrets (`secret_last4` only), health probes, SSRF-protected webhooks (`validate_webhook_url`), HMAC-SHA256 signing, delivery logs & retry.
- **Document Versioning (`documents.rs`, `/documents`)**: SHA-256 checksummed monotonic version history (`v1`, `v2`, …) + optional on-prem MinIO profile (`infra/docker/docker-compose.minio.yml`).
- **Industry Packs (`industry_packs.rs`, Settings → Sektör Paketleri)**: 5 differentiated idempotent manifests (`AUTOMOTIVE_OSB`, `TEXTILE_DOSAB`, `MACHINERY_METAL`, `INEGOL_FURNITURE`, `GENERAL_TRADE`).
- **Verification**: `15/15` Rust unit tests + live Supabase `phase4_studio_connect_docs_packs_rls_e2e`.

### Phase 3 — RAPTOR Flow, RAPTOR Copilot & Advanced BI (Completed)
- **Migration `0008_workflows_copilot_bi.sql`** (applied live to Supabase): 10 new `FORCE RLS` tables (`workflow_definitions`, `workflow_runs`, `workflow_step_runs`, `workflow_timers`, `ai_provider_configs`, `ai_conversations`, `ai_messages`, `ai_action_logs`, `bi_dashboards`, `bi_saved_reports`), 8 RBAC permissions, indexes, and Bursa OSB workflow/BI demo seeds.
- **`RAPTOR Flow` (`modules/workflows.rs`, `/flows`, `FLW01`)**: Visual node DAG editor, safe condition branching (no `eval`), approval/notify/email/delay nodes, execution history & retry.
- **`RAPTOR Copilot` (`modules/copilot.rs`, `CopilotDrawer` `⌘J`)**: Zero arbitrary SQL; RBAC-scoped typed tool calling; tenant-isolated queries; two-phase confirmation tokens for mutations; encrypted provider API key storage (`key_last4` only); full AI audit logs.
- **Advanced BI (`modules/bi.rs`, `/reports`)**: Persisted custom dashboards, live domain analytics (`FINANCE`/`SALES`/`INVENTORY`/`DEPARTMENT`), saved & scheduled report runner + CSV/PDF export.
- **Verification**: `13/13` Rust unit tests total (`unit_and_rls` 8/8 + `phase2_integration` 3/3 + `phase3_integration` 2/2) and live Supabase `phase3_flow_copilot_bi_rls_e2e` (**PASS** in 14.91s).

### Phase 2 — Security Hardening & Core Enterprise Foundation (Completed)
- **Migration `0007_security_audit_approvals_search.sql`** (applied live to Supabase): `pg_trgm`, Audit 2.0 diff columns + immutability trigger (`prevent_audit_mutation`), `login_history`, `approval_chains`, `approval_requests`, `approval_steps`, `outbox_events`, `automation_rules.last_tested_at`, 22 composite/trigram indexes, 43 RBAC permission keys backfilled to `ADMIN`/`OWNER`, `FORCE RLS`, and 5 narrow `SECURITY DEFINER` helpers.
- **Security fixes**: Enforced TOTP 2FA in `auth::login` (**SEC-01**), provisioned `raptor_app` in Docker + prod `rolbypassrls=false` startup check (**SEC-02**), enforced `require_permission` across all 31 modules & HR sub-modules (**SEC-03**), fail-fast prod JWT secrets (**SEC-04**), live `X-API-Key` auth & scope mapping (**SEC-05**), removed `x-powered-by` + proxy-aware rate limiting + Nginx HSTS/CSP (**SEC-06**), Audit 2.0 diffs/export + session/device management + login history (**SEC-08**), gated mobile demo password behind `__DEV__` (**SEC-09**), explicit CORS origin/headers (**SEC-10**).
- **New enterprise modules**: Centralized Approval & Task Center (`/approvals`, `APR01`), DB-backed Notification Center (`/notifications`), Global Search (`/search`, PostgreSQL `pg_trgm` + RBAC + RLS), Transactional Outbox relay worker (`infrastructure/outbox.rs`).
- **Verification**: `11/11` Rust unit tests (`unit_and_rls` 8/8 + `phase2_integration` 3/3) and live Supabase `phase2_security_rbac_apikey_audit_approvals_search_rls_e2e` (**PASS** in 19.54s).

### Phase 1 — Audit & Architecture (Completed)

### Added
- Completed full code-level repository audit (`RAPTOR_ERP_AUDIT.md`): 31 Rust modules, 71 SQL tables (6 migrations), 27 Next.js routes, Expo mobile app, Docker/Nginx infra, live test baseline (`8/8` Rust unit, `0` TS errors).
- Created 6-phase enterprise roadmap (`RAPTOR_ERP_ROADMAP.md`) covering Security Hardening, Audit 2.0, Approvals, Global Search, Notifications, `RAPTOR Flow`, `RAPTOR Copilot`, Advanced BI, `RAPTOR Studio 2.0`, `RAPTOR Connect`, Industry Packs, MES/OEE/Predictive/Planning/Traceability, and Production Readiness.
- Created target system architecture (`RAPTOR_ARCHITECTURE.md`), security architecture & remediation matrix (`RAPTOR_SECURITY.md`), and verified API documentation (`RAPTOR_API_DOCUMENTATION.md`).

### Identified (Scheduled for Phase 2 Remediation)
- **SEC-01 (CRITICAL)**: TOTP 2FA not enforced inside `auth::login`.
- **SEC-02 (CRITICAL)**: Docker Compose connects as superuser `postgres` (`BYPASSRLS`) with `DB_USE_SET_LOCAL_ROLE=false`.
- **SEC-03 (HIGH)**: Missing backend `require_permission` checks on 8 modules + 3 HR sub-modules.
- **SEC-04 (HIGH)**: Hardcoded dev JWT secret fallback when `ENVIRONMENT=production`.
- **SEC-05 (HIGH)**: API keys generated in `integrations` cannot authenticate via `AuthContext`.
- **DB Debt**: Only 5 secondary indexes across 71 tables; duplicate `attendance_logs`/`hr_attendances`; unused `notifications`/`job_positions`/`product_categories`; OpenAPI covers only 3 endpoints.

---

## [1.4.0] — 2026-12-27 (`195748a` → `13878fc`)

### Changed
- Removed all internal tech-stack disclosures from public web UI / login screen (enterprise Bursa value messaging & slogan added).
- Refreshed all GitHub screenshots (`15` live captures incl. Product Tour, 24-module App Launcher, Discuss, B2B e-Commerce, BI Spreadsheet, and `375px` mobile responsive view).
- Updated `README.md` and `docs/TEST_REPORT.md` to reflect 24 modules, 26 T-Codes, and `32/32` (`100%`) TestSprite AI QA.

---

## [1.3.0] — 2026-12-27 (`a5783db`, `86cf398`)

### Fixed (TestSprite AI QA — `23/32` → `32/32` / `100% Pass Rate`)
- Fixed multi-tenant isolation leak in static demo engine (`demoEngine.ts` v4) for `ipekyolu-tekstil`.
- Fixed Documents E-Sign URL segment parsing so signed state persists.
- Added shared `adjustStock` helper synchronizing PO receive, Work Order completion, and POS checkout with stock balances & movement ledger.
- Added automatic double-entry journal posting on invoice issue/payment and Trial Balance totals row.
- Added POS cash-tendered validation and full receipt line items.
- Invalidated `['dashboard-overview']` cache after TCMB FX sync; fixed CRM EUR→TRY FX conversion; persisted Studio automation `Test edildi` badge.

---

## [1.2.0] — 2026-12-27 (`ac897bc`, `a29da79`, `dfdccb1`, `a8ce001`)

### Added
- Migration `0006_odoo_community_expansion.sql` (13 new `FORCE RLS` tables).
- 6 new modules: Discuss (`DIS01`), Calendar (`CAL01`), Marketing/Loyalty/Surveys (`MKT01`), Repairs/RMA & Subcontracting (`RPR01`), Events & eLearning (`EVT01`), B2B e-Commerce & Portal (`ECO01`).
- Expanded HR (`Expenses`, `Attendance`, `Recruitment ATS`) and Reports (`Odoo BI Spreadsheet` with live `=SUM`/`=AVG`).
- Interactive 8-step bilingual first-login **Product Tour** (`Devam`/`Geri`/`Atla` + topbar `?` replay).

### Fixed
- Full responsive overhaul (`twMerge`, off-canvas `<1024px` drawer, single-line topbar, scrollable tabs, responsive modals, horizontal CRM Kanban, compact Recharts `K/M` axis) — `26 routes × 4 viewports`, `0` overflow issues.

---

## [1.1.0] — 2026-12-27

### Added
- Migration `0005_odoo_enterprise_suite.sql` (15 `FORCE RLS` tables).
- Odoo Enterprise Suite modules: App Launcher (`APP01`), POS (`POS01`), Projects & Timesheets (`PRJ01`), Helpdesk SLA (`HLP01`), Maintenance & Fleet (`MNT01`), Quality IATF (`QLT01`), Documents & E-Sign (`DOC01`), Odoo Studio (`STD01`), and shared `OdooChatter`.

---

## [1.0.0] — 2026-12-27

### Added
- Initial **RAPTOR ERP** monorepo (`apps/api`, `apps/web`, `apps/mobile`, `packages/shared`, `infra/docker`, `infra/nginx`).
- Migrations `0001`–`0004` (Foundation/SaaS, Core ERP, Finance/CRM/HR/Manufacturing, Double-Lock `FORCE RLS` policies + `raptor_app`).
- Rust Axum 0.8 + SQLx 0.8 API with Argon2id, JWT rotation, TOTP setup, TDHP accounting, GİB UBL-TR 1.2 XML, TCMB FX sync, Redis & RabbitMQ dual-mode adapters.
- Next.js 15 web frontend with Raptor Signature UI (Light + Graphite Dark) and `⌘K` SAP T-Code command palette.
- Expo React Native mobile companion prototype.
- Initial live deployment to GitHub Pages and Supabase PostgreSQL.

