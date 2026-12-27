<div align="center">
  <img src="docs/assets/raptor-icon-128.png" alt="RAPTOR ERP Logo" width="88" height="88" />
  <h1>RAPTOR ERP</h1>
  <p><strong>Engineered in Bursa. Built for Business.</strong></p>
  <p>
    SAP &amp; Odoo-class Enterprise Resource Planning SaaS platform featuring <strong>24 integrated modules</strong>,
    interactive first-login <strong>Product Tour</strong>, full mobile/tablet/desktop responsiveness, and verified
    <strong>32/32 (100%) TestSprite AI QA</strong> — powered by <strong>Rust (Axum + SQLx)</strong>,
    <strong>Supabase PostgreSQL (FORCE RLS)</strong>, <strong>Redis</strong>, <strong>RabbitMQ</strong>,
    <strong>Next.js 15</strong>, and <strong>Expo</strong>.
  </p>

  <p>
    <a href="https://ibrahimkorkut.github.io/raptor-erp/"><img src="https://img.shields.io/badge/LIVE%20DEMO-GitHub%20Pages-a3e635?style=for-the-badge&logo=githubpages&logoColor=111612" alt="Live Demo on GitHub Pages" /></a>
    <img src="https://img.shields.io/badge/Modules-24%20Enterprise%20Apps-1b4327?style=for-the-badge&logoColor=a3e635" alt="24 Enterprise Modules" />
    <img src="https://img.shields.io/badge/TestSprite%20QA-32%2F32%20(100%25)-22c55e?style=for-the-badge&logoColor=white" alt="TestSprite AI QA 32/32 Passed" />
    <img src="https://img.shields.io/badge/Backend-Rust%20%7C%20Axum%200.8-1b4327?style=for-the-badge&logo=rust&logoColor=a3e635" alt="Rust Axum" />
    <img src="https://img.shields.io/badge/Database-Supabase%20PostgreSQL%20RLS-111612?style=for-the-badge&logo=postgresql&logoColor=4ade80" alt="PostgreSQL RLS" />
    <img src="https://img.shields.io/badge/Frontend-Next.js%2015%20%7C%20Tailwind-111612?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
    <img src="https://img.shields.io/badge/Mobile-Expo%20React%20Native-1b4327?style=for-the-badge&logo=expo&logoColor=white" alt="Expo" />
    <img src="https://img.shields.io/badge/Infra-Docker%20%7C%20Redis%20%7C%20RabbitMQ-111612?style=for-the-badge&logo=docker&logoColor=a3e635" alt="Docker" />
  </p>
</div>

---

## Screenshots

| Overview Dashboard (Light) | Overview Dashboard (Graphite Dark) |
|---|---|
| ![Dashboard Light](docs/screenshots/02-dashboard-light.png) | ![Dashboard Dark](docs/screenshots/03-dashboard-dark.png) |

| Interactive First-Login Product Tour (`Devam` / `Atla`) | 24-Module Odoo App Launcher Grid |
|---|---|
| ![Product Tour](docs/screenshots/10-product-tour.png) | ![Odoo App Launcher](docs/screenshots/11-apps-launcher.png) |

| SAP `⌘K` T-Code Command Palette (26 T-Codes) | Finance, TDHP, Trial Balance & GİB UBL-TR 1.2 |
|---|---|
| ![Command Palette](docs/screenshots/04-command-palette.png) | ![Finance TDHP](docs/screenshots/05-finance-tdhp.png) |

| Multi-Warehouse Inventory (WMS) | CRM Kanban Pipeline (FX-Converted TRY Totals) |
|---|---|
| ![Inventory WMS](docs/screenshots/06-inventory-wms.png) | ![CRM Pipeline](docs/screenshots/07-crm-pipeline.png) |

| Bursa OSB Manufacturing (MRP / BOM) | OSB & Odoo Module Store, RBAC & Odoo Studio |
|---|---|
| ![Manufacturing OSB](docs/screenshots/08-manufacturing-osb.png) | ![OSB Module Store](docs/screenshots/09-settings-osb-modules.png) |

| Odoo Discuss Channels & Livechat | B2B e-Commerce & Customer Portal |
|---|---|
| ![Discuss Chat](docs/screenshots/12-discuss-chat.png) | ![B2B e-Commerce](docs/screenshots/13-ecommerce-b2b.png) |

