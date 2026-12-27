use axum::{
    extract::{Path, State},
    routing::{delete, get, patch, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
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
pub struct CustomFieldDto {
    pub id: Uuid,
    pub model_name: String,
    pub field_key: String,
    pub label: String,
    pub field_type: String,
    pub required: bool,
}

#[derive(Deserialize)]
pub struct CreateFieldReq {
    pub model_name: String,
    pub field_key: String,
    pub label: String,
    pub field_type: Option<String>,
    pub required: Option<bool>,
}

#[derive(Serialize, FromRow)]
pub struct AutomationDto {
    pub id: Uuid,
    pub name: String,
    pub trigger_event: String,
    pub action_type: String,
    pub enabled: bool,
    pub run_count: i32,
    pub last_tested_at: Option<DateTime<Utc>>,
}

#[derive(Deserialize)]
pub struct CreateAutomationReq {
    pub name: String,
    pub trigger_event: String,
    pub action_type: String,
}

#[derive(Deserialize)]
pub struct ToggleReq {
    pub enabled: bool,
}

pub fn validate_field_key(key: &str) -> Result<String, String> {
    let cleaned = key.trim().to_lowercase();
    if cleaned.len() < 3 || cleaned.len() > 40 {
        return Err("Custom field key must be between 3 and 40 characters".into());
    }
    if !cleaned.starts_with("x_") {
        return Err("Odoo Studio custom field keys must start with 'x_'".into());
    }
    if !cleaned.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_') {
        return Err("Field key may contain only lowercase ASCII letters, digits, and underscores".into());
    }
    Ok(cleaned)
}

pub async fn list_fields(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<CustomFieldDto>>> {
    require_permission(&auth, "studio.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, CustomFieldDto>(
        "SELECT id, model_name, field_key, label, field_type, required FROM studio_custom_fields ORDER BY model_name, field_key",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_field(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateFieldReq>,
) -> ApiResult<Json<CustomFieldDto>> {
    require_permission(&auth, "studio.write")?;
    let key = validate_field_key(&req.field_key).map_err(ApiError::BadRequest)?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, CustomFieldDto>(
        "INSERT INTO studio_custom_fields (tenant_id, model_name, field_key, label, field_type, required) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, model_name, field_key, label, field_type, required",
    )
    .bind(auth.tenant_id)
    .bind(req.model_name.trim().to_lowercase())
    .bind(&key)
    .bind(req.label.trim())
    .bind(req.field_type.unwrap_or_else(|| "TEXT".to_string()).to_uppercase())
    .bind(req.required.unwrap_or(false))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn delete_field(State(state): State<AppState>, auth: AuthContext, Path(id): Path<Uuid>) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "studio.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("DELETE FROM studio_custom_fields WHERE id = $1").bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn list_automations(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<AutomationDto>>> {
    require_permission(&auth, "studio.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, AutomationDto>(
        "SELECT id, name, trigger_event, action_type, enabled, run_count, last_tested_at FROM automation_rules ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_automation(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateAutomationReq>,
) -> ApiResult<Json<AutomationDto>> {
    require_permission(&auth, "studio.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, AutomationDto>(
        "INSERT INTO automation_rules (tenant_id, name, trigger_event, action_type) VALUES ($1, $2, $3, $4) RETURNING id, name, trigger_event, action_type, enabled, run_count, last_tested_at",
    )
    .bind(auth.tenant_id)
    .bind(req.name.trim())
    .bind(req.trigger_event.trim())
    .bind(req.action_type.trim())
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn toggle_automation(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<ToggleReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "studio.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("UPDATE automation_rules SET enabled = $1 WHERE id = $2").bind(req.enabled).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn test_automation(State(state): State<AppState>, auth: AuthContext, Path(id): Path<Uuid>) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "studio.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("UPDATE automation_rules SET run_count = run_count + 1, last_tested_at = NOW() WHERE id = $1").bind(id).execute(&mut *tx).await?;
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "studio.automation_tested", "automation_rule", Some(&id.to_string()), serde_json::json!({}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    state.mq.publish("studio.automation.tested", Some(auth.tenant_id), serde_json::json!({"rule_id": id})).await;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/fields", get(list_fields).post(create_field))
        .route("/fields/{id}", delete(delete_field))
        .route("/automations", get(list_automations).post(create_automation))
        .route("/automations/{id}", patch(toggle_automation))
        .route("/automations/{id}/test", post(test_automation))
}
