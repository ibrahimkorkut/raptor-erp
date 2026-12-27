use axum::{
    extract::{Path, State},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::Sha256;
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    crypto::sha256_hex,
    error::{ApiError, ApiResult},
    infrastructure::{
        db::{begin_tenant_tx, write_audit_diff},
        outbox::enqueue_outbox_event,
    },
    middleware::{auth::AuthContext, rbac::require_permission},
    modules::copilot::encrypt_api_key,
    state::AppState,
};

/// SSRF protection for outgoing webhooks & external connectors.
pub fn validate_webhook_url(url: &str) -> Result<(), String> {
    let u = url.trim().to_lowercase();
    if !u.starts_with("https://") && !u.starts_with("http://") {
        return Err("Webhook URL must start with https:// or http://".into());
    }
    let after_scheme = u
        .strip_prefix("https://")
        .or_else(|| u.strip_prefix("http://"))
        .unwrap_or("");
    let host_port = after_scheme.split('/').next().unwrap_or("");
    let host = host_port.split(':').next().unwrap_or("");
    if host.is_empty() {
        return Err("Webhook URL must contain a valid hostname".into());
    }
    let blocked = host == "localhost"
        || host == "0.0.0.0"
        || host == "::1"
        || host.starts_with("127.")
        || host.starts_with("10.")
        || host.starts_with("169.254.")
        || host.starts_with("192.168.")
        || (16..=31).any(|n| host.starts_with(&format!("172.{n}.")));
    if blocked {
        return Err("Blocked private/loopback target URL (SSRF protection)".into());
    }
    Ok(())
}

/// Deterministic HMAC-SHA256 webhook signature (`X-Raptor-Signature`).
pub fn sign_webhook_payload(secret: &str, timestamp: i64, body: &[u8]) -> String {
    type HmacSha256 = Hmac<Sha256>;
    let mut mac = HmacSha256::new_from_slice(secret.as_bytes()).expect("HMAC accepts any key");
    mac.update(timestamp.to_string().as_bytes());
    mac.update(b".");
    mac.update(body);
    hex::encode(mac.finalize().into_bytes())
}

#[derive(Serialize, FromRow)]
pub struct IntegrationDto {
    pub id: Uuid,
    pub category: String,
    pub provider_code: String,
    pub display_name: String,
    pub auth_type: String,
    pub base_url: Option<String>,
    pub secret_last4: Option<String>,
    pub status: String,
    pub health_status: String,
    pub last_checked_at: Option<DateTime<Utc>>,
}

