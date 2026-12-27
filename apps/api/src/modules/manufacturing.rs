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
    infrastructure::db::{begin_tenant_tx, write_audit},
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct BomDto {
    pub id: Uuid,
    pub code: String,
    pub product_id: Uuid,
    pub product_name: String,
    pub version: String,
    pub industry_profile: String,
    pub is_active: bool,
    pub component_count: i64,
}

#[derive(Serialize, FromRow)]
pub struct WorkOrderDto {
    pub id: Uuid,
    pub wo_no: String,
    pub product_id: Uuid,
    pub product_name: String,
    pub warehouse_id: Option<Uuid>,
    pub planned_qty: Decimal,
    pub completed_qty: Decimal,
    pub scrap_qty: Decimal,
    pub lot_number: Option<String>,
    pub work_center: Option<String>,
    pub status: String,
    pub due_date: Option<NaiveDate>,
}

#[derive(Deserialize)]
pub struct CreateWorkOrderReq {
    pub product_id: Uuid,
    pub bom_id: Option<Uuid>,
    pub warehouse_id: Option<Uuid>,
    pub planned_qty: Decimal,
    pub work_center: Option<String>,
    pub due_date: Option<NaiveDate>,
}

#[derive(Deserialize)]
pub struct UpdateWoStatusReq {
    pub status: String,
    pub completed_qty: Option<Decimal>,
    pub scrap_qty: Option<Decimal>,
}

