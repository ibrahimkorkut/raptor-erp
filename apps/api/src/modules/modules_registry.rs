use axum::{
    extract::{Path, State},
    routing::{get, patch},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::{
    error::ApiResult,
    infrastructure::db::{begin_tenant_tx, write_audit},
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct ModuleDto {
    pub module_key: String,
    pub enabled: bool,
    pub config: serde_json::Value,
}

#[derive(Deserialize)]
pub struct ToggleModuleReq {
    pub enabled: bool,
}

pub async fn list_modules(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<ModuleDto>>> {
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ModuleDto>(
        "SELECT module_key, enabled, config FROM tenant_modules ORDER BY module_key",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn toggle_module(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(module_key): Path<String>,
    Json(req): Json<ToggleModuleReq>,
) -> ApiResult<Json<ModuleDto>> {
    require_permission(&auth, "settings.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ModuleDto>(
        r#"
        INSERT INTO tenant_modules (tenant_id, module_key, enabled, updated_at)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (tenant_id, module_key)
        DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = NOW()
        RETURNING module_key, enabled, config
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&module_key)
    .bind(req.enabled)
    .fetch_one(&mut *tx)
    .await?;

    write_audit(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "module.toggled",
        "tenant_module",
        Some(&module_key),
        serde_json::json!({ "enabled": req.enabled }),
        auth.ip_address.as_deref(),
    )
    .await?;
    tx.commit().await?;

    state
        .mq
        .publish(
            "tenant.module.toggled",
            Some(auth.tenant_id),
            serde_json::json!({ "module_key": module_key, "enabled": req.enabled }),
        )
        .await;

    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_modules))
        .route("/{module_key}", patch(toggle_module))
}
