# RAPTOR ERP 2.0 — Architecture Specification

> *"Engineered in Bursa. Built for Business."*  
> Living architecture specification covering both the **current verified v1.4 baseline** and the **target v2.0 platform architecture**.

---

## 1. Architectural Principles

1. **Modular Monolith First**: `apps/api` remains a single high-performance Rust binary (`Axum 0.8 + SQLx 0.8 + Tokio`) with strict module boundaries. No premature microservices split.
2. **Double-Lock Multi-Tenancy**: Every tenant-scoped DB query executes inside `begin_tenant_tx(...)` using `raptor_app` (`NOSUPERUSER NOBYPASSRLS`) and transaction-local `set_config('app.current_tenant_id', $1, true)`.
3. **Backend-Enforced RBAC & Feature Flags**: Frontend navigation hides unauthorized/disabled modules for UX only; every API handler must independently enforce `require_permission(...)` and tenant module activation.
4. **Reliable Async via Outbox + RabbitMQ**: Domain mutations record events in `outbox_events` inside the **same database transaction**; an idempotent background Tokio worker publishes to RabbitMQ (`raptor.events`), processes retries with exponential backoff, and routes permanent failures to `raptor.dlq`.
5. **Single Source of Truth**: Rust (`apps/api`) is the canonical business engine. `apps/web/src/lib/demoEngine.ts` exists solely for static GitHub Pages showcase previews and must not dictate backend schemas.
6. **Clean Extension Seams**: Heavy external systems (Temporal, Meilisearch, MinIO) sit behind traits (`WorkflowExecutor`, `SearchBackend`, `ObjectStorage`) so SMB/mid-market deployments stay lean while enterprise deployments can swap backends cleanly.

---

## 2. Current Verified Architecture (v1.4.0 Baseline)

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        WEB["apps/web\nNext.js 15 App Router\n27 routes · demoEngine.ts (Pages)"]
        MOB["apps/mobile\nExpo React Native\n(Login · KPI · Leave · Barcode)"]
    end

    subgraph Edge["Edge"]
        NGX["Nginx 1.27\nGzip · Basic Headers"]
    end

    subgraph API["apps/api — Rust Axum 0.8"]
        MW["AuthContext (JWT only)\nRate Limit · Security Headers"]
        MODS["31 HTTP Modules\n(No background consumers yet)"]
    end

    subgraph Data["Data & Messaging"]
        PG["PostgreSQL 16\n71 tables · FORCE RLS*\n(*Cloud only; Docker uses postgres)"]
        RDS["Redis 7\nRevoked JTI · Rate Limit\n(memory fallback)"]
        RMQ["RabbitMQ 3\nraptor.events\n(publish-only today)"]
    end

    WEB --> NGX
    MOB --> NGX
    NGX --> API
    API --> PG
    API --> RDS
    API --> RMQ
```

---

## 3. Target Architecture (RAPTOR ERP 2.0)

```mermaid
flowchart TB
    subgraph Clients["Client Layer"]
        WEB["apps/web (Next.js 15)\nCore ERP · Flow Editor · Copilot Drawer\nStudio Builder · BI · MES/OEE · Gantt"]
        MOB["apps/mobile (Expo)\nApprovals · Barcode/QR · Alerts · SecureStore"]
        EXT["External Clients / IoT Sensors\nREST API · Webhooks · OAuth 2.0"]
    end

    subgraph Edge["Edge & Security Gateway"]
        NGX["Nginx / TLS / HSTS / CSP\nTrusted Proxy IP Forwarding"]
    end

    subgraph Core["apps/api — Rust Modular Monolith"]
        AUTH["AuthN / AuthZ Layer\nHttpOnly Cookies · Bearer JWT · TOTP 2FA\nX-API-Key (scoped) · RBAC · Module Gate"]
        DOM["Core ERP & Odoo Modules\n(31 existing modules, hardened)"]
        ENT["Phase 2 Enterprise Core\nAudit 2.0 · Approvals · Notifications\nPG FTS Search · Sessions/Devices"]
        INTL["Phase 3 Intelligence\nRAPTOR Flow DAG Engine\nRAPTOR Copilot (Typed Tools Only)\nAdvanced BI & Scheduled Reports"]
        EXTN["Phase 4 Extensibility\nRAPTOR Studio 2.0 (Custom Models)\nRAPTOR Connect (Webhooks/OAuth)\nIndustry Packs Engine"]
        IND["Phase 5 Industrial Intelligence\nMES · OEE · Predictive Maintenance\nGantt Planning · Traceability CTE"]
        WRK["Background Worker Pool (Tokio)\nOutbox Relay · Flow Runner · Timers\nWebhook Dispatcher · Report Scheduler"]
    end

    subgraph Data["Persistence & Storage"]
        PG["PostgreSQL 16 (raptor_app NOBYPASSRLS)\nFORCE RLS · tsvector+pg_trgm · Outbox\nImmutable audit_logs trigger"]
        RDS["Redis 7\nRate Limits · JTI Denylist · Hot Cache"]
        RMQ["RabbitMQ 3\nraptor.events · Work Queues · raptor.dlq"]
        OBJ["ObjectStorage Trait\nSupabase Storage (Cloud) / MinIO (On-Prem)"]
    end

    subgraph AI["AI Providers (Configurable)"]
        LLM["OpenAI / Anthropic / Gemini / Ollama\n(No direct DB access · No SQL gen)"]
    end

    subgraph Obs["Observability & Recovery (Phase 6)"]
        OTEL["OpenTelemetry + Prometheus /metrics\n+ Grafana Dashboards"]
        BKP["pgBackRest (On-Prem)\nSupabase PITR (Cloud)"]
    end

    WEB --> NGX
    MOB --> NGX
    EXT --> NGX
    NGX --> AUTH
    AUTH --> DOM & ENT & INTL & EXTN & IND
    DOM & ENT & INTL & EXTN & IND --> PG
    DOM & ENT & INTL & EXTN & IND --> RDS
    DOM & ENT & INTL & EXTN & IND --> OBJ
    WRK --> PG
    WRK --> RMQ
    INTL --> LLM
    Core --> OTEL
    PG --> BKP
