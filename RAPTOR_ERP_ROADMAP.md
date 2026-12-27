# RAPTOR ERP 2.0 — Phased Development Roadmap

> *"Engineered in Bursa. Built for Business."*  
> Grounded in verified findings from [RAPTOR_ERP_AUDIT.md](RAPTOR_ERP_AUDIT.md).  
> Every phase keeps the application runnable, backward-compatible, tenant-isolated, and verified before advancing.

---

## Phase Overview

```mermaid
flowchart LR
    P1["Phase 1 (DONE)\nAudit & Architecture"]
    P2["Phase 2 (DONE)\nSecurity Hardening &\nCore Enterprise"]
    P3["Phase 3 (DONE)\nRAPTOR Flow, Copilot\n& Advanced BI"]
    P4["Phase 4 (DONE)\nRAPTOR Studio, Connect\n& Industry Packs"]
    P5["Phase 5 (DONE)\nMES, OEE, Predictive\n& Traceability"]
    P6["Phase 6 (DONE)\nObservability, Perf,\nBackup & Prod Ready"]
    P1 --> P2 --> P3 --> P4 --> P5 --> P6
```

---

## Phase 1 — Audit & Architecture *(COMPLETED — 2026-12-27)*

### Deliverables
- [x] Full repository, migration (71 tables), backend (31 modules), frontend (27 routes), mobile, and infra audit.
- [x] Live verification baseline (`cargo test` 8/8, `tsc --noEmit` 0 errors).
- [x] Documentation suite created: `RAPTOR_ERP_AUDIT.md`, `RAPTOR_ERP_ROADMAP.md`, `RAPTOR_ARCHITECTURE.md`, `RAPTOR_SECURITY.md`, `RAPTOR_API_DOCUMENTATION.md`, `RAPTOR_CHANGELOG.md`.

---

## Phase 2 — Security Hardening & Core Enterprise Foundation

### Objective
Eliminate all **CRITICAL** and **HIGH** security findings, close database indexing/duplication debt, and build the enterprise backbone required by Flows, Copilot, Studio, and Manufacturing.

### Migration: `0007_security_audit_approvals_search.sql`
- Missing composite `(tenant_id, ...)` and FK indexes across high-volume tables (`audit_logs`, `stock_movements`, `invoices`, `journal_lines`, `sales_orders`, `purchase_orders`, `work_orders`, `crm_opportunities`, `discuss_messages`).
- Consolidate `attendance_logs` (`0003`) & `hr_attendances` (`0006`) cleanly (single canonical table + backward-compatible view).
- Upgrade `audit_logs`: add `before_values JSONB`, `after_values JSONB`, `request_id`, `user_agent` + **PostgreSQL trigger blocking `UPDATE`/`DELETE`**.
- New RLS-enforced tables:
  - `login_history` (success/failure, IP, user-agent, anomaly flags)
  - `user_devices` / session metadata extensions on `refresh_sessions` (`ip_address`, `user_agent`, `device_label`, `last_seen_at`)
  - `approval_chains`, `approval_requests`, `approval_steps` (unified Purchase, Expense, Leave, Payment approvals)
  - `search_documents` or indexed materialized/trigger-maintained `tsvector` + `pg_trgm` columns for Global Search
  - `outbox_events` (transactional outbox for reliable RabbitMQ publishing)
  - `studio_automations.last_tested_at` (fixes schema drift with web UI)
- New RBAC permission keys for all previously unprotected modules (`calendar.*`, `discuss.*`, `marketing.*`, `repairs.*`, `events.*`, `ecommerce.*`, `hr.expenses.*`, `hr.attendance.*`, `hr.recruitment.*`, `dashboard.read`, `chatter.*`, `approvals.*`, `search.read`, `sessions.manage`, `audit.export`).

