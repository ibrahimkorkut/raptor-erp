use axum::{
    extract::{Path, State},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{FromRow, Row};
use uuid::Uuid;

use crate::{
    crypto::random_token_hex,
    error::{ApiError, ApiResult},
    infrastructure::db::{begin_tenant_tx, write_audit_diff},
    middleware::{auth::AuthContext, rbac::require_permission},
    state::AppState,
};

/// Encrypt provider API key before storage (salted SHA-256 stream cipher, hex encoded).
/// Returns `(ciphertext, last4)` — plaintext is never persisted or returned.
pub fn encrypt_api_key(master: &str, plaintext: &str) -> (String, String) {
    let salt = random_token_hex(8);
    let mut hasher = Sha256::new();
    hasher.update(master.as_bytes());
    hasher.update(salt.as_bytes());
    let key = hasher.finalize();

    let enc: Vec<u8> = plaintext
        .as_bytes()
        .iter()
        .enumerate()
        .map(|(i, b)| b ^ key[i % key.len()])
        .collect();
    let trimmed = plaintext.trim();
    let last4 = if trimmed.len() >= 4 {
        trimmed[trimmed.len() - 4..].to_string()
    } else {
        "****".to_string()
    };
    (format!("v1:{salt}:{}", hex::encode(enc)), last4)
}

#[derive(Deserialize)]
pub struct CopilotChatReq {
    pub message: String,
    pub conversation_id: Option<Uuid>,
}

#[derive(Serialize)]
pub struct CopilotDataCard {
    pub label: String,
    pub value: String,
    pub tone: String,
}

#[derive(Serialize)]
pub struct CopilotProposal {
    pub action_id: Uuid,
    pub confirmation_token: String,
    pub title: String,
    pub summary: String,
    pub tool_name: String,
}

#[derive(Serialize)]
pub struct CopilotChatResp {
    pub conversation_id: Uuid,
    pub reply: String,
    pub tool_calls: Vec<String>,
    pub data_cards: Vec<CopilotDataCard>,
    pub proposal: Option<CopilotProposal>,
}

#[derive(Deserialize)]
pub struct ConfirmActionReq {
    pub confirmation_token: String,
}

#[derive(Serialize, FromRow)]
pub struct ProviderDto {
    pub id: Uuid,
    pub provider: String,
    pub model_name: String,
    pub api_base_url: Option<String>,
    pub key_last4: String,
    pub is_active: bool,
    pub monthly_token_limit: i32,
    pub tokens_used: i32,
    pub updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct SaveProviderReq {
    pub provider: String,
    pub model_name: String,
    pub api_base_url: Option<String>,
    pub api_key: String,
    pub monthly_token_limit: Option<i32>,
}

#[derive(Serialize, FromRow)]
pub struct AiActionLogDto {
    pub id: Uuid,
    pub action_type: String,
    pub tool_name: String,
    pub status: String,
    pub params: Value,
    pub confirmed_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

/// RAPTOR Copilot — Zero arbitrary SQL!
/// Executes strictly typed, RBAC-checked Rust queries inside `begin_tenant_tx` (`FORCE RLS`).
/// Mutating requests NEVER run directly; they return a two-phase confirmation proposal.
pub async fn chat(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CopilotChatReq>,
) -> ApiResult<Json<CopilotChatResp>> {
    require_permission(&auth, "copilot.use")?;
    let prompt = req.message.trim();
    if prompt.is_empty() {
        return Err(ApiError::BadRequest("Prompt cannot be empty".into()));
    }
    let lower = prompt.to_lowercase();
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;

    let conv_id = match req.conversation_id {
        Some(id) => id,
        None => {
            sqlx::query_scalar(
                "INSERT INTO ai_conversations (tenant_id, user_id, title) VALUES ($1, $2, $3) RETURNING id",
            )
            .bind(auth.tenant_id)
            .bind(auth.user_id)
            .bind(prompt.chars().take(60).collect::<String>())
            .fetch_one(&mut *tx)
            .await?
        }
    };

    let mut tool_calls = Vec::new();
    let mut data_cards = Vec::new();
    let mut reply_parts = Vec::new();
    let mut proposal: Option<CopilotProposal> = None;

    // 1. Sensitive Write Proposal Detection (Two-Phase Confirmation)
    if (lower.contains("bildirim") || lower.contains("notify") || lower.contains("uyarı gönder"))
        && (lower.contains("oluştur") || lower.contains("gönder") || lower.contains("create") || lower.contains("send"))
    {
        let token = random_token_hex(16);
        let title = "Kritik Stok Bildirimi".to_string();
        let summary = "Tüm tenant kullanıcılarına düşük stok kontrol uyarısı gönderilecektir.".to_string();
        let action_id: Uuid = sqlx::query_scalar(
            r#"
            INSERT INTO ai_action_logs (tenant_id, user_id, conversation_id, action_type, tool_name, params, status, confirmation_token)
            VALUES ($1, $2, $3, 'WRITE_PROPOSAL', 'send_low_stock_notification', $4, 'PROPOSED', $5)
            RETURNING id
            "#,
        )
        .bind(auth.tenant_id)
        .bind(auth.user_id)
        .bind(conv_id)
        .bind(json!({ "title": title, "body": "RAPTOR Copilot tarafından önerilen düşük stok kontrol bildirimi." }))
        .bind(&token)
        .fetch_one(&mut *tx)
        .await?;
        tool_calls.push("propose:send_low_stock_notification".into());
        reply_parts.push("Bu işlem veri değişikliği içerdiği için doğrudan çalıştırılmadı. Onaylamak için aşağıdaki butona tıklayın.".into());
        proposal = Some(CopilotProposal {
            action_id,
            confirmation_token: token,
            title,
            summary,
            tool_name: "send_low_stock_notification".into(),
        });
    } else if lower.contains("onay") || lower.contains("approval") || lower.contains("pending purchase") {
        if !auth.has_permission("approvals.read") {
            reply_parts.push("Yetkiniz yok (`approvals.read`): Bekleyen onayları görüntüleyemezsiniz.".into());
        } else {
            tool_calls.push("get_pending_approvals".into());
            let rows = sqlx::query(
                "SELECT entity_ref, title, amount, currency, current_level, total_levels FROM approval_requests WHERE status = 'PENDING' ORDER BY due_at ASC NULLS LAST LIMIT 5",
            )
            .fetch_all(&mut *tx)
            .await?;
            data_cards.push(CopilotDataCard {
                label: "Bekleyen Onay".into(),
                value: rows.len().to_string(),
                tone: if rows.is_empty() { "green" } else { "amber" }.into(),
            });
            if rows.is_empty() {
                reply_parts.push("Şu anda bekleyen onay talebiniz bulunmuyor.".into());
            } else {
                let list: Vec<String> = rows
                    .iter()
                    .map(|r| {
                        format!(
                            "• {} — {} ({} {}, L{}/{})",
                            r.get::<String, _>("entity_ref"),
                            r.get::<String, _>("title"),
                            r.get::<Decimal, _>("amount"),
                            r.get::<String, _>("currency"),
                            r.get::<i32, _>("current_level"),
                            r.get::<i32, _>("total_levels")
                        )
                    })
                    .collect();
                reply_parts.push(format!("Bekleyen onay talepleri:\n{}", list.join("\n")));
            }
        }
    } else if lower.contains("stok") || lower.contains("low") || lower.contains("azalan") || lower.contains("inventory") {
        if !auth.has_permission("inventory.read") {
            reply_parts.push("Yetkiniz yok (`inventory.read`): Stok verilerine erişilemedi.".into());
        } else {
            tool_calls.push("predict_low_stock".into());
            let rows = sqlx::query(
                r#"
                SELECT p.sku, p.name, p.min_stock, COALESCE(SUM(sb.qty_on_hand), 0) AS on_hand
                FROM products p
                LEFT JOIN stock_balances sb ON sb.product_id = p.id
                GROUP BY p.id
                HAVING COALESCE(SUM(sb.qty_on_hand), 0) <= p.min_stock * 1.25
                ORDER BY (COALESCE(SUM(sb.qty_on_hand), 0) - p.min_stock) ASC
                LIMIT 8
                "#,
            )
            .fetch_all(&mut *tx)
            .await?;
            data_cards.push(CopilotDataCard {
                label: "Kritik / Riskli SKU".into(),
                value: rows.len().to_string(),
                tone: if rows.is_empty() { "green" } else { "amber" }.into(),
            });
            if rows.is_empty() {
                reply_parts.push("Tüm ürünler güvenli stok seviyesinin üzerinde.".into());
            } else {
                let items: Vec<String> = rows
                    .iter()
                    .map(|r| {
                        let on_hand: Decimal = r.get("on_hand");
                        let min_s: Decimal = r.get("min_stock");
                        format!(
                            "• {} ({}): mevcut {} / min {} (önerilen sipariş: {})",
                            r.get::<String, _>("sku"),
                            r.get::<String, _>("name"),
                            on_hand,
                            min_s,
                            (min_s * Decimal::from(2) - on_hand).max(Decimal::ZERO)
                        )
                    })
                    .collect();
                reply_parts.push(format!("Kritik stok ve yenileme tahmini:\n{}", items.join("\n")));
            }
        }
    } else if lower.contains("satış") || lower.contains("sales") || lower.contains("sipariş") {
        if !auth.has_permission("sales.read") {
            reply_parts.push("Yetkiniz yok (`sales.read`): Satış verilerine erişilemedi.".into());
        } else {
            tool_calls.push("get_sales_summary".into());
            let total_orders: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sales_orders")
                .fetch_one(&mut *tx)
                .await?;
            let order_sum: Decimal = sqlx::query_scalar("SELECT COALESCE(SUM(grand_total), 0) FROM sales_orders")
                .fetch_one(&mut *tx)
                .await?;
            data_cards.push(CopilotDataCard { label: "Satış Siparişi".into(), value: total_orders.to_string(), tone: "blue".into() });
            data_cards.push(CopilotDataCard { label: "Toplam Hacim (TRY)".into(), value: format!("₺{order_sum:.0}"), tone: "green".into() });
            reply_parts.push(format!(
                "Satış özeti: toplam {total_orders} sipariş, genel toplam ₺{order_sum:.2}."
            ));
        }
    } else if lower.contains("finans") || lower.contains("financial") || lower.contains("rapor") || lower.contains("kâr") || lower.contains("gelir") {
        if !auth.has_permission("finance.read") {
            reply_parts.push("Yetkiniz yok (`finance.read`): Finansal raporlara erişiminiz engellendi.".into());
        } else {
            tool_calls.push("get_financial_summary".into());
            let revenue: Decimal = sqlx::query_scalar(
                "SELECT COALESCE(SUM(grand_total), 0) FROM invoices WHERE invoice_type = 'SALES'",
            )
            .fetch_one(&mut *tx)
            .await?;
            let expenses: Decimal = sqlx::query_scalar(
                "SELECT COALESCE(SUM(grand_total), 0) FROM invoices WHERE invoice_type = 'PURCHASE'",
            )
            .fetch_one(&mut *tx)
            .await?;
            let unpaid: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM invoices WHERE status IN ('ISSUED', 'PARTIAL')",
            )
            .fetch_one(&mut *tx)
            .await?;
            let net = revenue - expenses;
            data_cards.push(CopilotDataCard { label: "Satış Geliri".into(), value: format!("₺{revenue:.0}"), tone: "green".into() });
            data_cards.push(CopilotDataCard { label: "Giderler".into(), value: format!("₺{expenses:.0}"), tone: "amber".into() });
            data_cards.push(CopilotDataCard { label: "Net Fark".into(), value: format!("₺{net:.0}"), tone: if net >= Decimal::ZERO { "lime" } else { "red" }.into() });
            reply_parts.push(format!(
                "Aylık finansal özet: Gelir ₺{revenue:.2}, Gider ₺{expenses:.2}, Net ₺{net:.2}. Açık/kısmi fatura sayısı: {unpaid}."
            ));
        }
    } else if lower.contains("anomali") || lower.contains("anomaly") || lower.contains("risk") || lower.contains("güvenlik") {
        tool_calls.push("detect_anomalies".into());
        let susp: i64 = if auth.has_permission("audit.read") {
            sqlx::query_scalar("SELECT COUNT(*) FROM login_history WHERE suspicious = TRUE")
                .fetch_one(&mut *tx)
                .await?
        } else {
            0
        };
        let severe_low: i64 = if auth.has_permission("inventory.read") {
            sqlx::query_scalar(
                r#"
                SELECT COUNT(*) FROM (
                    SELECT p.id FROM products p
                    LEFT JOIN stock_balances sb ON sb.product_id = p.id
                    GROUP BY p.id
                    HAVING COALESCE(SUM(sb.qty_on_hand), 0) < p.min_stock * 0.5
                ) t
                "#,
            )
            .fetch_one(&mut *tx)
            .await?
        } else {
            0
        };
        data_cards.push(CopilotDataCard { label: "Şüpheli Giriş".into(), value: susp.to_string(), tone: if susp > 0 { "red" } else { "green" }.into() });
        data_cards.push(CopilotDataCard { label: "Ağır Stok Eksiği".into(), value: severe_low.to_string(), tone: if severe_low > 0 { "amber" } else { "green" }.into() });
        reply_parts.push(format!(
            "Anomali taraması tamamlandı: {susp} şüpheli giriş denemesi, {severe_low} ağır stok düşüşü (min %50 altı)."
        ));
    } else {
        reply_parts.push("Merhaba! Şu soruları yanıtlayabilirim: \"Bu ayki satışlar\", \"Hangi ürünler azalıyor?\", \"Aylık finansal rapor hazırla\", \"Bekleyen onayları göster\", \"Anomali taraması yap\" veya \"Kritik stok bildirimi oluştur\".".into());
    }

    let reply = reply_parts.join("\n\n");
    sqlx::query(
        "INSERT INTO ai_messages (tenant_id, conversation_id, role, content) VALUES ($1, $2, 'user', $3)",
    )
    .bind(auth.tenant_id)
    .bind(conv_id)
    .bind(prompt)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO ai_messages (tenant_id, conversation_id, role, content, tool_calls, data_cards, proposal) VALUES ($1, $2, 'assistant', $3, $4, $5, $6)",
    )
    .bind(auth.tenant_id)
    .bind(conv_id)
    .bind(&reply)
    .bind(json!(tool_calls))
    .bind(json!(data_cards))
    .bind(serde_json::to_value(&proposal).ok())
    .execute(&mut *tx)
    .await?;

    if proposal.is_none() && !tool_calls.is_empty() {
        sqlx::query(
            "INSERT INTO ai_action_logs (tenant_id, user_id, conversation_id, action_type, tool_name, params, status, result) VALUES ($1, $2, $3, 'READ_QUERY', $4, $5, 'EXECUTED', $6)",
        )
        .bind(auth.tenant_id)
        .bind(auth.user_id)
        .bind(conv_id)
        .bind(tool_calls.join(","))
        .bind(json!({ "prompt_len": prompt.len() }))
        .bind(json!({ "cards": data_cards.len() }))
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(Json(CopilotChatResp {
        conversation_id: conv_id,
        reply,
        tool_calls,
        data_cards,
        proposal,
    }))
}

pub async fn confirm_action(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(action_id): Path<Uuid>,
    Json(req): Json<ConfirmActionReq>,
) -> ApiResult<Json<Value>> {
    require_permission(&auth, "copilot.use")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query(
        "SELECT tool_name, params, status, confirmation_token FROM ai_action_logs WHERE id = $1 FOR UPDATE",
    )
    .bind(action_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("AI action proposal not found".into()))?;

    let status: String = row.get("status");
    let token: Option<String> = row.get("confirmation_token");
    if status != "PROPOSED" {
        return Err(ApiError::BadRequest("Action is already finalized".into()));
    }
    if token.as_deref() != Some(req.confirmation_token.trim()) {
        return Err(ApiError::Forbidden("Invalid confirmation token".into()));
    }
    let tool_name: String = row.get("tool_name");
    let params: Value = row.get("params");

    if tool_name == "send_low_stock_notification" {
        let title = params.get("title").and_then(Value::as_str).unwrap_or("Kritik Stok Bildirimi");
        let body = params.get("body").and_then(Value::as_str).unwrap_or("Düşük stok uyarısı.");
        sqlx::query(
            "INSERT INTO notifications (tenant_id, user_id, title, body, severity, link) VALUES ($1, NULL, $2, $3, 'WARNING', '/inventory')",
        )
        .bind(auth.tenant_id)
        .bind(title)
        .bind(body)
        .execute(&mut *tx)
        .await?;
    }

    sqlx::query(
        "UPDATE ai_action_logs SET status = 'EXECUTED', confirmed_at = NOW(), result = $1 WHERE id = $2",
    )
    .bind(json!({ "executed_by": auth.email }))
    .bind(action_id)
    .execute(&mut *tx)
    .await?;

    write_audit_diff(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "copilot.action_confirmed",
        "ai_action_log",
        Some(&action_id.to_string()),
        json!({ "tool_name": tool_name }),
        Some(json!({ "status": "PROPOSED" })),
        Some(json!({ "status": "EXECUTED" })),
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;

    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "status": "EXECUTED" })))
}

