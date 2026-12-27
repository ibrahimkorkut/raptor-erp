use axum::{
    extract::{Path, State},
    routing::{delete, get, post},
    Json, Router,
};
use chrono::{DateTime, NaiveDate, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    crypto::{random_token_hex, sha256_hex},
    error::{ApiError, ApiResult},
    infrastructure::{
        db::{begin_tenant_tx, write_audit},
        rabbitmq::DomainEvent,
        tcmb::fetch_tcmb_rates,
    },
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

#[derive(Serialize, FromRow)]
pub struct FxRateDto {
    pub base_currency: String,
    pub quote_currency: String,
    pub rate: Decimal,
    pub source: String,
    pub effective_date: NaiveDate,
}

#[derive(Serialize, FromRow)]
pub struct ApiKeyDto {
    pub id: Uuid,
    pub name: String,
    pub key_prefix: String,
    pub scopes: Vec<String>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateApiKeyReq {
    pub name: String,
    pub scopes: Option<Vec<String>>,
}

#[derive(Serialize)]
pub struct CreatedApiKeyResp {
    pub id: Uuid,
    pub name: String,
    pub key_prefix: String,
    pub secret_key: String,
}

pub async fn list_fx(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<FxRateDto>>> {
    require_permission(&auth, "integrations.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, FxRateDto>(
        r#"
        SELECT DISTINCT ON (base_currency, quote_currency)
            base_currency, quote_currency, rate, source, effective_date
        FROM exchange_rates
        ORDER BY base_currency, quote_currency, effective_date DESC
        "#,
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn sync_tcmb(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "integrations.write")?;
    let mut source = "TCMB_LIVE";
    let fetched = match fetch_tcmb_rates(&state.config.tcmb_xml_url).await {
        Ok(list) if !list.is_empty() => list,
        _ => {
            source = "TCMB_REFERENCE_FALLBACK";
            vec![
                ("USD".to_string(), Decimal::new(384500, 4)),
                ("EUR".to_string(), Decimal::new(418900, 4)),
                ("GBP".to_string(), Decimal::new(489200, 4)),
            ]
        }
    };

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    for (cur, rate) in &fetched {
        sqlx::query(
            r#"
            INSERT INTO exchange_rates (base_currency, quote_currency, rate, source, effective_date)
            VALUES ($1, 'TRY', $2, $3, CURRENT_DATE)
            ON CONFLICT (base_currency, quote_currency, effective_date)
            DO UPDATE SET rate = EXCLUDED.rate, source = EXCLUDED.source, updated_at = NOW()
            "#,
        )
        .bind(cur)
        .bind(rate)
        .bind(source)
        .execute(&mut *tx)
        .await?;
    }
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "integrations.fx_synced", "exchange_rate", None, serde_json::json!({"source": source, "count": fetched.len()}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;

    state.mq.publish("integrations.fx.synced", Some(auth.tenant_id), serde_json::json!({"source": source})).await;
    Ok(Json(serde_json::json!({ "ok": true, "source": source, "updated": fetched.len() })))
}

pub async fn list_events(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<DomainEvent>>> {
    require_permission(&auth, "integrations.read")?;
    Ok(Json(state.mq.recent_for_tenant(auth.tenant_id, 50).await))
}

pub async fn list_api_keys(State(state): State<AppState>, auth: AuthContext) -> ApiResult<Json<Vec<ApiKeyDto>>> {
    require_permission(&auth, "integrations.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ApiKeyDto>(
        "SELECT id, name, key_prefix, scopes, revoked_at, created_at FROM api_keys ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_api_key(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateApiKeyReq>,
) -> ApiResult<Json<CreatedApiKeyResp>> {
    require_permission(&auth, "integrations.write")?;
    let raw = format!("rpt_live_{}", random_token_hex(20));
    let prefix = raw[..16].to_string();
    let hash = sha256_hex(&raw);
    let scopes = req.scopes.unwrap_or_else(|| vec!["read".to_string()]);
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO api_keys (tenant_id, name, key_prefix, key_hash, scopes) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    )
    .bind(auth.tenant_id)
    .bind(req.name.trim())
    .bind(&prefix)
    .bind(&hash)
    .bind(&scopes)
    .fetch_one(&mut *tx)
    .await?;
    write_audit(&mut tx, auth.tenant_id, Some(auth.user_id), "integrations.api_key_created", "api_key", Some(&id.to_string()), serde_json::json!({"prefix": prefix}), auth.ip_address.as_deref()).await?;
    tx.commit().await?;
    Ok(Json(CreatedApiKeyResp { id, name: req.name, key_prefix: prefix, secret_key: raw }))
}

pub async fn revoke_api_key(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    require_permission(&auth, "integrations.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let res = sqlx::query("UPDATE api_keys SET revoked_at = NOW() WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    if res.rows_affected() == 0 {
        return Err(ApiError::NotFound("API key not found".into()));
    }
    tx.commit().await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/fx", get(list_fx))
        .route("/fx/sync", post(sync_tcmb))
        .route("/events", get(list_events))
        .route("/api-keys", get(list_api_keys).post(create_api_key))
        .route("/api-keys/{id}", delete(revoke_api_key))
}
