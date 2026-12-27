use axum::{
    extract::{Path, State},
    routing::{get, patch},
    Json, Router,
};
use chrono::NaiveDate;
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    error::{ApiError, ApiResult},
    infrastructure::db::begin_tenant_tx,
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct RepairOrderDto {
    pub id: Uuid,
    pub rma_no: String,
    pub customer_name: String,
    pub product_name: String,
    pub issue_desc: String,
    pub warranty: bool,
    pub parts_cost: Decimal,
    pub labor_cost: Decimal,
    pub status: String,
}

#[derive(Deserialize)]
pub struct CreateRepairReq {
    pub customer_name: String,
    pub product_name: String,
    pub issue_desc: String,
    pub warranty: Option<bool>,
    pub parts_cost: Option<Decimal>,
    pub labor_cost: Option<Decimal>,
}

#[derive(Deserialize)]
pub struct RepairStatusReq {
    pub status: String,
}

#[derive(Serialize, FromRow)]
pub struct SubcontractDto {
    pub id: Uuid,
    pub order_no: String,
    pub subcontractor_name: String,
    pub product_name: String,
    pub process_type: String,
    pub qty_sent: Decimal,
    pub qty_received: Decimal,
    pub unit_fee: Decimal,
    pub status: String,
    pub due_date: Option<NaiveDate>,
}

#[derive(Deserialize)]
pub struct CreateSubcontractReq {
    pub subcontractor_name: String,
    pub product_name: String,
    pub process_type: String,
    pub qty_sent: Decimal,
    pub unit_fee: Decimal,
    pub due_date: Option<NaiveDate>,
}

pub async fn list_repairs(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<RepairOrderDto>>> {
    require_permission(&auth, "repairs.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, RepairOrderDto>(
        "SELECT id, rma_no, customer_name, product_name, issue_desc, warranty, parts_cost, labor_cost, status FROM repair_orders ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_repair(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateRepairReq>,
) -> ApiResult<Json<RepairOrderDto>> {
    require_permission(&auth, "repairs.write")?;
    let rma_no = format!("RMA-{}", &Uuid::new_v4().to_string()[..6].to_uppercase());
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, RepairOrderDto>(
        r#"
        INSERT INTO repair_orders (tenant_id, rma_no, customer_name, product_name, issue_desc, warranty, parts_cost, labor_cost)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, rma_no, customer_name, product_name, issue_desc, warranty, parts_cost, labor_cost, status
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&rma_no)
    .bind(req.customer_name.trim())
    .bind(req.product_name.trim())
    .bind(req.issue_desc.trim())
    .bind(req.warranty.unwrap_or(true))
    .bind(req.parts_cost.unwrap_or(Decimal::ZERO))
    .bind(req.labor_cost.unwrap_or(Decimal::ZERO))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_repair_status(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<RepairStatusReq>,
) -> ApiResult<Json<RepairOrderDto>> {
    require_permission(&auth, "repairs.write")?;
    let status = req.status.to_uppercase();
    if !matches!(status.as_str(), "DRAFT" | "CONFIRMED" | "UNDER_REPAIR" | "REPAIRED") {
        return Err(ApiError::BadRequest("Invalid repair status".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, RepairOrderDto>(
        r#"
        UPDATE repair_orders SET status = $1 WHERE id = $2
        RETURNING id, rma_no, customer_name, product_name, issue_desc, warranty, parts_cost, labor_cost, status
        "#,
    )
    .bind(&status)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Repair order not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_subcontracting(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<SubcontractDto>>> {
    require_permission(&auth, "repairs.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, SubcontractDto>(
        "SELECT id, order_no, subcontractor_name, product_name, process_type, qty_sent, qty_received, unit_fee, status, due_date FROM subcontract_orders ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_subcontract(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateSubcontractReq>,
) -> ApiResult<Json<SubcontractDto>> {
    require_permission(&auth, "repairs.write")?;
    let order_no = format!("FSN-{}", &Uuid::new_v4().to_string()[..6].to_uppercase());
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, SubcontractDto>(
        r#"
        INSERT INTO subcontract_orders (tenant_id, order_no, subcontractor_name, product_name, process_type, qty_sent, unit_fee, due_date)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, order_no, subcontractor_name, product_name, process_type, qty_sent, qty_received, unit_fee, status, due_date
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&order_no)
    .bind(req.subcontractor_name.trim())
    .bind(req.product_name.trim())
    .bind(req.process_type.trim())
    .bind(req.qty_sent)
    .bind(req.unit_fee)
    .bind(req.due_date)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn receive_subcontract(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<SubcontractDto>> {
    require_permission(&auth, "repairs.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, SubcontractDto>(
        r#"
        UPDATE subcontract_orders SET qty_received = qty_sent, status = 'RECEIVED' WHERE id = $1
        RETURNING id, order_no, subcontractor_name, product_name, process_type, qty_sent, qty_received, unit_fee, status, due_date
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Subcontract order not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/orders", get(list_repairs).post(create_repair))
        .route("/orders/{id}/status", patch(update_repair_status))
        .route("/subcontracting", get(list_subcontracting).post(create_subcontract))
        .route("/subcontracting/{id}/receive", patch(receive_subcontract))
}
