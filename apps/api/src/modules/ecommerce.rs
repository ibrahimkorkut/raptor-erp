use axum::{
    extract::State,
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
    infrastructure::db::begin_tenant_tx,
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct CatalogItemDto {
    pub id: Uuid,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub sale_price: Decimal,
    pub currency: String,
    pub total_on_hand: Decimal,
}

#[derive(Deserialize)]
pub struct CheckoutItemReq {
    pub product_id: Uuid,
    pub quantity: Decimal,
    pub unit_price: Decimal,
}

#[derive(Deserialize)]
pub struct CheckoutReq {
    pub customer_name: Option<String>,
    pub promo_code: Option<String>,
    pub items: Vec<CheckoutItemReq>,
}

#[derive(Serialize, FromRow)]
pub struct PortalOrderDto {
    pub id: Uuid,
    pub order_no: String,
    pub status: String,
    pub order_date: NaiveDate,
    pub grand_total: Decimal,
    pub currency: String,
}

#[derive(Serialize, FromRow)]
pub struct PortalInvoiceDto {
    pub id: Uuid,
    pub invoice_no: String,
    pub status: String,
    pub issue_date: NaiveDate,
    pub grand_total: Decimal,
    pub currency: String,
}

#[derive(Serialize, FromRow)]
pub struct PortalTicketDto {
    pub id: Uuid,
    pub ticket_no: String,
    pub subject: String,
    pub stage: String,
    pub priority: String,
}

#[derive(Serialize)]
pub struct PortalDto {
    pub orders: Vec<PortalOrderDto>,
    pub invoices: Vec<PortalInvoiceDto>,
    pub tickets: Vec<PortalTicketDto>,
}

pub async fn get_catalog(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<CatalogItemDto>>> {
    require_permission(&auth, "ecommerce.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, CatalogItemDto>(
        r#"
        SELECT p.id, p.sku, p.name, p.unit, p.sale_price, p.currency,
               COALESCE(SUM(sb.qty_on_hand), 0) AS total_on_hand
        FROM products p
        LEFT JOIN stock_balances sb ON sb.product_id = p.id
        WHERE p.is_active = TRUE
        GROUP BY p.id
        ORDER BY p.sku
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn checkout(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CheckoutReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "ecommerce.write")?;
    if req.items.is_empty() {
        return Err(ApiError::BadRequest("Cart cannot be empty".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let mut subtotal = Decimal::ZERO;
    for it in &req.items {
        subtotal += it.quantity * it.unit_price;
    }

    let mut discount_pct = Decimal::ZERO;
    if let Some(code) = req.promo_code.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let code_up = code.to_uppercase();
        if let Some((lid, dpct)) = sqlx::query_as::<_, (Uuid, Decimal)>(
            "SELECT id, discount_pct FROM loyalty_programs WHERE UPPER(code) = $1 AND active = TRUE",
        )
        .bind(&code_up)
        .fetch_optional(&mut *tx)
        .await?
        {
            discount_pct = dpct;
            sqlx::query("UPDATE loyalty_programs SET usage_count = usage_count + 1 WHERE id = $1")
                .bind(lid)
                .execute(&mut *tx)
                .await?;
        }
    }

    let discounted = subtotal * (Decimal::from(100) - discount_pct) / Decimal::from(100);
    let tax = discounted * Decimal::from(20) / Decimal::from(100);
    let grand = discounted + tax;

    let customer_id: Option<Uuid> = sqlx::query_scalar("SELECT id FROM customers ORDER BY created_at ASC LIMIT 1")
        .fetch_optional(&mut *tx)
        .await?;
    let order_no = format!("B2B-{}", &Uuid::new_v4().to_string()[..6].to_uppercase());

    if let Some(cid) = customer_id {
        sqlx::query(
            r#"
            INSERT INTO sales_orders (tenant_id, customer_id, doc_type, order_no, status, currency, subtotal, tax_total, grand_total)
            VALUES ($1, $2, 'ORDER', $3, 'CONFIRMED', 'TRY', $4, $5, $6)
            "#,
        )
        .bind(auth.tenant_id)
        .bind(cid)
        .bind(&order_no)
        .bind(discounted)
        .bind(tax)
        .bind(grand)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(Json(serde_json::json!({
        "ok": true,
        "order_no": order_no,
        "customer_name": req.customer_name.unwrap_or_else(|| "B2B Bayi Müşteri".to_string()),
        "discount_pct": discount_pct,
        "grand_total": grand
    })))
}

pub async fn get_portal(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<PortalDto>> {
    require_permission(&auth, "ecommerce.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let orders = sqlx::query_as::<_, PortalOrderDto>(
        "SELECT id, order_no, status, order_date, grand_total, currency FROM sales_orders ORDER BY created_at DESC LIMIT 10",
    )
    .fetch_all(&mut *tx)
    .await?;
    let invoices = sqlx::query_as::<_, PortalInvoiceDto>(
        "SELECT id, invoice_no, status, issue_date, grand_total, currency FROM invoices ORDER BY created_at DESC LIMIT 10",
    )
    .fetch_all(&mut *tx)
    .await?;
    let tickets = sqlx::query_as::<_, PortalTicketDto>(
        "SELECT id, ticket_no, subject, stage, priority FROM helpdesk_tickets ORDER BY created_at DESC LIMIT 10",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(PortalDto { orders, invoices, tickets }))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/catalog", get(get_catalog))
        .route("/checkout", post(checkout))
        .route("/portal", get(get_portal))
}