| Odoo BI Spreadsheet (`=SUM` / `=AVG` Live Formulas) | Mobile Responsive UI (`375px` — Zero Overflow) |
|---|---|
| ![BI Spreadsheet](docs/screenshots/14-reports-spreadsheet.png) | ![Mobile Responsive](docs/screenshots/15-mobile-responsive.png) |

| Enterprise Login (BOSB & DOSAB Demo Tenants) |
|---|
| ![Login](docs/screenshots/01-login.png) |

---

## Why RAPTOR ERP?

- **24 Integrated Odoo + SAP Modules**: Covers core ERP, Finance/TDHP, Sales, Purchasing, Multi-Warehouse WMS, Bursa OSB MRP/BOM, IATF 16949 Quality, Maintenance & Fleet, POS, Projects, Helpdesk, Documents & E-Sign, CRM, HR (with Expenses, Attendance & Recruitment ATS), Discuss, Calendar, Marketing/Loyalty/Surveys, Repairs (RMA) & Subcontracting, Events & eLearning, B2B e-Commerce & Customer Portal, Odoo BI Spreadsheet, and No-Code Odoo Studio.
- **Interactive First-Login Product Tour**: Guided 8-step bilingual (`TR`/`EN`) onboarding with spotlight highlights, **Devam** (`Next`), **Geri** (`Back`), **Atla** (`Skip` / `Esc`), and anytime replay from the topbar `?` button.
- **Fully Responsive Across Every Viewport**: Off-canvas mobile/tablet drawer (`<1024px`), single-line topbar, scrollable tabs, responsive modals, horizontal Kanban boards, and compact chart axes — verified across `26 routes × 4 viewports (375 / 768 / 1024 / 1280)` with **0 overflow issues**.
- **Built in Rust for Maximum Speed**: `apps/api` runs on **Axum 0.8 + SQLx 0.8 + Tokio** compiling to a ~35 MB multi-stage Docker image with zero garbage-collection pauses and tiny memory footprint.
- **Double-Lock Multi-Tenant Isolation**: Every tenant-scoped table enforces **PostgreSQL `FORCE ROW LEVEL SECURITY`** under a dedicated `NOBYPASSRLS` application role (`raptor_app`) combined with JWT-derived `TenantContext` and `SET LOCAL app.current_tenant_id`. Verified across both Rust integration tests and live TestSprite QA.
- **Bursa OSB Industry Packs (Odoo-style)**: Dynamically activate modules tailored for **Automotive (`BOSB / NOSAB / Hasanağa`)**, **Textile (`DOSAB / Demirtaş`)**, **Machinery & Metal**, **İnegöl Furniture**, or **General Trade**.
- **Türkiye Ready & Globally Extensible**: Includes **TDHP** Chart of Accounts, automatic double-entry journal posting & Trial Balance totals, configurable KDV/tax profiles, live **TCMB** XML daily FX sync, real **GİB UBL-TR 1.2** e-Invoice XML export, `tr-TR` / `en-US` localization, and `TRY` / `EUR` / `USD` formatting.
- **SAP-Inspired Productivity**: Instant `⌘K` / `Ctrl+K` palette with **26 T-Codes** (`APP01`, `OV01`, `POS01`, `FI01`, `FI02`, `SD01`, `PO01`, `MM01`, `PP01`, `QLT01`, `MNT01`, `PRJ01`, `HLP01`, `DOC01`, `STD01`, `CRM01`, `DIS01`, `CAL01`, `MKT01`, `RPR01`, `EVT01`, `ECO01`, `HR01`, `RPT01`, `INT01`, `ADM01`).
- **Hardened Public UI Surface**: Zero internal stack fingerprinting on the public login screen or UI chrome — enterprise business messaging only.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        WEB["apps/web\nNext.js 15 App Router\nResponsive UI + Product Tour"]
        MOB["apps/mobile\nExpo React Native\nKPI · Approvals · Barcode"]
    end

    subgraph Edge["Edge"]
        NGX["Nginx Reverse Proxy\nSecurity Headers & Gzip"]
    end

    subgraph API["apps/api — Rust Axum 0.8 + SQLx 0.8"]
        AUTH["Auth & Sessions\nArgon2id · JWT Rotation · TOTP 2FA"]
        CORE["24 Core & Odoo Modules + Bursa OSB MRP\nFinance · Sales · Purchasing · WMS · POS\nCRM · HR/ATS · Discuss · Calendar · Marketing\nRepairs/RMA · Events · e-Commerce · BI · SaaS"]
    end

    subgraph Data["Data & Messaging"]
        PG["Supabase PostgreSQL\nFORCE ROW LEVEL SECURITY"]
        RDS["Redis\nCache · Blacklist · Rate Limit"]
        RMQ["RabbitMQ\nTopic Exchange: raptor.events"]
    end

    WEB --> NGX
    MOB --> NGX
    NGX --> API
    API --> PG
    API --> RDS
    API --> RMQ
