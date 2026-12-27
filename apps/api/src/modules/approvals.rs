use axum::{
    extract::{Path, Query, State},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Duration, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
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

#[derive(Serialize, FromRow)]
pub struct ApprovalChainDto {
    pub id: Uuid,
    pub name: String,
    pub entity_type: String,
    pub min_amount: Decimal,
    pub currency: String,
    pub steps: serde_json::Value,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct CreateChainReq {
    pub name: String,
    pub entity_type: String,
    pub min_amount: Option<Decimal>,
    pub currency: Option<String>,
    pub steps: serde_json::Value,
}

#[derive(Serialize, FromRow)]
pub struct ApprovalStepDto {
    pub id: Uuid,
    pub request_id: Uuid,
    pub level: i32,
    pub approver_role: String,
    pub approver_name: Option<String>,
    pub decision: String,
    pub comment: Option<String>,
    pub decided_at: Option<DateTime<Utc>>,
}

#[derive(Serialize, FromRow)]
pub struct ApprovalRequestDto {
    pub id: Uuid,
    pub chain_id: Option<Uuid>,
    pub entity_type: String,
    pub entity_id: String,
    pub entity_ref: String,
    pub title: String,
    pub amount: Decimal,
    pub currency: String,
    pub requester_name: String,
    pub current_level: i32,
    pub total_levels: i32,
    pub status: String,
    pub due_at: Option<DateTime<Utc>>,
    pub decided_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct ApprovalRequestWithSteps {
    #[serde(flatten)]
    pub request: ApprovalRequestDto,
    pub steps: Vec<ApprovalStepDto>,
}

#[derive(Deserialize)]
pub struct ApprovalQuery {
    pub status: Option<String>,
    pub entity_type: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateRequestReq {
    pub entity_type: String,
    pub entity_id: String,
    pub entity_ref: String,
    pub title: String,
    pub amount: Option<Decimal>,
    pub currency: Option<String>,
    pub requester_name: Option<String>,
    pub due_hours: Option<i64>,
}

#[derive(Deserialize)]
pub struct DecideRequestReq {
    pub decision: String,
    pub comment: Option<String>,
}

pub async fn list_chains(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<ApprovalChainDto>>> {
    require_permission(&auth, "approvals.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, ApprovalChainDto>(
        "SELECT id, name, entity_type, min_amount, currency, steps, is_active, created_at FROM approval_chains ORDER BY entity_type, min_amount DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_chain(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateChainReq>,
) -> ApiResult<Json<ApprovalChainDto>> {
    require_permission(&auth, "approvals.configure")?;
    if req.name.trim().is_empty() {
        return Err(ApiError::BadRequest("Chain name is required".into()));
    }
    let steps_arr = req
        .steps
        .as_array()
        .ok_or_else(|| ApiError::BadRequest("steps must be a non-empty JSON array".into()))?;
    if steps_arr.is_empty() {
        return Err(ApiError::BadRequest("At least one approval step is required".into()));
    }

    let entity_type = req.entity_type.trim().to_uppercase();
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, ApprovalChainDto>(
        r#"
        INSERT INTO approval_chains (tenant_id, name, entity_type, min_amount, currency, steps)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, name, entity_type, min_amount, currency, steps, is_active, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.name.trim())
    .bind(&entity_type)
    .bind(req.min_amount.unwrap_or(Decimal::ZERO))
    .bind(req.currency.unwrap_or_else(|| "TRY".to_string()))
    .bind(&req.steps)
    .fetch_one(&mut *tx)
    .await?;

    write_audit_diff(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "approvals.chain_created",
        "approval_chain",
        Some(&row.id.to_string()),
        serde_json::json!({ "name": row.name, "entity_type": row.entity_type }),
        None,
        Some(serde_json::json!({ "steps": row.steps, "min_amount": row.min_amount })),
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;

    tx.commit().await?;
    Ok(Json(row))
}

pub async fn list_requests(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(q): Query<ApprovalQuery>,
) -> ApiResult<Json<Vec<ApprovalRequestWithSteps>>> {
    require_permission(&auth, "approvals.read")?;
    let status = q.status.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let entity_type = q
        .entity_type
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let reqs = sqlx::query_as::<_, ApprovalRequestDto>(
        r#"
        SELECT id, chain_id, entity_type, entity_id, entity_ref, title, amount, currency,
               requester_name, current_level, total_levels, status, due_at, decided_at, created_at
        FROM approval_requests
        WHERE ($1::text IS NULL OR status = UPPER($1))
          AND ($2::text IS NULL OR entity_type = UPPER($2))
        ORDER BY CASE WHEN status = 'PENDING' THEN 0 ELSE 1 END, due_at ASC NULLS LAST, created_at DESC
        LIMIT 150
        "#,
    )
    .bind(status)
    .bind(entity_type)
    .fetch_all(&mut *tx)
    .await?;

    let steps = sqlx::query_as::<_, ApprovalStepDto>(
        "SELECT id, request_id, level, approver_role, approver_name, decision, comment, decided_at FROM approval_steps ORDER BY level ASC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;

    let out = reqs
        .into_iter()
        .map(|r| {
            let rs = steps
                .iter()
                .filter(|s| s.request_id == r.id)
                .map(|s| ApprovalStepDto {
                    id: s.id,
                    request_id: s.request_id,
                    level: s.level,
                    approver_role: s.approver_role.clone(),
                    approver_name: s.approver_name.clone(),
                    decision: s.decision.clone(),
                    comment: s.comment.clone(),
                    decided_at: s.decided_at,
                })
                .collect();
            ApprovalRequestWithSteps {
                request: r,
                steps: rs,
            }
        })
        .collect();
    Ok(Json(out))
}

pub async fn create_request(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateRequestReq>,
) -> ApiResult<Json<ApprovalRequestDto>> {
    require_permission(&auth, "approvals.read")?;
    let entity_type = req.entity_type.trim().to_uppercase();
    let amount = req.amount.unwrap_or(Decimal::ZERO);
    let currency = req.currency.unwrap_or_else(|| "TRY".to_string());
    let requester = req
        .requester_name
        .unwrap_or_else(|| auth.email.clone());
    let due_at = Utc::now() + Duration::hours(req.due_hours.unwrap_or(48).clamp(1, 720));

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;

    // Find highest matching active chain for this entity_type & amount
    let chain = sqlx::query_as::<_, ApprovalChainDto>(
        r#"
        SELECT id, name, entity_type, min_amount, currency, steps, is_active, created_at
        FROM approval_chains
        WHERE is_active = TRUE AND entity_type = $1 AND min_amount <= $2
        ORDER BY min_amount DESC
        LIMIT 1
        "#,
    )
    .bind(&entity_type)
    .bind(amount)
    .fetch_optional(&mut *tx)
    .await?;

    let (chain_id, total_levels, first_role) = match &chain {
        Some(c) => {
            let arr = c.steps.as_array().cloned().unwrap_or_default();
            let total = arr.len().max(1) as i32;
            let role = arr
                .first()
                .and_then(|s| s.get("role"))
                .and_then(|v| v.as_str())
                .unwrap_or("MANAGER")
                .to_string();
            (Some(c.id), total, role)
        }
        None => (None, 1, "MANAGER".to_string()),
    };

    let row = sqlx::query_as::<_, ApprovalRequestDto>(
        r#"
        INSERT INTO approval_requests (
            tenant_id, chain_id, entity_type, entity_id, entity_ref, title,
            amount, currency, requested_by, requester_name, current_level, total_levels, status, due_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, $11, 'PENDING', $12)
        RETURNING id, chain_id, entity_type, entity_id, entity_ref, title, amount, currency,
                  requester_name, current_level, total_levels, status, due_at, decided_at, created_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(chain_id)
    .bind(&entity_type)
    .bind(req.entity_id.trim())
    .bind(req.entity_ref.trim())
    .bind(req.title.trim())
    .bind(amount)
    .bind(&currency)
    .bind(auth.user_id)
    .bind(&requester)
    .bind(total_levels)
    .bind(due_at)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO approval_steps (tenant_id, request_id, level, approver_role, decision) VALUES ($1, $2, 1, $3, 'PENDING')",
    )
    .bind(auth.tenant_id)
    .bind(row.id)
    .bind(&first_role)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO notifications (tenant_id, user_id, title, body, severity, link) VALUES ($1, NULL, $2, $3, 'WARNING', $4)",
    )
    .bind(auth.tenant_id)
    .bind(format!("Yeni Onay Talebi: {}", row.entity_ref))
    .bind(format!("{} — {} {} (Seviye 1/{})", row.title, row.amount, row.currency, row.total_levels))
    .bind(format!("/approvals?id={}", row.id))
    .execute(&mut *tx)
    .await?;

    write_audit_diff(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "approvals.request_created",
        "approval_request",
        Some(&row.id.to_string()),
        serde_json::json!({ "entity_ref": row.entity_ref, "entity_type": row.entity_type }),
        None,
        Some(serde_json::json!({ "status": "PENDING", "total_levels": row.total_levels, "amount": row.amount })),
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;

    enqueue_outbox_event(
        &mut tx,
        auth.tenant_id,
        "approvals.request.created",
        serde_json::json!({ "request_id": row.id, "entity_type": row.entity_type, "entity_ref": row.entity_ref, "amount": row.amount }),
        Some(&format!("approval-created-{}", row.id)),
    )
    .await?;

    tx.commit().await?;
    Ok(Json(row))
}

pub async fn decide_request(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<DecideRequestReq>,
) -> ApiResult<Json<ApprovalRequestDto>> {
    require_permission(&auth, "approvals.decide")?;
    let decision = req.decision.trim().to_uppercase();
    if decision != "APPROVED" && decision != "REJECTED" {
        return Err(ApiError::BadRequest("decision must be APPROVED or REJECTED".into()));
    }

    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let current = sqlx::query_as::<_, ApprovalRequestDto>(
        r#"
        SELECT id, chain_id, entity_type, entity_id, entity_ref, title, amount, currency,
               requester_name, current_level, total_levels, status, due_at, decided_at, created_at
        FROM approval_requests
        WHERE id = $1
        FOR UPDATE
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Approval request not found".into()))?;

    if current.status != "PENDING" {
        return Err(ApiError::BadRequest("Approval request is already finalized".into()));
    }

    sqlx::query(
        r#"
        UPDATE approval_steps
        SET decision = $1, approver_user_id = $2, approver_name = $3, comment = $4, decided_at = NOW()
        WHERE request_id = $5 AND level = $6
        "#,
    )
    .bind(&decision)
    .bind(auth.user_id)
    .bind(&auth.email)
    .bind(req.comment.as_deref())
    .bind(id)
    .bind(current.current_level)
    .execute(&mut *tx)
    .await?;

    let (new_status, new_level, finalized) = if decision == "REJECTED" {
        ("REJECTED".to_string(), current.current_level, true)
    } else if current.current_level < current.total_levels {
        let next_level = current.current_level + 1;
        let next_role = if let Some(cid) = current.chain_id {
            let steps: Option<serde_json::Value> =
                sqlx::query_scalar("SELECT steps FROM approval_chains WHERE id = $1")
                    .bind(cid)
                    .fetch_optional(&mut *tx)
                    .await?;
            steps
                .and_then(|s| s.as_array().cloned())
                .and_then(|arr| arr.get((next_level - 1) as usize).cloned())
                .and_then(|obj| obj.get("role").and_then(|v| v.as_str()).map(String::from))
                .unwrap_or_else(|| "FINANCE".to_string())
        } else {
            "FINANCE".to_string()
        };

        sqlx::query(
            "INSERT INTO approval_steps (tenant_id, request_id, level, approver_role, decision) VALUES ($1, $2, $3, $4, 'PENDING')",
        )
        .bind(auth.tenant_id)
        .bind(id)
        .bind(next_level)
        .bind(&next_role)
        .execute(&mut *tx)
        .await?;

        sqlx::query(
            "INSERT INTO notifications (tenant_id, user_id, title, body, severity, link) VALUES ($1, NULL, $2, $3, 'INFO', $4)",
        )
        .bind(auth.tenant_id)
        .bind(format!("Sonraki Onay Adımı: {}", current.entity_ref))
        .bind(format!("{} — Seviye {}/{} ({}) onayına geçti.", current.title, next_level, current.total_levels, next_role))
        .bind(format!("/approvals?id={}", id))
        .execute(&mut *tx)
        .await?;

        ("PENDING".to_string(), next_level, false)
    } else {
        ("APPROVED".to_string(), current.current_level, true)
    };

    let updated = sqlx::query_as::<_, ApprovalRequestDto>(
        r#"
        UPDATE approval_requests
        SET status = $1,
            current_level = $2,
            decided_at = CASE WHEN $3 THEN NOW() ELSE NULL END,
            updated_at = NOW()
        WHERE id = $4
        RETURNING id, chain_id, entity_type, entity_id, entity_ref, title, amount, currency,
                  requester_name, current_level, total_levels, status, due_at, decided_at, created_at
        "#,
    )
    .bind(&new_status)
    .bind(new_level)
    .bind(finalized)
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;

    if finalized {
        let sev = if new_status == "APPROVED" { "INFO" } else { "WARNING" };
        sqlx::query(
            "INSERT INTO notifications (tenant_id, user_id, title, body, severity, link) VALUES ($1, NULL, $2, $3, $4, $5)",
        )
        .bind(auth.tenant_id)
        .bind(format!("Onay Sonucu ({}): {}", new_status, updated.entity_ref))
        .bind(format!("{} talebi {} tarafından sonuçlandırıldı.", updated.title, auth.email))
        .bind(sev)
        .bind(format!("/approvals?id={}", id))
        .execute(&mut *tx)
        .await?;
    }

    write_audit_diff(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "approvals.request_decided",
        "approval_request",
        Some(&id.to_string()),
        serde_json::json!({ "entity_ref": updated.entity_ref, "step_decision": decision, "comment": req.comment }),
        Some(serde_json::json!({ "status": current.status, "current_level": current.current_level })),
        Some(serde_json::json!({ "status": updated.status, "current_level": updated.current_level })),
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;

    enqueue_outbox_event(
        &mut tx,
        auth.tenant_id,
        "approvals.request.decided",
        serde_json::json!({ "request_id": id, "entity_ref": updated.entity_ref, "status": updated.status, "finalized": finalized }),
        Some(&format!("approval-decided-{id}-L{}", current.current_level)),
    )
    .await?;

    tx.commit().await?;
    Ok(Json(updated))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/chains", get(list_chains).post(create_chain))
        .route("/requests", get(list_requests).post(create_request))
        .route("/requests/{id}/decide", post(decide_request))
}
