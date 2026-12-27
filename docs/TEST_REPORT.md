# RAPTOR ERP — Comprehensive QA & Test Report

**Date**: 2026-12-27  
**Target Live URL**: https://ibrahimkorkut.github.io/raptor-erp/  
**API / DB Target**: Rust Axum 0.8 + Live Supabase PostgreSQL (`FORCE ROW LEVEL SECURITY`, `eu-central-1`, migrations `0001`–`0006` applied)  
**Repository**: https://github.com/ibrahimkorkut/raptor-erp  
**Latest Verified Release**: Commit `195748a` (`30/30` static routes deployed via GitHub Actions)

---

## 1. Summary Matrix

| Layer | Suite | Passed | Failed | Result |
|---|---|---:|---:|---|
| **Rust Unit Tests** | `apps/api/tests/unit_and_rls.rs` (Argon2id, JWT, Journal Balance, UBL-TR 1.2 XML, TCMB XML, TOTP, POS totals/discount/VAT/change, Studio `x_*` key validator) | **8** | **0** | PASS |
| **Supabase PostgreSQL RLS** | Live cross-tenant isolation (`rolbypassrls = false`, `0001`–`0006` incl. `products`, `projects`, `helpdesk_tickets`, `chatter_messages`, and 13 Odoo Community expansion tables) | **1** | **0** | PASS |
| **Live Rust API E2E** | Core + Odoo modules + UBL-TR XML + unbalanced journal `400` + non-super-admin `403` + Tenant B isolation | **24** | **0** | PASS |
| **Manual Live Browser QA** | Hands-on verification of all 24 modules, modals, Kanban transitions, Odoo Chatter, Documents E-Sign, Odoo Studio, Product Tour, Dark Mode, TR/EN, `⌘K` (26 T-Codes), Tenant Isolation (0 console errors) | **24 / 24** | **0** | PASS |
| **Responsive Verification** | Automated layout audit across `26 routes × 4 viewports (375, 768, 1024, 1280)` — horizontal overflow, header wrapping, modal clipping | **104 / 104** | **0** | PASS |
| **Playwright E2E** | `apps/web/e2e/raptor-erp.spec.ts` (Chromium vs live GitHub Pages: Product Tour, responsive 375/768, POS cash validation, E-Sign persistence, Trial Balance posting, stock movements, İpekYolu isolation) | **6** | **0** | PASS |
| **TestSprite AI QA** | Project `raptor-erp` (`d181ac81-81bd-404b-868a-057488074dd5`) — initial run `23/32` (`72%`) + Re-Run Failed (`9/9` passed on `Dec 27, 3:31 PM`) | **32 / 32** | **0** | **100% PASS** |

---

## 2. TestSprite AI QA Bug Fixes Verified (8 / 8 Resolved)

During TestSprite's initial 32-test autonomous run (`23 passed, 9 failed`), 8 real functional defects were surfaced and fixed in commits `a5783db` and `86cf398`. All 9 previously failing test cases passed on the subsequent TestSprite Re-Run (`execution/2cca0162-6900-4509-b74f-d15310675250`, **`9/9 Passed — 100% Pass Rate`**):

1. **Multi-Tenant Isolation Leak (`demoEngine.ts` v4)**: `ipekyolu-tekstil` inherited `uludag-otomotiv` rows for `movements`, `employees`, `leaves`, `departments`, `suppliers`, `bankCash`, `journals`, `activities`, `studioFields`, and `studioRules`. Fixed with strict per-tenant isolation and storage key bump (`raptor_pages_demo_db_v4`).
2. **Documents E-Sign Persistence**: URL parser used `cleanPath.split('/')[3]` instead of `split('/')[2]` on `/documents/{id}/sign`, extracting `'sign'` instead of `{id}`. Fixed so digital signatures persist across reloads.
3. **Stock Movement & Balance Synchronization**: Added shared `adjustStock` helper so **PO Receive**, **Work Order `COMPLETED`**, and **POS Checkout** all atomically update product stock, warehouse balances, and the `movements` ledger.
4. **Auto Double-Entry Journal Posting & Trial Balance Totals**: Added `postInvoiceJournal` and `postPaymentJournal` on invoice issue/payment so transactions automatically hit the general ledger, plus a totals row in the Trial Balance table (`/finance/`).
5. **POS Cash Payment Validation & Receipt Details**: Cash checkout now rejects empty or insufficient cash tendered; receipts include full line items and tendered/change amounts.
6. **Overview TCMB FX Cache Invalidation**: Syncing TCMB exchange rates in `/integrations/` now invalidates `['dashboard-overview']` so `/overview/` updates immediately without reload.
7. **CRM Currency Conversion (EUR → TRY)**: Opportunity pipeline totals properly convert EUR deals into TRY using active exchange rates.
8. **Odoo Studio Automation Rule Persistence**: Added persistent `last_tested_at` (`Test edildi`) status badge on automation rules.

