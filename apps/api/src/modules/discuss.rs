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
pub struct ChannelDto {
    pub id: Uuid,
    pub name: String,
    pub channel_type: String,
    pub description: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateChannelReq {
    pub name: String,
    pub channel_type: Option<String>,
    pub description: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct MessageDto {
    pub id: Uuid,
    pub channel_id: Uuid,
    pub author_name: String,
    pub body: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct PostMessageReq {
    pub body: String,
}

pub async fn list_channels(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<ChannelDto>>> {
    require_permission(&auth, "discuss.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ChannelDto>(
        "SELECT id, name, channel_type, description, created_at FROM discuss_channels ORDER BY created_at ASC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_channel(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateChannelReq>,
) -> ApiResult<Json<ChannelDto>> {
    require_permission(&auth, "discuss.write")?;
    let name = req.name.trim().to_lowercase();
    if name.is_empty() {
        return Err(ApiError::BadRequest("Channel name cannot be empty".into()));
    }
    let ctype = req.channel_type.unwrap_or_else(|| "CHANNEL".to_string()).to_uppercase();
    if !matches!(ctype.as_str(), "CHANNEL" | "DIRECT" | "LIVECHAT") {
        return Err(ApiError::BadRequest("Invalid channel_type".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ChannelDto>(
        r#"
        INSERT INTO discuss_channels (tenant_id, name, channel_type, description)
        VALUES ($1, $2, $3, $4)
        RETURNING id, name, channel_type, description, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&name)
    .bind(&ctype)
    .bind(req.description)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_messages(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(channel_id): Path<Uuid>,
) -> ApiResult<Json<Vec<MessageDto>>> {
    require_permission(&auth, "discuss.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, MessageDto>(
        r#"
        SELECT id, channel_id, author_name, body, created_at
        FROM discuss_messages
        WHERE channel_id = $1
        ORDER BY created_at ASC
        LIMIT 200
        "#,
    )
    .bind(channel_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn post_message(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(channel_id): Path<Uuid>,
    Json(req): Json<PostMessageReq>,
) -> ApiResult<Json<MessageDto>> {
    require_permission(&auth, "discuss.write")?;
    if req.body.trim().is_empty() {
        return Err(ApiError::BadRequest("Message body cannot be empty".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let author_name: String = sqlx::query_scalar("SELECT full_name FROM users WHERE id = $1")
        .bind(auth.user_id)
        .fetch_optional(&mut *tx)
        .await?
        .unwrap_or_else(|| auth.email.clone());
    let row = sqlx::query_as::<_, MessageDto>(
        r#"
        INSERT INTO discuss_messages (tenant_id, channel_id, author_name, body)
        VALUES ($1, $2, $3, $4)
        RETURNING id, channel_id, author_name, body, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(channel_id)
    .bind(&author_name)
    .bind(req.body.trim())
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/channels", get(list_channels).post(create_channel))
        .route("/channels/{id}/messages", get(list_messages).post(post_message))
}
