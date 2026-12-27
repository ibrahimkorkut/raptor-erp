use axum::{
    extract::{Path, State},
    routing::{get, patch},
    Json, Router,
};
use chrono::NaiveDate;
use rust_decimal::Decimal;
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
pub struct ProjectDto {
    pub id: Uuid,
    pub code: String,
    pub name: String,
    pub customer_name: Option<String>,
    pub manager_name: Option<String>,
    pub status: String,
    pub budget: Decimal,
    pub currency: String,
    pub deadline: Option<NaiveDate>,
}

#[derive(Deserialize)]
pub struct CreateProjectReq {
    pub code: String,
    pub name: String,
    pub customer_name: Option<String>,
    pub manager_name: Option<String>,
    pub budget: Option<Decimal>,
}

#[derive(Serialize, FromRow)]
pub struct TaskDto {
    pub id: Uuid,
    pub project_id: Uuid,
    pub project_name: String,
    pub title: String,
    pub assignee_name: Option<String>,
    pub stage: String,
    pub priority: String,
    pub planned_hours: Decimal,
    pub logged_hours: Decimal,
    pub due_date: Option<NaiveDate>,
}

#[derive(Deserialize)]
pub struct CreateTaskReq {
    pub project_id: Uuid,
    pub title: String,
    pub assignee_name: Option<String>,
    pub priority: Option<String>,
    pub planned_hours: Option<Decimal>,
}

#[derive(Deserialize)]
pub struct TaskStageReq {
    pub stage: String,
}

#[derive(Serialize, FromRow)]
pub struct TimesheetDto {
    pub id: Uuid,
    pub project_name: String,
    pub task_title: Option<String>,
    pub employee_name: String,
    pub work_date: NaiveDate,
    pub hours: Decimal,
    pub description: String,
    pub billable: bool,
}

#[derive(Deserialize)]
pub struct CreateTimesheetReq {
    pub project_id: Uuid,
    pub task_id: Option<Uuid>,
    pub employee_name: String,
    pub hours: Decimal,
    pub description: String,
    pub billable: Option<bool>,
}

pub async fn list_projects(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<ProjectDto>>> {
    require_permission(&auth, "projects.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ProjectDto>(
        "SELECT id, code, name, customer_name, manager_name, status, budget, currency, deadline FROM projects ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_project(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateProjectReq>,
) -> ApiResult<Json<ProjectDto>> {
    require_permission(&auth, "projects.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ProjectDto>(
        r#"
        INSERT INTO projects (tenant_id, code, name, customer_name, manager_name, budget)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, code, name, customer_name, manager_name, status, budget, currency, deadline
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.code.trim().to_uppercase())
    .bind(req.name.trim())
    .bind(req.customer_name)
    .bind(req.manager_name)
    .bind(req.budget.unwrap_or_default())
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_tasks(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<TaskDto>>> {
    require_permission(&auth, "projects.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, TaskDto>(
        r#"
        SELECT t.id, t.project_id, p.name AS project_name, t.title, t.assignee_name,
               t.stage, t.priority, t.planned_hours, t.logged_hours, t.due_date
        FROM project_tasks t JOIN projects p ON p.id = t.project_id
        ORDER BY t.created_at DESC
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_task(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateTaskReq>,
) -> ApiResult<Json<TaskDto>> {
    require_permission(&auth, "projects.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO project_tasks (tenant_id, project_id, title, assignee_name, priority, planned_hours) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
    )
    .bind(auth.tenant_id)
    .bind(req.project_id)
    .bind(req.title.trim())
    .bind(req.assignee_name)
    .bind(req.priority.unwrap_or_else(|| "MEDIUM".to_string()).to_uppercase())
    .bind(req.planned_hours.unwrap_or_else(|| Decimal::from(8)))
    .fetch_one(&mut *tx)
    .await?;

    let row = sqlx::query_as::<_, TaskDto>(
        "SELECT t.id, t.project_id, p.name AS project_name, t.title, t.assignee_name, t.stage, t.priority, t.planned_hours, t.logged_hours, t.due_date FROM project_tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = $1",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_task_stage(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<TaskStageReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "projects.write")?;
    let stage = req.stage.to_uppercase();
    if !matches!(stage.as_str(), "BACKLOG" | "IN_PROGRESS" | "REVIEW" | "DONE") {
        return Err(ApiError::BadRequest("Invalid task stage".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("UPDATE project_tasks SET stage = $1 WHERE id = $2").bind(&stage).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true, "stage": stage })))
}

pub async fn list_timesheets(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<TimesheetDto>>> {
    require_permission(&auth, "projects.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, TimesheetDto>(
        r#"
        SELECT ts.id, p.name AS project_name, t.title AS task_title, ts.employee_name,
               ts.work_date, ts.hours, ts.description, ts.billable
        FROM timesheets ts
        JOIN projects p ON p.id = ts.project_id
        LEFT JOIN project_tasks t ON t.id = ts.task_id
        ORDER BY ts.work_date DESC, ts.created_at DESC
        LIMIT 50
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_timesheet(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateTimesheetReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "projects.write")?;
    if req.hours <= Decimal::ZERO {
        return Err(ApiError::BadRequest("Hours must be positive".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO timesheets (tenant_id, project_id, task_id, employee_name, hours, description, billable) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
    )
    .bind(auth.tenant_id)
    .bind(req.project_id)
    .bind(req.task_id)
    .bind(req.employee_name.trim())
    .bind(req.hours)
    .bind(req.description.trim())
    .bind(req.billable.unwrap_or(true))
    .fetch_one(&mut *tx)
    .await?;

    if let Some(tid) = req.task_id {
        sqlx::query("UPDATE project_tasks SET logged_hours = logged_hours + $1 WHERE id = $2")
            .bind(req.hours)
            .bind(tid)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true, "id": id })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_projects).post(create_project))
        .route("/tasks", get(list_tasks).post(create_task))
        .route("/tasks/{id}/stage", patch(update_task_stage))
        .route("/timesheets", get(list_timesheets).post(create_timesheet))
}