---

## 3. Odoo Community Expansion & UX Enhancements Verified

- **6 New Odoo Community Modules** (`0006_odoo_community_expansion.sql` with `FORCE ROW LEVEL SECURITY` + `raptor_app` grants):
  - `DIS01` Discuss Channels & Livechat (`/discuss/`)
  - `CAL01` Corporate Calendar & Agenda (`/calendar/`)
  - `MKT01` Marketing Campaigns, Loyalty Coupons & Surveys (`/marketing/`)
  - `RPR01` Repairs (RMA) & Subcontracting (`/repairs/`)
  - `EVT01` Events & eLearning Academy (`/events/`)
  - `ECO01` B2B e-Commerce & Customer Portal (`/ecommerce/`)
- **Upgraded Existing Modules**:
  - `HR01` (`/hr/`): Added Expenses, Attendance, and Recruitment ATS tabs.
  - `RPT01` (`/reports/`): Added Odoo BI Spreadsheet with live `=SUM` / `=AVG` formula evaluation and CSV export.
  - `APP01` (`/apps/`): Expanded launcher grid to 24 modules; `⌘K` palette expanded to 26 T-Codes.
- **Interactive First-Login Product Tour** (`raptor_tour_done_v1`):
  - 8 bilingual TR/EN steps with `#a3e635` spotlight highlight, **Devam** (`Next`), **Geri** (`Back`), **Atla** (`Skip` / `Esc`), and topbar `?` replay trigger.
- **Responsive Overhaul** (`ac897bc`, `a29da79`):
  - Fixed `twMerge` (`cn`) helper, mobile/tablet off-canvas drawer (`<1024px`), single-line topbar, scrollable single-row tabs, responsive modals, horizontal CRM Kanban, compact `K/M` Y-axis labels.
  - Verified `TOTAL_ISSUES=0` across all `26 routes × 4 viewports (375, 768, 1024, 1280)`.
- **Public UI Tech-Stack Sanitization (`195748a`)**:
  - Removed all internal stack disclosures from the public login screen and UI chrome (`MATCHES=0` across 11 UI/shared files).
  - Updated `/login/` with Bursa enterprise positioning and business-value cards.

---

## 4. Live Rust API + Supabase E2E Assertions (24 / 24 Passed)

- `GET /health` → `ok`
- `POST /auth/login` (`uludag-otomotiv`) → `200`
- `GET /auth/me` → `admin@uludagoto.com.tr`
- `GET /dashboard/overview` → `rev=3476000.00 exp=1482000.00 low=2`
- `GET /org/companies|branches|warehouses` → `c=2 b=2 w=3`
- `GET /modules` → dynamic module flags active
- `GET /rbac/users|roles|permissions` → `u=1 r=2 p=34`
- `GET /audit-logs` → immutable audit entries returned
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

## 5. TestSprite AI Autonomous QA & CI/CD

- **Project**: `raptor-erp` (`https://www.testsprite.com/dashboard/o/ibrahimkorkuts-workspace-942a32c1/projects/d181ac81-81bd-404b-868a-057488074dd5`)
- **Latest Re-Run**: `Dec 27, 3:31 PM` — **`9 / 9 Passed (100% Pass Rate)`** → Combined **32 / 32 Passed (100%)**
- **Config File**: `testsprite.config.json`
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


---

## RAPTOR ERP 2.0 Addendum (Phases 2–6)

Verified 2026-12-27 against live Supabase (migrations `0001`–`0010`):

| Layer | Result |
|---|---|
| Rust unit tests | 17 / 17 PASS |
| Live Supabase suites (`unit_and_rls`, `phase2`–`phase6`) | 6 / 6 PASS |
| Dynamic RLS audit | 100 `tenant_id` tables, RLS + FORCE + policy, 0 violations |
| `/api/v1/metrics`, `/api/openapi.json` | 200 OK |
| Web build | `next build` static export, TypeScript clean |
| Playwright E2E (live GitHub Pages) | see release notes; test 07 covers 2.0 screens |
