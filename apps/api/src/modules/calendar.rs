use axum::{
    extract::{Path, State},
    routing::{delete, get, patch},
    Json, Router,
};
use chrono::{DateTime, NaiveDate, Utc};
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
pub struct CalendarEventDto {
    pub id: Uuid,
    pub title: String,
    pub event_type: String,
    pub event_date: NaiveDate,
    pub start_time: String,
    pub end_time: String,
    pub location: Option<String>,
    pub attendees: Option<String>,
    pub notes: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateCalendarEventReq {
    pub title: String,
    pub event_type: Option<String>,
    pub event_date: NaiveDate,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub location: Option<String>,
    pub attendees: Option<String>,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct StatusReq {
    pub status: String,
}

pub async fn list_events(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<CalendarEventDto>>> {
    require_permission(&auth, "calendar.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, CalendarEventDto>(
        r#"
        SELECT id, title, event_type, event_date, start_time, end_time, location, attendees, notes, status, created_at
        FROM calendar_events
        ORDER BY event_date ASC, start_time ASC
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_event(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateCalendarEventReq>,
) -> ApiResult<Json<CalendarEventDto>> {
    require_permission(&auth, "calendar.write")?;
    if req.title.trim().is_empty() {
        return Err(ApiError::BadRequest("Title is required".into()));
    }
    let etype = req.event_type.unwrap_or_else(|| "MEETING".to_string()).to_uppercase();
    if !matches!(etype.as_str(), "MEETING" | "FACTORY_VISIT" | "AUDIT" | "DEADLINE") {
        return Err(ApiError::BadRequest("Invalid event_type".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, CalendarEventDto>(
        r#"
        INSERT INTO calendar_events (tenant_id, title, event_type, event_date, start_time, end_time, location, attendees, notes)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id, title, event_type, event_date, start_time, end_time, location, attendees, notes, status, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.title.trim())
    .bind(&etype)
    .bind(req.event_date)
    .bind(req.start_time.unwrap_or_else(|| "09:00".to_string()))
    .bind(req.end_time.unwrap_or_else(|| "10:00".to_string()))
    .bind(req.location)
    .bind(req.attendees)
    .bind(req.notes)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_status(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<StatusReq>,
) -> ApiResult<Json<CalendarEventDto>> {
    require_permission(&auth, "calendar.write")?;
    let status = req.status.to_uppercase();
    if !matches!(status.as_str(), "SCHEDULED" | "DONE" | "CANCELED") {
        return Err(ApiError::BadRequest("Invalid status".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, CalendarEventDto>(
        r#"
        UPDATE calendar_events SET status = $1 WHERE id = $2
        RETURNING id, title, event_type, event_date, start_time, end_time, location, attendees, notes, status, created_at
        "#,
    )
    .bind(&status)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Event not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn delete_event(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "calendar.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("DELETE FROM calendar_events WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/events", get(list_events).post(create_event))
        .route("/events/{id}/status", patch(update_status))
        .route("/events/{id}", delete(delete_event))
}
