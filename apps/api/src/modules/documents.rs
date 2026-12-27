use axum::{
    extract::{Path, State},
    routing::{get, post},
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
pub struct DocumentDto {
    pub id: Uuid,
    pub folder: String,
    pub title: String,
    pub doc_type: String,
    pub owner_name: String,
    pub tags: Vec<String>,
    pub sign_status: String,
    pub signed_by: Option<String>,
    pub signed_at: Option<DateTime<Utc>>,
    pub file_size_kb: i32,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateDocReq {
    pub folder: Option<String>,
    pub title: String,
    pub doc_type: Option<String>,
    pub tags: Option<Vec<String>>,
}

pub async fn list_docs(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<DocumentDto>>> {
    require_permission(&auth, "documents.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, DocumentDto>(
        "SELECT id, folder, title, doc_type, owner_name, tags, sign_status, signed_by, signed_at, file_size_kb, created_at FROM enterprise_documents ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_doc(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateDocReq>,
) -> ApiResult<Json<DocumentDto>> {
    require_permission(&auth, "documents.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, DocumentDto>(
        r#"
        INSERT INTO enterprise_documents (tenant_id, folder, title, doc_type, owner_name, tags)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, folder, title, doc_type, owner_name, tags, sign_status, signed_by, signed_at, file_size_kb, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.folder.unwrap_or_else(|| "Sözleşmeler".to_string()))
    .bind(req.title.trim())
    .bind(req.doc_type.unwrap_or_else(|| "PDF".to_string()).to_uppercase())
    .bind(&auth.email)
    .bind(req.tags.unwrap_or_default())
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn sign_doc(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<DocumentDto>> {
    require_permission(&auth, "documents.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, DocumentDto>(
        r#"
        UPDATE enterprise_documents
        SET sign_status = 'SIGNED', signed_by = $1, signed_at = NOW()
        WHERE id = $2
        RETURNING id, folder, title, doc_type, owner_name, tags, sign_status, signed_by, signed_at, file_size_kb, created_at
        "#,
    )
    .bind(&auth.email)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Document not found".into()))?;
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "document.signed", "document", Some(&id.to_string()), serde_json::json!({"title": row.title}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_docs).post(create_doc))
        .route("/{id}/sign", post(sign_doc))
}
