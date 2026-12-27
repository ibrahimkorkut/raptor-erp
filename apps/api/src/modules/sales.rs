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
pub struct CustomerDto {
    pub id: Uuid,
    pub code: String,
    pub name: String,
    pub tax_number: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub city: Option<String>,
    pub segment: String,
    pub currency: String,
    pub credit_limit: Decimal,
}

#[derive(Deserialize)]
pub struct CreateCustomerReq {
    pub code: String,
    pub name: String,
    pub tax_number: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub city: Option<String>,
    pub segment: Option<String>,
    pub currency: Option<String>,
    pub credit_limit: Option<Decimal>,
}

#[derive(Serialize, FromRow)]
pub struct SalesOrderDto {
    pub id: Uuid,
    pub customer_id: Uuid,
    pub customer_name: String,
    pub warehouse_id: Option<Uuid>,
    pub doc_type: String,
    pub order_no: String,
    pub order_date: NaiveDate,
    pub status: String,
    pub delivery_status: String,
    pub currency: String,
    pub subtotal: Decimal,
    pub tax_total: Decimal,
    pub grand_total: Decimal,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct OrderLineInput {
    pub product_id: Uuid,
    pub quantity: Decimal,
    pub unit_price: Decimal,
    pub tax_rate: Option<Decimal>,
}

#[derive(Deserialize)]
pub struct CreateSalesOrderReq {
    pub customer_id: Uuid,
    pub warehouse_id: Option<Uuid>,
    pub doc_type: Option<String>,
    pub currency: Option<String>,
    pub notes: Option<String>,
    pub lines: Vec<OrderLineInput>,
}

pub async fn list_customers(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<CustomerDto>>> {
    require_permission(&auth, "sales.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, CustomerDto>(
        "SELECT id, code, name, tax_number, email, phone, city, segment, currency, credit_limit FROM customers ORDER BY name",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_customer(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateCustomerReq>,
) -> ApiResult<Json<CustomerDto>> {
    require_permission(&auth, "sales.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, CustomerDto>(
        r#"
        INSERT INTO customers (tenant_id, code, name, tax_number, email, phone, city, segment, currency, credit_limit)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id, code, name, tax_number, email, phone, city, segment, currency, credit_limit
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.code.trim().to_uppercase())
    .bind(req.name.trim())
    .bind(req.tax_number)
    .bind(req.email)
    .bind(req.phone)
    .bind(req.city.unwrap_or_else(|| "Bursa".to_string()))
    .bind(req.segment.unwrap_or_else(|| "ENTERPRISE".to_string()))
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .bind(req.credit_limit.unwrap_or_default())
    .fetch_one(&mut *tx)
    .await?;
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "customer.created", "customer", Some(&row.id.to_string()), serde_json::json!({"name": row.name}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_orders(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<SalesOrderDto>>> {
    require_permission(&auth, "sales.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, SalesOrderDto>(
        r#"
        SELECT so.id, so.customer_id, c.name AS customer_name, so.warehouse_id,
               so.doc_type, so.order_no, so.order_date, so.status, so.delivery_status,
               so.currency, so.subtotal, so.tax_total, so.grand_total, so.notes
        FROM sales_orders so
        JOIN customers c ON c.id = so.customer_id
        ORDER BY so.created_at DESC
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
    Json(req): Json<CreateSalesOrderReq>,
) -> ApiResult<Json<SalesOrderDto>> {
    require_permission(&auth, "sales.write")?;
    if req.lines.is_empty() {
        return Err(ApiError::BadRequest("At least one order line is required".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;

    let mut subtotal = Decimal::ZERO;
    let mut tax_total = Decimal::ZERO;
    let hundred = Decimal::from(100);
    for l in &req.lines {
        if l.quantity <= Decimal::ZERO || l.unit_price < Decimal::ZERO {
            return Err(ApiError::BadRequest("Line quantity must be positive and price non-negative".into()));
        }
        let line_sub = l.quantity * l.unit_price;
        let rate = l.tax_rate.unwrap_or_else(|| Decimal::from(20));
        subtotal += line_sub;
        tax_total += (line_sub * rate) / hundred;
    }
    let grand_total = (subtotal + tax_total).round_dp(2);
    let doc_type = req.doc_type.unwrap_or_else(|| "ORDER".to_string());
    let order_no = format!(
        "{}-{}",
        if doc_type == "QUOTATION" { "QT" } else { "SO" },
        &Uuid::new_v4().to_string()[..8].to_uppercase()
    );

    let warehouse_id = match req.warehouse_id {
        Some(w) => Some(w),
        None => sqlx::query_scalar("SELECT id FROM warehouses ORDER BY created_at LIMIT 1").fetch_optional(&mut *tx).await?,
    };

    let order_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO sales_orders (tenant_id, company_id, customer_id, warehouse_id, doc_type, order_no, status, currency, subtotal, tax_total, grand_total, notes, created_by)
        VALUES ($1, $2, $3, $4, $5, $6, 'DRAFT', $7, $8, $9, $10, $11, $12)
        RETURNING id
        "#,
    )
    .bind(auth.tenant_id)
    .bind(auth.company_id)
    .bind(req.customer_id)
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
        let line_total = (l.quantity * l.unit_price).round_dp(2);
        sqlx::query(
            "INSERT INTO sales_order_lines (tenant_id, sales_order_id, product_id, quantity, unit_price, tax_rate, line_total) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        )
        .bind(auth.tenant_id)
        .bind(order_id)
        .bind(l.product_id)
        .bind(l.quantity)
        .bind(l.unit_price)
        .bind(rate)
        .bind(line_total)
        .execute(&mut *tx)
        .await?;
    }

    let dto = sqlx::query_as::<_, SalesOrderDto>(
        r#"
        SELECT so.id, so.customer_id, c.name AS customer_name, so.warehouse_id,
               so.doc_type, so.order_no, so.order_date, so.status, so.delivery_status,
               so.currency, so.subtotal, so.tax_total, so.grand_total, so.notes
        FROM sales_orders so JOIN customers c ON c.id = so.customer_id
        WHERE so.id = $1
        "#,
    )
    .bind(order_id)
    .fetch_one(&mut *tx)
    .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "sales_order.created", "sales_order", Some(&order_id.to_string()), serde_json::json!({"order_no": dto.order_no, "total": dto.grand_total}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(dto))
}

pub async fn confirm_order(State(state): State<AppState>, auth: AuthContext, Path(id): Path<Uuid>) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "sales.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let updated = sqlx::query("UPDATE sales_orders SET status = 'CONFIRMED' WHERE id = $1 AND status = 'DRAFT'")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    if updated.rows_affected() == 0 {
        return Err(ApiError::NotFound("Draft sales order not found".into()));
    }
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "sales_order.confirmed", "sales_order", Some(&id.to_string()), serde_json::json!({}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    state.mq.publish("sales.order.confirmed", Some(auth.tenant_id), serde_json::json!({"order_id": id})).await;
    Ok(Json(serde_json::json!({ "ok": true, "status": "CONFIRMED" })))
}

pub async fn deliver_order(State(state): State<AppState>, auth: AuthContext, Path(id): Path<Uuid>) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "sales.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let wh_id: Option<Uuid> = sqlx::query_scalar("SELECT warehouse_id FROM sales_orders WHERE id = $1 AND status IN ('DRAFT','CONFIRMED')")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .flatten();
    let warehouse_id = wh_id.ok_or_else(|| ApiError::BadRequest("Order not deliverable or missing warehouse".into()))?;

    let lines: Vec<(Uuid, Decimal)> = sqlx::query_as("SELECT product_id, quantity FROM sales_order_lines WHERE sales_order_id = $1")
        .bind(id)
        .fetch_all(&mut *tx)
        .await?;

    for (product_id, qty) in lines {
        sqlx::query(
            r#"
            INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, qty_on_hand)
            VALUES ($1, $2, $3, 0)
            ON CONFLICT (tenant_id, warehouse_id, product_id)
            DO UPDATE SET qty_on_hand = GREATEST(0, stock_balances.qty_on_hand - $4), updated_at = NOW()
            "#,
        )
        .bind(auth.tenant_id)
        .bind(warehouse_id)
        .bind(product_id)
        .bind(qty)
        .execute(&mut *tx)
        .await?;

        sqlx::query(
            "INSERT INTO stock_movements (tenant_id, company_id, product_id, from_warehouse_id, movement_type, quantity, reference_type, reference_id, notes, created_by) VALUES ($1, $2, $3, $4, 'OUT', $5, 'SALES_ORDER', $6, 'Auto delivery dispatch', $7)",
        )
        .bind(auth.tenant_id)
        .bind(auth.company_id)
        .bind(product_id)
        .bind(warehouse_id)
        .bind(qty)
        .bind(id.to_string())
        .bind(auth.user_id)
        .execute(&mut *tx)
        .await?;
    }

    sqlx::query("UPDATE sales_orders SET status = 'DELIVERED', delivery_status = 'DELIVERED' WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "sales_order.delivered", "sales_order", Some(&id.to_string()), serde_json::json!({}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    state.mq.publish("inventory.stock.moved", Some(auth.tenant_id), serde_json::json!({"type": "OUT", "order_id": id})).await;
    Ok(Json(serde_json::json!({ "ok": true, "status": "DELIVERED" })))
}

pub async fn invoice_order(State(state): State<AppState>, auth: AuthContext, Path(id): Path<Uuid>) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "finance.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row: Option<(Uuid, String, Option<String>, String, Decimal, Decimal, Decimal, String)> = sqlx::query_as(
        r#"
        SELECT so.customer_id, c.name, c.tax_number, so.currency, so.subtotal, so.tax_total, so.grand_total, so.order_no
        FROM sales_orders so JOIN customers c ON c.id = so.customer_id
        WHERE so.id = $1 AND so.status <> 'INVOICED'
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;

    let (customer_id, party_name, party_tax, currency, subtotal, tax_total, grand_total, order_no) =
        row.ok_or_else(|| ApiError::BadRequest("Order not found or already invoiced".into()))?;

    let is_demo: bool = sqlx::query_scalar("SELECT is_demo FROM tenants WHERE id = $1").bind(auth.tenant_id).fetch_one(&mut *tx).await?;
    let invoice_no = format!("FAT-{}", &Uuid::new_v4().to_string()[..8].to_uppercase());
    let invoice_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO invoices (tenant_id, company_id, invoice_type, invoice_no, party_name, party_tax_number, customer_id, currency, subtotal, tax_total, grand_total, status, is_demo, notes)
        VALUES ($1, $2, 'SALES', $3, $4, $5, $6, $7, $8, $9, $10, 'ISSUED', $11, $12)
        RETURNING id
        "#,
    )
    .bind(auth.tenant_id)
    .bind(auth.company_id)
    .bind(&invoice_no)
    .bind(&party_name)
    .bind(&party_tax)
    .bind(customer_id)
    .bind(&currency)
    .bind(subtotal)
    .bind(tax_total)
    .bind(grand_total)
    .bind(is_demo)
    .bind(format!("Generated from {order_no}"))
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query("UPDATE sales_orders SET status = 'INVOICED' WHERE id = $1").bind(id).execute(&mut *tx).await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "finance.invoice_issued", "invoice", Some(&invoice_id.to_string()), serde_json::json!({"invoice_no": invoice_no, "grand_total": grand_total}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    state.mq.publish("finance.invoice.issued", Some(auth.tenant_id), serde_json::json!({"invoice_id": invoice_id, "invoice_no": invoice_no})).await;
    Ok(Json(serde_json::json!({ "ok": true, "invoice_id": invoice_id, "invoice_no": invoice_no })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/customers", get(list_customers).post(create_customer))
        .route("/orders", get(list_orders).post(create_order))
        .route("/orders/{id}/confirm", post(confirm_order))
        .route("/orders/{id}/deliver", post(deliver_order))
        .route("/orders/{id}/invoice", post(invoice_order))
}
