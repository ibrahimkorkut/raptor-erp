use axum::{
    extract::{Query, State},
    http::{header, HeaderMap},
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};

use crate::{
    error::ApiResult,
    infrastructure::db::begin_tenant_tx,
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Deserialize)]
pub struct ExportQuery {
    pub r#type: Option<String>,
}

#[derive(Serialize)]
pub struct ReportSummary {
    pub total_sales: Decimal,
    pub total_purchases: Decimal,
    pub gross_margin: Decimal,
    pub inventory_value: Decimal,
    pub customer_count: i64,
    pub supplier_count: i64,
    pub employee_count: i64,
    pub open_opportunities_value: Decimal,
}

pub async fn summary(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<ReportSummary>> {
    require_permission(&auth, "reports.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let total_sales: Decimal = sqlx::query_scalar("SELECT COALESCE(SUM(grand_total),0) FROM invoices WHERE invoice_type='SALES' AND status <> 'CANCELED'").fetch_one(&mut *tx).await?;
    let total_purchases: Decimal = sqlx::query_scalar("SELECT COALESCE(SUM(grand_total),0) FROM invoices WHERE invoice_type='PURCHASE' AND status <> 'CANCELED'").fetch_one(&mut *tx).await?;
    let inventory_value: Decimal = sqlx::query_scalar("SELECT COALESCE(SUM(qty_on_hand * avg_cost),0) FROM stock_balances").fetch_one(&mut *tx).await?;
    let customer_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM customers").fetch_one(&mut *tx).await?;
    let supplier_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM suppliers").fetch_one(&mut *tx).await?;
    let employee_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM employees WHERE status='ACTIVE'").fetch_one(&mut *tx).await?;
    let open_opportunities_value: Decimal = sqlx::query_scalar("SELECT COALESCE(SUM(expected_value),0) FROM crm_opportunities WHERE stage NOT IN ('WON','LOST')").fetch_one(&mut *tx).await?;
    tx.commit().await?;

    Ok(Json(ReportSummary {
        total_sales,
        total_purchases,
        gross_margin: total_sales - total_purchases,
        inventory_value,
        customer_count,
        supplier_count,
        employee_count,
        open_opportunities_value,
    }))
}

pub async fn export_csv(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(q): Query<ExportQuery>,
) -> ApiResult<impl IntoResponse> {
    require_permission(&auth, "reports.read")?;
    let kind = q.r#type.unwrap_or_else(|| "finance".to_string());
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;

    // UTF-8 BOM ensures Microsoft Excel opens Turkish characters cleanly
    let mut csv = String::from("\u{FEFF}");
    let filename: &str;

    match kind.as_str() {
        "inventory" => {
            filename = "raptor-erp-inventory.csv";
            csv.push_str("SKU,Barcode,Name,Unit,CostPrice,SalePrice,MinStock,OnHand\n");
            let rows: Vec<(String, Option<String>, String, String, Decimal, Decimal, Decimal, Decimal)> = sqlx::query_as(
                r#"
                SELECT p.sku, p.barcode, p.name, p.unit, p.cost_price, p.sale_price, p.min_stock, COALESCE(SUM(sb.qty_on_hand),0)
                FROM products p LEFT JOIN stock_balances sb ON sb.product_id = p.id
                GROUP BY p.id ORDER BY p.sku
                "#,
            )
            .fetch_all(&mut *tx)
            .await?;
            for (sku, bc, name, unit, cost, sale, min_s, on_hand) in rows {
                csv.push_str(&format!(
                    "{},{},\"{}\",{},{},{},{},{}\n",
                    sku,
                    bc.unwrap_or_default(),
                    name.replace('"', "\"\""),
                    unit,
                    cost,
                    sale,
                    min_s,
                    on_hand
                ));
            }
        }
        "sales" => {
            filename = "raptor-erp-sales.csv";
            csv.push_str("OrderNo,Date,Customer,Status,Currency,Subtotal,TaxTotal,GrandTotal\n");
            let rows: Vec<(String, chrono::NaiveDate, String, String, String, Decimal, Decimal, Decimal)> = sqlx::query_as(
                "SELECT so.order_no, so.order_date, c.name, so.status, so.currency, so.subtotal, so.tax_total, so.grand_total FROM sales_orders so JOIN customers c ON c.id = so.customer_id ORDER BY so.order_date DESC",
            )
            .fetch_all(&mut *tx)
            .await?;
            for (no, dt, cust, st, cur, sub, tax, gt) in rows {
                csv.push_str(&format!("{no},{dt},\"{}\",{st},{cur},{sub},{tax},{gt}\n", cust.replace('"', "\"\"")));
            }
        }
        _ => {
            filename = "raptor-erp-finance.csv";
            csv.push_str("InvoiceNo,Type,Party,IssueDate,Currency,Subtotal,TaxTotal,GrandTotal,PaidAmount,Status\n");
            let rows: Vec<(String, String, String, chrono::NaiveDate, String, Decimal, Decimal, Decimal, Decimal, String)> = sqlx::query_as(
                "SELECT invoice_no, invoice_type, party_name, issue_date, currency, subtotal, tax_total, grand_total, paid_amount, status FROM invoices ORDER BY issue_date DESC",
            )
            .fetch_all(&mut *tx)
            .await?;
            for (no, tp, party, dt, cur, sub, tax, gt, paid, st) in rows {
                csv.push_str(&format!("{no},{tp},\"{}\",{dt},{cur},{sub},{tax},{gt},{paid},{st}\n", party.replace('"', "\"\"")));
            }
        }
    }
    tx.commit().await?;

    let mut headers = HeaderMap::new();
    headers.insert(header::CONTENT_TYPE, "text/csv; charset=utf-8".parse().unwrap());
    headers.insert(header::CONTENT_DISPOSITION, format!("attachment; filename=\"{filename}\"").parse().unwrap());
    Ok((headers, csv))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/summary", get(summary))
        .route("/export", get(export_csv))
}
