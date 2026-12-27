# RAPTOR ERP — Comprehensive QA & Test Report

**Date**: 2026-12-27  
**Target Live URL**: https://ibrahimkorkut.github.io/raptor-erp/  
**API / DB Target**: Rust Axum 0.8 + Live Supabase PostgreSQL (`FORCE ROW LEVEL SECURITY`, `eu-central-1`)  
**Repository**: https://github.com/ibrahimkorkut/raptor-erp

---

## 1. Summary Matrix

| Layer | Suite | Passed | Failed | Result |
|---|---|---:|---:|---|
| **Rust Unit Tests** | `apps/api/tests/unit_and_rls.rs` (Argon2id, JWT, Journal Balance, UBL-TR 1.2 XML, TCMB XML, TOTP, POS totals/discount/VAT/change, Studio `x_*` key validator) | **8** | **0** | PASS |
| **Supabase PostgreSQL RLS** | Live cross-tenant isolation (`rolbypassrls = false`, `products`, `projects`, `helpdesk_tickets`, `chatter_messages`) | **1** | **0** | PASS |
| **Live Rust API E2E** | All 18 modules + UBL-TR XML + unbalanced journal `400` + non-super-admin `403` + Tenant B isolation | **24** | **0** | PASS |
| **Manual Live Browser QA** | Hands-on verification of all 18 modules, modals, Kanban transitions, Odoo Chatter, Documents E-Sign, Odoo Studio, Dark Mode, TR/EN, `⌘K` T-Codes, Tenant Isolation on GitHub Pages (0 console errors) | **18 / 18** | **0** | PASS |
| **Playwright E2E** | `apps/web/e2e/raptor-erp.spec.ts` (Chromium against live GitHub Pages) | **4** | **0** | PASS (13.8s) |
| **TestSprite AI QA** | Project `raptor-erp` (`d181ac81-81bd-404b-868a-057488074dd5`) actively exploring & testing `https://ibrahimkorkut.github.io/raptor-erp/` (`10.2 / 150` credits used, 22 steps) + CI config `testsprite.config.json` | Live | — | ACTIVE |

### Findings Logged During QA
- **TestSprite AI Finding (Low / i18n)**: When switching topbar language toggle from `TR` to `EN`, `/overview` heading & shell switch cleanly, while several sub-page strings (e.g. `/finance` table labels and card subtitles) remain in Turkish. Recommended next polish: route remaining hardcoded Turkish strings through `t(...)` in `packages/shared/src/i18n.ts`.
- **QA Verified Clean**: All 18 modules load with **0 console errors**, KPI totals reconcile, POS discount/VAT/cash/receipt math passes, unbalanced double-entry journals return `400`, non-super-admin `/saas/admin/tenants` returns `403`, and Supabase PostgreSQL `FORCE RLS` blocks cross-tenant access across core & Odoo 18 tables.

---

## 2. Live Rust API + Supabase E2E Assertions (24 / 24 Passed)

- `GET /health` → `ok`
- `POST /auth/login` (`uludag-otomotiv`) → `200`
- `GET /auth/me` → `admin@uludagoto.com.tr`
- `GET /dashboard/overview` → `rev=3476000.00 exp=1482000.00 low=2`
- `GET /org/companies|branches|warehouses` → `c=2 b=2 w=3`
- `GET /modules` → `16` dynamic modules
- `GET /rbac/users|roles|permissions` → `u=1 r=2 p=34`
- `GET /audit-logs` → `4` entries
- `GET /finance/accounts|bank|invoices|journals|trial` → `a=13 bk=3 inv=5 j=2 tb=13`
- `GET /finance/invoices/:id/ubl-xml` → Valid GİB `TR1.2` UBL-TR XML
- **Negative**: `POST /finance/journals` (unbalanced debit 100 vs credit 90) → **`400 Bad Request`**
- `GET /inventory/products|stock|movements|barcode/8690001004012` → `p=6 s=6 m=6 bc=BRK-401`
- `GET /sales/customers|orders` → `c=3 o=2`
- `GET /purchasing/suppliers|orders` → `s=2 o=1`
- `GET /crm/leads|opportunities|activities` → `l=3 op=5 a=3`
- `GET /hr/departments|employees|leaves` → `d=3 e=4 l=2`
- `GET /manufacturing/boms|work-orders` → `b=1 w=3`
- `GET /pos/orders`, `/projects`, `/projects/tasks`, `/projects/timesheets` → `pos=0 prj=1 tsk=4 ts=1`
- `GET /helpdesk/tickets`, `/maintenance/equipment|requests|fleet`, `/quality/checks|alerts`, `/documents` → `hd=3 eq=2 mr=2 fl=2 qc=3 qa=1 doc=3`
- `GET /studio/fields|automations`, `/chatter/sales_order/global` → `sf=3 sr=3 ch=2`
- `GET /reports/summary`, `/reports/export?type=finance` → `sales=3476000.00 csvLen=638`
- `GET /integrations/fx`, `/saas/subscription`, `/saas/admin/tenants` → `fx=3 sub=ENTERPRISE_OSB tenants=2`
- **Cross-Tenant RLS**: Tenant B (`ipekyolu-tekstil`) sees only `KMS-SZN-01` (zero `BRK-401` leakage)
- **Negative RBAC**: Non-super-admin `GET /saas/admin/tenants` → **`403 Forbidden`**

