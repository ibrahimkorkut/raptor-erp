use axum::{
    extract::{Path, State},
    routing::{get, post},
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
pub struct SupplierDto {
    pub id: Uuid,
    pub code: String,
    pub name: String,
    pub tax_number: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub city: Option<String>,
    pub currency: String,
    pub payment_terms_days: i32,
}

#[derive(Deserialize)]
pub struct CreateSupplierReq {
    pub code: String,
    pub name: String,
    pub tax_number: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub city: Option<String>,
    pub currency: Option<String>,
    pub payment_terms_days: Option<i32>,
}

#[derive(Serialize, FromRow)]
pub struct PurchaseOrderDto {
    pub id: Uuid,
    pub supplier_id: Uuid,
    pub supplier_name: String,
    pub warehouse_id: Option<Uuid>,
    pub doc_type: String,
    pub order_no: String,
    pub order_date: NaiveDate,
    pub status: String,
    pub receipt_status: String,
    pub currency: String,
    pub subtotal: Decimal,
    pub tax_total: Decimal,
    pub grand_total: Decimal,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct PoLineInput {
    pub product_id: Uuid,
    pub quantity: Decimal,
    pub unit_cost: Decimal,
    pub tax_rate: Option<Decimal>,
}

#[derive(Deserialize)]
pub struct CreatePoReq {
    pub supplier_id: Uuid,
    pub warehouse_id: Option<Uuid>,
    pub doc_type: Option<String>,
    pub currency: Option<String>,
    pub notes: Option<String>,
    pub lines: Vec<PoLineInput>,
}

pub async fn list_suppliers(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<SupplierDto>>> {
    require_permission(&auth, "purchasing.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, SupplierDto>(
        "SELECT id, code, name, tax_number, email, phone, city, currency, payment_terms_days FROM suppliers ORDER BY name",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_supplier(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateSupplierReq>,
) -> ApiResult<Json<SupplierDto>> {
    require_permission(&auth, "purchasing.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, SupplierDto>(
        r#"
        INSERT INTO suppliers (tenant_id, code, name, tax_number, email, phone, city, currency, payment_terms_days)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id, code, name, tax_number, email, phone, city, currency, payment_terms_days
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.code.trim().to_uppercase())
    .bind(req.name.trim())
    .bind(req.tax_number)
    .bind(req.email)
    .bind(req.phone)
    .bind(req.city.unwrap_or_else(|| "Bursa".to_string()))
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .bind(req.payment_terms_days.unwrap_or(30))
    .fetch_one(&mut *tx)
    .await?;
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "supplier.created", "supplier", Some(&row.id.to_string()), serde_json::json!({"name": row.name}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_orders(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<PurchaseOrderDto>>> {
    require_permission(&auth, "purchasing.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, PurchaseOrderDto>(
        r#"
        SELECT po.id, po.supplier_id, s.name AS supplier_name, po.warehouse_id,
               po.doc_type, po.order_no, po.order_date, po.status, po.receipt_status,
               po.currency, po.subtotal, po.tax_total, po.grand_total, po.notes
        FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id
        ORDER BY po.created_at DESC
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
    Json(req): Json<CreatePoReq>,
) -> ApiResult<Json<PurchaseOrderDto>> {
    require_permission(&auth, "purchasing.write")?;
    if req.lines.is_empty() {
        return Err(ApiError::BadRequest("At least one line is required".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let mut subtotal = Decimal::ZERO;
    let mut tax_total = Decimal::ZERO;
    let hundred = Decimal::from(100);
    for l in &req.lines {
        let line_sub = l.quantity * l.unit_cost;
        let rate = l.tax_rate.unwrap_or_else(|| Decimal::from(20));
        subtotal += line_sub;
        tax_total += (line_sub * rate) / hundred;
    }
    let grand_total = (subtotal + tax_total).round_dp(2);
    let doc_type = req.doc_type.unwrap_or_else(|| "ORDER".to_string());
    let order_no = format!("{}-{}", if doc_type == "REQUEST" { "PR" } else { "PO" }, &Uuid::new_v4().to_string()[..8].to_uppercase());
    let warehouse_id = match req.warehouse_id {
        Some(w) => Some(w),
        None => sqlx::query_scalar("SELECT id FROM warehouses ORDER BY created_at LIMIT 1").fetch_optional(&mut *tx).await?,
    };

    let order_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO purchase_orders (tenant_id, company_id, supplier_id, warehouse_id, doc_type, order_no, status, currency, subtotal, tax_total, grand_total, notes, created_by)
        VALUES ($1, $2, $3, $4, $5, $6, 'DRAFT', $7, $8, $9, $10, $11, $12)
        RETURNING id
        "#,
    )
    .bind(auth.tenant_id)
    .bind(auth.company_id)
    .bind(req.supplier_id)
    .bind(warehouse_id)
    .bind(&doc_type)
    .bind(&order_no)
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .bind(subtotal.round_dp(2))
    .bind(tax_total.round_dp(2))
    .bind(grand_total)
    .bind(req.notes)
    .bind(auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    for l in req.lines {
        let rate = l.tax_rate.unwrap_or_else(|| Decimal::from(20));
        sqlx::query(
            "INSERT INTO purchase_order_lines (tenant_id, purchase_order_id, product_id, quantity, unit_cost, tax_rate, line_total) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        )
        .bind(auth.tenant_id)
        .bind(order_id)
        .bind(l.product_id)
        .bind(l.quantity)
        .bind(l.unit_cost)
        .bind(rate)
        .bind((l.quantity * l.unit_cost).round_dp(2))
        .execute(&mut *tx)
        .await?;
    }

    let dto = sqlx::query_as::<_, PurchaseOrderDto>(
        r#"
        SELECT po.id, po.supplier_id, s.name AS supplier_name, po.warehouse_id,
               po.doc_type, po.order_no, po.order_date, po.status, po.receipt_status,
               po.currency, po.subtotal, po.tax_total, po.grand_total, po.notes
        FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id WHERE po.id = $1
        "#,
    )
    .bind(order_id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(dto))
}

pub async fn receive_order(State(state): State<AppState>, auth: AuthContext, Path(id): Path<Uuid>) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "purchasing.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let wh_id: Option<Uuid> = sqlx::query_scalar("SELECT warehouse_id FROM purchase_orders WHERE id = $1 AND status IN ('DRAFT','APPROVED')")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .flatten();
    let warehouse_id = wh_id.ok_or_else(|| ApiError::BadRequest("Purchase order not receivable".into()))?;

    let lines: Vec<(Uuid, Decimal, Decimal)> = sqlx::query_as("SELECT product_id, quantity, unit_cost FROM purchase_order_lines WHERE purchase_order_id = $1")
        .bind(id)
        .fetch_all(&mut *tx)
        .await?;

    for (product_id, qty, unit_cost) in lines {
        sqlx::query(
            r#"
            INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, qty_on_hand, avg_cost)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (tenant_id, warehouse_id, product_id)
            DO UPDATE SET
                avg_cost = CASE
                    WHEN (stock_balances.qty_on_hand + EXCLUDED.qty_on_hand) > 0
                    THEN ROUND(((stock_balances.qty_on_hand * stock_balances.avg_cost) + (EXCLUDED.qty_on_hand * EXCLUDED.avg_cost)) / (stock_balances.qty_on_hand + EXCLUDED.qty_on_hand), 2)
                    ELSE EXCLUDED.avg_cost
                END,
                qty_on_hand = stock_balances.qty_on_hand + EXCLUDED.qty_on_hand,
                updated_at = NOW()
            "#,
        )
        .bind(auth.tenant_id)
        .bind(warehouse_id)
        .bind(product_id)
        .bind(qty)
        .bind(unit_cost)
        .execute(&mut *tx)
        .await?;

        sqlx::query(
            "INSERT INTO stock_movements (tenant_id, company_id, product_id, to_warehouse_id, movement_type, quantity, unit_cost, reference_type, reference_id, notes, created_by) VALUES ($1, $2, $3, $4, 'IN', $5, $6, 'PURCHASE_ORDER', $7, 'Goods receipt', $8)",
        )
        .bind(auth.tenant_id)
        .bind(auth.company_id)
        .bind(product_id)
        .bind(warehouse_id)
        .bind(qty)
        .bind(unit_cost)
        .bind(id.to_string())
        .bind(auth.user_id)
        .execute(&mut *tx)
        .await?;
    }

    sqlx::query("UPDATE purchase_orders SET status = 'RECEIVED', receipt_status = 'RECEIVED' WHERE id = $1").bind(id).execute(&mut *tx).await?;
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "purchase_order.received", "purchase_order", Some(&id.to_string()), serde_json::json!({}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    state.mq.publish("inventory.stock.moved", Some(auth.tenant_id), serde_json::json!({"type": "IN", "po_id": id})).await;
    Ok(Json(serde_json::json!({ "ok": true, "status": "RECEIVED" })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/suppliers", get(list_suppliers).post(create_supplier))
        .route("/orders", get(list_orders).post(create_order))
        .route("/orders/{id}/receive", post(receive_order))
}