### Backend (`apps/api`)
- **SEC-01**: Enforce TOTP 2FA verification in `auth::login` when `totp_enabled = true` (+ recovery codes + attempt throttling).
- **SEC-02**: Docker Compose `raptor_app` (`NOBYPASSRLS`) init script + startup check verifying `rolbypassrls = false` in production.
- **SEC-03**: Add `require_permission(...)` checks to all 8 unprotected modules, 3 HR sub-modules, and `studio`/`integrations` gaps; add module feature-flag middleware.
- **SEC-04 & SEC-10**: Fail fast on missing/default JWT secrets and invalid `CORS_ORIGIN` when `ENVIRONMENT=production`; tighten CORS allowed headers.
- **SEC-05**: Enable `X-API-Key` authentication in `AuthContext` with scope validation and `last_used_at`.
- **SEC-06**: Remove `x-powered-by: RAPTOR-ERP-Rust`; proxy-aware rate limiter; add HSTS/CSP to `nginx.conf`.
- **SEC-07**: Cookie-based `HttpOnly; Secure; SameSite=Strict` refresh/access auth option for web clients (retaining Bearer JWT for mobile/API).
- **SEC-08**: Audit 2.0 helper (`write_audit_diff`), login history recording (with real IP/user-agent), active session & device revocation API (`/api/v1/auth/sessions`), suspicious login detection.
- **Centralized Approval & Task Center** (`modules/approvals.rs`): Multi-level approval chains for Purchase Orders, Expenses, Leaves, and Payments with deadline tracking & history.
- **Notification Center** (`modules/notifications.rs`): Wire existing `notifications` table (unread count, mark-read, mark-all-read, preferences).
- **Global Search** (`modules/search.rs`): Tenant-isolated, RBAC-filtered PostgreSQL `tsvector` + `pg_trgm` search across products, customers, suppliers, invoices, orders, employees, work orders, documents, and T-Codes.
- **Outbox & RabbitMQ Worker** (`infrastructure/worker.rs`): Background Tokio consumer processing `outbox_events` & `raptor.events` with idempotency keys, exponential backoff retry, and dead-letter queue (`raptor.dlq`).

### Frontend (`apps/web`) & Mobile (`apps/mobile`)
- Login TOTP 2FA verification step + Settings → Security → Active Sessions / Devices / Login History tab.
- Audit 2.0 diff viewer (before/after JSON comparison, filters, CSV export).
- `/approvals` Unified Approval & Task Center (integrated with topbar badge & `APR01` T-Code).
- Topbar Notification Center backed by `/api/v1/notifications` + Global Search modal (`⌘K` upgrades to search records + T-Codes).
- Mobile (`apps/mobile`): Remove hardcoded password in non-dev mode, add `expo-secure-store`, token refresh, and unified Approvals tab (Purchase, Expense, Leave, Payment).
- UX quick wins: Favorites & recently visited pages in sidebar, custom table column visibility toggles, bulk row actions framework.

### Exit Criteria / Verification
- Negative security tests pass: TOTP bypass rejected (`401`), every unprotected route returns `403` without permission, Docker Compose runs with `rolbypassrls = false`, API key scopes enforced, `UPDATE`/`DELETE` on `audit_logs` blocked by PostgreSQL trigger.
- Cross-tenant RLS tests cover all new `0007` tables.
- Rust unit + integration tests, `tsc --noEmit`, `next build`, and Playwright E2E all pass.

---

## Phase 3 — Intelligence & Automation (`RAPTOR Flow`, `RAPTOR Copilot`, Advanced BI)

### Objective
Deliver durable visual workflow automation, permission-safe AI business assistance, and persisted customizable BI & scheduled reporting.

### Migration: `0008_workflows_copilot_bi.sql`
- `workflow_definitions` (versioned DAG JSON, trigger type, cron schedule, enabled flag, tenant_id)
- `workflow_runs`, `workflow_step_runs` (idempotent execution state, retry count, error log, timing)
- `workflow_timers` (durable delay / scheduled trigger table polled via `FOR UPDATE SKIP LOCKED`)
- `workflow_templates` (reusable Bursa OSB templates: PO Multi-Level Approval, Low-Stock Alert, Invoice Overdue Reminder, Quality FAIL NCR Escalation)
- `ai_provider_configs` (envelope-encrypted provider API keys, model selection, monthly token budget, enabled flag)
- `ai_conversations`, `ai_messages`, `ai_action_logs` (full audit trail + confirmation token state for sensitive actions)
- `bi_dashboards`, `bi_widgets`, `bi_saved_reports`, `bi_scheduled_reports` (persisted drag-and-drop layouts, filters, cron delivery)