---

## 3. Manual Browser Walkthrough (All 18 Modules, Zero Console Errors)

- **Overview (`/overview/`)**: KPI totals, Recharts area chart, Widget Customize modal, Dark/Light toggle, TR/EN toggle, `⌘K` SAP T-Code navigation → PASS
- **Odoo App Launcher (`/apps/`)**: 18 tiles rendered, search filter (`Studio` → 1 result) → PASS
- **Odoo POS (`/pos/`)**: Cart add, 10% discount, Cash checkout, printable receipt modal, receipt history incremented (`1 → 2`) → PASS
- **Finance (`/finance/`)**: Created invoice (`QA Test Otomotiv Ltd.`), Trial Balance loaded, **Odoo Chatter** drawer opened & posted note → PASS
- **Sales (`/sales/`)**: Order confirmed (`CONFIRMED`) → PASS
- **Purchasing (`/purchasing/`)**: PO received (`RECEIVED`) → PASS
- **Inventory (`/inventory/`)**: Catalog + Warehouse Balances tabs (`BRK-401`, `BOSB-ANA`) → PASS
- **Manufacturing (`/manufacturing/`)**: Work order started (`IN_PROGRESS`) → PASS
- **Quality (`/quality/`)**: Quality check marked `PASS` → PASS
- **Maintenance & Fleet (`/maintenance/`)**: Maintenance request completed (`REPAIRED`), Fleet tab (`16 BOS 401`) → PASS
- **Projects & Timesheets (`/projects/`)**: Task Kanban stage advanced (`REVIEW`) → PASS
- **Helpdesk (`/helpdesk/`)**: SLA ticket stage advanced (`WAITING_CUSTOMER`) → PASS
- **Documents & E-Sign (`/documents/`)**: Digital signature applied (`İmzalandı`) → PASS
- **CRM (`/crm/`)**: Pipeline Kanban card advanced → PASS
- **HR (`/hr/`)**: Leave request approved (`APPROVED`) → PASS
- **Reports (`/reports/`)**: Bar chart & KPI summary loaded → PASS
- **Integrations (`/integrations/`)**: TCMB FX sync (`TCMB_DEMO_SYNC`) & API key created (`rpt_demo_*`) → PASS
- **Settings & Odoo Studio (`/settings/`)**: Custom field `x_qa_verified` created, automation rule tested, Audit Log recorded `pos.order_paid`, Super Admin listed both tenants → PASS
- **Multi-Tenant Isolation**: Logged in as `ipekyolu-tekstil` → `KMS-SZN-01` visible, `BRK-401` absent → PASS

---

## 4. TestSprite AI Autonomous QA & CI/CD

- **Project**: `raptor-erp` (`https://www.testsprite.com/dashboard/o/ibrahimkorkuts-workspace-942a32c1/projects/d181ac81-81bd-404b-868a-057488074dd5`)
- **Config File**: `testsprite.config.json` (goal-oriented exploration covering all 18 modules)
- **Playwright Config**: `apps/web/playwright.config.ts` & `apps/web/e2e/raptor-erp.spec.ts`
- **CI Pipeline**: `.github/workflows/ci.yml` (`rust-api` → `web-and-shared` → `playwright-e2e` → `testsprite-qa`)

Run locally:
```powershell
# Playwright E2E (against live GitHub Pages)
npx.cmd playwright test --config=apps/web/playwright.config.ts

# Rust Unit Tests
cargo test --manifest-path apps/api/Cargo.toml --test unit_and_rls

# Live Supabase RLS Isolation Test
cargo test --manifest-path apps/api/Cargo.toml --test unit_and_rls -- --ignored --nocapture
```
