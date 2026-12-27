use axum::{
    extract::{Path, State},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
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
pub struct PosSessionDto {
    pub id: Uuid,
    pub warehouse_id: Option<Uuid>,
    pub opened_at: DateTime<Utc>,
    pub closed_at: Option<DateTime<Utc>>,
    pub opening_cash: Decimal,
    pub closing_cash: Option<Decimal>,
    pub status: String,
}

#[derive(Deserialize)]
pub struct OpenSessionReq {
    pub warehouse_id: Option<Uuid>,
    pub opening_cash: Option<Decimal>,
}

#[derive(Deserialize)]
pub struct CloseSessionReq {
    pub closing_cash: Decimal,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct PosCartItem {
    pub product_id: Option<Uuid>,
    pub sku: String,
    pub name: String,
    pub qty: Decimal,
    pub unit_price: Decimal,
}

#[derive(Serialize, FromRow)]
pub struct PosOrderDto {
    pub id: Uuid,
    pub order_no: String,
    pub customer_name: String,
    pub payment_method: String,
    pub subtotal: Decimal,
    pub tax_total: Decimal,
    pub grand_total: Decimal,
    pub cash_received: Decimal,
    pub change_due: Decimal,
    pub items: serde_json::Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreatePosOrderReq {
    pub session_id: Option<Uuid>,
    pub customer_name: Option<String>,
    pub payment_method: String,
    pub discount_pct: Option<Decimal>,
    pub cash_received: Option<Decimal>,
    pub items: Vec<PosCartItem>,
}

/// Computes subtotal, 20% VAT, grand total, and change due safely.
pub fn compute_pos_totals(
    lines: &[(Decimal, Decimal)],
    discount_pct: Decimal,
    cash_received: Decimal,
) -> Result<(Decimal, Decimal, Decimal, Decimal), String> {
    if lines.is_empty() {
        return Err("POS cart cannot be empty".into());
    }
    let disc = discount_pct.clamp(Decimal::ZERO, Decimal::from(90));
    let mut raw_sub = Decimal::ZERO;
    for (qty, price) in lines {
        if *qty <= Decimal::ZERO || *price < Decimal::ZERO {
            return Err("Invalid quantity or unit price".into());
        }
        raw_sub += *qty * *price;
    }
    let hundred = Decimal::from(100);
    let subtotal = (raw_sub * (hundred - disc) / hundred).round_dp(2);
    let tax_total = (subtotal * Decimal::from(20) / hundred).round_dp(2);
    let grand_total = (subtotal + tax_total).round_dp(2);
    let change_due = if cash_received > grand_total {
        (cash_received - grand_total).round_dp(2)
    } else {
        Decimal::ZERO
    };
    Ok((subtotal, tax_total, grand_total, change_due))
}

pub async fn list_sessions(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<PosSessionDto>>> {
    require_permission(&auth, "pos.use")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, PosSessionDto>(
        "SELECT id, warehouse_id, opened_at, closed_at, opening_cash, closing_cash, status FROM pos_sessions ORDER BY opened_at DESC LIMIT 20",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn open_session(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<OpenSessionReq>,
) -> ApiResult<Json<PosSessionDto>> {
    require_permission(&auth, "pos.use")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let wh_id = match req.warehouse_id {
        Some(w) => Some(w),
        None => sqlx::query_scalar("SELECT id FROM warehouses ORDER BY created_at LIMIT 1").fetch_optional(&mut *tx).await?,
    };
    let row = sqlx::query_as::<_, PosSessionDto>(
        r#"
        INSERT INTO pos_sessions (tenant_id, warehouse_id, opened_by, opening_cash, status)
        VALUES ($1, $2, $3, $4, 'OPEN')
        RETURNING id, warehouse_id, opened_at, closed_at, opening_cash, closing_cash, status
        "#,
    )
    .bind(auth.tenant_id)
    .bind(wh_id)
    .bind(auth.user_id)
    .bind(req.opening_cash.unwrap_or_default())
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn close_session(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<CloseSessionReq>,
) -> ApiResult<Json<PosSessionDto>> {
    require_permission(&auth, "pos.use")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, PosSessionDto>(
        r#"
        UPDATE pos_sessions SET status = 'CLOSED', closed_at = NOW(), closing_cash = $1
        WHERE id = $2
        RETURNING id, warehouse_id, opened_at, closed_at, opening_cash, closing_cash, status
        "#,
    )
    .bind(req.closing_cash)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("POS session not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_orders(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<PosOrderDto>>> {
    require_permission(&auth, "pos.use")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, PosOrderDto>(
        r#"
        SELECT id, order_no, customer_name, payment_method, subtotal, tax_total,
               grand_total, cash_received, change_due, items, created_at
        FROM pos_orders ORDER BY created_at DESC LIMIT 50
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_order(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreatePosOrderReq>,
) -> ApiResult<Json<PosOrderDto>> {
    require_permission(&auth, "pos.use")?;
    let pairs: Vec<(Decimal, Decimal)> = req.items.iter().map(|i| (i.qty, i.unit_price)).collect();
    let cash_in = req.cash_received.unwrap_or_default();
    let (subtotal, tax_total, grand_total, change_due) =
        compute_pos_totals(&pairs, req.discount_pct.unwrap_or_default(), cash_in)
            .map_err(ApiError::BadRequest)?;

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let order_no = format!("POS-{}", &Uuid::new_v4().to_string()[..8].to_uppercase());
    let customer = req.customer_name.unwrap_or_else(|| "Perakende Müşteri".to_string());
    let method = req.payment_method.to_uppercase();
    let items_json = serde_json::to_value(&req.items).unwrap_or_else(|_| serde_json::json!([]));

    let wh_id: Option<Uuid> = sqlx::query_scalar("SELECT id FROM warehouses ORDER BY created_at LIMIT 1")
        .fetch_optional(&mut *tx)
        .await?;

    for item in &req.items {
        if let (Some(pid), Some(wid)) = (item.product_id, wh_id) {
            sqlx::query(
                "UPDATE stock_balances SET qty_on_hand = GREATEST(0, qty_on_hand - $1), updated_at = NOW() WHERE warehouse_id = $2 AND product_id = $3",
            )
            .bind(item.qty)
            .bind(wid)
            .bind(pid)
            .execute(&mut *tx)
            .await?;
        }
    }

    let row = sqlx::query_as::<_, PosOrderDto>(
        r#"
        INSERT INTO pos_orders (tenant_id, session_id, order_no, customer_name, payment_method, subtotal, tax_total, grand_total, cash_received, change_due, items)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING id, order_no, customer_name, payment_method, subtotal, tax_total, grand_total, cash_received, change_due, items, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.session_id)
    .bind(&order_no)
    .bind(&customer)
    .bind(&method)
    .bind(subtotal)
    .bind(tax_total)
    .bind(grand_total)
    .bind(cash_in.max(grand_total))
    .bind(change_due)
    .bind(items_json)
    .fetch_one(&mut *tx)
    .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "pos.order_paid", "pos_order", Some(&row.id.to_string()), serde_json::json!({"order_no": order_no, "total": grand_total}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    state.mq.publish("pos.order.paid", Some(auth.tenant_id), serde_json::json!({"order_no": order_no, "grand_total": grand_total})).await;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/sessions", get(list_sessions).post(open_session))
        .route("/sessions/{id}/close", post(close_session))
        .route("/orders", get(list_orders).post(create_order))
}
