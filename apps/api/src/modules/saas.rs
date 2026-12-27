use axum::{
    extract::State,
    routing::get,
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    error::{ApiError, ApiResult},
    infrastructure::db::begin_tenant_tx,
    middleware::{auth::AuthContext, rbac::{require_permission, require_super_admin}},
    state::AppState,
};

#[derive(Serialize)]
pub struct SubscriptionStatus {
    pub plan_code: String,
    pub status: String,
    pub max_users: i32,
    pub max_companies: i32,
    pub max_warehouses: i32,
    pub used_users: i64,
    pub used_companies: i64,
    pub used_warehouses: i64,
    pub trial_ends_at: Option<DateTime<Utc>>,
}

#[derive(Deserialize)]
pub struct UpgradePlanReq {
    pub plan_code: String,
}

#[derive(Serialize, FromRow)]
pub struct AdminTenantRow {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub industry_profile: String,
    pub default_currency: String,
    pub is_demo: bool,
    pub plan_code: String,
    pub status: String,
    pub user_count: i64,
    pub company_count: i64,
    pub created_at: DateTime<Utc>,
}

pub async fn get_subscription(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<SubscriptionStatus>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let sub: (String, String, i32, i32, i32, Option<DateTime<Utc>>) = sqlx::query_as(
        "SELECT plan_code, status, max_users, max_companies, max_warehouses, trial_ends_at FROM subscriptions WHERE tenant_id = $1",
    )
    .bind(auth.tenant_id)
    .fetch_one(&mut *tx)
    .await?;
    let used_users: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users").fetch_one(&mut *tx).await?;
    let used_companies: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM companies").fetch_one(&mut *tx).await?;
    let used_warehouses: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM warehouses").fetch_one(&mut *tx).await?;
    tx.commit().await?;

    Ok(Json(SubscriptionStatus {
        plan_code: sub.0,
        status: sub.1,
        max_users: sub.2,
        max_companies: sub.3,
        max_warehouses: sub.4,
        used_users,
        used_companies,
        used_warehouses,
        trial_ends_at: sub.5,
    }))
}

pub async fn update_subscription(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<UpgradePlanReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "settings.write")?;
    let plan = req.plan_code.to_uppercase();
    let (max_u, max_c, max_w) = match plan.as_str() {
        "STARTER" => (10, 1, 3),
        "GROWTH" => (35, 3, 10),
        "ENTERPRISE_OSB" => (250, 20, 50),
        _ => return Err(ApiError::BadRequest("Unknown subscription plan".into())),
    };
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query(
        "UPDATE subscriptions SET plan_code = $1, status = 'ACTIVE', max_users = $2, max_companies = $3, max_warehouses = $4, updated_at = NOW() WHERE tenant_id = $5",
    )
    .bind(&plan)
    .bind(max_u)
    .bind(max_c)
    .bind(max_w)
    .bind(auth.tenant_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true, "plan_code": plan })))
}

pub async fn admin_tenants(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<AdminTenantRow>>> {
    require_super_admin(&auth)?;
    let rows = sqlx::query_as::<_, AdminTenantRow>("SELECT * FROM public.admin_list_tenants()")
        .fetch_all(&state.pool)
        .await?;
    Ok(Json(rows))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/subscription", get(get_subscription).patch(update_subscription))
        .route("/admin/tenants", get(admin_tenants))
}