```

---

## 4. Key Subsystem Designs

### 4.1 Transactional Outbox & Durable Workflows (`RAPTOR Flow`)
- **Write path**: Domain handler updates business tables and inserts into `outbox_events` in the **same PostgreSQL transaction**.
- **Relay worker**: Polls `outbox_events` using `SELECT ... FOR UPDATE SKIP LOCKED` and publishes to RabbitMQ topic exchange `raptor.events` with `event_id` idempotency key.
- **Flow execution**: Matching `workflow_definitions` instantiate `workflow_runs` and `workflow_step_runs`. Conditional nodes use a **safe JSON expression AST** (no dynamic code/SQL eval). Delay nodes write to `workflow_timers` (`wake_at`). Approval nodes pause execution until `approval_requests` emits an approval/rejection event.
- **Temporal swap seam**: Implemented behind an internal `WorkflowExecutor` trait so future ultra-long-running workloads can delegate to Temporal without changing domain handlers.

### 4.2 `RAPTOR Copilot` Safe Tool-Execution Architecture
```mermaid
sequenceDiagram
    participant U as User (Browser)
    participant API as Rust Copilot Handler
    participant LLM as Configured AI Provider
    participant SVC as RBAC-Checked ERP Service
    participant DB as PostgreSQL (FORCE RLS)

    U->>API: Natural language query
    API->>API: Resolve AuthContext + allowed tool subset (RBAC)
    API->>LLM: Prompt + strict typed JSON tool schemas (NO DB creds/schema)
    LLM-->>API: Tool call request (e.g. get_low_stock_items)
    API->>SVC: Execute typed Rust function with AuthContext
    SVC->>DB: begin_tenant_tx() -> Parameterized SQLx query
    DB-->>SVC: Tenant-isolated rows
    SVC-->>API: Structured result (or ActionProposal if mutating)
    API->>DB: Insert ai_action_logs + audit_logs
    API-->>U: Answer + cited data cards (+ Confirm button for writes)
```
- **Hard guarantee**: The model **never** receives database credentials, **never** writes SQL, and **never** mutates data without an explicit user confirmation token verified server-side.

### 4.3 Unified Approval & Notification Backbone
- Any module (Purchasing, HR Expenses, HR Leaves, Finance Payments, Manufacturing NCR) creates a row in `approval_requests` referencing `(entity_type, entity_id, chain_id)`.
- Approval steps advance deterministically inside a transaction; when finalized, a domain event triggers the source module transition and writes user notifications into `notifications`.

### 4.4 Search Architecture (`PostgreSQL FTS` before `Meilisearch`)
- Uses PostgreSQL `tsvector` + `GIN` + `pg_trgm` indexes across key entities, scoped automatically by `FORCE RLS`.
- Post-query RBAC filter removes entity types the caller lacks `*.read` permission for.
- Encapsulated behind a `SearchBackend` trait so Meilisearch/OpenSearch can be plugged in if a single tenant exceeds multi-million records.

### 4.5 End-to-End Traceability Genealogy Graph
- Models material and production lineage as a directed acyclic graph (`traceability_lots` + `traceability_edges`).
- Recursive CTEs answer both:
  - **Backward trace** (`shipment/lot → WO → machine → operator → QC → raw material lot → supplier`).
  - **Forward recall** (`supplier raw lot → affected WOs → finished lots → warehouse moves → customer deliveries`).

### 4.6 Industry Packs (Zero Core Duplication)
- Packs are declarative JSON/SQL manifests (`industry_packs`) that toggle modules, register `studio_custom_fields`, seed `workflow_templates`, attach QC checklists, and enable report presets.
- Installing a pack is **idempotent** and tracked per tenant in `tenant_industry_packs`.

---

## 5. Deployment Topologies

| Topology | Database | Storage | Caching / MQ | Backup | Monitoring |
|---|---|---|---|---|---|
| **Cloud SaaS** | Supabase PostgreSQL (`raptor_app`, `FORCE RLS`) | Supabase Storage | Managed Redis + RabbitMQ | Supabase PITR/WAL | OTel + Prometheus/Grafana |
| **On-Premise Docker** | `postgres:16-alpine` (`raptor_app`, `DB_USE_SET_LOCAL_ROLE=true`) | MinIO (S3) | `redis:7-alpine` + `rabbitmq:3` | `pgBackRest` profile | Optional observability compose profile |
| **Public Static Demo** | Browser `demoEngine.ts` (`localStorage`) | N/A | N/A | N/A | GitHub Pages (public showcase only) |

---

## 6. Monorepo Boundaries & Conventions

- `apps/api/src/modules/<domain>.rs`: Route handlers + DTOs + service queries (thin handlers, reusable service helpers).
- `apps/api/src/infrastructure/`: DB, Redis, RabbitMQ, ObjectStorage, Outbox/Worker, TCMB, UBL-TR, AI provider adapters.
- `apps/api/src/middleware/`: Auth (`JWT` + `X-API-Key`), RBAC, module gate, security headers, rate limiting, tracing.
- `apps/web/src/app/(erp)/<route>/page.tsx`: App Router screens with shared `AppShell`, `primitives.tsx`, and TanStack Query hooks.
- `packages/shared/src/`: Single source for T-Codes, design tokens, industry pack types, `i18n`, and API contract types.
