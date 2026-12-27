use axum::{
    extract::{Path, State},
    routing::{get, patch, post},
    Json, Router,
};
use chrono::{DateTime, NaiveDate, Utc};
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

// --- Odoo HR Expansion: Expenses, Attendance, Recruitment ---

#[derive(Serialize, FromRow)]
pub struct ExpenseDto {
    pub id: Uuid,
    pub employee_name: String,
    pub category: String,
    pub description: String,
    pub amount: Decimal,
    pub currency: String,
    pub expense_date: NaiveDate,
    pub status: String,
}

#[derive(Deserialize)]
pub struct CreateExpenseReq {
    pub employee_name: String,
    pub category: Option<String>,
    pub description: String,
    pub amount: Decimal,
    pub currency: Option<String>,
    pub expense_date: Option<NaiveDate>,
}

#[derive(Serialize, FromRow)]
pub struct AttendanceDto {
    pub id: Uuid,
    pub employee_name: String,
    pub check_in: DateTime<Utc>,
    pub check_out: Option<DateTime<Utc>>,
    pub worked_hours: Option<Decimal>,
    pub location: String,
}

#[derive(Deserialize)]
pub struct CheckInReq {
    pub employee_name: String,
    pub location: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct ApplicantDto {
    pub id: Uuid,
    pub full_name: String,
    pub job_title: String,
    pub email: Option<String>,
    pub source: String,
    pub expected_salary: Decimal,
    pub stage: String,
}

#[derive(Deserialize)]
pub struct CreateApplicantReq {
    pub full_name: String,
    pub job_title: String,
    pub email: Option<String>,
    pub source: Option<String>,
    pub expected_salary: Option<Decimal>,
}

#[derive(Deserialize)]
pub struct StageReq {
    pub stage: String,
}

pub async fn list_expenses(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<ExpenseDto>>> {
    require_permission(&auth, "hr.expenses.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ExpenseDto>(
        "SELECT id, employee_name, category, description, amount, currency, expense_date, status FROM hr_expenses ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_expense(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateExpenseReq>,
) -> ApiResult<Json<ExpenseDto>> {
    require_permission(&auth, "hr.expenses.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ExpenseDto>(
        r#"
        INSERT INTO hr_expenses (tenant_id, employee_name, category, description, amount, currency, expense_date)
        VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, CURRENT_DATE))
        RETURNING id, employee_name, category, description, amount, currency, expense_date, status
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.employee_name.trim())
    .bind(req.category.unwrap_or_else(|| "TRAVEL".to_string()).to_uppercase())
    .bind(req.description.trim())
    .bind(req.amount)
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .bind(req.expense_date)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn decide_expense(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<LeaveDecisionReq>,
) -> ApiResult<Json<ExpenseDto>> {
    require_permission(&auth, "hr.expenses.approve")?;
    let status = req.status.to_uppercase();
    if status != "APPROVED" && status != "REJECTED" {
        return Err(ApiError::BadRequest("Decision must be APPROVED or REJECTED".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ExpenseDto>(
        r#"
        UPDATE hr_expenses SET status = $1 WHERE id = $2
        RETURNING id, employee_name, category, description, amount, currency, expense_date, status
        "#,
    )
    .bind(&status)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Expense not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_attendance(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<AttendanceDto>>> {
    require_permission(&auth, "hr.attendance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, AttendanceDto>(
        "SELECT id, employee_name, check_in, check_out, worked_hours, location FROM hr_attendances ORDER BY check_in DESC LIMIT 100",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn check_in(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CheckInReq>,
) -> ApiResult<Json<AttendanceDto>> {
    require_permission(&auth, "hr.attendance.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, AttendanceDto>(
        r#"
        INSERT INTO hr_attendances (tenant_id, employee_name, location)
        VALUES ($1, $2, $3)
        RETURNING id, employee_name, check_in, check_out, worked_hours, location
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.employee_name.trim())
    .bind(req.location.unwrap_or_else(|| "BOSB Ana Fabrika".to_string()))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn check_out(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<AttendanceDto>> {
    require_permission(&auth, "hr.attendance.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, AttendanceDto>(
        r#"
        UPDATE hr_attendances
        SET check_out = NOW(),
            worked_hours = ROUND((EXTRACT(EPOCH FROM (NOW() - check_in)) / 3600.0)::numeric, 2)
        WHERE id = $1
        RETURNING id, employee_name, check_in, check_out, worked_hours, location
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Attendance record not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_applicants(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<ApplicantDto>>> {
    require_permission(&auth, "hr.recruitment.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ApplicantDto>(
        "SELECT id, full_name, job_title, email, source, expected_salary, stage FROM hr_applicants ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_applicant(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateApplicantReq>,
) -> ApiResult<Json<ApplicantDto>> {
    require_permission(&auth, "hr.recruitment.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ApplicantDto>(
        r#"
        INSERT INTO hr_applicants (tenant_id, full_name, job_title, email, source, expected_salary)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, full_name, job_title, email, source, expected_salary, stage
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.full_name.trim())
    .bind(req.job_title.trim())
    .bind(req.email)
    .bind(req.source.unwrap_or_else(|| "LINKEDIN".to_string()))
    .bind(req.expected_salary.unwrap_or(Decimal::ZERO))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_applicant_stage(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<StageReq>,
) -> ApiResult<Json<ApplicantDto>> {
    require_permission(&auth, "hr.recruitment.write")?;
    let stage = req.stage.to_uppercase();
    if !matches!(stage.as_str(), "NEW" | "INTERVIEW" | "OFFER" | "HIRED") {
        return Err(ApiError::BadRequest("Invalid applicant stage".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ApplicantDto>(
        r#"
        UPDATE hr_applicants SET stage = $1 WHERE id = $2
        RETURNING id, full_name, job_title, email, source, expected_salary, stage
        "#,
    )
    .bind(&stage)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Applicant not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/departments", get(list_departments))
        .route("/employees", get(list_employees).post(create_employee))
        .route("/leaves", get(list_leaves).post(create_leave))
        .route("/leaves/{id}/decision", patch(decide_leave))
        .route("/expenses", get(list_expenses).post(create_expense))
        .route("/expenses/{id}/decision", patch(decide_expense))
        .route("/attendance", get(list_attendance))
        .route("/attendance/check-in", post(check_in))
        .route("/attendance/{id}/check-out", post(check_out))
        .route("/applicants", get(list_applicants).post(create_applicant))
        .route("/applicants/{id}/stage", patch(update_applicant_stage))
}
