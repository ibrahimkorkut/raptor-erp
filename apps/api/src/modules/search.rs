use axum::{
    extract::{Query, State},
    routing::get,
    Json, Router,
};
use serde::{Deserialize, Serialize};
use sqlx::Row;

use crate::{
    error::ApiResult,
    infrastructure::db::begin_tenant_tx,
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Deserialize)]
pub struct SearchQuery {
    pub q: String,
    pub limit: Option<i64>,
}

#[derive(Serialize)]
pub struct SearchHit {
    pub category: String,
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub route: String,
}

/// Global tenant-isolated, RBAC-filtered PostgreSQL search (`pg_trgm` + `ILIKE`).
/// Automatically inherits `FORCE ROW LEVEL SECURITY` — zero cross-tenant leakage!
pub async fn global_search(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(query): Query<SearchQuery>,
) -> ApiResult<Json<Vec<SearchHit>>> {
    require_permission(&auth, "search.read")?;
    let term = query.q.trim();
    if term.len() < 2 {
        return Ok(Json(vec![]));
    }
    let pattern = format!("%{term}%");
    let per_cat = query.limit.unwrap_or(5).clamp(1, 15);
    let mut hits = Vec::new();
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;

    if auth.has_permission("inventory.read") {
        let rows = sqlx::query(
            "SELECT id, sku, name FROM products WHERE name ILIKE $1 OR sku ILIKE $1 OR COALESCE(barcode, '') ILIKE $1 ORDER BY sku LIMIT $2",
        )
        .bind(&pattern)
        .bind(per_cat)
        .fetch_all(&mut *tx)
        .await?;
        for r in rows {
            hits.push(SearchHit {
                category: "PRODUCT".into(),
                id: r.get::<uuid::Uuid, _>("id").to_string(),
                title: r.get("name"),
                subtitle: format!("SKU: {}", r.get::<String, _>("sku")),
                route: "/inventory".into(),
            });
        }
    }

    if auth.has_permission("sales.read") {
        let rows = sqlx::query(
            "SELECT id, name, COALESCE(email, '') AS email FROM customers WHERE name ILIKE $1 OR COALESCE(tax_number, '') ILIKE $1 LIMIT $2",
        )
        .bind(&pattern)
        .bind(per_cat)
        .fetch_all(&mut *tx)
        .await?;
        for r in rows {
            hits.push(SearchHit {
                category: "CUSTOMER".into(),
                id: r.get::<uuid::Uuid, _>("id").to_string(),
                title: r.get("name"),
                subtitle: r.get("email"),
                route: "/sales".into(),
            });
        }
    }

    if auth.has_permission("purchasing.read") {
        let rows = sqlx::query(
            "SELECT id, name, COALESCE(email, '') AS email FROM suppliers WHERE name ILIKE $1 OR COALESCE(tax_number, '') ILIKE $1 LIMIT $2",
        )
        .bind(&pattern)
        .bind(per_cat)
        .fetch_all(&mut *tx)
        .await?;
        for r in rows {
            hits.push(SearchHit {
                category: "SUPPLIER".into(),
                id: r.get::<uuid::Uuid, _>("id").to_string(),
                title: r.get("name"),
                subtitle: r.get("email"),
                route: "/purchasing".into(),
            });
        }
    }

    if auth.has_permission("finance.read") {
        let rows = sqlx::query(
            "SELECT id, invoice_no, party_name, status FROM invoices WHERE invoice_no ILIKE $1 OR party_name ILIKE $1 LIMIT $2",
        )
        .bind(&pattern)
        .bind(per_cat)
        .fetch_all(&mut *tx)
        .await?;
        for r in rows {
            hits.push(SearchHit {
                category: "INVOICE".into(),
                id: r.get::<uuid::Uuid, _>("id").to_string(),
                title: r.get("invoice_no"),
                subtitle: format!("{} · {}", r.get::<String, _>("party_name"), r.get::<String, _>("status")),
                route: "/finance".into(),
            });
        }
    }

    if auth.has_permission("manufacturing.read") {
        let rows = sqlx::query(
            "SELECT id, wo_no, COALESCE(lot_number, '') AS lot_number, status FROM work_orders WHERE wo_no ILIKE $1 OR COALESCE(lot_number, '') ILIKE $1 LIMIT $2",
        )
        .bind(&pattern)
        .bind(per_cat)
        .fetch_all(&mut *tx)
        .await?;
        for r in rows {
            hits.push(SearchHit {
                category: "WORK_ORDER".into(),
                id: r.get::<uuid::Uuid, _>("id").to_string(),
                title: r.get("wo_no"),
                subtitle: format!("{} · {}", r.get::<String, _>("lot_number"), r.get::<String, _>("status")),
                route: "/manufacturing".into(),
            });
        }
    }

    if auth.has_permission("hr.read") {
        let rows = sqlx::query(
            "SELECT id, full_name, employee_no FROM employees WHERE full_name ILIKE $1 OR employee_no ILIKE $1 LIMIT $2",
        )
        .bind(&pattern)
        .bind(per_cat)
        .fetch_all(&mut *tx)
        .await?;
        for r in rows {
            hits.push(SearchHit {
                category: "EMPLOYEE".into(),
                id: r.get::<uuid::Uuid, _>("id").to_string(),
                title: r.get("full_name"),
                subtitle: r.get("employee_no"),
                route: "/hr".into(),
            });
        }
    }

    if auth.has_permission("approvals.read") {
        let rows = sqlx::query(
            "SELECT id, entity_ref, title, status FROM approval_requests WHERE entity_ref ILIKE $1 OR title ILIKE $1 LIMIT $2",
        )
        .bind(&pattern)
        .bind(per_cat)
        .fetch_all(&mut *tx)
        .await?;
        for r in rows {
            hits.push(SearchHit {
                category: "APPROVAL".into(),
                id: r.get::<uuid::Uuid, _>("id").to_string(),
                title: r.get("entity_ref"),
                subtitle: format!("{} · {}", r.get::<String, _>("title"), r.get::<String, _>("status")),
                route: "/approvals".into(),
            });
        }
    }

    tx.commit().await?;
    Ok(Json(hits))
}

pub fn router() -> Router<AppState> {
    Router::new().route("/", get(global_search))
}