### Backend (`apps/api`)
- **`RAPTOR Flow` (`modules/workflows.rs`)**: Durable DAG executor supporting Trigger (event/manual/schedule), Condition (branching expressions — safe AST evaluator, zero `eval`), Action (notify, email, create approval, create task, update record, call webhook), Delay (timer table), and Multi-Level Approval nodes. Retry with exponential backoff + DLQ + execution history. Designed behind `WorkflowExecutor` trait (Temporal-swappable later).
- **`RAPTOR Copilot` (`modules/copilot.rs`)**:
  - Configurable multi-provider adapter (OpenAI, Anthropic, Gemini, local Ollama-compatible endpoint).
  - **Strict typed tool-calling ONLY** — **zero arbitrary SQL generated by the LLM**. Every tool runs through existing RBAC-checked Rust service functions inside `begin_tenant_tx`.
  - Read tools: sales summary, low-stock forecast, financial P&L summary, pending approvals, inventory valuation, anomaly detection (statistical Z-score / threshold checks).
  - Write actions require explicit **two-phase confirmation** (`proposal` → user clicks Confirm → executed & logged in `ai_action_logs` + `audit_logs`).
- **Advanced BI (`modules/bi.rs`)**: Persisted custom dashboards, widget configs, saved report builder (department, sales, finance, inventory KPIs), scheduled report generation jobs (RabbitMQ worker → Excel XLSX / CSV / PDF).

### Frontend (`apps/web`)
- `/flows`: Visual drag-and-drop DAG editor (nodes, conditional edges, validation, templates, enable/disable, execution history inspector & manual retry).
- Global slide-over **RAPTOR Copilot** drawer (`⌘J` / topbar icon) with natural-language chat, cited data cards, charts, anomaly badges, and confirmation modals for suggested actions.
- `/reports` upgrade: Drag-and-drop custom dashboard builder, persisted BI Spreadsheet (linked to live DB queries), saved report designer, scheduled report delivery panel.

### Exit Criteria / Verification
- End-to-end Flow test: New PO > threshold → Manager Approval → Finance Approval → Payment Task → Notification persists across API restart.
- Copilot security tests: Tenant A prompt cannot retrieve Tenant B data; non-finance user cannot query finance tools; mutation prompt creates proposal only and refuses execution without valid confirmation token; zero raw SQL execution path exists.
- BI scheduled report generates real downloadable Excel/PDF output.

---

## Phase 4 — Extensibility & Ecosystem (`RAPTOR Studio`, `RAPTOR Connect`, Industry Packs)

### Objective
Transform RAPTOR ERP into a truly extensible no-code platform with centralized external integrations, S3/MinIO document versioning, and differentiated Bursa OSB Industry Packs.

### Migration: `0009_studio_connect_storage_packs.sql`
- `studio_models`, `studio_model_fields` (typed fields + `relation` references between custom models), `studio_records` (indexed JSONB records under `FORCE RLS`), `studio_forms` (layout + conditional visibility/required rules), `studio_pages`, `studio_widgets`, `studio_templates`.
- `connect_integrations`, `connect_oauth_connections` (encrypted tokens), `connect_webhooks`, `connect_delivery_logs` (HTTP status, latency, retries, payload hash).
- `document_versions` (object storage key, checksum SHA-256, version number, mime type, size, uploaded_by).
- `industry_packs`, `tenant_industry_packs` (manifest-driven modules, custom fields, workflow templates, report templates, QC checklists).

