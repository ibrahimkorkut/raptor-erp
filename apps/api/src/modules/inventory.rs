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
pub struct ProductDto {
    pub id: Uuid,
    pub category_id: Option<Uuid>,
    pub category_name: Option<String>,
    pub sku: String,
    pub barcode: Option<String>,
    pub name: String,
    pub unit: String,
    pub cost_price: Decimal,
    pub sale_price: Decimal,
    pub currency: String,
    pub min_stock: Decimal,
    pub total_on_hand: Decimal,
    pub track_lot: bool,
    pub is_active: bool,
}

#[derive(Deserialize)]
pub struct CreateProductReq {
    pub sku: String,
    pub barcode: Option<String>,
    pub name: String,
    pub unit: Option<String>,
    pub cost_price: Decimal,
    pub sale_price: Decimal,
    pub currency: Option<String>,
    pub min_stock: Option<Decimal>,
    pub track_lot: Option<bool>,
}

#[derive(Serialize, FromRow)]
pub struct StockBalanceDto {
    pub warehouse_id: Uuid,
    pub warehouse_code: String,
    pub warehouse_name: String,
    pub product_id: Uuid,
    pub sku: String,
    pub product_name: String,
    pub qty_on_hand: Decimal,
    pub qty_reserved: Decimal,
    pub avg_cost: Decimal,
}

