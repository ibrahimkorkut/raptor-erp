use axum::{
    extract::{Path, State},
    http::{header, HeaderMap},
    response::IntoResponse,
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
    infrastructure::{
        db::{begin_tenant_tx, write_audit},
        ubl_tr::{generate_ubl_tr_xml, UblInvoiceData},
    },
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct AccountDto {
    pub id: Uuid,
    pub code: String,
    pub name: String,
    pub account_type: String,
    pub currency: String,
    pub is_system: bool,
}

#[derive(Deserialize)]
pub struct CreateAccountReq {
    pub code: String,
    pub name: String,
    pub account_type: String,
    pub currency: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct BankCashDto {
    pub id: Uuid,
    pub account_kind: String,
    pub name: String,
    pub bank_name: Option<String>,
    pub iban: Option<String>,
    pub currency: String,
    pub balance: Decimal,
}

#[derive(Serialize, FromRow)]
pub struct InvoiceDto {
    pub id: Uuid,
    pub invoice_type: String,
    pub invoice_no: String,
    pub party_name: String,
    pub party_tax_number: Option<String>,
    pub issue_date: NaiveDate,
    pub due_date: NaiveDate,
    pub currency: String,
    pub subtotal: Decimal,
    pub tax_total: Decimal,
    pub grand_total: Decimal,
    pub paid_amount: Decimal,
    pub status: String,
    pub ubl_uuid: Uuid,
    pub is_demo: bool,
}

#[derive(Deserialize)]
pub struct CreateInvoiceReq {
    pub invoice_type: String,
    pub party_name: String,
    pub party_tax_number: Option<String>,
    pub currency: Option<String>,
    pub subtotal: Decimal,
    pub tax_rate: Option<Decimal>,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct PayInvoiceReq {
    pub amount: Decimal,
}

#[derive(Serialize, FromRow)]
pub struct JournalEntryDto {
    pub id: Uuid,
    pub entry_no: String,
    pub entry_date: NaiveDate,
    pub description: String,
    pub status: String,
    pub total_debit: Decimal,
    pub total_credit: Decimal,
}

#[derive(Deserialize)]
pub struct JournalLineInput {
    pub account_id: Uuid,
    pub debit: Decimal,
    pub credit: Decimal,
    pub memo: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateJournalReq {
    pub description: String,
    pub entry_date: Option<NaiveDate>,
    pub lines: Vec<JournalLineInput>,
}

#[derive(Serialize, FromRow)]
pub struct TrialBalanceRow {
    pub code: String,
    pub name: String,
    pub account_type: String,
    pub total_debit: Decimal,
    pub total_credit: Decimal,
    pub balance: Decimal,
}

pub fn validate_journal_balance(lines: &[(Decimal, Decimal)]) -> Result<Decimal, String> {
    if lines.len() < 2 {
        return Err("Double-entry journal requires at least 2 lines.".to_string());
    }
    let mut sum_debit = Decimal::ZERO;
    let mut sum_credit = Decimal::ZERO;
    for (d, c) in lines {
        if *d < Decimal::ZERO || *c < Decimal::ZERO {
            return Err("Debit and credit amounts cannot be negative.".to_string());
        }
        sum_debit += *d;
        sum_credit += *c;
    }
    if sum_debit <= Decimal::ZERO {
        return Err("Journal total must be greater than zero.".to_string());
    }
    if sum_debit.round_dp(2) != sum_credit.round_dp(2) {
        return Err(format!("Unbalanced journal entry: debit={sum_debit:.2} != credit={sum_credit:.2}"));
    }
    Ok(sum_debit.round_dp(2))
}

pub async fn list_accounts(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<AccountDto>>> {
    require_permission(&auth, "finance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, AccountDto>(
        "SELECT id, code, name, account_type, currency, is_system FROM accounts ORDER BY code",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_account(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateAccountReq>,
) -> ApiResult<Json<AccountDto>> {
    require_permission(&auth, "finance.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, AccountDto>(
        "INSERT INTO accounts (tenant_id, code, name, account_type, currency) VALUES ($1, $2, $3, $4, $5) RETURNING id, code, name, account_type, currency, is_system",
    )
    .bind(auth.tenant_id)
    .bind(req.code.trim())
    .bind(req.name.trim())
    .bind(req.account_type.trim().to_uppercase())
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_bank_cash(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<BankCashDto>>> {
    require_permission(&auth, "finance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, BankCashDto>(
        "SELECT id, account_kind, name, bank_name, iban, currency, balance FROM bank_cash_accounts ORDER BY account_kind, name",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn list_invoices(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<InvoiceDto>>> {
    require_permission(&auth, "finance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, InvoiceDto>(
        r#"
        SELECT id, invoice_type, invoice_no, party_name, party_tax_number,
               issue_date, due_date, currency, subtotal, tax_total, grand_total,
               paid_amount, status, ubl_uuid, is_demo
        FROM invoices
        ORDER BY issue_date DESC, created_at DESC
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_invoice(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateInvoiceReq>,
) -> ApiResult<Json<InvoiceDto>> {
    require_permission(&auth, "finance.write")?;
    if req.subtotal <= Decimal::ZERO {
        return Err(ApiError::BadRequest("Subtotal must be positive".into()));
    }
    let tax_rate = req.tax_rate.unwrap_or_else(|| Decimal::from(20));
    let tax_total = (req.subtotal * tax_rate / Decimal::from(100)).round_dp(2);
    let grand_total = (req.subtotal + tax_total).round_dp(2);
    let invoice_no = format!("INV-{}", &Uuid::new_v4().to_string()[..8].to_uppercase());

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let is_demo: bool = sqlx::query_scalar("SELECT is_demo FROM tenants WHERE id = $1").bind(auth.tenant_id).fetch_one(&mut *tx).await?;
    let row = sqlx::query_as::<_, InvoiceDto>(
        r#"
        INSERT INTO invoices (tenant_id, company_id, invoice_type, invoice_no, party_name, party_tax_number, currency, subtotal, tax_total, grand_total, status, is_demo, notes)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ISSUED', $11, $12)
        RETURNING id, invoice_type, invoice_no, party_name, party_tax_number, issue_date, due_date, currency, subtotal, tax_total, grand_total, paid_amount, status, ubl_uuid, is_demo
        "#,
    )
    .bind(auth.tenant_id)
    .bind(auth.company_id)
    .bind(req.invoice_type.to_uppercase())
    .bind(&invoice_no)
    .bind(req.party_name.trim())
    .bind(req.party_tax_number)
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .bind(req.subtotal.round_dp(2))
    .bind(tax_total)
    .bind(grand_total)
    .bind(is_demo)
    .bind(req.notes)
    .fetch_one(&mut *tx)
    .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "finance.invoice_created", "invoice", Some(&row.id.to_string()), serde_json::json!({"invoice_no": row.invoice_no, "total": row.grand_total}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    state.mq.publish("finance.invoice.issued", Some(auth.tenant_id), serde_json::json!({"invoice_id": row.id, "invoice_no": row.invoice_no})).await;
    Ok(Json(row))
}

pub async fn pay_invoice(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<PayInvoiceReq>,
) -> ApiResult<Json<InvoiceDto>> {
    require_permission(&auth, "finance.write")?;
    if req.amount <= Decimal::ZERO {
        return Err(ApiError::BadRequest("Payment amount must be positive".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, InvoiceDto>(
        r#"
        UPDATE invoices
        SET paid_amount = LEAST(grand_total, paid_amount + $1),
            status = CASE WHEN (paid_amount + $1) >= grand_total THEN 'PAID' ELSE 'PARTIAL' END
        WHERE id = $2
        RETURNING id, invoice_type, invoice_no, party_name, party_tax_number, issue_date, due_date, currency, subtotal, tax_total, grand_total, paid_amount, status, ubl_uuid, is_demo
        "#,
    )
    .bind(req.amount)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Invoice not found".into()))?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "finance.invoice_paid", "invoice", Some(&id.to_string()), serde_json::json!({"amount": req.amount, "status": row.status}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn export_ubl_xml(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<impl IntoResponse> {
    require_permission(&auth, "finance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let inv = sqlx::query_as::<_, InvoiceDto>(
        r#"
        SELECT id, invoice_type, invoice_no, party_name, party_tax_number,
               issue_date, due_date, currency, subtotal, tax_total, grand_total,
               paid_amount, status, ubl_uuid, is_demo
        FROM invoices WHERE id = $1
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Invoice not found".into()))?;

    let tenant_name: String = sqlx::query_scalar("SELECT name FROM tenants WHERE id = $1").bind(auth.tenant_id).fetch_one(&mut *tx).await?;
    tx.commit().await?;

    let xml = generate_ubl_tr_xml(&UblInvoiceData {
        ubl_uuid: inv.ubl_uuid,
        invoice_no: inv.invoice_no.clone(),
        invoice_type: inv.invoice_type,
        issue_date: inv.issue_date,
        currency: inv.currency,
        supplier_name: tenant_name,
        supplier_tax_no: "1234567890".to_string(),
        customer_name: inv.party_name,
        customer_tax_no: inv.party_tax_number.unwrap_or_else(|| "9876543210".to_string()),
        subtotal: inv.subtotal,
        tax_total: inv.tax_total,
        grand_total: inv.grand_total,
        notes: "RAPTOR ERP GİB UBL-TR 1.2 Document".to_string(),
    });

    let mut headers = HeaderMap::new();
    headers.insert(header::CONTENT_TYPE, "application/xml; charset=utf-8".parse().unwrap());
    headers.insert(
        header::CONTENT_DISPOSITION,
        format!("attachment; filename=\"{}.xml\"", inv.invoice_no).parse().unwrap(),
    );
    Ok((headers, xml))
}

pub async fn list_journals(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<JournalEntryDto>>> {
    require_permission(&auth, "finance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, JournalEntryDto>(
        r#"
        SELECT je.id, je.entry_no, je.entry_date, je.description, je.status,
               COALESCE(SUM(jl.debit), 0) AS total_debit,
               COALESCE(SUM(jl.credit), 0) AS total_credit
        FROM journal_entries je
        LEFT JOIN journal_lines jl ON jl.journal_entry_id = je.id
        GROUP BY je.id
        ORDER BY je.entry_date DESC, je.created_at DESC
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_journal(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateJournalReq>,
) -> ApiResult<Json<JournalEntryDto>> {
    require_permission(&auth, "finance.write")?;
    let pairs: Vec<(Decimal, Decimal)> = req.lines.iter().map(|l| (l.debit, l.credit)).collect();
    let total = validate_journal_balance(&pairs).map_err(ApiError::BadRequest)?;

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let entry_no = format!("YEV-{}", &Uuid::new_v4().to_string()[..8].to_uppercase());
    let entry_date = req.entry_date.unwrap_or_else(|| chrono::Utc::now().date_naive());
    let entry_id: Uuid = sqlx::query_scalar(
        "INSERT INTO journal_entries (tenant_id, entry_no, entry_date, description, status, created_by) VALUES ($1, $2, $3, $4, 'POSTED', $5) RETURNING id",
    )
    .bind(auth.tenant_id)
    .bind(&entry_no)
    .bind(entry_date)
    .bind(req.description.trim())
    .bind(auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    for l in req.lines {
        sqlx::query(
            "INSERT INTO journal_lines (tenant_id, journal_entry_id, account_id, debit, credit, memo) VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(auth.tenant_id)
        .bind(entry_id)
        .bind(l.account_id)
        .bind(l.debit.round_dp(2))
        .bind(l.credit.round_dp(2))
        .bind(l.memo)
        .execute(&mut *tx)
        .await?;
    }

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "finance.journal_posted", "journal_entry", Some(&entry_id.to_string()), serde_json::json!({"entry_no": entry_no, "total": total}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;

    Ok(Json(JournalEntryDto {
        id: entry_id,
        entry_no,
        entry_date,
        description: req.description,
        status: "POSTED".to_string(),
        total_debit: total,
        total_credit: total,
    }))
}

pub async fn trial_balance(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<TrialBalanceRow>>> {
    require_permission(&auth, "finance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, TrialBalanceRow>(
        r#"
        SELECT a.code, a.name, a.account_type,
               COALESCE(SUM(jl.debit), 0) AS total_debit,
               COALESCE(SUM(jl.credit), 0) AS total_credit,
               COALESCE(SUM(jl.debit), 0) - COALESCE(SUM(jl.credit), 0) AS balance
        FROM accounts a
        LEFT JOIN journal_lines jl ON jl.account_id = a.id
        GROUP BY a.id, a.code, a.name, a.account_type
        ORDER BY a.code
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/accounts", get(list_accounts).post(create_account))
        .route("/bank-cash", get(list_bank_cash))
        .route("/invoices", get(list_invoices).post(create_invoice))
        .route("/invoices/{id}/pay", post(pay_invoice))
        .route("/invoices/{id}/ubl-xml", get(export_ubl_xml))
        .route("/journals", get(list_journals).post(create_journal))
        .route("/reports/trial-balance", get(trial_balance))
}
