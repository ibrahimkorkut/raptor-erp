use axum::{
    extract::{Path, State},
    routing::{get, patch, post},
    Json, Router,
};
use chrono::NaiveDate;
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
pub struct EventDto {
    pub id: Uuid,
    pub title: String,
    pub location: String,
    pub event_date: NaiveDate,
    pub capacity: i32,
    pub registered_count: i32,
    pub category: String,
    pub status: String,
}

#[derive(Deserialize)]
pub struct CreateEventReq {
    pub title: String,
    pub location: String,
    pub event_date: NaiveDate,
    pub capacity: Option<i32>,
    pub category: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct CourseDto {
    pub id: Uuid,
    pub title: String,
    pub category: String,
    pub instructor: String,
    pub duration_min: i32,
    pub enrolled_count: i32,
    pub completion_pct: i32,
    pub certified_count: i32,
}

#[derive(Deserialize)]
pub struct CreateCourseReq {
    pub title: String,
    pub category: Option<String>,
    pub instructor: String,
    pub duration_min: Option<i32>,
}

#[derive(Deserialize)]
pub struct ProgressReq {
    pub completion_pct: i32,
}

pub async fn list_events(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<EventDto>>> {
    require_permission(&auth, "events.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, EventDto>(
        "SELECT id, title, location, event_date, capacity, registered_count, category, status FROM events ORDER BY event_date ASC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_event(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateEventReq>,
) -> ApiResult<Json<EventDto>> {
    require_permission(&auth, "events.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, EventDto>(
        r#"
        INSERT INTO events (tenant_id, title, location, event_date, capacity, category)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, title, location, event_date, capacity, registered_count, category, status
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.title.trim())
    .bind(req.location.trim())
    .bind(req.event_date)
    .bind(req.capacity.unwrap_or(100))
    .bind(req.category.unwrap_or_else(|| "TRADE_FAIR".to_string()))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn register_attendee(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<EventDto>> {
    require_permission(&auth, "events.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, EventDto>(
        r#"
        UPDATE events
        SET registered_count = LEAST(capacity, registered_count + 1)
        WHERE id = $1
        RETURNING id, title, location, event_date, capacity, registered_count, category, status
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Event not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_courses(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<CourseDto>>> {
    require_permission(&auth, "events.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, CourseDto>(
        "SELECT id, title, category, instructor, duration_min, enrolled_count, completion_pct, certified_count FROM elearning_courses ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_course(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateCourseReq>,
) -> ApiResult<Json<CourseDto>> {
    require_permission(&auth, "events.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, CourseDto>(
        r#"
        INSERT INTO elearning_courses (tenant_id, title, category, instructor, duration_min)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, title, category, instructor, duration_min, enrolled_count, completion_pct, certified_count
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.title.trim())
    .bind(req.category.unwrap_or_else(|| "QUALITY".to_string()))
    .bind(req.instructor.trim())
    .bind(req.duration_min.unwrap_or(60))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_progress(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<ProgressReq>,
) -> ApiResult<Json<CourseDto>> {
    require_permission(&auth, "events.write")?;
    let pct = req.completion_pct.clamp(0, 100);
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, CourseDto>(
        r#"
        UPDATE elearning_courses
        SET completion_pct = $1,
            certified_count = CASE WHEN $1 = 100 AND completion_pct < 100 THEN certified_count + 1 ELSE certified_count END
        WHERE id = $2
        RETURNING id, title, category, instructor, duration_min, enrolled_count, completion_pct, certified_count
        "#,
    )
    .bind(pct)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Course not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/list", get(list_events).post(create_event))
        .route("/{id}/register", post(register_attendee))
        .route("/courses", get(list_courses).post(create_course))
        .route("/courses/{id}/progress", patch(update_progress))
}