#[derive(Serialize, FromRow)]
pub struct StockMovementDto {
    pub id: Uuid,
    pub product_sku: String,
    pub product_name: String,
    pub from_warehouse: Option<String>,
    pub to_warehouse: Option<String>,
    pub movement_type: String,
    pub quantity: Decimal,
    pub unit_cost: Decimal,
    pub lot_number: Option<String>,
    pub notes: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct TransferReq {
    pub product_id: Uuid,
    pub from_warehouse_id: Uuid,
    pub to_warehouse_id: Uuid,
    pub quantity: Decimal,
    pub lot_number: Option<String>,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct AdjustReq {
    pub product_id: Uuid,
    pub warehouse_id: Uuid,
    pub delta_qty: Decimal,
    pub unit_cost: Option<Decimal>,
    pub notes: Option<String>,
}

pub async fn list_products(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<ProductDto>>> {
    require_permission(&auth, "inventory.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ProductDto>(
        r#"
        SELECT p.id, p.category_id, c.name AS category_name, p.sku, p.barcode, p.name,
               p.unit, p.cost_price, p.sale_price, p.currency, p.min_stock,
               COALESCE(SUM(sb.qty_on_hand), 0) AS total_on_hand,
               p.track_lot, p.is_active
        FROM products p
        LEFT JOIN product_categories c ON c.id = p.category_id
        LEFT JOIN stock_balances sb ON sb.product_id = p.id
        GROUP BY p.id, c.name
        ORDER BY p.sku
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn get_by_barcode(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(code): Path<String>,
) -> ApiResult<Json<ProductDto>> {
    require_permission(&auth, "inventory.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ProductDto>(
        r#"
        SELECT p.id, p.category_id, c.name AS category_name, p.sku, p.barcode, p.name,
               p.unit, p.cost_price, p.sale_price, p.currency, p.min_stock,
               COALESCE(SUM(sb.qty_on_hand), 0) AS total_on_hand,
               p.track_lot, p.is_active
        FROM products p
        LEFT JOIN product_categories c ON c.id = p.category_id
        LEFT JOIN stock_balances sb ON sb.product_id = p.id
        WHERE p.barcode = $1 OR p.sku = $1
        GROUP BY p.id, c.name
        LIMIT 1
        "#,
    )
    .bind(code.trim())
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Product not found for barcode/SKU".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn create_product(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateProductReq>,
) -> ApiResult<Json<ProductDto>> {
    require_permission(&auth, "inventory.write")?;
    if req.sku.trim().is_empty() || req.name.trim().is_empty() {
        return Err(ApiError::BadRequest("SKU and product name are required".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO products (tenant_id, sku, barcode, name, unit, cost_price, sale_price, currency, min_stock, track_lot)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.sku.trim().to_uppercase())
    .bind(req.barcode.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(req.name.trim())
    .bind(req.unit.unwrap_or_else(|| "PCS".to_string()))
    .bind(req.cost_price)
    .bind(req.sale_price)
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .bind(req.min_stock.unwrap_or_else(|| Decimal::from(10)))
    .bind(req.track_lot.unwrap_or(false))
    .fetch_one(&mut *tx)
    .await?;

    let row = sqlx::query_as::<_, ProductDto>(
        r#"
        SELECT p.id, p.category_id, NULL::text AS category_name, p.sku, p.barcode, p.name,
               p.unit, p.cost_price, p.sale_price, p.currency, p.min_stock,
               0::numeric AS total_on_hand, p.track_lot, p.is_active
        FROM products p WHERE p.id = $1
        "#,
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "product.created", "product", Some(&id.to_string()), serde_json::json!({"sku": row.sku}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_stock(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<StockBalanceDto>>> {
    require_permission(&auth, "inventory.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, StockBalanceDto>(
        r#"
        SELECT w.id AS warehouse_id, w.code AS warehouse_code, w.name AS warehouse_name,
               p.id AS product_id, p.sku, p.name AS product_name,
               sb.qty_on_hand, sb.qty_reserved, sb.avg_cost
        FROM stock_balances sb
        JOIN warehouses w ON w.id = sb.warehouse_id
        JOIN products p ON p.id = sb.product_id
        ORDER BY w.code, p.sku
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn transfer_stock(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<TransferReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "inventory.write")?;
    if req.from_warehouse_id == req.to_warehouse_id {
        return Err(ApiError::BadRequest("Source and destination warehouses must differ".into()));
    }
    if req.quantity <= Decimal::ZERO {
        return Err(ApiError::BadRequest("Transfer quantity must be positive".into()));
    }

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;

    let from_bal: Option<(Decimal, Decimal)> = sqlx::query_as(
        "SELECT qty_on_hand, avg_cost FROM stock_balances WHERE warehouse_id = $1 AND product_id = $2 FOR UPDATE",
    )
    .bind(req.from_warehouse_id)
    .bind(req.product_id)
    .fetch_optional(&mut *tx)
    .await?;

    let (on_hand, avg_cost) = from_bal.ok_or_else(|| ApiError::BadRequest("Insufficient stock in source warehouse".into()))?;
    if on_hand < req.quantity {
        return Err(ApiError::BadRequest(format!("Insufficient stock: available {on_hand}, requested {}", req.quantity)));
    }

    sqlx::query("UPDATE stock_balances SET qty_on_hand = qty_on_hand - $1, updated_at = NOW() WHERE warehouse_id = $2 AND product_id = $3")
        .bind(req.quantity)
        .bind(req.from_warehouse_id)
        .bind(req.product_id)
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        r#"
        INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, qty_on_hand, avg_cost)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (tenant_id, warehouse_id, product_id)
        DO UPDATE SET qty_on_hand = stock_balances.qty_on_hand + EXCLUDED.qty_on_hand, updated_at = NOW()
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.to_warehouse_id)
    .bind(req.product_id)
    .bind(req.quantity)
    .bind(avg_cost)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO stock_movements (tenant_id, company_id, product_id, from_warehouse_id, to_warehouse_id, movement_type, quantity, unit_cost, lot_number, notes, created_by)
        VALUES ($1, $2, $3, $4, $5, 'TRANSFER', $6, $7, $8, $9, $10)
        "#,
    )
    .bind(auth.tenant_id)
    .bind(auth.company_id)
    .bind(req.product_id)
    .bind(req.from_warehouse_id)
    .bind(req.to_warehouse_id)
    .bind(req.quantity)
    .bind(avg_cost)
    .bind(req.lot_number)
    .bind(req.notes)
    .bind(auth.user_id)
    .execute(&mut *tx)
    .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "inventory.transfer", "stock", Some(&req.product_id.to_string()), serde_json::json!({"qty": req.quantity}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;

    state
        .mq
        .publish(
            "inventory.stock.moved",
            Some(auth.tenant_id),
            serde_json::json!({ "type": "TRANSFER", "product_id": req.product_id, "qty": req.quantity }),
        )
        .await;

    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn adjust_stock(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<AdjustReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "inventory.write")?;
    if req.delta_qty == Decimal::ZERO {
        return Err(ApiError::BadRequest("Adjustment quantity cannot be zero".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let unit_cost = match req.unit_cost {
        Some(c) => c,
        None => sqlx::query_scalar::<_, Decimal>("SELECT cost_price FROM products WHERE id = $1")
            .bind(req.product_id)
            .fetch_one(&mut *tx)
            .await?,
    };

    sqlx::query(
        r#"
        INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, qty_on_hand, avg_cost)
        VALUES ($1, $2, $3, GREATEST(0, $4), $5)
        ON CONFLICT (tenant_id, warehouse_id, product_id)
        DO UPDATE SET qty_on_hand = GREATEST(0, stock_balances.qty_on_hand + $4), avg_cost = $5, updated_at = NOW()
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.warehouse_id)
    .bind(req.product_id)
    .bind(req.delta_qty)
    .bind(unit_cost)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO stock_movements (tenant_id, company_id, product_id, to_warehouse_id, movement_type, quantity, unit_cost, notes, created_by)
        VALUES ($1, $2, $3, $4, 'ADJUSTMENT', $5, $6, $7, $8)
        "#,
    )
    .bind(auth.tenant_id)
    .bind(auth.company_id)
    .bind(req.product_id)
    .bind(req.warehouse_id)
    .bind(req.delta_qty)
    .bind(unit_cost)
    .bind(req.notes)
    .bind(auth.user_id)
    .execute(&mut *tx)
    .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "inventory.adjusted", "stock", Some(&req.product_id.to_string()), serde_json::json!({"delta": req.delta_qty}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;

    state
        .mq
        .publish("inventory.stock.moved", Some(auth.tenant_id), serde_json::json!({ "type": "ADJUSTMENT", "product_id": req.product_id, "delta": req.delta_qty }))
        .await;

    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn list_movements(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<StockMovementDto>>> {
    require_permission(&auth, "inventory.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, StockMovementDto>(
        r#"
        SELECT sm.id, p.sku AS product_sku, p.name AS product_name,
               fw.code AS from_warehouse, tw.code AS to_warehouse,
               sm.movement_type, sm.quantity, sm.unit_cost, sm.lot_number, sm.notes, sm.created_at
        FROM stock_movements sm
        JOIN products p ON p.id = sm.product_id
        LEFT JOIN warehouses fw ON fw.id = sm.from_warehouse_id
        LEFT JOIN warehouses tw ON tw.id = sm.to_warehouse_id
        ORDER BY sm.created_at DESC
        LIMIT 100
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/products", get(list_products).post(create_product))
        .route("/products/barcode/{code}", get(get_by_barcode))
        .route("/stock", get(list_stock))
        .route("/transfers", post(transfer_stock))
        .route("/adjustments", post(adjust_stock))
        .route("/movements", get(list_movements))
}