```

Detailed engineering documentation:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/DATABASE_ERD.md](docs/DATABASE_ERD.md)
- [docs/SECURITY.md](docs/SECURITY.md)
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md)

---

## Modules Overview (24 Integrated Apps · 26 T-Codes)

| T-Code | Module | Capabilities |
|---|---|---|
| `APP01` | **Odoo App Launcher** | Unified 24-app visual tile grid with instant search filter |
| `OV01` | **Overview** | Live KPIs (revenue, expenses, net profit, inventory value), Recharts trend, TCMB FX, low-stock alerts, customizable widgets, Product Tour replay |
| `POS01` | **Point of Sale (POS)** | Touch product grid, barcode search, discount, validated Cash/Card checkout, change calculation, receipt line items, real-time stock deduction |
| `PRJ01` | **Projects & Timesheets** | Kanban task board (`BACKLOG → IN_PROGRESS → REVIEW → DONE`), budget tracking, billable timesheet logger |
| `HLP01` | **Helpdesk (SLA)** | Kanban support tickets with automatic priority SLA deadlines (4h/12h/24h) |
| `MNT01` | **Maintenance & Fleet** | Equipment health score registry, preventive/corrective maintenance requests, logistics fleet vehicles |
| `QLT01` | **Quality Control (IATF)** | Lot-based CMM/tolerance checks, 1-click `PASS`/`FAIL`, NCR quality alerts |
| `DOC01` | **Documents & E-Sign** | Foldered enterprise document archive with tagging & persistent 1-click digital signature audit stamp |
| `STD01` | **Odoo Studio** | No-code dynamic custom fields (`x_*`) & automated workflow trigger rules with persistent test tracking |
| `FI01` / `FI02` | **Finance & e-Invoice** | TDHP Chart of Accounts, Cash & Bank, Invoices, **GİB UBL-TR 1.2 XML** export, automatic balanced double-entry journals on issue/payment, Trial Balance with totals row |
| `SD01` | **Sales** | Customers, Quotations & Sales Orders, confirm, auto-stock-out delivery, one-click invoicing |
| `PO01` | **Purchasing** | Suppliers, PR/PO workflow, weighted-average-cost goods receiving with automatic inventory balance & movement ledger sync |
| `MM01` | **Inventory (WMS)** | Product catalog, EAN-13 barcode lookup, multi-warehouse stock balances, atomic transfers, lot movement ledger |
| `PP01` | **Manufacturing (OSB)** | Multi-level BOMs, Work Orders, work centers, lot tracking, automatic finished-goods receipt into stock ledger |
| `CRM01` | **CRM** | Interactive Kanban opportunity pipeline, leads, activities, automatic EUR→TRY currency conversion on totals |
| `DIS01` | **Discuss & Livechat** | Real-time team channels, direct threads, and customer livechat inbox (`mail` / `im_livechat`) |
| `CAL01` | **Corporate Calendar** | Monthly calendar grid & agenda for meetings, factory visits, and IATF audits |
| `MKT01` | **Marketing, Loyalty & Surveys** | Email campaigns, loyalty coupon codes, and NPS/feedback surveys |
| `RPR01` | **Repairs (RMA) & Subcontracting** | Warranty/RMA repair orders and Bursa OSB subcontract coating/machining tracking |
| `EVT01` | **Events & eLearning** | Trade fairs/corporate events registration and certified employee eLearning courses |
| `ECO01` | **B2B e-Commerce & Portal** | Online dealer storefront, cart & coupon checkout, self-service customer order portal |
| `HR01` | **Human Resources & ATS** | Departments, employees, shifts (`DAY_08_17`, `SHIFT_A`, `SHIFT_B`), leave approvals, Expenses, Attendance, and Recruitment ATS |
| `RPT01` | **Reports & BI Spreadsheet** | Cross-module analytics, Recharts bar views, **Odoo BI Spreadsheet** with live `=SUM`/`=AVG` formulas, UTF-8 BOM **Excel CSV** & **PDF Print** exports |
| `INT01` | **Integrations** | Live **TCMB** XML FX sync (instant Overview invalidation), **RabbitMQ** `raptor.events` stream monitor, tenant API key manager |
| `ADM01` | **Settings & SaaS** | Companies/Branches, RBAC users, Odoo-style OSB module toggles, subscription quotas, immutable audit logs, 2FA setup, Super Admin console |

---

## Demo Tenants (Clearly Labeled `DEMO VERİ`)

Both tenants live inside the **same Supabase PostgreSQL database** and are strictly isolated by **FORCE RLS**:

| Organization | Tenant Slug | Email | Password | Profile |
|---|---|---|---|---|
| **Uludağ Otomotiv Kalıp A.Ş.** | `uludag-otomotiv` | `admin@uludagoto.com.tr` | `Raptor2026!` | `AUTOMOTIVE_OSB` (Super Admin) |
| **İpekYolu Tekstil San. Tic. A.Ş.** | `ipekyolu-tekstil` | `admin@ipekyolutekstil.com.tr` | `Raptor2026!` | `TEXTILE_DOSAB` (Isolation Demo) |

---

## Quick Start

### Option 1 — Full On-Premise Docker Compose

```bash
cp .env.example .env
# Edit JWT secrets and passwords before production use
docker compose -f infra/docker/docker-compose.yml up --build -d
```

- Web UI: `http://localhost`
- API & Swagger OpenAPI Docs: `http://localhost/api/docs`
- RabbitMQ Management: `http://localhost:15672`

