use axum::{
    extract::{Path, State},
    routing::{get, patch, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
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
pub struct NotificationDto {
    pub id: Uuid,
    pub user_id: Option<Uuid>,
    pub title: String,
    pub body: String,
    pub severity: String,
    pub link: Option<String>,
    pub read_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct NotificationFeedResp {
    pub items: Vec<NotificationDto>,
    pub unread_count: i64,
}

#[derive(Deserialize)]
pub struct CreateNotificationReq {
    pub user_id: Option<Uuid>,
    pub title: String,
    pub body: String,
    pub severity: Option<String>,
    pub link: Option<String>,
}

/// Only same-app absolute paths are allowed (blocks open-redirect / javascript: links).
pub fn sanitize_link(link: Option<&str>) -> Option<String> {
    let l = link?.trim();
    if l.starts_with('/') && !l.starts_with("//") && !l.contains('\\') && l.len() <= 300 {
        Some(l.to_string())
    } else {
        None
    }
}

pub async fn list_notifications(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<NotificationFeedResp>> {
    require_permission(&auth, "notifications.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let items = sqlx::query_as::<_, NotificationDto>(
        r#"
        SELECT id, user_id, title, body, severity, link, read_at, created_at
        FROM notifications
        WHERE user_id IS NULL OR user_id = $1
        ORDER BY created_at DESC
        LIMIT 50
        "#,
    )
    .bind(auth.user_id)
    .fetch_all(&mut *tx)
    .await?;
    let unread_count = items.iter().filter(|n| n.read_at.is_none()).count() as i64;
    tx.commit().await?;
    Ok(Json(NotificationFeedResp {
        items,
        unread_count,
    }))
}

pub async fn mark_read(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "notifications.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let affected = sqlx::query(
        "UPDATE notifications SET read_at = NOW() WHERE id = $1 AND (user_id IS NULL OR user_id = $2)",
    )
    .bind(id)
    .bind(auth.user_id)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if affected == 0 {
        return Err(ApiError::NotFound("Notification not found".into()));
    }
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn mark_all_read(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "notifications.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let affected = sqlx::query(
        "UPDATE notifications SET read_at = NOW() WHERE read_at IS NULL AND (user_id IS NULL OR user_id = $1)",
    )
    .bind(auth.user_id)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true, "updated": affected })))
}

pub async fn create_notification(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateNotificationReq>,
) -> ApiResult<Json<NotificationDto>> {
    require_permission(&auth, "notifications.write")?;
    let severity = req
        .severity
        .unwrap_or_else(|| "INFO".to_string())
        .to_uppercase();
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, NotificationDto>(
        r#"
        INSERT INTO notifications (tenant_id, user_id, title, body, severity, link)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, user_id, title, body, severity, link, read_at, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.user_id)
    .bind(req.title.trim())
    .bind(req.body.trim())
    .bind(&severity)
    .bind(sanitize_link(req.link.as_deref()))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_notifications).post(create_notification))
        .route("/read-all", post(mark_all_read))
        .route("/{id}/read", patch(mark_read))
}
