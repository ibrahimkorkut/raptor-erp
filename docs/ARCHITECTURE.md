# RAPTOR ERP — System Architecture

> *"Engineered in Bursa. Built for Business."*

RAPTOR ERP is a multi-tenant, multi-company Enterprise Resource Planning SaaS platform combining SAP/Odoo-class business workflows with a fast, low-memory **Rust (Axum + SQLx + Tokio)** backend, **PostgreSQL Row-Level Security (RLS)** on **Supabase**, **Redis**, **RabbitMQ**, a **Next.js 15** enterprise web application, and an **Expo (React Native)** mobile companion.

## High-Level Architecture

```mermaid
flowchart LR
    subgraph Clients["Client Applications"]
        WEB["apps/web\nNext.js 15 App Router\nRaptor Signature UI + ⌘K T-Code"]
        MOB["apps/mobile\nExpo React Native\nKPIs, Approvals & Barcode Scanner"]
    end

    subgraph Edge["Edge / Reverse Proxy"]
        NGX["Nginx\nTLS, Security Headers, Gzip, Routing"]
    end

    subgraph API["apps/api — Rust Modular Monolith (Axum 0.8 + SQLx 0.8)"]
        AUTH["Auth & Sessions\nArgon2id + JWT Rotation + TOTP"]
        ORG["Tenants, Companies\nBranches & Warehouses"]
        RBAC["RBAC & Audit\nPermissions + Append-only Logs"]
        CORE["Core ERP Modules\nFinance · Sales · Purchasing · Inventory\nCRM · HR · Reports · Integrations"]
        OSB["Bursa OSB Registry\nManufacturing (MRP/BOM/Work Orders)"]
    end

    subgraph Infra["Infrastructure & Persistence"]
        PG["Supabase PostgreSQL\nFORCE ROW LEVEL SECURITY"]
        RDS["Redis\nSession Blacklist, Rate Limit, Cache"]
        RMQ["RabbitMQ\nTopic Exchange: raptor.events"]
    end

    WEB --> NGX
    MOB --> NGX
    NGX --> API
    API --> PG
    API --> RDS
    API --> RMQ
```

## Monorepo Layout

- `apps/api`: Rust Axum backend (`raptor-api` server binary + `raptor-seed` idempotent Argon2id seeder + `migrations/`).
- `apps/web`: Next.js 15 App Router frontend with Raptor Signature Hybrid palette (`#111612` sidebar, `#1b4327` primary, `#a3e635` / `#4ade80` accents, Light + `#0b0f0c` Dark mode).
- `apps/mobile`: Expo Router React Native app sharing Raptor design tokens and live REST API.
- `packages/shared`: Shared TypeScript tokens, SAP T-Code registry, Bursa OSB industry profiles, `tr-TR` / `en-US` dictionaries, DTO interfaces.
- `infra/docker`: Multi-stage Dockerfiles and `docker-compose.yml` for full on-premise deployment.
- `infra/nginx`: Production reverse proxy configuration with strict security headers.

## Backend Module Boundaries (`apps/api/src/modules/`)

| Module | Route Prefix | Responsibility |
|---|---|---|
| `health` | `/api/v1/health` | Liveness/readiness across Postgres, Redis, RabbitMQ |
| `auth` | `/api/v1/auth` | Tenant onboarding, login, refresh rotation, logout, TOTP 2FA |
| `organization` | `/api/v1/org` | Companies, branches, warehouses (enforces plan quotas) |
| `rbac` | `/api/v1/rbac` | Users, roles, permissions, assignments |
| `modules_registry` | `/api/v1/modules` | Odoo-style Bursa OSB dynamic module toggles |
| `audit` | `/api/v1/audit-logs` | Append-only audit trail query API |
| `dashboard` | `/api/v1/dashboard` | Real-time aggregated KPIs, P&L trend, stock alerts, activity |
| `inventory` | `/api/v1/inventory` | Catalog, barcodes, multi-warehouse stock, atomic transfers |
| `sales` | `/api/v1/sales` | Customers, quotations/orders, confirm, deliver (stock OUT), invoice |
| `purchasing` | `/api/v1/purchasing` | Suppliers, PR/PO, receive goods (stock IN + avg cost), invoice |
| `finance` | `/api/v1/finance` | TDHP CoA, tax rates, bank/cash, invoices, UBL-TR 1.2 XML, balanced journals |
| `crm` | `/api/v1/crm` | Leads, Kanban opportunity pipeline, activities/tasks |
| `hr` | `/api/v1/hr` | Departments, positions, employees, attendance, leave approvals |
| `manufacturing` | `/api/v1/manufacturing` | Multi-level BOMs, work orders, lot/scrap completion |
| `reports` | `/api/v1/reports` | Date-range analytics + UTF-8 BOM CSV exports for Excel |
| `integrations` | `/api/v1/integrations` | TCMB live FX sync, RabbitMQ event stream, API key management |
| `saas` | `/api/v1/saas`, `/api/v1/admin` | Subscription plans, usage limits, Super Admin tenant overview |

## Dual-Mode Infrastructure Adapters

1. **Redis Adapter (`infrastructure/redis.rs`)**: Connects directly to `REDIS_URL` via the `redis` crate in Docker/cloud. If unavailable in local development, transparently degrades to an in-process async TTL store and reports `mode: "memory-fallback"` in `/api/v1/health`.
2. **RabbitMQ Adapter (`infrastructure/rabbitmq.rs`)**: Publishes JSON domain events to the durable topic exchange `raptor.events` via `lapin`. Retains a bounded in-memory ring buffer so `/api/v1/integrations/events` always shows live event traffic even when no broker runs locally.
