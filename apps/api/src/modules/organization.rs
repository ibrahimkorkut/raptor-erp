use axum::{
    extract::State,
    routing::get,
    Json, Router,
};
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
pub struct CompanyDto {
    pub id: Uuid,
    pub code: String,
    pub legal_name: String,
    pub tax_number: Option<String>,
    pub tax_office: Option<String>,
    pub osb_zone: Option<String>,
    pub country_code: String,
    pub currency: String,
    pub is_active: bool,
}

#[derive(Deserialize)]
pub struct CreateCompanyReq {
    pub code: String,
    pub legal_name: String,
    pub tax_number: Option<String>,
    pub tax_office: Option<String>,
    pub osb_zone: Option<String>,
    pub country_code: Option<String>,
    pub currency: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct BranchDto {
    pub id: Uuid,
    pub company_id: Uuid,
    pub code: String,
    pub name: String,
    pub city: Option<String>,
    pub district: Option<String>,
    pub is_active: bool,
}

#[derive(Deserialize)]
pub struct CreateBranchReq {
    pub company_id: Uuid,
    pub code: String,
    pub name: String,
    pub city: Option<String>,
    pub district: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct WarehouseDto {
    pub id: Uuid,
    pub company_id: Uuid,
    pub branch_id: Uuid,
    pub code: String,
    pub name: String,
    pub warehouse_type: String,
    pub is_active: bool,
}

#[derive(Deserialize)]
pub struct CreateWarehouseReq {
    pub company_id: Uuid,
    pub branch_id: Uuid,
    pub code: String,
    pub name: String,
    pub warehouse_type: Option<String>,
}

pub async fn list_companies(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<CompanyDto>>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, CompanyDto>(
        "SELECT id, code, legal_name, tax_number, tax_office, osb_zone, country_code, currency, is_active FROM companies ORDER BY code",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_company(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateCompanyReq>,
) -> ApiResult<Json<CompanyDto>> {
    require_permission(&auth, "settings.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let max_c: i32 = sqlx::query_scalar("SELECT max_companies FROM subscriptions WHERE tenant_id = $1")
        .bind(auth.tenant_id)
        .fetch_optional(&mut *tx)
        .await?
        .unwrap_or(5);
    let cur_c: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM companies").fetch_one(&mut *tx).await?;
    if cur_c >= max_c as i64 {
        return Err(ApiError::Forbidden("Company quota reached for your current SaaS plan".into()));
    }

    let row = sqlx::query_as::<_, CompanyDto>(
        r#"
        INSERT INTO companies (tenant_id, code, legal_name, tax_number, tax_office, osb_zone, country_code, currency)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, code, legal_name, tax_number, tax_office, osb_zone, country_code, currency, is_active
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.code.trim().to_uppercase())
    .bind(req.legal_name.trim())
    .bind(req.tax_number)
    .bind(req.tax_office)
    .bind(req.osb_zone)
    .bind(req.country_code.unwrap_or_else(|| "TR".to_string()))
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .fetch_one(&mut *tx)
    .await?;

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "company.created", "company", Some(&row.id.to_string()), serde_json::json!({"code": row.code}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_branches(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<BranchDto>>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, BranchDto>(
        "SELECT id, company_id, code, name, city, district, is_active FROM branches ORDER BY code",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_branch(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateBranchReq>,
) -> ApiResult<Json<BranchDto>> {
    require_permission(&auth, "settings.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, BranchDto>(
        r#"
        INSERT INTO branches (tenant_id, company_id, code, name, city, district)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, company_id, code, name, city, district, is_active
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.company_id)
    .bind(req.code.trim().to_uppercase())
    .bind(req.name.trim())
    .bind(req.city.unwrap_or_else(|| "Bursa".to_string()))
    .bind(req.district)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_warehouses(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<WarehouseDto>>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, WarehouseDto>(
        "SELECT id, company_id, branch_id, code, name, warehouse_type, is_active FROM warehouses ORDER BY code",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_warehouse(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateWarehouseReq>,
) -> ApiResult<Json<WarehouseDto>> {
    require_permission(&auth, "settings.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, WarehouseDto>(
        r#"
        INSERT INTO warehouses (tenant_id, company_id, branch_id, code, name, warehouse_type)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, company_id, branch_id, code, name, warehouse_type, is_active
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.company_id)
    .bind(req.branch_id)
    .bind(req.code.trim().to_uppercase())
    .bind(req.name.trim())
    .bind(req.warehouse_type.unwrap_or_else(|| "MAIN".to_string()))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/companies", get(list_companies).post(create_company))
        .route("/branches", get(list_branches).post(create_branch))
        .route("/warehouses", get(list_warehouses).post(create_warehouse))
}
