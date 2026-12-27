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
    infrastructure::db::{begin_tenant_tx, write_audit, write_audit_diff},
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

// --- Studio 2.0: Custom Models, Relations, Records & Pages ---
#[derive(Serialize, FromRow)]
pub struct StudioModelDto {
    pub id: Uuid,
    pub model_key: String,
    pub display_name: String,
    pub description: Option<String>,
    pub fields_schema: serde_json::Value,
    pub relations: serde_json::Value,
    pub conditional_rules: serde_json::Value,
    pub is_template: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateModelReq {
    pub model_key: String,
    pub display_name: String,
    pub description: Option<String>,
    pub fields_schema: Option<serde_json::Value>,
    pub relations: Option<serde_json::Value>,
    pub conditional_rules: Option<serde_json::Value>,
}

#[derive(Serialize, FromRow)]
pub struct StudioRecordDto {
    pub id: Uuid,
    pub model_id: Uuid,
    pub data: serde_json::Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateRecordReq {
    pub data: serde_json::Value,
}

#[derive(Serialize, FromRow)]
pub struct StudioPageDto {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub widgets: serde_json::Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreatePageReq {
    pub slug: String,
    pub title: String,
    pub widgets: Option<serde_json::Value>,
}

pub async fn list_models(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<StudioModelDto>>> {
    require_permission(&auth, "studio.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, StudioModelDto>(
        "SELECT id, model_key, display_name, description, fields_schema, relations, conditional_rules, is_template, created_at FROM studio_models ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_model(State(state): State<AppState>, auth: AuthContext, Json(req): Json<CreateModelReq>) -> ApiResult<Json<StudioModelDto>> {
    require_permission(&auth, "studio.write")?;
    let key = validate_field_key(&req.model_key).map_err(ApiError::BadRequest)?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, StudioModelDto>(
        r#"
        INSERT INTO studio_models (tenant_id, model_key, display_name, description, fields_schema, relations, conditional_rules)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, model_key, display_name, description, fields_schema, relations, conditional_rules, is_template, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&key)
    .bind(req.display_name.trim())
    .bind(req.description)
    .bind(req.fields_schema.unwrap_or_else(|| serde_json::json!([])))
    .bind(req.relations.unwrap_or_else(|| serde_json::json!([])))
    .bind(req.conditional_rules.unwrap_or_else(|| serde_json::json!([])))
    .fetch_one(&mut *tx)
    .await?;
    write_audit_diff(&mut tx, auth.tenant_id, Some(auth.user_id), "studio.model_created", "studio_model", Some(&row.id.to_string()), serde_json::json!({"model_key": key}), None, None, auth.ip_address.as_deref(), auth.user_agent.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_records(State(state): State<AppState>, auth: AuthContext, Path(model_id): Path<Uuid>) -> ApiResult<Json<Vec<StudioRecordDto>>> {
    require_permission(&auth, "studio.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, StudioRecordDto>(
        "SELECT id, model_id, data, created_at FROM studio_records WHERE model_id = $1 ORDER BY created_at DESC LIMIT 100",
    )
    .bind(model_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_record(State(state): State<AppState>, auth: AuthContext, Path(model_id): Path<Uuid>, Json(req): Json<CreateRecordReq>) -> ApiResult<Json<StudioRecordDto>> {
    require_permission(&auth, "studio.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, StudioRecordDto>(
        "INSERT INTO studio_records (tenant_id, model_id, data, created_by) VALUES ($1, $2, $3, $4) RETURNING id, model_id, data, created_at",
    )
    .bind(auth.tenant_id)
    .bind(model_id)
    .bind(&req.data)
    .bind(auth.user_id)
    .fetch_one(&mut *tx)
    .await?;
    write_audit_diff(&mut tx, auth.tenant_id, Some(auth.user_id), "studio.record_created", "studio_record", Some(&row.id.to_string()), serde_json::json!({"model_id": model_id}), None, Some(req.data), auth.ip_address.as_deref(), auth.user_agent.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_pages(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<StudioPageDto>>> {
    require_permission(&auth, "studio.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, StudioPageDto>(
        "SELECT id, slug, title, widgets, created_at FROM studio_pages ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_page(State(state): State<AppState>, auth: AuthContext, Json(req): Json<CreatePageReq>) -> ApiResult<Json<StudioPageDto>> {
    require_permission(&auth, "studio.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, StudioPageDto>(
        "INSERT INTO studio_pages (tenant_id, slug, title, widgets) VALUES ($1, $2, $3, $4) RETURNING id, slug, title, widgets, created_at",
    )
    .bind(auth.tenant_id)
    .bind(req.slug.trim().to_lowercase())
    .bind(req.title.trim())
    .bind(req.widgets.unwrap_or_else(|| serde_json::json!([])))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/fields", get(list_fields).post(create_field))
        .route("/fields/{id}", delete(delete_field))
        .route("/automations", get(list_automations).post(create_automation))
        .route("/automations/{id}", patch(toggle_automation))
        .route("/automations/{id}/test", post(test_automation))
        .route("/models", get(list_models).post(create_model))
        .route("/models/{id}/records", get(list_records).post(create_record))
        .route("/pages", get(list_pages).post(create_page))
}