### Option 2 — Local Development (Supabase PostgreSQL)

```bash
# 1. Configure apps/api/.env from .env.example (Supabase DATABASE_URL)
# 2. Seed Bursa demo tenants (Argon2id hashed)
cargo run --manifest-path apps/api/Cargo.toml --bin seed

# 3. Start Rust API (:8080, Swagger at /api/docs)
cargo run --manifest-path apps/api/Cargo.toml --bin raptor-api

# 4. Install & run Next.js 15 Web (:3000)
npm install
npm --workspace @raptor/shared run build
npm --workspace @raptor/web run dev

# 5. Optional — Expo Mobile App
npm --workspace @raptor/mobile run start
```

> **Note**: In local development without Docker, Redis and RabbitMQ adapters automatically fall back to safe in-memory modes and report their live status in `GET /api/v1/health`.

---

## Testing & Verification

Latest verified QA results across every layer (full details in [docs/TEST_REPORT.md](docs/TEST_REPORT.md)):

| Suite | Result |
|---|---|
| **Rust Unit Tests** | **17 / 17 PASS** |
| **Live Supabase Integration Suites** (RLS, Phase 2–6 E2E, 100-table FORCE RLS audit) | **6 / 6 PASS** |
| **Live Supabase PostgreSQL RLS Isolation** | **1 / 1 PASS** |
| **Live Rust API E2E** | **24 / 24 PASS** |
| **Playwright E2E** (live GitHub Pages) | **6 / 6 PASS** |
| **Responsive Layout Matrix** (`26 routes × 4 viewports: 375/768/1024/1280`) | **0 issues** |
| **TestSprite AI Autonomous QA** (`raptor-erp`) | **32 / 32 PASS (100% Pass Rate)** |

```bash
# Rust unit tests (Argon2id, JWT, journal balance, UBL-TR XML, TCMB parser, TOTP, POS math, Studio)
cargo test --manifest-path apps/api/Cargo.toml --test unit_and_rls

# Live Supabase PostgreSQL RLS cross-tenant isolation test
cargo test --manifest-path apps/api/Cargo.toml --test unit_and_rls -- --ignored --nocapture

# Playwright E2E against live GitHub Pages
npx playwright test --config=apps/web/playwright.config.ts

# Shared & Web TypeScript + Next.js production build
npm --workspace @raptor/shared run build
npm --workspace @raptor/web run typecheck
npm --workspace @raptor/web run build
```

---

## Brand Identity

RAPTOR ERP carries the visual DNA of **Raptor Download Manager** (`#111612` dark forest sidebar, `#1b4327` primary action, `#a3e635` lime pixel mascot, `#4ade80` emerald indicators) refined with a modern enterprise light/dark canvas.

*Engineered in Bursa, Türkiye.*
