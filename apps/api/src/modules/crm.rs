use axum::{
    extract::{Path, State},
    routing::{get, patch},
    Json, Router,
};
use chrono::{DateTime, NaiveDate, Utc};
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
pub struct LeadDto {
    pub id: Uuid,
    pub name: String,
    pub company_name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub source: String,
    pub segment: String,
    pub status: String,
}

#[derive(Deserialize)]
pub struct CreateLeadReq {
    pub name: String,
    pub company_name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub source: Option<String>,
    pub segment: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct OpportunityDto {
    pub id: Uuid,
    pub title: String,
    pub party_name: String,
    pub stage: String,
    pub expected_value: Decimal,
    pub currency: String,
    pub probability: i32,
    pub expected_close_date: Option<NaiveDate>,
}

#[derive(Deserialize)]
pub struct CreateOpportunityReq {
    pub title: String,
    pub party_name: String,
    pub stage: Option<String>,
    pub expected_value: Decimal,
    pub currency: Option<String>,
    pub probability: Option<i32>,
}

#[derive(Deserialize)]
pub struct StageReq {
    pub stage: String,
}

#[derive(Serialize, FromRow)]
pub struct ActivityDto {
    pub id: Uuid,
    pub activity_type: String,
    pub subject: String,
    pub due_at: Option<DateTime<Utc>>,
    pub completed_at: Option<DateTime<Utc>>,
}

#[derive(Deserialize)]
pub struct CreateActivityReq {
    pub activity_type: Option<String>,
    pub subject: String,
    pub notes: Option<String>,
}

pub async fn list_leads(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<LeadDto>>> {
    require_permission(&auth, "crm.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, LeadDto>(
        "SELECT id, name, company_name, email, phone, source, segment, status FROM crm_leads ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_lead(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateLeadReq>,
) -> ApiResult<Json<LeadDto>> {
    require_permission(&auth, "crm.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, LeadDto>(
        r#"
        INSERT INTO crm_leads (tenant_id, name, company_name, email, phone, source, segment)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, name, company_name, email, phone, source, segment, status
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.name.trim())
    .bind(req.company_name)
    .bind(req.email)
    .bind(req.phone)
    .bind(req.source.unwrap_or_else(|| "WEBSITE".to_string()))
    .bind(req.segment.unwrap_or_else(|| "OSB_INDUSTRIAL".to_string()))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_opportunities(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<OpportunityDto>>> {
    require_permission(&auth, "crm.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, OpportunityDto>(
        "SELECT id, title, party_name, stage, expected_value, currency, probability, expected_close_date FROM crm_opportunities ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_opportunity(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateOpportunityReq>,
) -> ApiResult<Json<OpportunityDto>> {
    require_permission(&auth, "crm.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, OpportunityDto>(
        r#"
        INSERT INTO crm_opportunities (tenant_id, title, party_name, stage, expected_value, currency, probability, owner_user_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, title, party_name, stage, expected_value, currency, probability, expected_close_date
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.title.trim())
    .bind(req.party_name.trim())
    .bind(req.stage.unwrap_or_else(|| "NEW".to_string()).to_uppercase())
    .bind(req.expected_value)
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .bind(req.probability.unwrap_or(25))
    .bind(auth.user_id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_stage(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<StageReq>,
) -> ApiResult<Json<OpportunityDto>> {
    require_permission(&auth, "crm.write")?;
    let stage = req.stage.to_uppercase();
    let prob = match stage.as_str() {
        "NEW" => 15,
        "QUALIFIED" => 35,
        "PROPOSAL" => 60,
        "NEGOTIATION" => 80,
        "WON" => 100,
        "LOST" => 0,
        _ => return Err(ApiError::BadRequest("Invalid pipeline stage".into())),
    };
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, OpportunityDto>(
        r#"
        UPDATE crm_opportunities SET stage = $1, probability = $2 WHERE id = $3
        RETURNING id, title, party_name, stage, expected_value, currency, probability, expected_close_date
        "#,
    )
    .bind(&stage)
    .bind(prob)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Opportunity not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_activities(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<ActivityDto>>> {
    require_permission(&auth, "crm.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ActivityDto>(
        "SELECT id, activity_type, subject, due_at, completed_at FROM crm_activities ORDER BY created_at DESC LIMIT 50",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_activity(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateActivityReq>,
) -> ApiResult<Json<ActivityDto>> {
    require_permission(&auth, "crm.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ActivityDto>(
        "INSERT INTO crm_activities (tenant_id, activity_type, subject, notes) VALUES ($1, $2, $3, $4) RETURNING id, activity_type, subject, due_at, completed_at",
    )
    .bind(auth.tenant_id)
    .bind(req.activity_type.unwrap_or_else(|| "TASK".to_string()).to_uppercase())
    .bind(req.subject.trim())
    .bind(req.notes)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/leads", get(list_leads).post(create_lead))
        .route("/opportunities", get(list_opportunities).post(create_opportunity))
        .route("/opportunities/{id}/stage", patch(update_stage))
        .route("/activities", get(list_activities).post(create_activity))
}