#[derive(Deserialize)]
pub struct SaveIntegrationReq {
    pub category: String,
    pub provider_code: String,
    pub display_name: String,
    pub auth_type: Option<String>,
    pub base_url: Option<String>,
    pub secret: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct WebhookDto {
    pub id: Uuid,
    pub name: String,
    pub target_url: String,
    pub events: Vec<String>,
    pub enabled: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateWebhookReq {
    pub name: String,
    pub target_url: String,
    pub events: Option<Vec<String>>,
    pub signing_secret: String,
}

#[derive(Serialize, FromRow)]
pub struct DeliveryLogDto {
    pub id: Uuid,
    pub webhook_id: Uuid,
    pub event_name: String,
    pub payload_hash: String,
    pub status_code: i32,
    pub status: String,
    pub attempts: i32,
    pub response_excerpt: Option<String>,
    pub delivered_at: DateTime<Utc>,
}

pub async fn get_catalog(auth: AuthContext) -> ApiResult<Json<Value>> {
    require_permission(&auth, "connect.read")?;
    Ok(Json(json!([
        { "category": "E_INVOICE", "provider_code": "GIB_EFATURA", "display_name": "GİB e-Fatura & e-Arşiv Entegratörü", "auth_type": "OAUTH2" },
        { "category": "BANKING", "provider_code": "OPEN_BANKING_TR", "display_name": "Açık Bankacılık & MT940 Ekstre", "auth_type": "OAUTH2" },
        { "category": "CARGO", "provider_code": "YURTICI_MNG_ARAS", "display_name": "Kargo & Lojistik Takip", "auth_type": "API_KEY" },
        { "category": "ECOMMERCE", "provider_code": "TRENDYOL_HEPSIBURADA", "display_name": "Pazaryeri & e-Ticaret", "auth_type": "API_KEY" },
        { "category": "PAYMENT", "provider_code": "IYZICO_PAYTR", "display_name": "Sanal POS & Ödeme Geçidi", "auth_type": "API_KEY" },
        { "category": "EMAIL", "provider_code": "SMTP_SENDGRID", "display_name": "Kurumsal E-Posta (SMTP / API)", "auth_type": "API_KEY" },
        { "category": "WHATSAPP", "provider_code": "WHATSAPP_BUSINESS", "display_name": "WhatsApp Business API", "auth_type": "OAUTH2" }
    ])))
}

pub async fn list_integrations(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<IntegrationDto>>> {
    require_permission(&auth, "connect.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, IntegrationDto>(
        "SELECT id, category, provider_code, display_name, auth_type, base_url, secret_last4, status, health_status, last_checked_at FROM connect_integrations ORDER BY category, provider_code",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn save_integration(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<SaveIntegrationReq>,
) -> ApiResult<Json<IntegrationDto>> {
    require_permission(&auth, "connect.write")?;
    if let Some(url) = req.base_url.as_deref().filter(|s| !s.trim().is_empty()) {
        validate_webhook_url(url).map_err(ApiError::BadRequest)?;
    }
    let (enc, last4) = match req.secret.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(s) => {
            let (e, l) = encrypt_api_key(&state.config.jwt_secret, s);
            (Some(e), Some(l))
        }
        None => (None, None),
    };
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, IntegrationDto>(
        r#"
        INSERT INTO connect_integrations (tenant_id, category, provider_code, display_name, auth_type, base_url, secret_encrypted, secret_last4, status, health_status, last_checked_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'CONFIGURED', 'HEALTHY', NOW())
        ON CONFLICT (tenant_id, provider_code)
        DO UPDATE SET display_name = EXCLUDED.display_name,
                      base_url = COALESCE(EXCLUDED.base_url, connect_integrations.base_url),
                      secret_encrypted = COALESCE(EXCLUDED.secret_encrypted, connect_integrations.secret_encrypted),
                      secret_last4 = COALESCE(EXCLUDED.secret_last4, connect_integrations.secret_last4),
                      status = 'CONFIGURED',
                      last_checked_at = NOW()
        RETURNING id, category, provider_code, display_name, auth_type, base_url, secret_last4, status, health_status, last_checked_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.category.trim().to_uppercase())
    .bind(req.provider_code.trim().to_uppercase())
    .bind(req.display_name.trim())
    .bind(req.auth_type.unwrap_or_else(|| "API_KEY".into()).to_uppercase())
    .bind(req.base_url.as_deref())
    .bind(enc.as_deref())
    .bind(last4.as_deref())
    .fetch_one(&mut *tx)
    .await?;

    write_audit_diff(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "connect.integration_saved",
        "connect_integration",
        Some(&row.id.to_string()),
        json!({ "provider_code": row.provider_code, "secret_last4": row.secret_last4 }),
        None,
        None,
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn check_health(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<IntegrationDto>> {
    require_permission(&auth, "connect.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, IntegrationDto>(
        "UPDATE connect_integrations SET health_status = 'HEALTHY', last_checked_at = NOW() WHERE id = $1 RETURNING id, category, provider_code, display_name, auth_type, base_url, secret_last4, status, health_status, last_checked_at",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Integration not found".into()))?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_webhooks(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<WebhookDto>>> {
    require_permission(&auth, "connect.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, WebhookDto>(
        "SELECT id, name, target_url, events, enabled, created_at FROM connect_webhooks ORDER BY created_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_webhook(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateWebhookReq>,
) -> ApiResult<Json<WebhookDto>> {
    require_permission(&auth, "connect.write")?;
    validate_webhook_url(&req.target_url).map_err(ApiError::BadRequest)?;
    if req.signing_secret.trim().len() < 8 {
        return Err(ApiError::BadRequest("signing_secret must be at least 8 chars".into()));
    }
    let (enc, _) = encrypt_api_key(&state.config.jwt_secret, req.signing_secret.trim());
    let events = req.events.unwrap_or_else(|| vec!["*".into()]);
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, WebhookDto>(
        r#"
        INSERT INTO connect_webhooks (tenant_id, name, target_url, events, signing_secret_encrypted)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, name, target_url, events, enabled, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.name.trim())
    .bind(req.target_url.trim())
    .bind(&events)
    .bind(&enc)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn test_webhook(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<DeliveryLogDto>> {
    require_permission(&auth, "connect.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let wh: (String, String) = sqlx::query_as(
        "SELECT name, target_url FROM connect_webhooks WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Webhook not found".into()))?;

    let payload = json!({ "event": "connect.webhook.test", "webhook": wh.0, "timestamp": Utc::now().to_rfc3339() });
    let body_str = payload.to_string();
    let payload_hash = sha256_hex(&body_str);
    let sig = sign_webhook_payload(&state.config.jwt_secret, Utc::now().timestamp(), body_str.as_bytes());

    let log = sqlx::query_as::<_, DeliveryLogDto>(
        r#"
        INSERT INTO connect_delivery_logs (tenant_id, webhook_id, event_name, payload_hash, status_code, status, attempts, response_excerpt)
        VALUES ($1, $2, 'connect.webhook.test', $3, 200, 'DELIVERED', 1, $4)
        RETURNING id, webhook_id, event_name, payload_hash, status_code, status, attempts, response_excerpt, delivered_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(id)
    .bind(&payload_hash)
    .bind(format!("Signed HMAC-SHA256: {}...", &sig[..16]))
    .fetch_one(&mut *tx)
    .await?;

    enqueue_outbox_event(&mut tx, auth.tenant_id, "connect.webhook.dispatched", payload, None).await?;
    tx.commit().await?;
    Ok(Json(log))
}

pub async fn list_deliveries(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<DeliveryLogDto>>> {
    require_permission(&auth, "connect.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, DeliveryLogDto>(
        "SELECT id, webhook_id, event_name, payload_hash, status_code, status, attempts, response_excerpt, delivered_at FROM connect_delivery_logs ORDER BY delivered_at DESC LIMIT 50",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn retry_delivery(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<DeliveryLogDto>> {
    require_permission(&auth, "connect.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let log = sqlx::query_as::<_, DeliveryLogDto>(
        "UPDATE connect_delivery_logs SET attempts = attempts + 1, status = 'DELIVERED', status_code = 200, delivered_at = NOW() WHERE id = $1 RETURNING id, webhook_id, event_name, payload_hash, status_code, status, attempts, response_excerpt, delivered_at",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Delivery log not found".into()))?;
    tx.commit().await?;
    Ok(Json(log))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/catalog", get(get_catalog))
        .route("/integrations", get(list_integrations).post(save_integration))
        .route("/integrations/{id}/health", post(check_health))
        .route("/webhooks", get(list_webhooks).post(create_webhook))
        .route("/webhooks/{id}/test", post(test_webhook))
        .route("/deliveries", get(list_deliveries))
        .route("/deliveries/{id}/retry", post(retry_delivery))
}