### Backend (`apps/api`)
- **`RAPTOR Studio` 2.0 (`modules/studio.rs`)**: Custom data models & relationships, dynamic schema validation, form/page/widget builder APIs, conditional rule engine, reusable templates, native triggers into `RAPTOR Flow`. Add missing `last_tested_at` sync.
- **`RAPTOR Connect` (`modules/connect.rs`)**: Centralized REST integration manager, signed outgoing webhooks (`HMAC-SHA256`), OAuth 2.0 PKCE/client-credentials connector storage (encrypted at rest), delivery logs, exponential retry & health probes.
  - Typed adapter traits + ready configurations for: **GİB e-Invoice / e-Archive integrators**, **Banking (Open Banking / MT940)**, **Cargo / Logistics**, **E-Commerce marketplaces**, **Payment providers**, **SMTP / Email**, **WhatsApp Business**.
- **Object Storage Abstraction (`infrastructure/storage.rs`)**: `ObjectStorage` trait supporting **Supabase Storage** (cloud) and **MinIO S3** (on-prem Docker profile) powering **Document Version Management** & archived UBL-TR XML files.
- **Industry Packs Engine (`modules/industry_packs.rs`)**: Differentiated, idempotent pack manifests (zero core code duplication!) for:
  1. Automotive Manufacturing Pack (IATF 16949, PPAP/APQP checklists, mold life tracking, OEM ASN)
  2. Textile Manufacturing Pack (color/size matrix, meter/kg dual UoM, dye-lot tracking)
  3. Machinery & Metal Manufacturing Pack (sheet/bar nesting scrap, project-based BOM)
  4. İnegöl Furniture Manufacturing Pack (modular finish matrix, showroom/dealer orders)
  5. General Trade Pack (multi-warehouse distribution, import/export landed cost)

### Frontend (`apps/web`)
- `/studio`: Full visual no-code Studio (Custom Models, Relations graph, Form Builder with drag-and-drop & conditional rules, Page/Widget Builder, Template Marketplace).
- `/connect` (evolving `/integrations`): Integration Hub, Webhook manager with delivery logs & replay button, OAuth status, provider config cards, API Key scope manager, health dashboard.
- `/documents` upgrade: Real binary file upload/download, version history timeline, diff/restore, preview.
- Settings → **Industry Packs** installer with diff preview before applying pack fields/workflows/reports.

### Exit Criteria / Verification
- Create custom model + relation + conditional form + trigger Flow purely via UI without touching source code.
- Webhook HMAC verification & automatic retry on simulated `500` → succeeds on recovery.
- Upload 2 versions of a document to MinIO/local S3 mock, verify SHA-256 checksum & cross-tenant isolation.
- Applying Automotive vs Textile pack adds distinct fields/templates cleanly and idempotently.

---

## Phase 5 — Industrial Intelligence (MES, OEE, Predictive Maintenance, Planning & Traceability)

### Objective
Upgrade manufacturing from basic BOM/work orders into a full Bursa OSB smart-factory suite.

### Migration: `0010_mes_oee_predictive_planning_traceability.sql`
- `work_centers` (capacity/hour, shift calendar, availability status, cost/hour)
- `production_events` (start/pause/resume/complete, operator_id, good_qty, scrap_qty, scrap_reason, cycle_time)
- `downtime_logs` (reason code, category: planned/unplanned, duration_sec, resolved_by)
- `oee_snapshots` (daily/shift availability, performance, quality, composite OEE per machine/line)
- `maintenance_schedules`, `maintenance_cost_logs`, `sensor_readings`, `failure_predictions` (threshold + trend anomaly scoring)
- `production_schedules` (Gantt start/end, work_center_id, resource allocation, dependency edges)
- `traceability_lots`, `traceability_edges` (directed acyclic genealogy graph: supplier → raw lot → work order → machine → operator → QC result → warehouse move → shipment → customer delivery)

