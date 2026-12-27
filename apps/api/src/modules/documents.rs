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
    crypto::sha256_hex,
    error::{ApiError, ApiResult},
    infrastructure::db::{begin_tenant_tx, write_audit, write_audit_diff},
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

#[derive(Serialize, FromRow)]
pub struct DocumentVersionDto {
    pub id: Uuid,
    pub document_id: Uuid,
    pub version_no: i32,
    pub storage_backend: String,
    pub storage_key: String,
    pub sha256_checksum: String,
    pub mime_type: String,
    pub size_bytes: i64,
    pub notes: Option<String>,
    pub uploaded_by: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateVersionReq {
    pub content_base64_or_text: Option<String>,
    pub mime_type: Option<String>,
    pub size_bytes: Option<i64>,
    pub notes: Option<String>,
}

pub async fn list_versions(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<Vec<DocumentVersionDto>>> {
    require_permission(&auth, "documents.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, DocumentVersionDto>(
        "SELECT id, document_id, version_no, storage_backend, storage_key, sha256_checksum, mime_type, size_bytes, notes, uploaded_by, created_at FROM document_versions WHERE document_id = $1 ORDER BY version_no DESC",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_version(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<CreateVersionReq>,
) -> ApiResult<Json<DocumentVersionDto>> {
    require_permission(&auth, "documents.write")?;
    let payload = req.content_base64_or_text.unwrap_or_else(|| format!("doc:{id}:{}", Utc::now().timestamp()));
    let checksum = sha256_hex(&payload);
    let size = req.size_bytes.unwrap_or(payload.len() as i64);
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let next_ver: i32 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(version_no), 0) + 1 FROM document_versions WHERE document_id = $1",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    let key = format!("tenants/{}/docs/{}/v{}.bin", auth.tenant_id, id, next_ver);
    let row = sqlx::query_as::<_, DocumentVersionDto>(
        r#"
        INSERT INTO document_versions (tenant_id, document_id, version_no, storage_backend, storage_key, sha256_checksum, mime_type, size_bytes, notes, uploaded_by)
        VALUES ($1, $2, $3, 'OBJECT_STORAGE', $4, $5, $6, $7, $8, $9)
        RETURNING id, document_id, version_no, storage_backend, storage_key, sha256_checksum, mime_type, size_bytes, notes, uploaded_by, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(id)
    .bind(next_ver)
    .bind(&key)
    .bind(&checksum)
    .bind(req.mime_type.unwrap_or_else(|| "application/pdf".into()))
    .bind(size)
    .bind(req.notes.as_deref())
    .bind(&auth.email)
    .fetch_one(&mut *tx)
    .await?;

    write_audit_diff(&mut tx, auth.tenant_id, Some(auth.user_id), "document.version_uploaded", "document", Some(&id.to_string()), serde_json::json!({"version_no": next_ver, "sha256": checksum}), None, None, auth.ip_address.as_deref(), auth.user_agent.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_docs).post(create_doc))
        .route("/{id}/sign", post(sign_doc))
        .route("/{id}/versions", get(list_versions).post(create_version))
}
