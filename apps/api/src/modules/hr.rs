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
    infrastructure::db::{begin_tenant_tx, write_audit},
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct DepartmentDto {
    pub id: Uuid,
    pub code: String,
    pub name: String,
}

#[derive(Serialize, FromRow)]
pub struct EmployeeDto {
    pub id: Uuid,
    pub employee_no: String,
    pub full_name: String,
    pub email: Option<String>,
    pub department_name: Option<String>,
    pub position_title: Option<String>,
    pub hire_date: NaiveDate,
    pub base_salary: Decimal,
    pub currency: String,
    pub shift_code: String,
    pub status: String,
}

#[derive(Deserialize)]
pub struct CreateEmployeeReq {
    pub employee_no: String,
    pub full_name: String,
    pub email: Option<String>,
    pub department_id: Option<Uuid>,
    pub base_salary: Decimal,
    pub shift_code: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct LeaveDto {
    pub id: Uuid,
    pub employee_id: Uuid,
    pub employee_name: String,
    pub leave_type: String,
    pub start_date: NaiveDate,
    pub end_date: NaiveDate,
    pub days: Decimal,
    pub status: String,
    pub reason: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateLeaveReq {
    pub employee_id: Uuid,
    pub leave_type: Option<String>,
    pub start_date: NaiveDate,
    pub end_date: NaiveDate,
    pub days: Decimal,
    pub reason: Option<String>,
}

#[derive(Deserialize)]
pub struct LeaveDecisionReq {
    pub status: String,
}

pub async fn list_departments(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<DepartmentDto>>> {
    require_permission(&auth, "hr.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, DepartmentDto>("SELECT id, code, name FROM departments ORDER BY code")
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn list_employees(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<EmployeeDto>>> {
    require_permission(&auth, "hr.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, EmployeeDto>(
        r#"
        SELECT e.id, e.employee_no, e.full_name, e.email,
               d.name AS department_name, jp.title AS position_title,
               e.hire_date, e.base_salary, e.currency, e.shift_code, e.status
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN job_positions jp ON jp.id = e.position_id
        ORDER BY e.employee_no
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_employee(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateEmployeeReq>,
) -> ApiResult<Json<EmployeeDto>> {
    require_permission(&auth, "hr.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO employees (tenant_id, employee_no, full_name, email, department_id, base_salary, shift_code)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.employee_no.trim().to_uppercase())
    .bind(req.full_name.trim())
    .bind(req.email)
    .bind(req.department_id)
    .bind(req.base_salary)
    .bind(req.shift_code.unwrap_or_else(|| "DAY_08_17".to_string()))
    .fetch_one(&mut *tx)
    .await?;

    let row = sqlx::query_as::<_, EmployeeDto>(
        r#"
        SELECT e.id, e.employee_no, e.full_name, e.email,
               d.name AS department_name, jp.title AS position_title,
               e.hire_date, e.base_salary, e.currency, e.shift_code, e.status
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN job_positions jp ON jp.id = e.position_id
        WHERE e.id = $1
        "#,
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "hr.employee_created", "employee", Some(&id.to_string()), serde_json::json!({"employee_no": row.employee_no}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_leaves(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<LeaveDto>>> {
    require_permission(&auth, "hr.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, LeaveDto>(
        r#"
        SELECT l.id, l.employee_id, e.full_name AS employee_name, l.leave_type,
               l.start_date, l.end_date, l.days, l.status, l.reason
        FROM leave_requests l JOIN employees e ON e.id = l.employee_id
        ORDER BY l.created_at DESC
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_leave(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateLeaveReq>,
) -> ApiResult<Json<LeaveDto>> {
    require_permission(&auth, "hr.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO leave_requests (tenant_id, employee_id, leave_type, start_date, end_date, days, reason) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
    )
    .bind(auth.tenant_id)
    .bind(req.employee_id)
    .bind(req.leave_type.unwrap_or_else(|| "ANNUAL".to_string()).to_uppercase())
    .bind(req.start_date)
    .bind(req.end_date)
    .bind(req.days)
    .bind(req.reason)
    .fetch_one(&mut *tx)
    .await?;

    let row = sqlx::query_as::<_, LeaveDto>(
        r#"
        SELECT l.id, l.employee_id, e.full_name AS employee_name, l.leave_type,
               l.start_date, l.end_date, l.days, l.status, l.reason
        FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE l.id = $1
        "#,
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn decide_leave(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<LeaveDecisionReq>,
) -> ApiResult<Json<LeaveDto>> {
    require_permission(&auth, "hr.approve")?;
    let status = req.status.to_uppercase();
    if status != "APPROVED" && status != "REJECTED" {
        return Err(ApiError::BadRequest("Decision must be APPROVED or REJECTED".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let updated = sqlx::query("UPDATE leave_requests SET status = $1, reviewed_by = $2, reviewed_at = NOW() WHERE id = $3")
        .bind(&status)
        .bind(auth.user_id)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    if updated.rows_affected() == 0 {
        return Err(ApiError::NotFound("Leave request not found".into()));
    }
    let row = sqlx::query_as::<_, LeaveDto>(
        r#"
        SELECT l.id, l.employee_id, e.full_name AS employee_name, l.leave_type,
               l.start_date, l.end_date, l.days, l.status, l.reason
        FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE l.id = $1
        "#,
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "hr.leave_decided", "leave_request", Some(&id.to_string()), serde_json::json!({"status": status}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/departments", get(list_departments))
        .route("/employees", get(list_employees).post(create_employee))
        .route("/leaves", get(list_leaves).post(create_leave))
        .route("/leaves/{id}/decision", patch(decide_leave))
}
