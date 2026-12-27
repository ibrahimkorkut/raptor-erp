use axum::{
    extract::{Path, State},
    routing::{get, patch},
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
pub struct QualityCheckDto {
    pub id: Uuid,
    pub check_no: String,
    pub product_name: String,
    pub lot_number: Option<String>,
    pub control_point: String,
    pub measured_value: Option<String>,
    pub tolerance: Option<String>,
    pub result: String,
    pub inspector_name: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateQcReq {
    pub product_name: String,
    pub lot_number: Option<String>,
    pub control_point: String,
    pub measured_value: Option<String>,
    pub tolerance: Option<String>,
}

#[derive(Deserialize)]
pub struct QcResultReq {
    pub result: String,
}

#[derive(Serialize, FromRow)]
pub struct QualityAlertDto {
    pub id: Uuid,
    pub alert_no: String,
    pub title: String,
    pub product_name: Option<String>,
    pub severity: String,
    pub stage: String,
    pub root_cause: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateAlertReq {
    pub title: String,
    pub product_name: Option<String>,
    pub severity: Option<String>,
    pub root_cause: Option<String>,
}

pub async fn list_checks(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<QualityCheckDto>>> {
    require_permission(&auth, "quality.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, QualityCheckDto>(
        "SELECT id, check_no, product_name, lot_number, control_point, measured_value, tolerance, result, inspector_name, created_at FROM quality_checks ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_check(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateQcReq>,
) -> ApiResult<Json<QualityCheckDto>> {
    require_permission(&auth, "quality.write")?;
    let check_no = format!("QC-{}", &Uuid::new_v4().to_string()[..6].to_uppercase());
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, QualityCheckDto>(
        r#"
        INSERT INTO quality_checks (tenant_id, check_no, product_name, lot_number, control_point, measured_value, tolerance, inspector_name)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, check_no, product_name, lot_number, control_point, measured_value, tolerance, result, inspector_name, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&check_no)
    .bind(req.product_name.trim())
    .bind(req.lot_number)
    .bind(req.control_point.trim())
    .bind(req.measured_value)
    .bind(req.tolerance)
    .bind(&auth.email)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_result(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<QcResultReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "quality.write")?;
    let res = req.result.to_uppercase();
    if !matches!(res.as_str(), "PENDING" | "PASS" | "FAIL") {
        return Err(ApiError::BadRequest("Invalid QC result".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("UPDATE quality_checks SET result = $1 WHERE id = $2").bind(&res).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true, "result": res })))
}

pub async fn list_alerts(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<QualityAlertDto>>> {
    require_permission(&auth, "quality.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, QualityAlertDto>(
        "SELECT id, alert_no, title, product_name, severity, stage, root_cause, created_at FROM quality_alerts ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_alert(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateAlertReq>,
) -> ApiResult<Json<QualityAlertDto>> {
    require_permission(&auth, "quality.write")?;
    let alert_no = format!("NCR-{}", &Uuid::new_v4().to_string()[..6].to_uppercase());
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, QualityAlertDto>(
        r#"
        INSERT INTO quality_alerts (tenant_id, alert_no, title, product_name, severity, root_cause)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, alert_no, title, product_name, severity, stage, root_cause, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&alert_no)
    .bind(req.title.trim())
    .bind(req.product_name)
    .bind(req.severity.unwrap_or_else(|| "MAJOR".to_string()).to_uppercase())
    .bind(req.root_cause)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/checks", get(list_checks).post(create_check))
        .route("/checks/{id}/result", patch(update_result))
        .route("/alerts", get(list_alerts).post(create_alert))
}
