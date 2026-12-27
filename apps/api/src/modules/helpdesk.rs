use axum::{
    extract::{Path, State},
    routing::{get, patch},
    Json, Router,
};
use chrono::{DateTime, Duration, Utc};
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
pub struct TicketDto {
    pub id: Uuid,
    pub ticket_no: String,
    pub subject: String,
    pub customer_name: String,
    pub category: String,
    pub priority: String,
    pub stage: String,
    pub sla_deadline: Option<DateTime<Utc>>,
    pub assignee_name: Option<String>,
    pub description: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateTicketReq {
    pub subject: String,
    pub customer_name: String,
    pub category: Option<String>,
    pub priority: Option<String>,
    pub assignee_name: Option<String>,
    pub description: Option<String>,
}

#[derive(Deserialize)]
pub struct TicketStageReq {
    pub stage: String,
}

pub async fn list_tickets(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<TicketDto>>> {
    require_permission(&auth, "helpdesk.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, TicketDto>(
        "SELECT id, ticket_no, subject, customer_name, category, priority, stage, sla_deadline, assignee_name, description, created_at FROM helpdesk_tickets ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_ticket(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateTicketReq>,
) -> ApiResult<Json<TicketDto>> {
    require_permission(&auth, "helpdesk.write")?;
    let priority = req.priority.unwrap_or_else(|| "MEDIUM".to_string()).to_uppercase();
    let sla_hours = match priority.as_str() {
        "URGENT" => 4,
        "HIGH" => 12,
        "MEDIUM" => 24,
        _ => 72,
    };
    let ticket_no = format!("HD-{}", &Uuid::new_v4().to_string()[..6].to_uppercase());
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, TicketDto>(
        r#"
        INSERT INTO helpdesk_tickets (tenant_id, ticket_no, subject, customer_name, category, priority, stage, sla_deadline, assignee_name, description)
        VALUES ($1, $2, $3, $4, $5, $6, 'NEW', $7, $8, $9)
        RETURNING id, ticket_no, subject, customer_name, category, priority, stage, sla_deadline, assignee_name, description, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&ticket_no)
    .bind(req.subject.trim())
    .bind(req.customer_name.trim())
    .bind(req.category.unwrap_or_else(|| "TECHNICAL".to_string()).to_uppercase())
    .bind(&priority)
    .bind(Utc::now() + Duration::hours(sla_hours))
    .bind(req.assignee_name)
    .bind(req.description)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_stage(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<TicketStageReq>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "helpdesk.write")?;
    let stage = req.stage.to_uppercase();
    if !matches!(stage.as_str(), "NEW" | "IN_PROGRESS" | "WAITING_CUSTOMER" | "SOLVED") {
        return Err(ApiError::BadRequest("Invalid ticket stage".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    sqlx::query("UPDATE helpdesk_tickets SET stage = $1 WHERE id = $2").bind(&stage).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true, "stage": stage })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/tickets", get(list_tickets).post(create_ticket))
        .route("/tickets/{id}/stage", patch(update_stage))
}
