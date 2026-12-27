use axum::{
    extract::{Path, State},
    routing::{get, patch},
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
pub struct EquipmentDto {
    pub id: Uuid,
    pub code: String,
    pub name: String,
    pub category: String,
    pub serial_no: Option<String>,
    pub work_center: Option<String>,
    pub health_score: i32,
    pub next_service_date: Option<NaiveDate>,
    pub status: String,
}

#[derive(Serialize, FromRow)]
pub struct MaintenanceReqDto {
    pub id: Uuid,
    pub req_no: String,
    pub equipment_name: Option<String>,
    pub title: String,
    pub maintenance_type: String,
    pub priority: String,
    pub stage: String,
    pub technician_name: Option<String>,
    pub scheduled_date: Option<NaiveDate>,
}

#[derive(Deserialize)]
pub struct CreateMaintReq {
    pub equipment_id: Option<Uuid>,
    pub title: String,
    pub maintenance_type: Option<String>,
    pub priority: Option<String>,
    pub technician_name: Option<String>,
}

#[derive(Deserialize)]
pub struct StageReq {
    pub stage: String,
}

#[derive(Serialize, FromRow)]
pub struct FleetDto {
    pub id: Uuid,
    pub plate_no: String,
    pub model: String,
    pub driver_name: Option<String>,
    pub vehicle_type: String,
    pub odometer_km: i32,
    pub status: String,
    pub next_inspection_date: Option<NaiveDate>,
}

pub async fn list_equipment(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<EquipmentDto>>> {
    require_permission(&auth, "maintenance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, EquipmentDto>(
        "SELECT id, code, name, category, serial_no, work_center, health_score, next_service_date, status FROM equipment ORDER BY code",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn list_requests(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<MaintenanceReqDto>>> {
    require_permission(&auth, "maintenance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, MaintenanceReqDto>(
        r#"
        SELECT r.id, r.req_no, e.name AS equipment_name, r.title, r.maintenance_type,
               r.priority, r.stage, r.technician_name, r.scheduled_date
        FROM maintenance_requests r
        LEFT JOIN equipment e ON e.id = r.equipment_id
        ORDER BY r.created_at DESC
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_request(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateMaintReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "maintenance.write")?;
    let req_no = format!("MNT-{}", &Uuid::new_v4().to_string()[..6].to_uppercase());
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO maintenance_requests (tenant_id, req_no, equipment_id, title, maintenance_type, priority, technician_name, scheduled_date) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_DATE) RETURNING id",
    )
    .bind(auth.tenant_id)
    .bind(&req_no)
    .bind(req.equipment_id)
    .bind(req.title.trim())
    .bind(req.maintenance_type.unwrap_or_else(|| "PREVENTIVE".to_string()).to_uppercase())
    .bind(req.priority.unwrap_or_else(|| "MEDIUM".to_string()).to_uppercase())
    .bind(req.technician_name)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true, "id": id, "req_no": req_no })))
}

pub async fn update_request_stage(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<StageReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "maintenance.write")?;
    let stage = req.stage.to_uppercase();
    if !matches!(stage.as_str(), "NEW" | "IN_PROGRESS" | "REPAIRED" | "SCRAP") {
        return Err(ApiError::BadRequest("Invalid maintenance stage".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("UPDATE maintenance_requests SET stage = $1 WHERE id = $2").bind(&stage).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true, "stage": stage })))
}

pub async fn list_fleet(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<FleetDto>>> {
    require_permission(&auth, "maintenance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, FleetDto>(
        "SELECT id, plate_no, model, driver_name, vehicle_type, odometer_km, status, next_inspection_date FROM fleet_vehicles ORDER BY plate_no",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/equipment", get(list_equipment))
        .route("/requests", get(list_requests).post(create_request))
        .route("/requests/{id}/stage", patch(update_request_stage))
        .route("/fleet", get(list_fleet))
}
