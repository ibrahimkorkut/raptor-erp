use axum::{
    extract::{Path, State},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, NaiveDate, Utc};
use rust_decimal::{prelude::ToPrimitive, Decimal};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::{FromRow, Row};
use uuid::Uuid;

use crate::{
    error::{ApiError, ApiResult},
    infrastructure::{
        db::{begin_tenant_tx, write_audit_diff},
        outbox::enqueue_outbox_event,
    },
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Debug, Clone, Serialize)]
pub struct OeeMetrics {
    pub availability_pct: f64,
    pub performance_pct: f64,
    pub quality_pct: f64,
    pub oee_pct: f64,
}

/// Deterministic OEE calculation (`A × P × Q`), clamped to `0..=100`.
pub fn compute_oee(
    planned_min: f64,
    downtime_min: f64,
    ideal_cycle_sec: f64,
    good_qty: f64,
    scrap_qty: f64,
) -> OeeMetrics {
    let run_min = (planned_min - downtime_min).max(0.0);
    let total_qty = (good_qty + scrap_qty).max(0.0);
    let availability = if planned_min > 0.0 {
        (run_min / planned_min).clamp(0.0, 1.0)
    } else {
        0.0
    };
    let performance = if run_min > 0.0 && ideal_cycle_sec > 0.0 {
        ((ideal_cycle_sec * total_qty) / (run_min * 60.0)).clamp(0.0, 1.0)
    } else {
        0.0
    };
    let quality = if total_qty > 0.0 {
        (good_qty / total_qty).clamp(0.0, 1.0)
    } else {
        1.0
    };
    let oee = availability * performance * quality;
    let r2 = |v: f64| (v * 10000.0).round() / 100.0;
    OeeMetrics {
        availability_pct: r2(availability),
        performance_pct: r2(performance),
        quality_pct: r2(quality),
        oee_pct: r2(oee),
    }
}

/// Predictive failure risk score (`0..=100`) relative to high threshold.
pub fn compute_failure_risk(metric_value: f64, threshold_high: f64) -> i32 {
    if threshold_high <= 0.0 {
        return 0;
    }
    let ratio = metric_value / threshold_high;
    if ratio >= 1.2 {
        98
    } else if ratio >= 1.0 {
        80 + (((ratio - 1.0) / 0.2) * 18.0).round() as i32
    } else {
        (ratio * 80.0).clamp(0.0, 79.0).round() as i32
    }
}

#[derive(Serialize, FromRow)]
pub struct WorkCenterDto {
    pub id: Uuid,
    pub code: String,
    pub name: String,
    pub capacity_per_hour: Decimal,
    pub ideal_cycle_sec: Decimal,
    pub status: String,
    pub current_operator: Option<String>,
    pub target_qty: Decimal,
    pub produced_qty: Decimal,
    pub scrap_qty: Decimal,
}