### Backend (`apps/api`)
- **`modules/mes.rs`**: Real-time shop-floor production tracking (SSE/WebSocket updates), machine status feed, production targets, operator performance KPIs, downtime logging, scrap/waste tracking.
- **`modules/oee.rs`**: Server-side OEE calculation engine: `Availability = Run Time / Planned Production Time`, `Performance = (Ideal Cycle Time × Total Count) / Run Time`, `Quality = Good Count / Total Count`, `OEE = A × P × Q`.
- **`modules/predictive_maintenance.rs`**: Preventive maintenance schedules, full machine history & cost rollups, authenticated IoT sensor ingestion endpoint (`X-API-Key` with `sensors.write` scope), statistical failure-risk scoring & automatic maintenance request trigger.
- **`modules/planning.rs`**: Capacity-aware scheduling engine, machine availability conflicts, bottleneck detection, reschedule API.
- **`modules/traceability.rs`**: Bidirectional recursive CTE genealogy queries (forward recall: raw lot → affected customers; backward root-cause: defective delivery → supplier & machine & operator) + Barcode / QR code payload endpoints.

### Frontend (`apps/web`)
- `/manufacturing/mes`: Live shop-floor operator console (tablet-friendly big touch buttons for start/stop/downtime/scrap/good qty).
- `/manufacturing/oee`: Real-time OEE dashboard (A/P/Q gauges, Pareto downtime chart, shift comparison).
- `/manufacturing/planning`: Interactive Gantt-based production scheduler with bottleneck highlights & capacity bars.
- `/manufacturing/traceability`: Interactive genealogy graph + printable QR/Barcode lot tags + 1-click recall report.
- `/maintenance` upgrade: Preventive calendar, cost breakdown, sensor telemetry sparklines, failure risk badges.

### Exit Criteria / Verification
- OEE math verified by deterministic Rust unit tests against known shift inputs.
- Forward & backward traceability recursive CTE handles multi-level BOMs without cycles and enforces `FORCE RLS`.
- Sensor anomaly ingestion creates preventive maintenance request and notifies operator via Notification Center.

---

> **Status: Phases 1–6 COMPLETED (v2.0.0).** Phase 6 delivered `/metrics`, observability compose profile, pgBackRest runbook, dynamic RLS audit (100 tenant tables, 0 violations) and E2E test 07. Not done by design: Temporal, Meilisearch/OpenSearch (pg_trgm search suffices), HttpOnly cookie mode (SEC-07), real OTel instrumentation in API code.

## Phase 6 — Quality, Observability & Production Readiness

### Objective
Harden RAPTOR ERP 2.0 for production SaaS & on-premise enterprise deployments.

### Scope
- **Observability**: OpenTelemetry distributed tracing (`tracing-opentelemetry`), Prometheus `/metrics` endpoint (HTTP latency, DB pool, RabbitMQ lag, workflow runs, Copilot latency/cost), Grafana dashboard JSONs in `infra/observability/` (optional Docker profile).
- **Backup & Recovery**: `pgBackRest` configuration & automated restore drill scripts for on-premise Docker deployments (documented separately from Supabase Cloud PITR).
- **Performance & Load Testing**: `k6` load test suite validating P95 API latency targets across dashboard, inventory, POS, search, and MES ingestion; DB `EXPLAIN ANALYZE` audit of all hot queries.
- **Security Testing**: Automated cross-tenant RLS chaos suite covering **every** tenant table dynamically queried from `pg_tables`, full OWASP ZAP / authz matrix verification, secret scanning in CI.
- **Full E2E & OpenAPI**: Complete `utoipa` OpenAPI 3.1 coverage (all routes documented); Playwright E2E suite running in CI against **live Docker Compose (Rust API + Postgres `raptor_app`)** in addition to static demo.
- **Full i18n Pass**: Eliminate remaining hardcoded Turkish strings in sub-pages via `packages/shared/src/i18n.ts`.

### Exit Criteria / Verification
- Zero CRITICAL/HIGH findings in security re-audit.
- Backup restore drill recovers full tenant database with verified RLS & row counts.
- OpenAPI spec generates with 0 missing module endpoints.
- CI green: Rust tests, live RLS suite, k6 smoke benchmark, Playwright E2E (live stack + static demo), secret scan.
