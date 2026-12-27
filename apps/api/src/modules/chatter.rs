use axum::{
    extract::{Path, State},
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
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct ChatterMessageDto {
    pub id: Uuid,
    pub entity_type: String,
    pub entity_id: String,
    pub author_name: String,
    pub message_type: String,
    pub body: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct PostChatterReq {
    pub message_type: Option<String>,
    pub body: String,
}

pub async fn list_messages(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((entity_type, entity_id)): Path<(String, String)>,
) -> ApiResult<Json<Vec<ChatterMessageDto>>> {
    require_permission(&auth, "chatter.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ChatterMessageDto>(
        r#"
        SELECT id, entity_type, entity_id, author_name, message_type, body, created_at
        FROM chatter_messages
        WHERE entity_type = $1 AND entity_id = $2
        ORDER BY created_at DESC
        LIMIT 100
        "#,
    )
    .bind(entity_type.trim().to_lowercase())
    .bind(entity_id.trim())
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn post_message(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((entity_type, entity_id)): Path<(String, String)>,
    Json(req): Json<PostChatterReq>,
) -> ApiResult<Json<ChatterMessageDto>> {
    require_permission(&auth, "chatter.write")?;
    if req.body.trim().is_empty() {
        return Err(ApiError::BadRequest("Chatter message body cannot be empty".into()));
    }
    let mtype = req
        .message_type
        .unwrap_or_else(|| "COMMENT".to_string())
        .to_uppercase();
    if !matches!(mtype.as_str(), "COMMENT" | "INTERNAL_NOTE" | "ACTIVITY" | "SYSTEM") {
        return Err(ApiError::BadRequest("Invalid chatter message_type".into()));
    }

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let author_name: String = sqlx::query_scalar("SELECT full_name FROM users WHERE id = $1")
        .bind(auth.user_id)
        .fetch_optional(&mut *tx)
        .await?
        .unwrap_or_else(|| auth.email.clone());

    let row = sqlx::query_as::<_, ChatterMessageDto>(
        r#"
        INSERT INTO chatter_messages (tenant_id, entity_type, entity_id, author_user_id, author_name, message_type, body)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, entity_type, entity_id, author_name, message_type, body, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(entity_type.trim().to_lowercase())
    .bind(entity_id.trim())
    .bind(auth.user_id)
    .bind(&author_name)
    .bind(&mtype)
    .bind(req.body.trim())
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new().route("/{entity_type}/{entity_id}", get(list_messages).post(post_message))
}
