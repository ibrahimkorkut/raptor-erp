# RAPTOR ERP 2.0 — API Documentation

> **Base URL**: `/api/v1`  
> **Current OpenAPI/Swagger UI**: `/api/docs` (`/api/openapi.json`) — currently documents only **3** endpoints (`health`, `login`, `register`); full OpenAPI 3.1 expansion is scheduled across Phases 2–6.

---

## 1. Authentication & Standard Headers

| Header | Required | Description |
|---|---|---|
| `Authorization: Bearer <jwt>` | Yes (except public auth/health) | Signed access JWT (default TTL: 900s). `tenant_id` is always derived from the verified token. |
| `X-API-Key: rpt_live_<token>` | Planned (Phase 2 — **SEC-05**) | Machine/IoT scoped API key authentication. |
| `X-Company-Id: <uuid>` | Optional | Active company context filter. |
| `X-Branch-Id: <uuid>` | Optional | Active branch context filter. |
| `Content-Type: application/json` | For JSON bodies | Request body limit: **4 MB**. |

### Rate Limiting & Security Headers
- Global limit: **600 requests / 60s** per client IP (Redis-backed, memory fallback in dev). Proxy-aware CIDR validation scheduled in Phase 2 (**SEC-06**).
- Standard response headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`.

### Standard Error Format
JSON error payload with HTTP status (`400`, `401`, `403`, `404`, `429`, `500`) and message string.

---

## 2. Verified Current Endpoints (v1.4.0 — 31 Modules)

> **RBAC Column** reflects **verified actual code** in `apps/api/src/modules/*.rs`, not intended policy. Gaps are tracked as **SEC-03** in [RAPTOR_ERP_AUDIT.md](RAPTOR_ERP_AUDIT.md).

### System & Auth
| Module | Method & Path | Verified RBAC |
|---|---|---|
| `health` | `GET /health` | Public |
| `auth` | `POST /auth/login` | Public *(Note: **SEC-01** TOTP check missing)* |
| `auth` | `POST /auth/register` | Public |
| `auth` | `POST /auth/refresh` | Refresh JWT |
| `auth` | `POST /auth/logout` | JWT |
| `auth` | `GET /auth/me` | JWT |
| `auth` | `POST /auth/2fa/setup` | JWT |
| `auth` | `POST /auth/2fa/verify` | JWT |

### Platform, Org, RBAC & Audit
| Module | Method & Path | Verified RBAC |
|---|---|---|
| `organization` | `GET/POST /org/companies` | `require_permission` |
| `organization` | `GET/POST /org/branches` | `require_permission` |
| `organization` | `GET/POST /org/warehouses` | `require_permission` |
| `rbac` | `GET/POST /rbac/users` | `require_permission` |
| `rbac` | `GET/POST /rbac/roles` | `require_permission` |
| `rbac` | `GET /rbac/permissions` | `require_permission` |
| `modules_registry` | `GET /modules`, `PATCH /modules/{module_key}` | `require_permission` |
| `audit` | `GET /audit-logs?limit=N` | `audit.read` |
| `saas` | `GET/PATCH /saas/subscription` | `require_permission` |
| `saas` | `GET /saas/admin/tenants` | `is_super_admin` |
| `dashboard` | `GET /dashboard/overview` | **NONE (JWT only — SEC-03)** |

### Core ERP (Finance, Sales, Purchasing, Inventory, Manufacturing)
| Module | Method & Path | Verified RBAC |
|---|---|---|
| `finance` | `GET/POST /finance/accounts` | `require_permission` |
| `finance` | `GET /finance/bank-cash` | `require_permission` |
| `finance` | `GET/POST /finance/invoices` | `require_permission` |
| `finance` | `POST /finance/invoices/{id}/pay` | `require_permission` |
| `finance` | `GET /finance/invoices/{id}/ubl-xml` | `require_permission` |
| `finance` | `GET/POST /finance/journals` | `require_permission` |
| `finance` | `GET /finance/reports/trial-balance` | `require_permission` |
| `sales` | `GET/POST /sales/customers` | `require_permission` |
| `sales` | `GET/POST /sales/orders` | `require_permission` |
| `sales` | `POST /sales/orders/{id}/confirm` | `require_permission` |
| `sales` | `POST /sales/orders/{id}/deliver` | `require_permission` |
| `sales` | `POST /sales/orders/{id}/invoice` | `require_permission` |
| `purchasing` | `GET/POST /purchasing/suppliers` | `require_permission` |
| `purchasing` | `GET/POST /purchasing/orders` | `require_permission` |
| `purchasing` | `POST /purchasing/orders/{id}/receive` | `require_permission` |
| `inventory` | `GET/POST /inventory/products` | `require_permission` |
| `inventory` | `GET /inventory/products/barcode/{code}` | `require_permission` |
| `inventory` | `GET /inventory/stock` | `require_permission` |
| `inventory` | `POST /inventory/transfers` | `require_permission` |
| `inventory` | `POST /inventory/adjustments` | `require_permission` |
| `inventory` | `GET /inventory/movements` | `require_permission` |
| `manufacturing` | `GET /manufacturing/boms` | `manufacturing.read` |
| `manufacturing` | `GET/POST /manufacturing/work-orders` | `manufacturing.read/write` |
| `manufacturing` | `PATCH /manufacturing/work-orders/{id}/status` | `manufacturing.write` |

### CRM, HR, Reports & Integrations
| Module | Method & Path | Verified RBAC |
|---|---|---|
| `crm` | `GET/POST /crm/leads`, `GET/POST /crm/opportunities`, `PATCH /crm/opportunities/{id}/stage`, `GET/POST /crm/activities` | `require_permission` |
| `hr` | `GET /hr/departments`, `GET/POST /hr/employees`, `GET/POST /hr/leaves`, `PATCH /hr/leaves/{id}/decision` | `require_permission` |
| `hr` *(sub-modules)* | `GET/POST /hr/expenses`, `PATCH /hr/expenses/{id}/decision`, `GET /hr/attendance`, `POST /hr/attendance/check-in`, `POST /hr/attendance/{id}/check-out`, `GET/POST /hr/applicants`, `PATCH /hr/applicants/{id}/stage` | **NONE (JWT only — SEC-03)** |
| `reports` | `GET /reports/summary`, `GET /reports/export?type=<finance\|inventory\|sales>` | `require_permission` |
| `integrations` | `GET /integrations/fx`, `POST /integrations/fx/sync`, `GET /integrations/events`, `GET/POST /integrations/api-keys`, `DELETE /integrations/api-keys/{id}` | Partial (`GET /fx` JWT only) |

### Odoo Enterprise & Community Suite
| Module | Method & Path | Verified RBAC |
|---|---|---|
| `chatter` | `GET/POST /chatter/{entity_type}/{entity_id}` | **NONE (JWT only — SEC-03)** |
| `pos` | `GET/POST /pos/sessions`, `POST /pos/sessions/{id}/close`, `GET/POST /pos/orders` | `require_permission` |
| `projects` | `GET/POST /projects`, `GET/POST /projects/tasks`, `PATCH /projects/tasks/{id}/stage`, `GET/POST /projects/timesheets` | `require_permission` |
| `helpdesk` | `GET/POST /helpdesk/tickets`, `PATCH /helpdesk/tickets/{id}/stage` | `require_permission` |
| `maintenance` | `GET /maintenance/equipment`, `GET/POST /maintenance/requests`, `PATCH /maintenance/requests/{id}/stage`, `GET /maintenance/fleet` | `require_permission` |
| `quality` | `GET/POST /quality/checks`, `PATCH /quality/checks/{id}/result`, `GET/POST /quality/alerts` | `require_permission` |
| `documents` | `GET/POST /documents`, `POST /documents/{id}/sign` | `require_permission` |
| `studio` | `GET/POST /studio/fields`, `DELETE /studio/fields/{id}`, `GET/POST /studio/automations`, `PATCH /studio/automations/{id}`, `POST /studio/automations/{id}/test` | Partial (`GET` routes JWT only) |
| `discuss` | `GET/POST /discuss/channels`, `GET/POST /discuss/channels/{id}/messages` | **NONE (JWT only — SEC-03)** |
| `calendar` | `GET/POST /calendar/events`, `PATCH /calendar/events/{id}/status`, `DELETE /calendar/events/{id}` | **NONE (JWT only — SEC-03)** |
| `marketing` | `GET/POST /marketing/campaigns`, `POST /marketing/campaigns/{id}/send`, `GET/POST /marketing/loyalty`, `GET/POST /marketing/surveys` | **NONE (JWT only — SEC-03)** |
| `repairs` | `GET/POST /repairs/orders`, `PATCH /repairs/orders/{id}/status`, `GET/POST /repairs/subcontracting`, `PATCH /repairs/subcontracting/{id}/receive` | **NONE (JWT only — SEC-03)** |
| `events` | `GET/POST /events/list`, `POST /events/{id}/register`, `GET/POST /events/courses`, `PATCH /events/courses/{id}/progress` | **NONE (JWT only — SEC-03)** |
| `ecommerce` | `GET /ecommerce/catalog`, `POST /ecommerce/checkout`, `GET /ecommerce/portal` | **NONE (JWT only — SEC-03)** |

---

## 3. Planned RAPTOR ERP 2.0 API Contracts (Phases 2–5)

| Phase | Prefix | Key Planned Endpoints |
|---|---|---|
| **Phase 2** | `/auth/sessions`, `/audit-logs/export`, `/approvals`, `/notifications`, `/search` | Session list/revoke, login history, filtered audit diff export, unified multi-level approval chains & decisions, DB-backed notifications (`GET`, `PATCH /read`, `POST /read-all`), global `GET /search?q=` (PG FTS + RBAC) |
| **Phase 3** | `/workflows`, `/copilot`, `/bi` | Visual DAG CRUD/toggle/templates/runs/retry, Copilot `/copilot/chat` + `/copilot/actions/{id}/confirm` + `/copilot/providers`, BI `/bi/dashboards`, `/bi/reports`, `/bi/schedules` |
| **Phase 4** | `/studio/v2`, `/connect`, `/documents/{id}/versions`, `/industry-packs` | Custom models/relations/records/forms/pages/templates, REST/OAuth/webhooks/delivery logs/replay/health probes, object-storage binary upload/version restore, pack list/diff/install |
| **Phase 5** | `/mes`, `/oee`, `/predictive`, `/planning`, `/traceability` | Production events/downtime/scrap/operator KPIs, OEE shifts & Pareto, preventive schedules/costs/IoT sensor ingestion/failure risk, Gantt capacity & bottlenecks, bidirectional lot genealogy & QR payloads |

---

## 4. OpenAPI Completion Plan (`apps/api/src/openapi.rs`)
- **Phase 2**: Annotate `auth` (full), `audit`, `approvals`, `notifications`, `search`, and `sessions` with `#[utoipa::path]` + `ToSchema`.
- **Phases 3–5**: Add `utoipa` specs alongside each new module (`workflows`, `copilot`, `bi`, `connect`, `mes`, `oee`, `traceability`).
- **Phase 6**: Enforce CI check asserting every router path appears in `/api/openapi.json`.


## Phase 6 Addendum — Observability

- `GET /api/v1/metrics` — public Prometheus text exposition (`text/plain; version=0.0.4`). Gauges: `raptor_info`, `raptor_uptime_seconds`, `raptor_db_up`, `raptor_db_pool_size`, `raptor_db_pool_idle`, `raptor_redis_connected`, `raptor_rabbitmq_connected`. Contains no tenant data. Restrict at the reverse proxy in production.
- `GET /api/openapi.json` / `GET /api/docs` — OpenAPI document and Swagger UI.
