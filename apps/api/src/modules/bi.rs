use axum::{
    extract::{Path, Query, State},
    routing::{get, patch, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::{FromRow, Row};
use uuid::Uuid;

use crate::{
    error::{ApiError, ApiResult},
    infrastructure::db::begin_tenant_tx,
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct BiDashboardDto {
    pub id: Uuid,
    pub name: String,
    pub department: String,
    pub layout: Value,
    pub is_shared: bool,
    pub updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateDashboardReq {
    pub name: String,
    pub department: Option<String>,
    pub layout: Value,
}

#[derive(Deserialize)]
pub struct UpdateDashboardReq {
    pub name: Option<String>,
    pub layout: Option<Value>,
}

#[derive(Serialize, FromRow)]
pub struct SavedReportDto {
    pub id: Uuid,
    pub name: String,
    pub domain: String,
    pub metrics: Value,
    pub filters: Value,
    pub schedule_cron: Option<String>,
    pub recipients: Option<String>,
    pub last_run_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateReportReq {
    pub name: String,
    pub domain: String,
    pub metrics: Option<Value>,
    pub schedule_cron: Option<String>,
    pub recipients: Option<String>,
}

#[derive(Deserialize)]
pub struct AnalyticsQuery {
    pub domain: Option<String>,
}

pub async fn list_dashboards(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<BiDashboardDto>>> {
    require_permission(&auth, "bi.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, BiDashboardDto>(
        "SELECT id, name, department, layout, is_shared, updated_at FROM bi_dashboards ORDER BY updated_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_dashboard(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateDashboardReq>,
) -> ApiResult<Json<BiDashboardDto>> {
    require_permission(&auth, "bi.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, BiDashboardDto>(
        r#"
        INSERT INTO bi_dashboards (tenant_id, user_id, name, department, layout)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, name, department, layout, is_shared, updated_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(auth.user_id)
    .bind(req.name.trim())
    .bind(req.department.unwrap_or_else(|| "EXECUTIVE".into()).to_uppercase())
    .bind(&req.layout)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_dashboard(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<UpdateDashboardReq>,
) -> ApiResult<Json<BiDashboardDto>> {
    require_permission(&auth, "bi.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, BiDashboardDto>(
        r#"
        UPDATE bi_dashboards
        SET name = COALESCE($1, name), layout = COALESCE($2, layout), updated_at = NOW()
        WHERE id = $3
        RETURNING id, name, department, layout, is_shared, updated_at
        "#,
    )
    .bind(req.name.as_deref().map(str::trim))
    .bind(req.layout)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Dashboard not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

async fn run_domain_query(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    domain: &str,
) -> ApiResult<Value> {
    match domain {
        "SALES" => {
            let rows = sqlx::query(
                "SELECT order_no, status, grand_total, currency FROM sales_orders ORDER BY created_at DESC LIMIT 15",
            )
            .fetch_all(&mut **tx)
            .await?;
            let data: Vec<Value> = rows
                .iter()
                .map(|r| {
                    json!({
                        "order_no": r.get::<String, _>("order_no"),
                        "status": r.get::<String, _>("status"),
                        "grand_total": r.get::<Decimal, _>("grand_total").to_string(),
                        "currency": r.get::<String, _>("currency")
                    })
                })
                .collect();
            Ok(json!({ "domain": "SALES", "columns": ["order_no", "status", "grand_total", "currency"], "rows": data }))
        }
        "INVENTORY" => {
            let rows = sqlx::query(
                "SELECT p.sku, p.name, COALESCE(SUM(sb.qty_on_hand), 0) AS on_hand, p.min_stock FROM products p LEFT JOIN stock_balances sb ON sb.product_id = p.id GROUP BY p.id ORDER BY p.sku LIMIT 20",
            )
            .fetch_all(&mut **tx)
            .await?;
            let data: Vec<Value> = rows
                .iter()
                .map(|r| {
                    json!({
                        "sku": r.get::<String, _>("sku"),
                        "name": r.get::<String, _>("name"),
                        "on_hand": r.get::<Decimal, _>("on_hand").to_string(),
                        "min_stock": r.get::<Decimal, _>("min_stock").to_string()
                    })
                })
                .collect();
            Ok(json!({ "domain": "INVENTORY", "columns": ["sku", "name", "on_hand", "min_stock"], "rows": data }))
        }
        "DEPARTMENT" => {
            let rows = sqlx::query(
                "SELECT d.name AS department, COUNT(e.id) AS headcount FROM departments d LEFT JOIN employees e ON e.department_id = d.id GROUP BY d.name ORDER BY d.name",
            )
            .fetch_all(&mut **tx)
            .await?;
            let data: Vec<Value> = rows
                .iter()
                .map(|r| json!({ "department": r.get::<String, _>("department"), "headcount": r.get::<i64, _>("headcount") }))
                .collect();
            Ok(json!({ "domain": "DEPARTMENT", "columns": ["department", "headcount"], "rows": data }))
        }
        _ => {
            let rows = sqlx::query(
                "SELECT invoice_no, invoice_type, party_name, grand_total, status FROM invoices ORDER BY issue_date DESC LIMIT 15",
            )
            .fetch_all(&mut **tx)
            .await?;
            let data: Vec<Value> = rows
                .iter()
                .map(|r| {
                    json!({
                        "invoice_no": r.get::<String, _>("invoice_no"),
                        "type": r.get::<String, _>("invoice_type"),
                        "party": r.get::<String, _>("party_name"),
                        "total": r.get::<Decimal, _>("grand_total").to_string(),
                        "status": r.get::<String, _>("status")
                    })
                })
                .collect();
            Ok(json!({ "domain": "FINANCE", "columns": ["invoice_no", "type", "party", "total", "status"], "rows": data }))
        }
    }
}

pub async fn get_analytics(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(q): Query<AnalyticsQuery>,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "bi.read")?;
    let domain = q.domain.unwrap_or_else(|| "FINANCE".into()).to_uppercase();
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let out = run_domain_query(&mut tx, &domain).await?;
    tx.commit().await?;
    Ok(Json(out))
}

pub async fn list_reports(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<SavedReportDto>>> {
    require_permission(&auth, "bi.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, SavedReportDto>(
        "SELECT id, name, domain, metrics, filters, schedule_cron, recipients, last_run_at, created_at FROM bi_saved_reports ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_report(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateReportReq>,
) -> ApiResult<Json<SavedReportDto>> {
    require_permission(&auth, "bi.schedule")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, SavedReportDto>(
        r#"
        INSERT INTO bi_saved_reports (tenant_id, name, domain, metrics, schedule_cron, recipients)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, name, domain, metrics, filters, schedule_cron, recipients, last_run_at, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.name.trim())
    .bind(req.domain.trim().to_uppercase())
    .bind(req.metrics.unwrap_or_else(|| json!([])))
    .bind(req.schedule_cron.as_deref())
    .bind(req.recipients.as_deref())
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn run_report(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "bi.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let report = sqlx::query_as::<_, SavedReportDto>(
        "UPDATE bi_saved_reports SET last_run_at = NOW() WHERE id = $1 RETURNING id, name, domain, metrics, filters, schedule_cron, recipients, last_run_at, created_at",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Saved report not found".into()))?;
    let result = run_domain_query(&mut tx, &report.domain).await?;
    tx.commit().await?;
    Ok(Json(json!({ "report_name": report.name, "domain": report.domain, "result": result })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/dashboards", get(list_dashboards).post(create_dashboard))
        .route("/dashboards/{id}", patch(update_dashboard))
        .route("/analytics", get(get_analytics))
        .route("/reports", get(list_reports).post(create_report))
        .route("/reports/{id}/run", post(run_report))
}
