use axum::{
    extract::{Path, State},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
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
pub struct CampaignDto {
    pub id: Uuid,
    pub name: String,
    pub subject: String,
    pub segment: String,
    pub status: String,
    pub recipients_count: i32,
    pub open_rate: Decimal,
    pub click_rate: Decimal,
    pub sent_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateCampaignReq {
    pub name: String,
    pub subject: String,
    pub segment: Option<String>,
    pub recipients_count: Option<i32>,
}

#[derive(Serialize, FromRow)]
pub struct LoyaltyDto {
    pub id: Uuid,
    pub code: String,
    pub name: String,
    pub discount_pct: Decimal,
    pub min_order_amount: Decimal,
    pub usage_count: i32,
    pub active: bool,
}

#[derive(Deserialize)]
pub struct CreateLoyaltyReq {
    pub code: String,
    pub name: String,
    pub discount_pct: Decimal,
    pub min_order_amount: Option<Decimal>,
}

#[derive(Serialize, FromRow)]
pub struct SurveyDto {
    pub id: Uuid,
    pub title: String,
    pub target_group: String,
    pub status: String,
    pub responses_count: i32,
    pub nps_score: i32,
}

#[derive(Deserialize)]
pub struct CreateSurveyReq {
    pub title: String,
    pub target_group: Option<String>,
}

pub async fn list_campaigns(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<CampaignDto>>> {
    require_permission(&auth, "marketing.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, CampaignDto>(
        "SELECT id, name, subject, segment, status, recipients_count, open_rate, click_rate, sent_at, created_at FROM marketing_campaigns ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_campaign(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateCampaignReq>,
) -> ApiResult<Json<CampaignDto>> {
    require_permission(&auth, "marketing.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, CampaignDto>(
        r#"
        INSERT INTO marketing_campaigns (tenant_id, name, subject, segment, recipients_count)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, name, subject, segment, status, recipients_count, open_rate, click_rate, sent_at, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.name.trim())
    .bind(req.subject.trim())
    .bind(req.segment.unwrap_or_else(|| "ALL_CUSTOMERS".to_string()))
    .bind(req.recipients_count.unwrap_or(120))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn send_campaign(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<CampaignDto>> {
    require_permission(&auth, "marketing.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, CampaignDto>(
        r#"
        UPDATE marketing_campaigns
        SET status = 'SENT', sent_at = NOW(), open_rate = 42.50, click_rate = 11.80
        WHERE id = $1
        RETURNING id, name, subject, segment, status, recipients_count, open_rate, click_rate, sent_at, created_at
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Campaign not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_loyalty(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<LoyaltyDto>>> {
    require_permission(&auth, "marketing.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, LoyaltyDto>(
        "SELECT id, code, name, discount_pct, min_order_amount, usage_count, active FROM loyalty_programs ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_loyalty(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateLoyaltyReq>,
) -> ApiResult<Json<LoyaltyDto>> {
    require_permission(&auth, "marketing.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, LoyaltyDto>(
        r#"
        INSERT INTO loyalty_programs (tenant_id, code, name, discount_pct, min_order_amount)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, code, name, discount_pct, min_order_amount, usage_count, active
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.code.trim().to_uppercase())
    .bind(req.name.trim())
    .bind(req.discount_pct)
    .bind(req.min_order_amount.unwrap_or(Decimal::ZERO))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_surveys(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<SurveyDto>>> {
    require_permission(&auth, "marketing.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, SurveyDto>(
        "SELECT id, title, target_group, status, responses_count, nps_score FROM surveys ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_survey(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateSurveyReq>,
) -> ApiResult<Json<SurveyDto>> {
    require_permission(&auth, "marketing.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, SurveyDto>(
        r#"
        INSERT INTO surveys (tenant_id, title, target_group, status)
        VALUES ($1, $2, $3, 'ACTIVE')
        RETURNING id, title, target_group, status, responses_count, nps_score
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.title.trim())
    .bind(req.target_group.unwrap_or_else(|| "CUSTOMERS".to_string()))
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/campaigns", get(list_campaigns).post(create_campaign))
        .route("/campaigns/{id}/send", post(send_campaign))
        .route("/loyalty", get(list_loyalty).post(create_loyalty))
        .route("/surveys", get(list_surveys).post(create_survey))
}
