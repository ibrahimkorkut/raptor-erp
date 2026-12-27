use axum::{
    extract::{Query, State},
    http::{header, HeaderValue},
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    error::ApiResult,
    infrastructure::db::begin_tenant_tx,
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Deserialize)]
pub struct AuditQuery {
    pub limit: Option<i64>,
    pub action: Option<String>,
    pub entity_type: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct AuditLogDto {
    pub id: Uuid,
    pub actor_email: Option<String>,
    pub action: String,
    pub entity_type: String,
    pub entity_id: Option<String>,
    pub metadata: serde_json::Value,
    pub before_values: Option<serde_json::Value>,
    pub after_values: Option<serde_json::Value>,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    pub created_at: DateTime<Utc>,
}

async fn query_audit_rows(
    state: &AppState,
    auth: &AuthContext,
    q: &AuditQuery,
) -> ApiResult<Vec<AuditLogDto>> {
    let limit = q.limit.unwrap_or(50).clamp(1, 500);
    let action_filter = q.action.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let entity_filter = q
        .entity_type
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, AuditLogDto>(
        r#"
        SELECT a.id, u.email AS actor_email, a.action, a.entity_type, a.entity_id,
               a.metadata, a.before_values, a.after_values, a.ip_address, a.user_agent, a.created_at
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.actor_user_id
        WHERE ($1::text IS NULL OR a.action ILIKE '%' || $1 || '%')
          AND ($2::text IS NULL OR a.entity_type = $2)
        ORDER BY a.created_at DESC
        LIMIT $3
        "#,
    )
    .bind(action_filter)
    .bind(entity_filter)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(rows)
}

pub async fn list_audit_logs(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(q): Query<AuditQuery>,
) -> ApiResult<Json<Vec<AuditLogDto>>> {
    require_permission(&auth, "audit.read")?;
    let rows = query_audit_rows(&state, &auth, &q).await?;
    Ok(Json(rows))
}

pub async fn export_audit_csv(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(q): Query<AuditQuery>,
) -> ApiResult<impl IntoResponse> {
    require_permission(&auth, "audit.read")?;
    let rows = query_audit_rows(&state, &auth, &q).await?;
    let mut csv = String::from("\u{FEFF}timestamp,actor_email,action,entity_type,entity_id,ip_address,before_values,after_values\n");
    for r in rows {
        let esc = |s: &str| format!("\"{}\"", s.replace('"', "\"\""));
        csv.push_str(&format!(
            "{},{},{},{},{},{},{},{}\n",
            esc(&r.created_at.to_rfc3339()),
            esc(r.actor_email.as_deref().unwrap_or("")),
            esc(&r.action),
            esc(&r.entity_type),
            esc(r.entity_id.as_deref().unwrap_or("")),
            esc(r.ip_address.as_deref().unwrap_or("")),
            esc(&r.before_values.map(|v| v.to_string()).unwrap_or_default()),
            esc(&r.after_values.map(|v| v.to_string()).unwrap_or_default()),
        ));
    }
    Ok((
        [
            (header::CONTENT_TYPE, HeaderValue::from_static("text/csv; charset=utf-8")),
            (
                header::CONTENT_DISPOSITION,
                HeaderValue::from_static("attachment; filename=\"raptor-audit-logs.csv\""),
            ),
        ],
        csv,
    ))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_audit_logs))
        .route("/export", get(export_audit_csv))
}
