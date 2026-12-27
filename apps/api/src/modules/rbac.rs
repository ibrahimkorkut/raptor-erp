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
    crypto::hash_password,
    error::{ApiError, ApiResult},
    infrastructure::db::{begin_tenant_tx, write_audit},
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct UserRow {
    pub id: Uuid,
    pub email: String,
    pub full_name: String,
    pub locale: String,
    pub is_active: bool,
    pub totp_enabled: bool,
    pub last_login_at: Option<DateTime<Utc>>,
}

#[derive(Serialize, FromRow)]
pub struct RoleRow {
    pub id: Uuid,
    pub code: String,
    pub name: String,
    pub description: Option<String>,
    pub is_system: bool,
}

#[derive(Serialize, FromRow)]
pub struct PermissionRow {
    pub id: Uuid,
    pub key: String,
    pub module: String,
    pub description: String,
}

#[derive(Deserialize)]
pub struct CreateUserReq {
    pub email: String,
    pub full_name: String,
    pub password: String,
    pub role_id: Option<Uuid>,
}

#[derive(Deserialize)]
pub struct CreateRoleReq {
    pub code: String,
    pub name: String,
    pub description: Option<String>,
    pub permission_keys: Vec<String>,
}

pub async fn list_users(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<UserRow>>> {
    require_permission(&auth, "settings.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, UserRow>(
        "SELECT id, email, full_name, locale, is_active, totp_enabled, last_login_at FROM users ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_user(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateUserReq>,
) -> ApiResult<Json<UserRow>> {
    require_permission(&auth, "settings.write")?;
    if req.password.len() < 8 {
        return Err(ApiError::BadRequest("Password must be at least 8 characters".into()));
    }
    let pw_hash = hash_password(&req.password)?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let max_u: i32 = sqlx::query_scalar("SELECT max_users FROM subscriptions WHERE tenant_id = $1")
        .bind(auth.tenant_id)
        .fetch_optional(&mut *tx)
        .await?
        .unwrap_or(25);
    let cur_u: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users").fetch_one(&mut *tx).await?;
    if cur_u >= max_u as i64 {
        return Err(ApiError::Forbidden("User quota reached for your current SaaS plan".into()));
    }

    let user = sqlx::query_as::<_, UserRow>(
        r#"
        INSERT INTO users (tenant_id, email, full_name, password_hash)
        VALUES ($1, $2, $3, $4)
        RETURNING id, email, full_name, locale, is_active, totp_enabled, last_login_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.email.trim().to_lowercase())
    .bind(req.full_name.trim())
    .bind(pw_hash)
    .fetch_one(&mut *tx)
    .await?;

    if let Some(role_id) = req.role_id {
        sqlx::query("INSERT INTO user_roles (tenant_id, user_id, role_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
            .bind(auth.tenant_id)
            .bind(user.id)
            .bind(role_id)
            .execute(&mut *tx)
            .await?;
    }

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "user.created", "user", Some(&user.id.to_string()), serde_json::json!({"email": user.email}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(user))
}

pub async fn list_roles(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<RoleRow>>> {
    require_permission(&auth, "settings.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, RoleRow>("SELECT id, code, name, description, is_system FROM roles ORDER BY code")
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_role(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateRoleReq>,
) -> ApiResult<Json<RoleRow>> {
    require_permission(&auth, "settings.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let role = sqlx::query_as::<_, RoleRow>(
        "INSERT INTO roles (tenant_id, code, name, description) VALUES ($1, $2, $3, $4) RETURNING id, code, name, description, is_system",
    )
    .bind(auth.tenant_id)
    .bind(req.code.trim().to_uppercase())
    .bind(req.name.trim())
    .bind(req.description)
    .fetch_one(&mut *tx)
    .await?;

    for key in req.permission_keys {
        sqlx::query(
            "INSERT INTO role_permissions (tenant_id, role_id, permission_id) SELECT $1, $2, id FROM permissions WHERE key = $3 AND key <> 'admin.tenants' ON CONFLICT DO NOTHING",
        )
        .bind(auth.tenant_id)
        .bind(role.id)
        .bind(key)
        .execute(&mut *tx)
        .await?;
    }

    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "role.created", "role", Some(&role.id.to_string()), serde_json::json!({"code": role.code}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(role))
}

pub async fn list_permissions(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<PermissionRow>>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, PermissionRow>(
        "SELECT id, key, module, description FROM permissions WHERE key <> 'admin.tenants' ORDER BY module, key",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/users", get(list_users).post(create_user))
        .route("/roles", get(list_roles).post(create_role))
        .route("/permissions", get(list_permissions))
}
