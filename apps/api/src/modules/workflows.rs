use axum::{
    extract::{Path, State},
    routing::{get, patch, post},
    Json, Router,
};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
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
pub struct WorkflowDefDto {
    pub id: Uuid,
    pub name: String,
    pub description: Option<String>,
    pub trigger_type: String,
    pub trigger_event: Option<String>,
    pub schedule_cron: Option<String>,
    pub nodes: Value,
    pub edges: Value,
    pub enabled: bool,
    pub version: i32,
    pub is_template: bool,
    pub updated_at: DateTime<Utc>,
}

#[derive(Serialize, FromRow)]
pub struct WorkflowRunDto {
    pub id: Uuid,
    pub workflow_id: Uuid,
    pub trigger_payload: Value,
    pub status: String,
    pub current_node_id: Option<String>,
    pub error_message: Option<String>,
    pub attempts: i32,
    pub started_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
}

#[derive(Serialize, FromRow)]
pub struct WorkflowStepRunDto {
    pub id: Uuid,
    pub run_id: Uuid,
    pub node_id: String,
    pub node_type: String,
    pub node_label: String,
    pub status: String,
    pub output_json: Value,
    pub executed_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct WorkflowRunDetail {
    #[serde(flatten)]
    pub run: WorkflowRunDto,
    pub steps: Vec<WorkflowStepRunDto>,
}

#[derive(Deserialize)]
pub struct CreateWorkflowReq {
    pub name: String,
    pub description: Option<String>,
    pub trigger_type: Option<String>,
    pub trigger_event: Option<String>,
    pub schedule_cron: Option<String>,
    pub nodes: Value,
    pub edges: Value,
    pub is_template: Option<bool>,
}

#[derive(Deserialize)]
pub struct UpdateWorkflowReq {
    pub name: Option<String>,
    pub description: Option<String>,
    pub schedule_cron: Option<String>,
    pub nodes: Option<Value>,
    pub edges: Option<Value>,
    pub enabled: Option<bool>,
}

#[derive(Deserialize)]
pub struct RunWorkflowReq {
    pub payload: Option<Value>,
}

/// Safe expression evaluator for CONDITION nodes (NO eval / NO dynamic SQL).
pub fn evaluate_condition(payload: &Value, field: &str, op: &str, expected: &Value) -> bool {
    let actual = payload.get(field);
    match (op.to_lowercase().as_str(), actual) {
        ("gt", Some(a)) => a.as_f64().zip(expected.as_f64()).map(|(x, y)| x > y).unwrap_or(false),
        ("gte", Some(a)) => a.as_f64().zip(expected.as_f64()).map(|(x, y)| x >= y).unwrap_or(false),
        ("lt", Some(a)) => a.as_f64().zip(expected.as_f64()).map(|(x, y)| x < y).unwrap_or(false),
        ("lte", Some(a)) => a.as_f64().zip(expected.as_f64()).map(|(x, y)| x <= y).unwrap_or(false),
        ("eq", Some(a)) => a == expected,
        ("neq", Some(a)) => a != expected,
        ("contains", Some(a)) => match (a.as_str(), expected.as_str()) {
            (Some(s), Some(sub)) => s.to_lowercase().contains(&sub.to_lowercase()),
            _ => false,
        },
        _ => false,
    }
}

pub async fn list_workflows(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<WorkflowDefDto>>> {
    require_permission(&auth, "workflows.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let rows = sqlx::query_as::<_, WorkflowDefDto>(
        "SELECT id, name, description, trigger_type, trigger_event, schedule_cron, nodes, edges, enabled, version, is_template, updated_at FROM workflow_definitions ORDER BY updated_at DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(rows))
}

pub async fn create_workflow(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<CreateWorkflowReq>,
) -> ApiResult<Json<WorkflowDefDto>> {
    require_permission(&auth, "workflows.write")?;
    if req.name.trim().is_empty() {
        return Err(ApiError::BadRequest("Workflow name is required".into()));
    }
    if !req.nodes.is_array() || !req.edges.is_array() {
        return Err(ApiError::BadRequest("nodes and edges must be JSON arrays".into()));
    }
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, WorkflowDefDto>(
        r#"
        INSERT INTO workflow_definitions (tenant_id, name, description, trigger_type, trigger_event, schedule_cron, nodes, edges, is_template)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id, name, description, trigger_type, trigger_event, schedule_cron, nodes, edges, enabled, version, is_template, updated_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(req.name.trim())
    .bind(req.description)
    .bind(req.trigger_type.unwrap_or_else(|| "EVENT".to_string()).to_uppercase())
    .bind(req.trigger_event)
    .bind(req.schedule_cron)
    .bind(&req.nodes)
    .bind(&req.edges)
    .bind(req.is_template.unwrap_or(false))
    .fetch_one(&mut *tx)
    .await?;
    write_audit_diff(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "workflows.created",
        "workflow_definition",
        Some(&row.id.to_string()),
        json!({ "name": row.name }),
        None,
        Some(json!({ "trigger_type": row.trigger_type, "enabled": row.enabled })),
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

pub async fn update_workflow(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<UpdateWorkflowReq>,
) -> ApiResult<Json<WorkflowDefDto>> {
    require_permission(&auth, "workflows.write")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let row = sqlx::query_as::<_, WorkflowDefDto>(
        r#"
        UPDATE workflow_definitions
        SET name = COALESCE($1, name),
            description = COALESCE($2, description),
            schedule_cron = COALESCE($3, schedule_cron),
            nodes = COALESCE($4, nodes),
            edges = COALESCE($5, edges),
            enabled = COALESCE($6, enabled),
            version = version + 1,
            updated_at = NOW()
        WHERE id = $7
        RETURNING id, name, description, trigger_type, trigger_event, schedule_cron, nodes, edges, enabled, version, is_template, updated_at
        "#,
    )
    .bind(req.name.as_deref().map(str::trim))
    .bind(req.description.as_deref())
    .bind(req.schedule_cron.as_deref())
    .bind(req.nodes)
    .bind(req.edges)
    .bind(req.enabled)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Workflow not found".into()))?;
    write_audit_diff(
        &mut tx,
        auth.tenant_id,
        Some(auth.user_id),
        "workflows.updated",
        "workflow_definition",
        Some(&id.to_string()),
        json!({ "version": row.version, "enabled": row.enabled }),
        None,
        None,
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(row))
}

async fn execute_dag(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    auth: &AuthContext,
    wf: &WorkflowDefDto,
    payload: &Value,
    attempts: i32,
) -> ApiResult<WorkflowRunDetail> {
    let nodes = wf.nodes.as_array().cloned().unwrap_or_default();
    let edges = wf.edges.as_array().cloned().unwrap_or_default();

    let start_node = nodes
        .iter()
        .find(|n| n.get("type").and_then(Value::as_str) == Some("TRIGGER"))
        .or_else(|| nodes.first())
        .ok_or_else(|| ApiError::BadRequest("Workflow has no nodes".into()))?;

    let mut run = sqlx::query_as::<_, WorkflowRunDto>(
        r#"
        INSERT INTO workflow_runs (tenant_id, workflow_id, trigger_payload, status, current_node_id, attempts)
        VALUES ($1, $2, $3, 'RUNNING', $4, $5)
        RETURNING id, workflow_id, trigger_payload, status, current_node_id, error_message, attempts, started_at, finished_at
        "#,
    )
    .bind(auth.tenant_id)
    .bind(wf.id)
    .bind(payload)
    .bind(start_node.get("id").and_then(Value::as_str))
    .bind(attempts)
    .fetch_one(&mut **tx)
    .await?;

    let mut step_runs = Vec::new();
    let mut current_id = start_node
        .get("id")
        .and_then(Value::as_str)
        .map(String::from);
    let mut final_status = "COMPLETED".to_string();
    let mut steps_executed = 0;

    while let Some(cid) = current_id.take() {
        steps_executed += 1;
        if steps_executed > 50 {
            final_status = "FAILED".to_string();
            run.error_message = Some("Max step limit (50) exceeded".into());
            break;
        }
        let Some(node) = nodes.iter().find(|n| n.get("id").and_then(Value::as_str) == Some(cid.as_str())) else {
            break;
        };
        let ntype = node.get("type").and_then(Value::as_str).unwrap_or("ACTION").to_uppercase();
        let nlabel = node.get("label").and_then(Value::as_str).unwrap_or(&cid).to_string();
        let cfg = node.get("config").cloned().unwrap_or_else(|| json!({}));

        let (step_status, output, branch_match) = match ntype.as_str() {
            "TRIGGER" => ("OK".to_string(), json!({ "triggered": true, "payload": payload }), None),
            "CONDITION" => {
                let field = cfg.get("field").and_then(Value::as_str).unwrap_or("amount");
                let op = cfg.get("op").and_then(Value::as_str).unwrap_or("gt");
                let expected = cfg.get("value").cloned().unwrap_or(json!(0));
                let matched = evaluate_condition(payload, field, op, &expected);
                ("OK".to_string(), json!({ "field": field, "op": op, "expected": expected, "branch": matched }), Some(matched))
            }
            "APPROVAL" => {
                let etype = cfg.get("entity_type").and_then(Value::as_str).unwrap_or("PURCHASE_ORDER");
                let levels = cfg.get("levels").and_then(Value::as_i64).unwrap_or(1).max(1) as i32;
                let amount = payload.get("amount").and_then(Value::as_f64).unwrap_or(0.0);
                let ref_no = payload
                    .get("ref")
                    .and_then(Value::as_str)
                    .map(String::from)
                    .unwrap_or_else(|| format!("WF-{}", &Uuid::new_v4().to_string()[..6].to_uppercase()));
                let req_id: Uuid = sqlx::query_scalar(
                    r#"
                    INSERT INTO approval_requests (tenant_id, entity_type, entity_id, entity_ref, title, amount, currency, requested_by, requester_name, current_level, total_levels, status, due_at)
                    VALUES ($1, $2, $3, $4, $5, $6, 'TRY', $7, $8, 1, $9, 'PENDING', NOW() + INTERVAL '2 days')
                    RETURNING id
                    "#,
                )
                .bind(auth.tenant_id)
                .bind(etype)
                .bind(run.id.to_string())
                .bind(&ref_no)
                .bind(format!("{} — {}", wf.name, nlabel))
                .bind(rust_decimal::Decimal::from_f64_retain(amount).unwrap_or_default())
                .bind(auth.user_id)
                .bind(&auth.email)
                .bind(levels)
                .fetch_one(&mut **tx)
                .await?;
                sqlx::query(
                    "INSERT INTO approval_steps (tenant_id, request_id, level, approver_role, decision) VALUES ($1, $2, 1, 'MANAGER', 'PENDING')",
                )
                .bind(auth.tenant_id)
                .bind(req_id)
                .execute(&mut **tx)
                .await?;
                ("OK".to_string(), json!({ "approval_request_id": req_id, "entity_ref": ref_no, "levels": levels }), None)
            }
            "DELAY" => {
                let mins = cfg.get("delay_minutes").and_then(Value::as_i64).unwrap_or(15).clamp(1, 10080);
                let next_node = edges
                    .iter()
                    .find(|e| e.get("from").and_then(Value::as_str) == Some(cid.as_str()))
                    .and_then(|e| e.get("to").and_then(Value::as_str))
                    .unwrap_or("");
                let wake_at = Utc::now() + Duration::minutes(mins);
                sqlx::query(
                    "INSERT INTO workflow_timers (tenant_id, run_id, next_node_id, wake_at, status) VALUES ($1, $2, $3, $4, 'WAITING')",
                )
                .bind(auth.tenant_id)
                .bind(run.id)
                .bind(next_node)
                .bind(wake_at)
                .execute(&mut **tx)
                .await?;
                final_status = "WAITING_DELAY".to_string();
                ("WAITING".to_string(), json!({ "delay_minutes": mins, "wake_at": wake_at.to_rfc3339() }), None)
            }
            _ => {
                let action = cfg.get("action").and_then(Value::as_str).unwrap_or("NOTIFY");
                let title = cfg.get("title").and_then(Value::as_str).unwrap_or(&nlabel);
                let body = cfg.get("body").and_then(Value::as_str).unwrap_or("RAPTOR Flow otomasyon aksiyonu çalıştırıldı.");
                if action == "EMAIL" {
                    enqueue_outbox_event(
                        tx,
                        auth.tenant_id,
                        "workflows.email.send",
                        json!({ "title": title, "body": body, "run_id": run.id }),
                        Some(&format!("wf-email-{}-{cid}", run.id)),
                    )
                    .await?;
                } else {
                    sqlx::query(
                        "INSERT INTO notifications (tenant_id, user_id, title, body, severity, link) VALUES ($1, NULL, $2, $3, 'INFO', '/flows')",
                    )
                    .bind(auth.tenant_id)
                    .bind(title)
                    .bind(body)
                    .execute(&mut **tx)
                    .await?;
                }
                ("OK".to_string(), json!({ "action": action, "title": title }), None)
            }
        };

        let srow = sqlx::query_as::<_, WorkflowStepRunDto>(
            r#"
            INSERT INTO workflow_step_runs (tenant_id, run_id, node_id, node_type, node_label, status, input_json, output_json)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING id, run_id, node_id, node_type, node_label, status, output_json, executed_at
            "#,
        )
        .bind(auth.tenant_id)
        .bind(run.id)
        .bind(&cid)
        .bind(&ntype)
        .bind(&nlabel)
        .bind(&step_status)
        .bind(payload)
        .bind(&output)
        .fetch_one(&mut **tx)
        .await?;
        step_runs.push(srow);

        if final_status == "WAITING_DELAY" {
            break;
        }

        let next_edge = edges.iter().find(|e| {
            if e.get("from").and_then(Value::as_str) != Some(cid.as_str()) {
                return false;
            }
            match branch_match {
                Some(b) => e
                    .get("condition")
                    .and_then(Value::as_str)
                    .map(|c| c.eq_ignore_ascii_case(if b { "true" } else { "false" }))
                    .unwrap_or(false),
                None => true,
            }
        });
        current_id = next_edge
            .and_then(|e| e.get("to").and_then(Value::as_str))
            .map(String::from);
    }

    run = sqlx::query_as::<_, WorkflowRunDto>(
        r#"
        UPDATE workflow_runs
        SET status = $1,
            error_message = $2,
            finished_at = CASE WHEN $1 IN ('COMPLETED', 'FAILED') THEN NOW() ELSE NULL END
        WHERE id = $3
        RETURNING id, workflow_id, trigger_payload, status, current_node_id, error_message, attempts, started_at, finished_at
        "#,
    )
    .bind(&final_status)
    .bind(run.error_message.as_deref())
    .bind(run.id)
    .fetch_one(&mut **tx)
    .await?;

    write_audit_diff(
        tx,
        auth.tenant_id,
        Some(auth.user_id),
        "workflows.executed",
        "workflow_run",
        Some(&run.id.to_string()),
        json!({ "workflow_name": wf.name, "status": run.status, "steps": step_runs.len() }),
        None,
        None,
        auth.ip_address.as_deref(),
        auth.user_agent.as_deref(),
    )
    .await?;

    enqueue_outbox_event(
        tx,
        auth.tenant_id,
        "workflows.run.completed",
        json!({ "run_id": run.id, "workflow_id": wf.id, "status": run.status }),
        Some(&format!("wf-done-{}", run.id)),
    )
    .await?;

    Ok(WorkflowRunDetail {
        run,
        steps: step_runs,
    })
}

pub async fn run_workflow(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<Uuid>,
    Json(req): Json<RunWorkflowReq>,
) -> ApiResult<Json<WorkflowRunDetail>> {
    require_permission(&auth, "workflows.run")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let wf = sqlx::query_as::<_, WorkflowDefDto>(
        "SELECT id, name, description, trigger_type, trigger_event, schedule_cron, nodes, edges, enabled, version, is_template, updated_at FROM workflow_definitions WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Workflow not found".into()))?;
    if !wf.enabled {
        return Err(ApiError::BadRequest("Workflow is disabled".into()));
    }
    let payload = req.payload.unwrap_or_else(|| json!({}));
    let detail = execute_dag(&mut tx, &auth, &wf, &payload, 1).await?;
    tx.commit().await?;
    Ok(Json(detail))
}

pub async fn list_runs(
    State(state): State<AppState>,
    auth: AuthContext,
) -> ApiResult<Json<Vec<WorkflowRunDetail>>> {
    require_permission(&auth, "workflows.read")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let runs = sqlx::query_as::<_, WorkflowRunDto>(
        "SELECT id, workflow_id, trigger_payload, status, current_node_id, error_message, attempts, started_at, finished_at FROM workflow_runs ORDER BY started_at DESC LIMIT 40",
    )
    .fetch_all(&mut *tx)
    .await?;
    let steps = sqlx::query_as::<_, WorkflowStepRunDto>(
        "SELECT id, run_id, node_id, node_type, node_label, status, output_json, executed_at FROM workflow_step_runs ORDER BY executed_at ASC",
    )
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;

    let out = runs
        .into_iter()
        .map(|run| {
            let rs = steps
                .iter()
                .filter(|s| s.run_id == run.id)
                .map(|s| WorkflowStepRunDto {
                    id: s.id,
                    run_id: s.run_id,
                    node_id: s.node_id.clone(),
                    node_type: s.node_type.clone(),
                    node_label: s.node_label.clone(),
                    status: s.status.clone(),
                    output_json: s.output_json.clone(),
                    executed_at: s.executed_at,
                })
                .collect();
            WorkflowRunDetail { run, steps: rs }
        })
        .collect();
    Ok(Json(out))
}

pub async fn retry_run(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(run_id): Path<Uuid>,
) -> ApiResult<Json<WorkflowRunDetail>> {
    require_permission(&auth, "workflows.run")?;
    let mut tx = begin_tenant_tx(&state.pool, auth.tenant_id, state.config.db_use_set_local_role).await?;
    let prev = sqlx::query_as::<_, WorkflowRunDto>(
        "SELECT id, workflow_id, trigger_payload, status, current_node_id, error_message, attempts, started_at, finished_at FROM workflow_runs WHERE id = $1",
    )
    .bind(run_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("Workflow run not found".into()))?;
    let wf = sqlx::query_as::<_, WorkflowDefDto>(
        "SELECT id, name, description, trigger_type, trigger_event, schedule_cron, nodes, edges, enabled, version, is_template, updated_at FROM workflow_definitions WHERE id = $1",
    )
    .bind(prev.workflow_id)
    .fetch_one(&mut *tx)
    .await?;
    let detail = execute_dag(&mut tx, &auth, &wf, &prev.trigger_payload, prev.attempts + 1).await?;
    tx.commit().await?;
    Ok(Json(detail))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_workflows).post(create_workflow))
        .route("/{id}", patch(update_workflow))
        .route("/{id}/run", post(run_workflow))
        .route("/runs", get(list_runs))
        .route("/runs/{id}/retry", post(retry_run))
}