pub async fn list_actions(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<AiActionLogDto>>> {
    require_permission(&auth, "copilot.use")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, AiActionLogDto>(
        "SELECT id, action_type, tool_name, status, params, confirmed_at, created_at FROM ai_action_logs ORDER BY created_at DESC LIMIT 40",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn list_providers(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<ProviderDto>>> {
    require_permission(&auth, "copilot.configure")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ProviderDto>(
        "SELECT id, provider, model_name, api_base_url, key_last4, is_active, monthly_token_limit, tokens_used, updated_at FROM ai_provider_configs ORDER BY provider",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn save_provider(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<SaveProviderReq>,
) -> ApiResult<Json<ProviderDto>> {
    require_permission(&auth, "copilot.configure")?;
    if req.api_key.trim().is_empty() {
        return Err(ApiError::BadRequest("API key is required".into()));
    }
    let provider = req.provider.trim().to_uppercase();
    let (encrypted, last4) = encrypt_api_key(&state.config.jwt_secret, req.api_key.trim());
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ProviderDto>(
        r#"
        INSERT INTO ai_provider_configs (tenant_id, provider, model_name, api_base_url, api_key_encrypted, key_last4, monthly_token_limit)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (tenant_id, provider)
        DO UPDATE SET model_name = EXCLUDED.model_name,
                      api_base_url = EXCLUDED.api_base_url,
                      api_key_encrypted = EXCLUDED.api_key_encrypted,
                      key_last4 = EXCLUDED.key_last4,
                      monthly_token_limit = EXCLUDED.monthly_token_limit,
                      updated_at = NOW()
        RETURNING id, provider, model_name, api_base_url, key_last4, is_active, monthly_token_limit, tokens_used, updated_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(&provider)
    .bind(req.model_name.trim())
    .bind(req.api_base_url.as_deref())
    .bind(&encrypted)
    .bind(&last4)
    .bind(req.monthly_token_limit.unwrap_or(500_000))
    .fetch_one(&mut *tx)
    .await?;

    write_audit_diff(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "copilot.provider_configured",
        "ai_provider_config",
        Some(&row.id.to_string()),
        json!({ "provider": provider, "model": row.model_name, "key_last4": last4 }),
        None,
        None,
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/chat", post(chat))
        .route("/actions", get(list_actions))
        .route("/actions/{id}/confirm", post(confirm_action))
        .route("/providers", get(list_providers).post(save_provider))
}