pub async fn list_boms(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<BomDto>>> {
    require_permission(&auth, "manufacturing.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, BomDto>(
        r#"
        SELECT b.id, b.code, b.product_id, p.name AS product_name, b.version,
               b.industry_profile, b.is_active, COUNT(bl.id) AS component_count
        FROM boms b
        JOIN products p ON p.id = b.product_id
        LEFT JOIN bom_lines bl ON bl.bom_id = b.id
        GROUP BY b.id, p.name
        ORDER BY b.code
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn list_work_orders(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<WorkOrderDto>>> {
    require_permission(&auth, "manufacturing.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, WorkOrderDto>(
        r#"
        SELECT wo.id, wo.wo_no, wo.product_id, p.name AS product_name, wo.warehouse_id,
               wo.planned_qty, wo.completed_qty, wo.scrap_qty, wo.lot_number,
               wo.work_center, wo.status, wo.due_date
        FROM work_orders wo
        JOIN products p ON p.id = wo.product_id
        ORDER BY wo.created_at DESC
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_work_order(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateWorkOrderReq>,
) -> ApiResult<Json<WorkOrderDto>> {
    require_permission(&auth, "manufacturing.write")?;
    if req.planned_qty <= Decimal::ZERO {
        return Err(ApiError::BadRequest("Planned quantity must be positive".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let wo_no = format!("WO-{}", &Uuid::new_v4().to_string()[..8].to_uppercase());
    let lot_no = format!("LOT-{}", &Uuid::new_v4().to_string()[..6].to_uppercase());
    let wh_id = match req.warehouse_id {
        Some(w) => Some(w),
        None => sqlx::query_scalar("SELECT id FROM warehouses ORDER BY created_at LIMIT 1").fetch_optional(&mut *tx).await?,
    };
    let id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO work_orders (tenant_id, wo_no, bom_id, product_id, warehouse_id, planned_qty, lot_number, work_center, status, due_date)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PLANNED', $9)
        RETURNING id
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&wo_no)
    .bind(req.bom_id)
    .bind(req.product_id)
    .bind(wh_id)
    .bind(req.planned_qty)
    .bind(&lot_no)
    .bind(req.work_center.unwrap_or_else(|| "BOSB-LINE-01".to_string()))
    .bind(req.due_date)
    .fetch_one(&mut *tx)
    .await?;

    let dto = sqlx::query_as::<_, WorkOrderDto>(
        r#"
        SELECT wo.id, wo.wo_no, wo.product_id, p.name AS product_name, wo.warehouse_id,
               wo.planned_qty, wo.completed_qty, wo.scrap_qty, wo.lot_number,
               wo.work_center, wo.status, wo.due_date
        FROM work_orders wo JOIN products p ON p.id = wo.product_id WHERE wo.id = $1
        "#,
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "mfg.work_order_created", "work_order", Some(&id.to_string()), serde_json::json!({"wo_no": wo_no, "lot": lot_no}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    state.mq.publish("manufacturing.workorder.released", Some(auth.tenant_id), serde_json::json!({"wo_id": id, "wo_no": dto.wo_no})).await;
    Ok(Json(dto))
}

pub async fn update_work_order_status(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<UpdateWoStatusReq>,
) -> ApiResult<Json<WorkOrderDto>> {
    require_permission(&auth, "manufacturing.write")?;
    let status = req.status.to_uppercase();
    if !matches!(status.as_str(), "PLANNED" | "IN_PROGRESS" | "QC" | "COMPLETED" | "CANCELED") {
        return Err(ApiError::BadRequest("Invalid work order status".into()));
    }

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let prev: (String, Uuid, Option<Uuid>, Decimal, Option<String>) = sqlx::query_as(
        "SELECT status, product_id, warehouse_id, planned_qty, lot_number FROM work_orders WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Work order not found".into()))?;

    let completed = req.completed_qty.unwrap_or(if status == "COMPLETED" { prev.3 } else { Decimal::ZERO });
    let scrap = req.scrap_qty.unwrap_or(Decimal::ZERO);

    sqlx::query("UPDATE work_orders SET status = $1, completed_qty = $2, scrap_qty = $3 WHERE id = $4")
        .bind(&status)
        .bind(completed)
        .bind(scrap)
        .bind(id)
        .execute(&mut *tx)
        .await?;

    // Completing a work order posts finished goods into warehouse stock
    if prev.0 != "COMPLETED" && status == "COMPLETED" && completed > Decimal::ZERO {
        if let Some(wh_id) = prev.2 {
            let cost: Decimal = sqlx::query_scalar("SELECT cost_price FROM products WHERE id = $1").bind(prev.1).fetch_one(&mut *tx).await?;
            sqlx::query(
                r#"
                INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, qty_on_hand, avg_cost)
                VALUES ($1, $2, $3, $4, $5)
                ON CONFLICT (tenant_id, warehouse_id, product_id)
                DO UPDATE SET qty_on_hand = stock_balances.qty_on_hand + EXCLUDED.qty_on_hand, updated_at = NOW()
                "#,
            )
            .bind(auth.tenant_id)
            .bind(wh_id)
            .bind(prev.1)
            .bind(completed)
            .bind(cost)
            .execute(&mut *tx)
            .await?;

            sqlx::query(
                "INSERT INTO stock_movements (tenant_id, company_id, product_id, to_warehouse_id, movement_type, quantity, unit_cost, lot_number, reference_type, reference_id, notes, created_by) VALUES ($1, $2, $3, $4, 'IN', $5, $6, $7, 'WORK_ORDER', $8, 'Production completion', $9)",
            )
            .bind(auth.tenant_id)
            .bind(auth.company_id)
            .bind(prev.1)
            .bind(wh_id)
            .bind(completed)
            .bind(cost)
            .bind(prev.4)
            .bind(id.to_string())
            .bind(auth.user_id)
            .execute(&mut *tx)
            .await?;
        }
    }

    let dto = sqlx::query_as::<_, WorkOrderDto>(
        r#"
        SELECT wo.id, wo.wo_no, wo.product_id, p.name AS product_name, wo.warehouse_id,
               wo.planned_qty, wo.completed_qty, wo.scrap_qty, wo.lot_number,
               wo.work_center, wo.status, wo.due_date
        FROM work_orders wo JOIN products p ON p.id = wo.product_id WHERE wo.id = $1
        "#,
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "mfg.work_order_status", "work_order", Some(&id.to_string()), serde_json::json!({"status": status, "completed": completed}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(dto))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/boms", get(list_boms))
        .route("/work-orders", get(list_work_orders).post(create_work_order))
        .route("/work-orders/{id}/status", patch(update_work_order_status))
}