#[derive(Deserialize)]
pub struct LogEventReq {
    pub work_center_id: Uuid,
    pub work_order_no: Option<String>,
    pub operator_name: Option<String>,
    pub good_qty: Decimal,
    pub scrap_qty: Option<Decimal>,
    pub scrap_reason: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct DowntimeDto {
    pub id: Uuid,
    pub work_center_id: Uuid,
    pub category: String,
    pub reason: String,
    pub duration_min: i32,
    pub started_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct LogDowntimeReq {
    pub work_center_id: Uuid,
    pub category: Option<String>,
    pub reason: String,
    pub duration_min: i32,
}

#[derive(Serialize, FromRow)]
pub struct ScheduleDto {
    pub id: Uuid,
    pub equipment_name: String,
    pub interval_days: i32,
    pub next_due_at: DateTime<Utc>,
    pub estimated_cost: Decimal,
    pub status: String,
}

#[derive(Serialize, FromRow)]
pub struct CostLogDto {
    pub id: Uuid,
    pub equipment_name: String,
    pub cost_type: String,
    pub amount: Decimal,
    pub notes: Option<String>,
    pub incurred_at: NaiveDate,
}

#[derive(Serialize, FromRow)]
pub struct SensorDto {
    pub id: Uuid,
    pub equipment_name: String,
    pub metric_name: String,
    pub metric_value: Decimal,
    pub threshold_high: Decimal,
    pub risk_score: i32,
    pub recorded_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct IngestSensorReq {
    pub equipment_name: String,
    pub metric_name: String,
    pub metric_value: f64,
    pub threshold_high: f64,
}

#[derive(Serialize, FromRow)]
pub struct ProdScheduleDto {
    pub id: Uuid,
    pub work_center_id: Uuid,
    pub work_center_code: String,
    pub work_order_no: String,
    pub product_name: String,
    pub planned_qty: Decimal,
    pub start_at: DateTime<Utc>,
    pub end_at: DateTime<Utc>,
    pub load_pct: i32,
    pub status: String,
}

#[derive(Deserialize)]
pub struct CreatePlanReq {
    pub work_center_id: Uuid,
    pub work_order_no: String,
    pub product_name: String,
    pub planned_qty: Decimal,
    pub load_pct: Option<i32>,
}

#[derive(Serialize, FromRow, Clone)]
pub struct TraceLotDto {
    pub id: Uuid,
    pub lot_code: String,
    pub lot_type: String,
    pub entity_name: String,
    pub supplier_name: Option<String>,
    pub work_center: Option<String>,
    pub operator_name: Option<String>,
    pub qc_status: String,
    pub warehouse_code: Option<String>,
    pub customer_name: Option<String>,
    pub qr_payload: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateLotReq {
    pub lot_code: String,
    pub lot_type: String,
    pub entity_name: String,
    pub supplier_name: Option<String>,
    pub work_center: Option<String>,
    pub operator_name: Option<String>,
    pub qc_status: Option<String>,
    pub warehouse_code: Option<String>,
    pub customer_name: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateEdgeReq {
    pub parent_lot_id: Uuid,
    pub child_lot_id: Uuid,
    pub relation_type: Option<String>,
}

pub async fn list_work_centers(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<WorkCenterDto>>> {
    require_permission(&auth, "mes.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, WorkCenterDto>(
        "SELECT id, code, name, capacity_per_hour, ideal_cycle_sec, status, current_operator, target_qty, produced_qty, scrap_qty FROM mes_work_centers ORDER BY code",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn log_event(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<LogEventReq>,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "mes.write")?;
    let scrap = req.scrap_qty.unwrap_or(Decimal::ZERO);
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query(
        "INSERT INTO mes_production_events (tenant_id, work_center_id, work_order_no, operator_name, good_qty, scrap_qty, scrap_reason) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(auth.tenant_id)
    .bind(req.work_center_id)
    .bind(req.work_order_no.as_deref())
    .bind(req.operator_name.as_deref())
    .bind(req.good_qty)
    .bind(scrap)
    .bind(req.scrap_reason.as_deref())
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "UPDATE mes_work_centers SET produced_qty = produced_qty + $1, scrap_qty = scrap_qty + $2, updated_at = NOW() WHERE id = $3",
    )
    .bind(req.good_qty)
    .bind(scrap)
    .bind(req.work_center_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn list_downtimes(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<DowntimeDto>>> {
    require_permission(&auth, "mes.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, DowntimeDto>(
        "SELECT id, work_center_id, category, reason, duration_min, started_at FROM mes_downtime_logs ORDER BY started_at DESC LIMIT 50",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn log_downtime(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<LogDowntimeReq>,
) -> ApiResult<Json<DowntimeDto>> {
    require_permission(&auth, "mes.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, DowntimeDto>(
        "INSERT INTO mes_downtime_logs (tenant_id, work_center_id, category, reason, duration_min) VALUES ($1, $2, $3, $4, $5) RETURNING id, work_center_id, category, reason, duration_min, started_at",
    )
    .bind(auth.tenant_id)
    .bind(req.work_center_id)
    .bind(req.category.unwrap_or_else(|| "UNPLANNED".into()).to_uppercase())
    .bind(req.reason.trim())
    .bind(req.duration_min.max(1))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn get_oee(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "oee.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let wcs = sqlx::query_as::<_, WorkCenterDto>(
        "SELECT id, code, name, capacity_per_hour, ideal_cycle_sec, status, current_operator, target_qty, produced_qty, scrap_qty FROM mes_work_centers ORDER BY code",
    )
    .fetch_all(&mut *tx)
    .await?;
    let dts = sqlx::query("SELECT work_center_id, COALESCE(SUM(duration_min), 0)::bigint AS mins FROM mes_downtime_logs GROUP BY work_center_id")
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;

    let mut per_machine = Vec::new();
    let mut sum_a = 0.0;
    let mut sum_p = 0.0;
    let mut sum_q = 0.0;
    let mut sum_o = 0.0;
    for wc in &wcs {
        let down: f64 = dts
            .iter()
            .find(|r| r.get::<Uuid, _>("work_center_id") == wc.id)
            .map(|r| r.get::<i64, _>("mins") as f64)
            .unwrap_or(0.0);
        let m = compute_oee(
            480.0,
            down,
            wc.ideal_cycle_sec.to_f64().unwrap_or(60.0),
            wc.produced_qty.to_f64().unwrap_or(0.0),
            wc.scrap_qty.to_f64().unwrap_or(0.0),
        );
        sum_a += m.availability_pct;
        sum_p += m.performance_pct;
        sum_q += m.quality_pct;
        sum_o += m.oee_pct;
        per_machine.push(json!({ "code": wc.code, "name": wc.name, "downtime_min": down, "metrics": m }));
    }
    let n = (wcs.len().max(1)) as f64;
    let r2 = |v: f64| (v * 100.0).round() / 100.0;
    Ok(Json(json!({
        "factory": {
            "availability_pct": r2(sum_a / n),
            "performance_pct": r2(sum_p / n),
            "quality_pct": r2(sum_q / n),
            "oee_pct": r2(sum_o / n),
        },
        "machines": per_machine
    })))
}

pub async fn get_predictive(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "maintenance.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let schedules = sqlx::query_as::<_, ScheduleDto>("SELECT id, equipment_name, interval_days, next_due_at, estimated_cost, status FROM maintenance_schedules ORDER BY next_due_at ASC").fetch_all(&mut *tx).await?;
    let costs = sqlx::query_as::<_, CostLogDto>("SELECT id, equipment_name, cost_type, amount, notes, incurred_at FROM maintenance_cost_logs ORDER BY incurred_at DESC").fetch_all(&mut *tx).await?;
    let sensors = sqlx::query_as::<_, SensorDto>("SELECT id, equipment_name, metric_name, metric_value, threshold_high, risk_score, recorded_at FROM iot_sensor_readings ORDER BY recorded_at DESC LIMIT 30").fetch_all(&mut *tx).await?;
    tx.commit().await?;
    let total_cost: Decimal = costs.iter().map(|c| c.amount).sum();
    Ok(Json(json!({ "schedules": schedules, "costs": costs, "total_cost": total_cost, "sensors": sensors })))
}

pub async fn ingest_sensor(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<IngestSensorReq>,
) -> ApiResult<Json<SensorDto>> {
    if !auth.has_permission("sensors.write") && !auth.has_permission("maintenance.write") {
        return Err(ApiError::Forbidden("Missing sensors.write or maintenance.write permission".into()));
    }
    let risk = compute_failure_risk(req.metric_value, req.threshold_high);
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, SensorDto>(
        r#"
        INSERT INTO iot_sensor_readings (tenant_id, equipment_name, metric_name, metric_value, threshold_high, risk_score)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, equipment_name, metric_name, metric_value, threshold_high, risk_score, recorded_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.equipment_name.trim())
    .bind(req.metric_name.trim())
    .bind(Decimal::from_f64_retain(req.metric_value).unwrap_or_default())
    .bind(Decimal::from_f64_retain(req.threshold_high).unwrap_or_default())
    .bind(risk)
    .fetch_one(&mut *tx)
    .await?;

    if risk >= 80 {
        sqlx::query(
            "INSERT INTO notifications (tenant_id, user_id, title, body, severity, link) VALUES ($1, NULL, $2, $3, 'WARNING', '/industrial?tab=predictive')",
        )
        .bind(auth.tenant_id)
        .bind(format!("Kestirimci Bakım Uyarısı: {}", row.equipment_name))
        .bind(format!("{} değeri {} eşiği aştı (Risk: %{}).", row.metric_name, row.threshold_high, risk))
        .execute(&mut *tx)
        .await?;
        enqueue_outbox_event(&mut tx, auth.tenant_id, "maintenance.failure_predicted", json!({"equipment": row.equipment_name, "risk_score": risk}), None).await?;
    }
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_planning(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "planning.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ProdScheduleDto>(
        r#"
        SELECT ps.id, ps.work_center_id, wc.code AS work_center_code, ps.work_order_no,
               ps.product_name, ps.planned_qty, ps.start_at, ps.end_at, ps.load_pct, ps.status
        FROM production_schedules ps
        JOIN mes_work_centers wc ON wc.id = ps.work_center_id
        ORDER BY ps.start_at ASC
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    let bottlenecks: Vec<&ProdScheduleDto> = rows.iter().filter(|r| r.load_pct >= 90).collect();
    Ok(Json(json!({ "schedules": rows, "bottleneck_count": bottlenecks.len(), "bottlenecks": bottlenecks })))
}

pub async fn create_plan(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreatePlanReq>,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "planning.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO production_schedules (tenant_id, work_center_id, work_order_no, product_name, planned_qty, start_at, end_at, load_pct) VALUES ($1, $2, $3, $4, $5, NOW(), NOW() + INTERVAL '6 hours', $6) RETURNING id",
    )
    .bind(auth.tenant_id)
    .bind(req.work_center_id)
    .bind(req.work_order_no.trim())
    .bind(req.product_name.trim())
    .bind(req.planned_qty)
    .bind(req.load_pct.unwrap_or(75).clamp(1, 100))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "id": id })))
}

pub async fn list_lots(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<TraceLotDto>>> {
    require_permission(&auth, "traceability.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, TraceLotDto>(
        "SELECT id, lot_code, lot_type, entity_name, supplier_name, work_center, operator_name, qc_status, warehouse_code, customer_name, qr_payload FROM traceability_lots ORDER BY created_at DESC LIMIT 100",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_lot(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateLotReq>,
) -> ApiResult<Json<TraceLotDto>> {
    require_permission(&auth, "traceability.write")?;
    let code = req.lot_code.trim().to_uppercase();
    let qr = format!("RAPTOR://LOT/{code}");
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, TraceLotDto>(
        r#"
        INSERT INTO traceability_lots (tenant_id, lot_code, lot_type, entity_name, supplier_name, work_center, operator_name, qc_status, warehouse_code, customer_name, qr_payload)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING id, lot_code, lot_type, entity_name, supplier_name, work_center, operator_name, qc_status, warehouse_code, customer_name, qr_payload
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&code)
    .bind(req.lot_type.trim().to_uppercase())
    .bind(req.entity_name.trim())
    .bind(req.supplier_name.as_deref())
    .bind(req.work_center.as_deref())
    .bind(req.operator_name.as_deref())
    .bind(req.qc_status.unwrap_or_else(|| "PASS".into()).to_uppercase())
    .bind(req.warehouse_code.as_deref())
    .bind(req.customer_name.as_deref())
    .bind(&qr)
    .fetch_one(&mut *tx)
    .await?;
    write_audit_diff(&mut tx, auth.tenant_id, Some(auth.user_id), "traceability.lot_created", "traceability_lot", Some(&row.id.to_string()), json!({"lot_code": code}), None, None, auth.ip_address.as_deref(), auth.user_agent.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn create_edge(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateEdgeReq>,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "traceability.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query(
        "INSERT INTO traceability_edges (tenant_id, parent_lot_id, child_lot_id, relation_type) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
    )
    .bind(auth.tenant_id)
    .bind(req.parent_lot_id)
    .bind(req.child_lot_id)
    .bind(req.relation_type.unwrap_or_else(|| "CONSUMED_IN".into()).to_uppercase())
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn get_trace_graph(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(lot_code): Path<String>,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "traceability.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let root = sqlx::query_as::<_, TraceLotDto>(
        "SELECT id, lot_code, lot_type, entity_name, supplier_name, work_center, operator_name, qc_status, warehouse_code, customer_name, qr_payload FROM traceability_lots WHERE UPPER(lot_code) = UPPER($1)",
    )
    .bind(lot_code.trim())
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Lot not found".into()))?;

    let upstream = sqlx::query_as::<_, TraceLotDto>(
        r#"
        WITH RECURSIVE up AS (
            SELECT e.parent_lot_id AS lot_id, ARRAY[$1::uuid, e.parent_lot_id] AS visited
            FROM traceability_edges e WHERE e.child_lot_id = $1
            UNION ALL
            SELECT e.parent_lot_id, up.visited || e.parent_lot_id
            FROM traceability_edges e JOIN up ON e.child_lot_id = up.lot_id
            WHERE NOT (e.parent_lot_id = ANY(up.visited))
        )
        SELECT DISTINCT l.id, l.lot_code, l.lot_type, l.entity_name, l.supplier_name, l.work_center,
                        l.operator_name, l.qc_status, l.warehouse_code, l.customer_name, l.qr_payload
        FROM up JOIN traceability_lots l ON l.id = up.lot_id
        "#,
    )
    .bind(root.id)
    .fetch_all(&mut *tx)
    .await?;

    let downstream = sqlx::query_as::<_, TraceLotDto>(
        r#"
        WITH RECURSIVE dn AS (
            SELECT e.child_lot_id AS lot_id, ARRAY[$1::uuid, e.child_lot_id] AS visited
            FROM traceability_edges e WHERE e.parent_lot_id = $1
            UNION ALL
            SELECT e.child_lot_id, dn.visited || e.child_lot_id
            FROM traceability_edges e JOIN dn ON e.parent_lot_id = dn.lot_id
            WHERE NOT (e.child_lot_id = ANY(dn.visited))
        )
        SELECT DISTINCT l.id, l.lot_code, l.lot_type, l.entity_name, l.supplier_name, l.work_center,
                        l.operator_name, l.qc_status, l.warehouse_code, l.customer_name, l.qr_payload
        FROM dn JOIN traceability_lots l ON l.id = dn.lot_id
        "#,
    )
    .bind(root.id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;

    Ok(Json(json!({
        "root": root,
        "upstream": upstream,
        "downstream": downstream,
        "qr_payload": root.qr_payload
    })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/work-centers", get(list_work_centers))
        .route("/events", post(log_event))
        .route("/downtimes", get(list_downtimes).post(log_downtime))
        .route("/oee", get(get_oee))
        .route("/predictive", get(get_predictive))
        .route("/sensors", post(ingest_sensor))
        .route("/planning", get(list_planning).post(create_plan))
        .route("/traceability/lots", get(list_lots).post(create_lot))
        .route("/traceability/edges", post(create_edge))
        .route("/traceability/graph/{lot_code}", get(get_trace_graph))
}
