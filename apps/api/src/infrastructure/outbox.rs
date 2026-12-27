use std::time::Duration;

use sqlx::{Postgres, Row, Transaction};
use uuid::Uuid;

use crate::{error::ApiResult, state::AppState};

/// Enqueue a domain event inside the caller's PostgreSQL transaction (Transactional Outbox).
pub async fn enqueue_outbox_event(
    tx: &mut Transaction<'_, Postgres>,
    tenant_id: Uuid,
    routing_key: &str,
    payload: serde_json::Value,
    idempotency_key: Option<&str>,
) -> ApiResult<Uuid> {
    let id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO outbox_events (tenant_id, routing_key, payload, idempotency_key)
        VALUES ($1, $2, $3, $4)
        RETURNING id
        "#,
    )
    .bind(tenant_id)
    .bind(routing_key)
    .bind(payload)
    .bind(idempotency_key)
    .fetch_one(&mut **tx)
    .await?;
    Ok(id)
}

/// Spawn idempotent background relay worker that claims pending outbox rows
/// with `FOR UPDATE SKIP LOCKED`, publishes them to RabbitMQ, and records retry/DLQ status.
pub fn spawn_outbox_worker(state: AppState) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(2));
        loop {
            interval.tick().await;
            let rows = match sqlx::query("SELECT * FROM public.claim_outbox_batch(25)")
                .fetch_all(&state.pool)
                .await
            {
                Ok(r) => r,
                Err(e) => {
                    tracing::debug!(error = %e, "Outbox poll skipped");
                    continue;
                }
            };

            for row in rows {
                let id: Uuid = row.get("id");
                let tenant_id: Uuid = row.get("tenant_id");
                let routing_key: String = row.get("routing_key");
                let payload: serde_json::Value = row.get("payload");

                state.mq.publish(&routing_key, Some(tenant_id), payload).await;

                let _ = sqlx::query("SELECT public.mark_outbox_result($1, TRUE, NULL)")
                    .bind(id)
                    .execute(&state.pool)
                    .await;
            }
        }
    });
}
